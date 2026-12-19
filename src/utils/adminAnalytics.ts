import type {
  AdminAnalyticsBundle,
  AdminAnalyticsOverview,
  AdminCsvReportType,
  Booking,
  BookingDateRangeFilter,
  BookingTrendPoint,
  DistributionBucket,
  OwnerApplication,
  OwnerPerformanceRow,
  ParkingAnalyticsSummary,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformInsightAlert,
  PlatformSettings,
  RevenueAnalyticsSummary,
  SupportedVehicleType,
  UserProfile,
} from '../types/parking';
import { getEffectiveListingStatus, getEffectiveSupportedVehicles } from './parkingLogic';

const EXCLUDED_REVENUE_STATUSES = new Set<Booking['status']>([
  'rejected',
  'cancelled',
  'expired',
]);

const PENDING_QUEUE_STATUSES = new Set<Booking['status']>([
  'pending',
  'accepted',
  'payment_pending',
]);

function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

function getBookingIsoDate(b: Booking): string {
  if (typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date)) {
    return b.date;
  }
  if (typeof b.createdAt === 'string' && b.createdAt.length >= 10) {
    return b.createdAt.slice(0, 10);
  }
  return '';
}

function isWithinDateRange(isoDate: string, range?: Partial<BookingDateRangeFilter>): boolean {
  if (!range || (!range.startDate && !range.endDate)) return true;
  if (!isoDate) return false;
  if (range.startDate && isoDate < range.startDate) return false;
  if (range.endDate && isoDate > range.endDate) return false;
  return true;
}

function getIsoWeekKey(isoDate: string): { key: string; label: string } {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { key: 'unknown', label: 'Unknown' };
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - day + 1); // Monday start
  const mondayIso = dt.toISOString().slice(0, 10);
  const label = dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
  return { key: mondayIso, label: `Wk ${label}` };
}

function getMonthKey(isoDate: string): { key: string; label: string } {
  if (isoDate.length < 7) return { key: 'unknown', label: 'Unknown' };
  const key = isoDate.slice(0, 7);
  const [y, m] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, 1));
  const label = dt.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { key, label };
}

function formatDayLabel(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

function buildTrendSeries(
  bookings: Booking[],
  granularity: 'daily' | 'weekly' | 'monthly'
): BookingTrendPoint[] {
  const bucketMap = new Map<string, BookingTrendPoint>();

  for (const b of bookings) {
    const isoDate = getBookingIsoDate(b);
    if (!isoDate) continue;

    let key = isoDate;
    let label = formatDayLabel(isoDate);
    if (granularity === 'weekly') {
      const wk = getIsoWeekKey(isoDate);
      key = wk.key;
      label = wk.label;
    } else if (granularity === 'monthly') {
      const mo = getMonthKey(isoDate);
      key = mo.key;
      label = mo.label;
    }

    const existing = bucketMap.get(key) ?? {
      key,
      label,
      total: 0,
      confirmed: 0,
      pending: 0,
      completed: 0,
      cancelled: 0,
      rejectedOrExpired: 0,
      simulatedValue: 0,
    };

    existing.total += 1;
    if (b.status === 'confirmed') existing.confirmed += 1;
    else if (PENDING_QUEUE_STATUSES.has(b.status)) existing.pending += 1;
    else if (b.status === 'completed') existing.completed += 1;
    else if (b.status === 'cancelled') existing.cancelled += 1;
    else if (b.status === 'rejected' || b.status === 'expired') existing.rejectedOrExpired += 1;

    if (!EXCLUDED_REVENUE_STATUSES.has(b.status)) {
      existing.simulatedValue = round2(existing.simulatedValue + Number(b.totalPrice || 0));
    }

    bucketMap.set(key, existing);
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
}

function buildBuckets(
  counts: Array<{ key: string; label: string; count: number }>,
  total: number
): DistributionBucket[] {
  return counts.map((item) => ({
    key: item.key,
    label: item.label,
    count: item.count,
    percentage: total > 0 ? Math.round((item.count / total) * 100) : 0,
  }));
}

export function computeAdminAnalyticsBundle(params: {
  users: UserProfile[];
  listings: ParkingListing[];
  bookings: Booking[];
  payments: PaymentRecord[];
  ownerApplications: OwnerApplication[];
  reports: ParkingReport[];
  platformSettings?: PlatformSettings | null;
  dateRange?: Partial<BookingDateRangeFilter>;
  geminiConfigured?: boolean;
  generatedAt?: string;
}): AdminAnalyticsBundle {
  const {
    users,
    listings,
    bookings,
    payments,
    ownerApplications,
    reports,
    platformSettings,
    dateRange,
    geminiConfigured = true,
    generatedAt = new Date().toISOString(),
  } = params;

  const normalizedRange: BookingDateRangeFilter = {
    startDate: dateRange?.startDate?.trim() ?? '',
    endDate: dateRange?.endDate?.trim() ?? '',
  };

  // Deduplicate users by uid
  const uniqueUsersMap = new Map<string, UserProfile>();
  for (const u of users) {
    if (u?.uid) uniqueUsersMap.set(u.uid, u);
  }
  const uniqueUsers = Array.from(uniqueUsersMap.values());

  let activeDrivers = 0;
  let registeredParkingOwners = 0;
  let dualRoleUsers = 0;
  let suspendedUsers = 0;
  let adminAccounts = 0;

  for (const u of uniqueUsers) {
    const isAdmin = u.role === 'admin' || (Array.isArray(u.roles) && u.roles.includes('admin'));
    const isDriver = u.isDriver !== false;
    const isOwner =
      Boolean(u.isOwner) ||
      (Array.isArray(u.roles) && u.roles.includes('owner')) ||
      u.ownerStatus === 'verified';
    if (u.accountStatus === 'suspended') {
      suspendedUsers += 1;
    } else if (isDriver) {
      activeDrivers += 1;
    }
    if (isOwner) registeredParkingOwners += 1;
    if (isDriver && isOwner) dualRoleUsers += 1;
    if (isAdmin) adminAccounts += 1;
  }

  const pendingOwnerApplications = ownerApplications.filter((a) => a.status === 'pending').length;

  // Separate live listings from Demo Showcase listings
  const liveListings = listings.filter((l) => !l.isDemo);
  const demoListings = listings.filter((l) => Boolean(l.isDemo));
  const demoListingIds = new Set(demoListings.map((l) => l.id));
  const listingById = new Map(listings.map((l) => [l.id, l]));

  let approvedListings = 0;
  let pendingListingApprovals = 0;
  let rejectedOrSuspendedListings = 0;
  let pausedOrUnavailableListings = 0;

  for (const l of liveListings) {
    const st = getEffectiveListingStatus(l);
    if (l.suspendedByAdmin || st === 'rejected') {
      rejectedOrSuspendedListings += 1;
    } else if (st === 'approved') {
      approvedListings += 1;
    } else if (st === 'pending_approval') {
      pendingListingApprovals += 1;
    } else if (st === 'paused' || st === 'unavailable') {
      pausedOrUnavailableListings += 1;
    }
  }

  // Filter out any bookings tied to demo showcase listings, then apply date filter
  const liveBookingsAll = bookings.filter(
    (b) => !demoListingIds.has(b.listingId) && !String(b.listingId).startsWith('demo_')
  );
  const filteredBookings = liveBookingsAll.filter((b) =>
    isWithinDateRange(getBookingIsoDate(b), normalizedRange)
  );
  const filteredBookingMap = new Map(filteredBookings.map((b) => [b.id, b]));

  let pendingBookings = 0;
  let confirmedBookings = 0;
  let cancelledBookings = 0;
  let completedBookings = 0;
  let rejectedBookings = 0;
  let expiredBookings = 0;

  for (const b of filteredBookings) {
    if (PENDING_QUEUE_STATUSES.has(b.status)) pendingBookings += 1;
    else if (b.status === 'confirmed') confirmedBookings += 1;
    else if (b.status === 'cancelled') cancelledBookings += 1;
    else if (b.status === 'completed') completedBookings += 1;
    else if (b.status === 'rejected') rejectedBookings += 1;
    else if (b.status === 'expired') expiredBookings += 1;
  }

  const overview: AdminAnalyticsOverview = {
    totalRegisteredUsers: uniqueUsers.length,
    activeDrivers,
    registeredParkingOwners,
    pendingOwnerApplications,
    suspendedUsers,
    adminAccounts,
    dualRoleUsers,
    totalParkingListings: liveListings.length,
    liveParkingListings: liveListings.length,
    demoShowcaseListings: demoListings.length,
    approvedListings,
    pendingListingApprovals,
    rejectedOrSuspendedListings,
    pausedOrUnavailableListings,
    totalBookingRequests: filteredBookings.length,
    pendingBookings,
    confirmedBookings,
    cancelledBookings,
    completedBookings,
    rejectedBookings,
    expiredBookings,
  };

  const bookingStatusDistribution = buildBuckets(
    [
      { key: 'confirmed', label: 'Confirmed', count: confirmedBookings },
      { key: 'pending', label: 'Pending / Awaiting', count: pendingBookings },
      { key: 'completed', label: 'Completed', count: completedBookings },
      { key: 'cancelled', label: 'Cancelled', count: cancelledBookings },
      { key: 'rejected', label: 'Rejected', count: rejectedBookings },
      { key: 'expired', label: 'Expired', count: expiredBookings },
    ],
    filteredBookings.length
  );

  // Revenue & simulated payments (exclude rejected/cancelled/expired bookings strictly)
  const paymentByBookingId = new Map<string, PaymentRecord>();
  for (const p of payments) {
    if (p.status !== 'simulated_success') continue;
    const matchedBooking = filteredBookingMap.get(p.bookingId);
    // If date filter is active, only include payments tied to filtered bookings OR within payment date range
    if (matchedBooking) {
      paymentByBookingId.set(p.bookingId, p);
    } else if (!normalizedRange.startDate && !normalizedRange.endDate) {
      const linkedInAll = bookings.find((b) => b.id === p.bookingId);
      if (linkedInAll && !demoListingIds.has(linkedInAll.listingId)) {
        paymentByBookingId.set(p.bookingId, p);
      }
    }
  }

  let totalSimulatedBookingValue = 0;
  let simulatedPaidBookingValue = 0;
  let pendingDemoPaymentValue = 0;
  let excludedCancelledRejectedExpiredValue = 0;

  for (const b of filteredBookings) {
    const amount = Number(b.totalPrice ?? b.totalAmount ?? 0);
    if (EXCLUDED_REVENUE_STATUSES.has(b.status)) {
      excludedCancelledRejectedExpiredValue = round2(
        excludedCancelledRejectedExpiredValue + amount
      );
      continue;
    }

    totalSimulatedBookingValue = round2(totalSimulatedBookingValue + amount);
    const linkedPayment = paymentByBookingId.get(b.id);
    if (linkedPayment) {
      simulatedPaidBookingValue = round2(simulatedPaidBookingValue + Number(linkedPayment.amount || 0));
    } else if (b.paymentStatus === 'simulated_paid') {
      simulatedPaidBookingValue = round2(simulatedPaidBookingValue + amount);
    } else {
      pendingDemoPaymentValue = round2(pendingDemoPaymentValue + amount);
    }
  }

  const rawRate = platformSettings?.commissionRatePercent;
  const commissionConfigured =
    typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 50;
  const commissionRatePercent = commissionConfigured ? round2(rawRate) : null;
  const estimatedPlatformCommission =
    commissionRatePercent !== null
      ? round2((simulatedPaidBookingValue * commissionRatePercent) / 100)
      : null;
  const estimatedOwnerEarnings =
    estimatedPlatformCommission !== null
      ? round2(simulatedPaidBookingValue - estimatedPlatformCommission)
      : simulatedPaidBookingValue > 0
      ? round2(simulatedPaidBookingValue)
      : 0;

  const revenue: RevenueAnalyticsSummary = {
    isDemoSimulatedOnly: true,
    totalSimulatedBookingValue,
    simulatedPaidBookingValue,
    pendingDemoPaymentValue,
    excludedCancelledRejectedExpiredValue,
    commissionConfigured,
    commissionRatePercent,
    estimatedPlatformCommission,
    estimatedOwnerEarnings,
  };

  // Parking & Nagpur Locality Analytics
  const localityMap = new Map<
    string,
    { locality: string; bookingCount: number; confirmedOrCompletedCount: number; listingCount: number; simulatedValue: number }
  >();
  for (const l of liveListings) {
    const area = (l.approxArea || 'Nagpur').trim() || 'Nagpur';
    const cur = localityMap.get(area) ?? {
      locality: area,
      bookingCount: 0,
      confirmedOrCompletedCount: 0,
      listingCount: 0,
      simulatedValue: 0,
    };
    cur.listingCount += 1;
    localityMap.set(area, cur);
  }

  const topListingMap = new Map<
    string,
    {
      listingId: string;
      title: string;
      approxArea: string;
      isDemo: boolean;
      listingStatus: string;
      bookingCount: number;
      confirmedOrCompletedCount: number;
      simulatedValue: number;
    }
  >();
  for (const b of filteredBookings) {
    const matchedListing = listingById.get(b.listingId);
    const area = (b.listingArea || matchedListing?.approxArea || 'Nagpur').trim() || 'Nagpur';
    const isConfirmedOrDone = b.status === 'confirmed' || b.status === 'completed';
    const validAmount = EXCLUDED_REVENUE_STATUSES.has(b.status) ? 0 : Number(b.totalPrice || 0);

    const loc = localityMap.get(area) ?? {
      locality: area,
      bookingCount: 0,
      confirmedOrCompletedCount: 0,
      listingCount: 0,
      simulatedValue: 0,
    };
    loc.bookingCount += 1;
    if (isConfirmedOrDone) loc.confirmedOrCompletedCount += 1;
    loc.simulatedValue = round2(loc.simulatedValue + validAmount);
    localityMap.set(area, loc);

    const topItem = topListingMap.get(b.listingId) ?? {
      listingId: b.listingId,
      title: b.listingTitle || matchedListing?.title || 'SidePark Listing',
      approxArea: area,
      isDemo: Boolean(matchedListing?.isDemo),
      listingStatus: matchedListing ? getEffectiveListingStatus(matchedListing) : 'unknown',
      bookingCount: 0,
      confirmedOrCompletedCount: 0,
      simulatedValue: 0,
    };
    topItem.bookingCount += 1;
    if (isConfirmedOrDone) topItem.confirmedOrCompletedCount += 1;
    topItem.simulatedValue = round2(topItem.simulatedValue + validAmount);
    topListingMap.set(b.listingId, topItem);
  }

  const popularLocalities = Array.from(localityMap.values())
    .sort((a, b) => b.bookingCount - a.bookingCount || b.listingCount - a.listingCount)
    .slice(0, 8);

  const topBookedListings = Array.from(topListingMap.values())
    .sort((a, b) => b.bookingCount - a.bookingCount || b.simulatedValue - a.simulatedValue)
    .slice(0, 8);

  // Vehicle category, covered vs open, status & availability distribution across live listings
  const vehCounts: Record<SupportedVehicleType, number> = {
    two_wheeler: 0,
    car: 0,
    suv: 0,
  };
  let coveredCount = 0;
  let openCount = 0;
  let availOpen = 0;
  let availOccupied = 0;
  let availUnknown = 0;
  let stDraft = 0;

  for (const l of liveListings) {
    const supported = getEffectiveSupportedVehicles(l);
    for (const v of supported) {
      vehCounts[v] += 1;
    }
    if (l.parkingType === 'covered') coveredCount += 1;
    else openCount += 1;

    if (l.availabilityStatus === 'available') availOpen += 1;
    else if (l.availabilityStatus === 'occupied') availOccupied += 1;
    else availUnknown += 1;

    if (getEffectiveListingStatus(l) === 'draft') stDraft += 1;
  }

  const totalVehTags = vehCounts.two_wheeler + vehCounts.car + vehCounts.suv;

  const parking: ParkingAnalyticsSummary = {
    liveVsDemoSplit: {
      liveCount: liveListings.length,
      demoCount: demoListings.length,
    },
    popularLocalities,
    topBookedListings,
    vehicleDistribution: buildBuckets(
      [
        { key: 'car', label: 'Car Bays', count: vehCounts.car },
        { key: 'two_wheeler', label: '2-Wheeler Bays', count: vehCounts.two_wheeler },
        { key: 'suv', label: 'SUV Bays', count: vehCounts.suv },
      ],
      totalVehTags
    ),
    coverDistribution: buildBuckets(
      [
        { key: 'covered', label: 'Covered Parking', count: coveredCount },
        { key: 'open', label: 'Open Parking', count: openCount },
      ],
      liveListings.length
    ),
    listingStatusDistribution: buildBuckets(
      [
        { key: 'approved', label: 'Approved', count: approvedListings },
        { key: 'pending_approval', label: 'Pending Approval', count: pendingListingApprovals },
        { key: 'rejected', label: 'Rejected / Suspended', count: rejectedOrSuspendedListings },
        { key: 'paused', label: 'Paused / Unavailable', count: pausedOrUnavailableListings },
        { key: 'draft', label: 'Draft', count: stDraft },
      ],
      liveListings.length
    ),
    availabilityStatusDistribution: buildBuckets(
      [
        { key: 'available', label: 'Owner Marked Available', count: availOpen },
        { key: 'occupied', label: 'Owner Marked Occupied/Paused', count: availOccupied },
        { key: 'unknown', label: 'Status Unset / Unknown', count: availUnknown },
      ],
      liveListings.length
    ),
    telemetryDisclaimer:
      'Availability distributions reflect owner/admin-managed listing status only — not live hardware bay sensors.',
  };

  // Owner performance analytics
  const ownerIds = new Set<string>();
  for (const u of uniqueUsers) {
    if (
      u.isOwner ||
      (Array.isArray(u.roles) && u.roles.includes('owner')) ||
      u.ownerStatus === 'verified' ||
      u.ownerStatus === 'pending_verification'
    ) {
      ownerIds.add(u.uid);
    }
  }
  for (const l of liveListings) {
    if (l.ownerId && !l.ownerId.startsWith('demo')) ownerIds.add(l.ownerId);
  }
  for (const b of filteredBookings) {
    if (b.ownerId && !b.ownerId.startsWith('demo')) ownerIds.add(b.ownerId);
  }

  const ownerPerformance: OwnerPerformanceRow[] = Array.from(ownerIds)
    .map((ownerId) => {
      const profile = uniqueUsersMap.get(ownerId);
      const oListings = liveListings.filter((l) => l.ownerId === ownerId);
      const oBookings = filteredBookings.filter((b) => b.ownerId === ownerId);

      let oApproved = 0;
      let oPending = 0;
      let oRejectedOrSusp = 0;
      for (const l of oListings) {
        const st = getEffectiveListingStatus(l);
        if (l.suspendedByAdmin || st === 'rejected') oRejectedOrSusp += 1;
        else if (st === 'approved') oApproved += 1;
        else if (st === 'pending_approval') oPending += 1;
      }

      let oConfirmed = 0;
      let oCompleted = 0;
      let oCancelled = 0;
      let oRejected = 0;
      let oSimulatedEarnings = 0;

      for (const b of oBookings) {
        if (b.status === 'confirmed') oConfirmed += 1;
        else if (b.status === 'completed') oCompleted += 1;
        else if (b.status === 'cancelled') oCancelled += 1;
        else if (b.status === 'rejected') oRejected += 1;

        if (b.status === 'confirmed' || b.status === 'completed') {
          const linkedPay = paymentByBookingId.get(b.id);
          const amt = linkedPay
            ? Number(linkedPay.amount || 0)
            : b.paymentStatus === 'simulated_paid'
            ? Number(b.totalPrice || 0)
            : 0;
          oSimulatedEarnings = round2(oSimulatedEarnings + amt);
        }
      }

      const reqCount = oBookings.length;
      const smallSampleNotice = reqCount > 0 && reqCount < 3;
      const confirmationRatePercent =
        reqCount > 0 ? Math.round(((oConfirmed + oCompleted) / reqCount) * 100) : null;
      const cancellationRatePercent =
        reqCount > 0 ? Math.round((oCancelled / reqCount) * 100) : null;

      return {
        ownerId,
        ownerName: profile?.fullName || oListings[0]?.ownerName || 'Verified Owner',
        ownerEmail: profile?.email || 'Not stored in profile snapshot',
        ownerStatus: profile?.ownerStatus ?? (oListings.length > 0 ? 'verified' : 'none'),
        accountStatus: profile?.accountStatus ?? 'active',
        totalListings: oListings.length,
        approvedListings: oApproved,
        pendingListings: oPending,
        rejectedOrSuspendedListings: oRejectedOrSusp,
        bookingRequests: reqCount,
        confirmedCount: oConfirmed,
        completedCount: oCompleted,
        cancelledCount: oCancelled,
        rejectedCount: oRejected,
        confirmationRatePercent,
        cancellationRatePercent,
        smallSampleNotice,
        scoreBasisNote:
          reqCount === 0
            ? 'No booking requests recorded in this range yet.'
            : smallSampleNotice
            ? `Calculated from ${reqCount} booking request${reqCount === 1 ? '' : 's'} (small sample — interpret rates cautiously).`
            : `Confirmation rate = (Confirmed + Completed) / Total requests across ${reqCount} bookings.`,
        simulatedGrossEarnings: oSimulatedEarnings,
        listingTitles: oListings.map((l) => ({
          id: l.id,
          title: l.title,
          approxArea: l.approxArea,
          status: getEffectiveListingStatus(l),
          pricePerHour: l.pricePerHour,
        })),
      };
    })
    .sort((a, b) => b.bookingRequests - a.bookingRequests || b.totalListings - a.totalListings);

  // Rule-based operational insights & alerts
  const insights: PlatformInsightAlert[] = [];

  if (pendingListingApprovals > 0) {
    insights.push({
      id: 'pending-listing-approvals',
      severity: pendingListingApprovals >= 3 ? 'high' : 'medium',
      category: 'approvals',
      title: `${pendingListingApprovals} Parking Listing${pendingListingApprovals === 1 ? '' : 's'} Awaiting Admin Approval`,
      description:
        'Owner-submitted SidePark Share spaces remain invisible to drivers until verified and approved by an Admin.',
      metricValue: `${pendingListingApprovals} pending`,
      recommendedAction: 'Review photos, coordinates, and exact access details in the Listing Moderation queue.',
    });
  }

  if (pendingOwnerApplications > 0) {
    insights.push({
      id: 'pending-owner-apps',
      severity: pendingOwnerApplications >= 3 ? 'high' : 'medium',
      category: 'approvals',
      title: `${pendingOwnerApplications} Owner Onboarding Application${pendingOwnerApplications === 1 ? '' : 's'} Pending`,
      description:
        'Applicants cannot create or publish SidePark Share listings until an Admin verifies their property authorization.',
      metricValue: `${pendingOwnerApplications} pending`,
      recommendedAction: 'Approve or decline queued Owner Verification Applications.',
    });
  }

  if (filteredBookings.length >= 3) {
    const cancelPct = Math.round((cancelledBookings / filteredBookings.length) * 100);
    if (cancelPct >= 25) {
      insights.push({
        id: 'high-cancellation-rate',
        severity: cancelPct >= 40 ? 'high' : 'medium',
        category: 'cancellations',
        title: `Elevated Booking Cancellation Rate (${cancelPct}%)`,
        description: `${cancelledBookings} of ${filteredBookings.length} live bookings in the selected window ended in cancellation.`,
        metricValue: `${cancelPct}% cancelled`,
        recommendedAction: 'Inspect cancellation reasons across owners and verify schedule accuracy on popular listings.',
      });
    }
  }

  if (pendingBookings > 0) {
    insights.push({
      id: 'bookings-awaiting-confirmation',
      severity: pendingBookings >= 4 ? 'high' : 'info',
      category: 'confirmations',
      title: `${pendingBookings} Booking Request${pendingBookings === 1 ? '' : 's'} Awaiting Confirmation or Demo Payment`,
      description:
        'Pending reservations hold temporary slot locks until confirmed by the owner or automatically expired.',
      metricValue: `${pendingBookings} awaiting`,
      recommendedAction: 'Check Recent Platform Bookings if owners need reminders or manual Admin intervention.',
    });
  }

  const flaggedListings = topBookedListings.filter((item) => {
    const rejectedForListing = filteredBookings.filter(
      (b) => b.listingId === item.listingId && (b.status === 'rejected' || b.status === 'cancelled')
    ).length;
    return rejectedForListing >= 2;
  });
  const pendingReportsCount = reports.filter((r) => r.moderationStatus === 'pending').length;

  if (flaggedListings.length > 0 || pendingReportsCount > 0) {
    insights.push({
      id: 'conflicts-and-reports',
      severity: flaggedListings.length > 0 ? 'medium' : 'info',
      category: 'conflicts',
      title: 'Listings with Repeated Rejections, Cancellations, or Community Reports',
      description: `${flaggedListings.length} listing(s) had 2+ declined/cancelled bookings and ${pendingReportsCount} community status report(s) are pending moderation.`,
      metricValue: `${flaggedListings.length} listings · ${pendingReportsCount} reports`,
      recommendedAction: 'Inspect reported locations and moderate community reports.',
    });
  }

  if (!commissionConfigured) {
    insights.push({
      id: 'commission-not-configured',
      severity: 'info',
      category: 'configuration',
      title: 'Platform Commission Rate Is Not Configured',
      description:
        'No commission percentage is stored in Platform Settings, so estimated platform commission displays "Not Configured" rather than inventing a rate.',
      metricValue: 'Not Configured',
      recommendedAction: 'Optionally set a platform commission rate (0%–50%) in the Revenue Analytics section if desired.',
    });
  }

  if (!geminiConfigured) {
    insights.push({
      id: 'gemini-key-notice',
      severity: 'info',
      category: 'configuration',
      title: 'Gemini AI Executive Insights Key Not Active',
      description:
        'GEMINI_API_KEY is not configured on the server; rule-based operational alerts remain active while AI prose summaries are disabled.',
      metricValue: 'Rule-based active',
      recommendedAction: 'Add GEMINI_API_KEY in server environment secrets if optional AI executive summaries are desired.',
    });
  }

  return {
    generatedAt,
    dateRange: normalizedRange,
    overview,
    bookingStatusDistribution,
    trends: {
      daily: buildTrendSeries(filteredBookings, 'daily'),
      weekly: buildTrendSeries(filteredBookings, 'weekly'),
      monthly: buildTrendSeries(filteredBookings, 'monthly'),
    },
    revenue,
    parking,
    ownerPerformance,
    insights,
  };
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedStart = raw.replace(/^[\uFEFF\xA0 ]+/, '');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

function buildCsvString(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}

function maskEmailForExport(email: string): string {
  const clean = email.trim();
  const at = clean.indexOf('@');
  if (at <= 1) return '***';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

export function generateSanitizedAdminCsv(params: {
  type: AdminCsvReportType;
  users: UserProfile[];
  listings: ParkingListing[];
  bookings: Booking[];
  payments: PaymentRecord[];
  ownerPerformance: OwnerPerformanceRow[];
  dateRange?: Partial<BookingDateRangeFilter>;
}): { filename: string; csvContent: string; rowCount: number } {
  const { type, users, listings, bookings, payments, ownerPerformance, dateRange } = params;
  const demoIds = new Set(listings.filter((l) => l.isDemo).map((l) => l.id));
  const dateSuffix = new Date().toISOString().slice(0, 10);

  if (type === 'bookings') {
    const filtered = bookings.filter(
      (b) =>
        !demoIds.has(b.listingId) &&
        !String(b.listingId).startsWith('demo_') &&
        isWithinDateRange(getBookingIsoDate(b), dateRange)
    );
    const headers = [
      'Booking ID',
      'Date',
      'Start Time',
      'End Time',
      'Hours',
      'Listing ID',
      'Listing Title',
      'Locality',
      'Vehicle Category',
      'Bay Number',
      'Booking Status',
      'Simulated Payment Status',
      'Simulated Total (INR)',
      'Created At',
    ];
    // Strictly omits exact gate instructions, passwords, phone numbers, and vehicle registration plates
    const rows = filtered.map((b) => [
      b.id,
      b.date,
      b.startTime,
      b.endTime,
      b.hours,
      b.listingId,
      b.listingTitle,
      b.listingArea ?? 'Nagpur',
      b.vehicleType,
      typeof b.bayIndex === 'number' ? b.bayIndex + 1 : '',
      b.status,
      b.paymentStatus,
      b.totalPrice,
      b.createdAt,
    ]);
    return {
      filename: `sidepark-bookings-${dateSuffix}.csv`,
      csvContent: buildCsvString(headers, rows),
      rowCount: rows.length,
    };
  }

  if (type === 'listings') {
    const liveOnly = listings.filter((l) => !l.isDemo);
    const headers = [
      'Listing ID',
      'Title',
      'Locality',
      'City',
      'Property Type',
      'Parking Type',
      'Supported Vehicles',
      'Total Bays',
      'Available Bays',
      'Hourly Rate (INR)',
      'Daily Cap (INR)',
      'Listing Status',
      'Verification Status',
      'Availability Status',
      'Suspended By Admin',
      'Created At',
    ];
    // Strictly omits privateAccess exact residential street address & gate instructions
    const rows = liveOnly.map((l) => [
      l.id,
      l.title,
      l.approxArea,
      l.city,
      l.propertyType,
      l.parkingType,
      getEffectiveSupportedVehicles(l).join(' | '),
      l.totalSpaces,
      l.availableSpaces,
      l.pricePerHour,
      l.pricePerDay,
      getEffectiveListingStatus(l),
      l.verificationStatus,
      l.availabilityStatus,
      l.suspendedByAdmin ? 'Yes' : 'No',
      l.createdAt,
    ]);
    return {
      filename: `sidepark-listings-${dateSuffix}.csv`,
      csvContent: buildCsvString(headers, rows),
      rowCount: rows.length,
    };
  }

  if (type === 'users') {
    const headers = [
      'User ID',
      'Display Name',
      'Masked Email',
      'Roles',
      'Account Status',
      'Owner Verification Status',
      'City',
      'Preferred Vehicle',
      'Created At',
    ];
    // Strictly omits phone numbers, tokens, passwords, and profile photo URLs
    const rows = users.map((u) => [
      u.uid,
      u.fullName,
      maskEmailForExport(u.email),
      (u.roles ?? ['driver']).join(' | '),
      u.accountStatus,
      u.ownerStatus ?? 'none',
      u.city ?? 'Nagpur',
      u.preferredVehicle ?? 'car',
      u.createdAt,
    ]);
    return {
      filename: `sidepark-users-${dateSuffix}.csv`,
      csvContent: buildCsvString(headers, rows),
      rowCount: rows.length,
    };
  }

  if (type === 'owners') {
    const headers = [
      'Owner ID',
      'Owner Name',
      'Owner Verification',
      'Account Status',
      'Total Listings',
      'Approved Listings',
      'Pending Listings',
      'Booking Requests',
      'Confirmed',
      'Completed',
      'Cancelled',
      'Rejected',
      'Confirmation Rate (%)',
      'Simulated Gross Value (INR - Demo Only)',
    ];
    const rows = ownerPerformance.map((o) => [
      o.ownerId,
      o.ownerName,
      o.ownerStatus,
      o.accountStatus,
      o.totalListings,
      o.approvedListings,
      o.pendingListings,
      o.bookingRequests,
      o.confirmedCount,
      o.completedCount,
      o.cancelledCount,
      o.rejectedCount,
      o.confirmationRatePercent ?? 'N/A',
      o.simulatedGrossEarnings,
    ]);
    return {
      filename: `sidepark-owner-performance-${dateSuffix}.csv`,
      csvContent: buildCsvString(headers, rows),
      rowCount: rows.length,
    };
  }

  // Simulated Payments export
  const bookingMap = new Map(bookings.map((b) => [b.id, b]));
  const filteredPayments = payments.filter((p) => {
    const linked = bookingMap.get(p.bookingId);
    if (linked && (demoIds.has(linked.listingId) || String(linked.listingId).startsWith('demo_'))) {
      return false;
    }
    const isoDate = linked ? getBookingIsoDate(linked) : String(p.createdAt).slice(0, 10);
    return isWithinDateRange(isoDate, dateRange);
  });

  const headers = [
    'Payment ID',
    'Booking ID',
    'Listing ID',
    'Linked Booking Status',
    'Amount (INR)',
    'Currency',
    'Simulated Method',
    'Payment Mode',
    'Status',
    'Demo Reference Code',
    'Created At',
  ];
  const rows = filteredPayments.map((p) => {
    const linked = bookingMap.get(p.bookingId);
    return [
      p.id,
      p.bookingId,
      p.listingId,
      linked?.status ?? 'unknown',
      p.amount,
      p.currency,
      p.method,
      'DEMO_SIMULATED (NOT REAL REVENUE)',
      p.status,
      p.referenceCode,
      p.createdAt,
    ];
  });
  return {
    filename: `sidepark-simulated-payments-${dateSuffix}.csv`,
    csvContent: buildCsvString(headers, rows),
    rowCount: rows.length,
  };
}

export function buildAnonymizedMetricsForGeminiSummary(bundle: AdminAnalyticsBundle) {
  // Strictly aggregated platform counts/rates — zero user names, emails, phones, UIDs, or private addresses
  return {
    generatedAt: bundle.generatedAt,
    dateRange: bundle.dateRange,
    usersAndRoles: {
      totalRegisteredUsers: bundle.overview.totalRegisteredUsers,
      activeDrivers: bundle.overview.activeDrivers,
      registeredParkingOwners: bundle.overview.registeredParkingOwners,
      dualRoleUsers: bundle.overview.dualRoleUsers,
      pendingOwnerApplications: bundle.overview.pendingOwnerApplications,
      suspendedUsers: bundle.overview.suspendedUsers,
    },
    listings: {
      liveListings: bundle.overview.liveParkingListings,
      demoShowcaseListings: bundle.overview.demoShowcaseListings,
      approvedListings: bundle.overview.approvedListings,
      pendingListingApprovals: bundle.overview.pendingListingApprovals,
      rejectedOrSuspendedListings: bundle.overview.rejectedOrSuspendedListings,
      pausedOrUnavailableListings: bundle.overview.pausedOrUnavailableListings,
    },
    bookings: {
      totalBookingRequests: bundle.overview.totalBookingRequests,
      pendingBookings: bundle.overview.pendingBookings,
      confirmedBookings: bundle.overview.confirmedBookings,
      completedBookings: bundle.overview.completedBookings,
      cancelledBookings: bundle.overview.cancelledBookings,
      rejectedBookings: bundle.overview.rejectedBookings,
      expiredBookings: bundle.overview.expiredBookings,
    },
    simulatedFinanceNotice: 'ALL PAYMENT FIGURES ARE DEMO/SIMULATED ONLY, NOT REAL REVENUE',
    simulatedRevenue: {
      totalSimulatedBookingValueInr: bundle.revenue.totalSimulatedBookingValue,
      simulatedPaidBookingValueInr: bundle.revenue.simulatedPaidBookingValue,
      pendingDemoPaymentValueInr: bundle.revenue.pendingDemoPaymentValue,
      commissionConfigured: bundle.revenue.commissionConfigured,
      commissionRatePercent: bundle.revenue.commissionRatePercent,
    },
    topLocalities: bundle.parking.popularLocalities.slice(0, 5).map((l) => ({
      locality: l.locality,
      bookingCount: l.bookingCount,
      listingCount: l.listingCount,
    })),
    activeRuleAlerts: bundle.insights.map((a) => ({
      severity: a.severity,
      title: a.title,
      metricValue: a.metricValue,
    })),
  };
}
