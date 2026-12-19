import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnonymizedMetricsForGeminiSummary,
  computeAdminAnalyticsBundle,
  escapeCsvCell,
  generateSanitizedAdminCsv,
} from './adminAnalytics';
import type {
  Booking,
  OwnerApplication,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  UserProfile,
} from '../types/parking';

const baseUsers: UserProfile[] = [
  {
    uid: 'u_driver_1',
    fullName: 'Aarav Deshmukh',
    email: 'aarav.driver@example.com',
    phone: '+919822000001',
    city: 'Nagpur',
    role: 'user',
    roles: ['driver'],
    isDriver: true,
    isOwner: false,
    ownerStatus: 'none',
    accountStatus: 'active',
    notificationsEnabled: true,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    uid: 'u_dual_owner_1',
    fullName: 'Priya Kulkarni',
    email: 'priya.owner@example.com',
    phone: '+919822000002',
    city: 'Nagpur',
    role: 'user',
    roles: ['driver', 'owner'],
    isDriver: true,
    isOwner: true,
    ownerStatus: 'verified',
    accountStatus: 'active',
    notificationsEnabled: true,
    createdAt: '2026-10-02T08:00:00.000Z',
    updatedAt: '2026-10-02T08:00:00.000Z',
  },
  {
    uid: 'u_suspended_1',
    fullName: 'Suspended User',
    email: 'susp@example.com',
    phone: '+919822000003',
    city: 'Nagpur',
    role: 'user',
    roles: ['driver'],
    isDriver: true,
    isOwner: false,
    ownerStatus: 'none',
    accountStatus: 'suspended',
    suspensionReason: 'Repeated no-shows',
    notificationsEnabled: false,
    createdAt: '2026-10-03T08:00:00.000Z',
    updatedAt: '2026-10-03T08:00:00.000Z',
  },
];

const baseListings: ParkingListing[] = [
  {
    id: 'demo_showcase_1',
    ownerId: 'demo_owner',
    ownerName: 'Demo Host',
    title: 'Demo Showcase Bay',
    description: 'Showcase only',
    category: 'public',
    propertyType: 'commercial',
    parkingType: 'covered',
    vehicleType: 'car',
    supportedVehicleTypes: ['car'],
    approxArea: 'Sitabuldi',
    city: 'Nagpur',
    latitude: 21.1458,
    longitude: 79.0882,
    pricePerHour: 40,
    pricePerDay: 240,
    availableDays: ['Mon', 'Tue'],
    timeSlots: '08:00 - 20:00',
    totalSpaces: 3,
    availableSpaces: 3,
    availabilityStatus: 'available',
    listingStatus: 'approved',
    verificationStatus: 'verified',
    ownerConfirmedRights: true,
    isBookable: true,
    imageUrl: 'https://example.com/demo.jpg',
    photos: ['https://example.com/demo.jpg'],
    isDemo: true,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'live_listing_1',
    ownerId: 'u_dual_owner_1',
    ownerName: 'Priya Kulkarni',
    title: 'Laxmi Nagar Covered Driveway',
    description: 'Safe shaded driveway near square',
    category: 'private',
    propertyType: 'residential',
    parkingType: 'covered',
    vehicleType: 'car',
    supportedVehicleTypes: ['car', 'suv'],
    approxArea: 'Laxmi Nagar',
    city: 'Nagpur',
    latitude: 21.127,
    longitude: 79.062,
    pricePerHour: 35,
    pricePerDay: 220,
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    timeSlots: '07:00 - 22:00',
    totalSpaces: 2,
    availableSpaces: 2,
    availabilityStatus: 'available',
    listingStatus: 'approved',
    verificationStatus: 'verified',
    ownerConfirmedRights: true,
    isBookable: true,
    imageUrl: 'https://example.com/live1.jpg',
    photos: ['https://example.com/live1.jpg'],
    isDemo: false,
    createdAt: '2026-10-04T08:00:00.000Z',
    updatedAt: '2026-10-04T08:00:00.000Z',
  },
  {
    id: 'live_listing_2',
    ownerId: 'u_dual_owner_1',
    ownerName: 'Priya Kulkarni',
    title: 'Dharampeth Open Yard',
    description: 'Open yard space',
    category: 'private',
    propertyType: 'commercial',
    parkingType: 'open',
    vehicleType: 'bike',
    supportedVehicleTypes: ['two_wheeler'],
    approxArea: 'Dharampeth',
    city: 'Nagpur',
    latitude: 21.14,
    longitude: 79.06,
    pricePerHour: 15,
    pricePerDay: 90,
    availableDays: ['Mon', 'Tue', 'Wed'],
    timeSlots: '09:00 - 21:00',
    totalSpaces: 4,
    availableSpaces: 4,
    availabilityStatus: 'available',
    listingStatus: 'pending_approval',
    verificationStatus: 'pending',
    ownerConfirmedRights: true,
    isBookable: false,
    imageUrl: 'https://example.com/live2.jpg',
    photos: ['https://example.com/live2.jpg'],
    isDemo: false,
    createdAt: '2026-10-05T08:00:00.000Z',
    updatedAt: '2026-10-05T08:00:00.000Z',
  },
];

const baseBookings: Booking[] = [
  {
    id: 'bk_demo_ignored',
    listingId: 'demo_showcase_1',
    listingTitle: 'Demo Showcase Bay',
    listingArea: 'Sitabuldi',
    driverId: 'u_driver_1',
    driverName: 'Aarav Deshmukh',
    ownerId: 'demo_owner',
    vehicleType: 'car',
    vehicleNumber: 'MH31AB1111',
    date: '2026-10-10',
    startTime: '10:00',
    endTime: '12:00',
    startMinutes: 600,
    endMinutes: 720,
    hours: 2,
    hourlyRate: 40,
    dailyRate: 240,
    totalPrice: 999,
    status: 'confirmed',
    paymentStatus: 'simulated_paid',
    createdAt: '2026-10-10T09:00:00.000Z',
    updatedAt: '2026-10-10T09:00:00.000Z',
  },
  {
    id: 'bk_live_confirmed',
    listingId: 'live_listing_1',
    listingTitle: 'Laxmi Nagar Covered Driveway',
    listingArea: 'Laxmi Nagar',
    driverId: 'u_driver_1',
    driverName: 'Aarav Deshmukh',
    ownerId: 'u_dual_owner_1',
    vehicleType: 'car',
    vehicleNumber: 'MH31ZZ9999',
    vehicleRegistration: 'MH31ZZ9999',
    date: '2026-10-10',
    startTime: '10:00',
    endTime: '12:00',
    startMinutes: 600,
    endMinutes: 720,
    hours: 2,
    hourlyRate: 35,
    dailyRate: 220,
    totalPrice: 70,
    status: 'confirmed',
    paymentStatus: 'simulated_paid',
    createdAt: '2026-10-10T09:00:00.000Z',
    updatedAt: '2026-10-10T09:05:00.000Z',
  },
  {
    id: 'bk_live_completed',
    listingId: 'live_listing_1',
    listingTitle: 'Laxmi Nagar Covered Driveway',
    listingArea: 'Laxmi Nagar',
    driverId: 'u_driver_1',
    driverName: 'Aarav Deshmukh',
    ownerId: 'u_dual_owner_1',
    vehicleType: 'car',
    vehicleNumber: 'MH31XY4321',
    date: '2026-10-11',
    startTime: '14:00',
    endTime: '16:00',
    startMinutes: 840,
    endMinutes: 960,
    hours: 2,
    hourlyRate: 35,
    dailyRate: 220,
    totalPrice: 70,
    status: 'completed',
    paymentStatus: 'simulated_paid',
    createdAt: '2026-10-11T09:00:00.000Z',
    updatedAt: '2026-10-11T16:05:00.000Z',
  },
  {
    id: 'bk_live_cancelled',
    listingId: 'live_listing_1',
    listingTitle: 'Laxmi Nagar Covered Driveway',
    listingArea: 'Laxmi Nagar',
    driverId: 'u_driver_1',
    driverName: 'Aarav Deshmukh',
    ownerId: 'u_dual_owner_1',
    vehicleType: 'car',
    date: '2026-10-12',
    startTime: '09:00',
    endTime: '11:00',
    startMinutes: 540,
    endMinutes: 660,
    hours: 2,
    hourlyRate: 35,
    dailyRate: 220,
    totalPrice: 70,
    status: 'cancelled',
    paymentStatus: 'unpaid',
    createdAt: '2026-10-12T08:00:00.000Z',
    updatedAt: '2026-10-12T08:30:00.000Z',
  },
  {
    id: 'bk_live_pending',
    listingId: 'live_listing_1',
    listingTitle: 'Laxmi Nagar Covered Driveway',
    listingArea: 'Laxmi Nagar',
    driverId: 'u_driver_1',
    driverName: 'Aarav Deshmukh',
    ownerId: 'u_dual_owner_1',
    vehicleType: 'suv',
    date: '2026-10-15',
    startTime: '10:00',
    endTime: '13:00',
    startMinutes: 600,
    endMinutes: 780,
    hours: 3,
    hourlyRate: 35,
    dailyRate: 220,
    totalPrice: 105,
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: '2026-10-15T07:00:00.000Z',
    updatedAt: '2026-10-15T07:00:00.000Z',
  },
];

const basePayments: PaymentRecord[] = [
  {
    id: 'pay_1',
    bookingId: 'bk_live_confirmed',
    listingId: 'live_listing_1',
    driverId: 'u_driver_1',
    ownerId: 'u_dual_owner_1',
    amount: 70,
    currency: 'INR',
    method: 'simulated_upi',
    mode: 'SIMULATED',
    status: 'simulated_success',
    referenceCode: 'SIM-1001',
    createdAt: '2026-10-10T09:05:00.000Z',
  },
  {
    id: 'pay_2',
    bookingId: 'bk_live_completed',
    listingId: 'live_listing_1',
    driverId: 'u_driver_1',
    ownerId: 'u_dual_owner_1',
    amount: 70,
    currency: 'INR',
    method: 'simulated_card',
    mode: 'SIMULATED',
    status: 'simulated_success',
    referenceCode: 'SIM-1002',
    createdAt: '2026-10-11T09:05:00.000Z',
  },
];

const baseOwnerApps: OwnerApplication[] = [
  {
    id: 'app_pending_1',
    userId: 'u_driver_1',
    applicantName: 'Aarav Deshmukh',
    applicantEmail: 'aarav.driver@example.com',
    contactPhone: '+919822000001',
    city: 'Nagpur',
    propertyType: 'residential',
    parkingCapacity: 2,
    propertyAddress: 'Plot 12, Pratap Nagar',
    ownershipConfirmed: true,
    status: 'pending',
    createdAt: '2026-10-12T08:00:00.000Z',
    updatedAt: '2026-10-12T08:00:00.000Z',
  },
];

const baseReports: ParkingReport[] = [
  {
    id: 'rep_1',
    listingId: 'live_listing_1',
    listingTitle: 'Laxmi Nagar Covered Driveway',
    userId: 'u_driver_1',
    userName: 'Aarav Deshmukh',
    reportType: 'occupied',
    approxArea: 'Laxmi Nagar',
    latitude: 21.127,
    longitude: 79.062,
    moderationStatus: 'pending',
    createdAt: '2026-10-12T10:00:00.000Z',
    updatedAt: '2026-10-12T10:00:00.000Z',
  },
];

describe('Phase 7 Admin Analytics Engine', () => {
  it('deduplicates users accurately across dual-role and suspended accounts without demo pollution', () => {
    const bundle = computeAdminAnalyticsBundle({
      users: [...baseUsers, baseUsers[0]],
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: baseOwnerApps,
      reports: baseReports,
      platformSettings: null,
      geminiConfigured: false,
    });

    assert.equal(bundle.overview.totalRegisteredUsers, 3);
    assert.equal(bundle.overview.activeDrivers, 2);
    assert.equal(bundle.overview.registeredParkingOwners, 1);
    assert.equal(bundle.overview.dualRoleUsers, 1);
    assert.equal(bundle.overview.suspendedUsers, 1);
    assert.equal(bundle.overview.pendingOwnerApplications, 1);

    assert.equal(bundle.overview.liveParkingListings, 2);
    assert.equal(bundle.overview.demoShowcaseListings, 1);
    assert.equal(bundle.overview.approvedListings, 1);
    assert.equal(bundle.overview.pendingListingApprovals, 1);

    assert.equal(bundle.overview.totalBookingRequests, 4);
    assert.equal(bundle.overview.confirmedBookings, 1);
    assert.equal(bundle.overview.completedBookings, 1);
    assert.equal(bundle.overview.cancelledBookings, 1);
    assert.equal(bundle.overview.pendingBookings, 1);
  });

  it('excludes cancelled/rejected/expired bookings from simulated revenue and returns Not Configured commission when unset', () => {
    const unsetBundle = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: baseOwnerApps,
      reports: baseReports,
      platformSettings: null,
    });

    assert.equal(unsetBundle.revenue.isDemoSimulatedOnly, true);
    assert.equal(unsetBundle.revenue.totalSimulatedBookingValue, 245);
    assert.equal(unsetBundle.revenue.simulatedPaidBookingValue, 140);
    assert.equal(unsetBundle.revenue.pendingDemoPaymentValue, 105);
    assert.equal(unsetBundle.revenue.excludedCancelledRejectedExpiredValue, 70);
    assert.equal(unsetBundle.revenue.commissionConfigured, false);
    assert.equal(unsetBundle.revenue.commissionRatePercent, null);
    assert.equal(unsetBundle.revenue.estimatedPlatformCommission, null);

    const configuredBundle = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: baseOwnerApps,
      reports: baseReports,
      platformSettings: {
        id: 'finance',
        commissionRatePercent: 10,
        updatedAt: '2026-10-15T10:00:00.000Z',
        updatedBy: 'admin_1',
      },
    });

    assert.equal(configuredBundle.revenue.commissionConfigured, true);
    assert.equal(configuredBundle.revenue.commissionRatePercent, 10);
    assert.equal(configuredBundle.revenue.estimatedPlatformCommission, 14);
    assert.equal(configuredBundle.revenue.estimatedOwnerEarnings, 126);
  });

  it('filters bookings by startDate and endDate across daily/weekly/monthly trends', () => {
    const filtered = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: [],
      reports: [],
      dateRange: { startDate: '2026-10-11', endDate: '2026-10-15' },
    });

    assert.equal(filtered.overview.totalBookingRequests, 3);
    assert.equal(filtered.overview.confirmedBookings, 0);
    assert.equal(filtered.overview.completedBookings, 1);
    assert.equal(filtered.trends.daily.length, 3);
    assert.equal(filtered.trends.monthly.length, 1);
  });

  it('computes owner performance with small-sample notice for owners with fewer than 3 requests vs >= 3', () => {
    const fourReqBundle = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: [],
      reports: [],
    });
    assert.equal(fourReqBundle.ownerPerformance.length, 1);
    assert.equal(fourReqBundle.ownerPerformance[0].bookingRequests, 4);
    assert.equal(fourReqBundle.ownerPerformance[0].smallSampleNotice, false);
    assert.equal(fourReqBundle.ownerPerformance[0].confirmationRatePercent, 50);

    const twoReqBundle = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: [baseBookings[1], baseBookings[2]],
      payments: basePayments,
      ownerApplications: [],
      reports: [],
    });
    assert.equal(twoReqBundle.ownerPerformance[0].bookingRequests, 2);
    assert.equal(twoReqBundle.ownerPerformance[0].smallSampleNotice, true);
    assert.match(twoReqBundle.ownerPerformance[0].scoreBasisNote, /small sample/i);
  });

  it('handles empty datasets gracefully and generates honest configuration/operation alerts', () => {
    const emptyBundle = computeAdminAnalyticsBundle({
      users: [],
      listings: [],
      bookings: [],
      payments: [],
      ownerApplications: [],
      reports: [],
      geminiConfigured: false,
    });
    assert.equal(emptyBundle.overview.totalRegisteredUsers, 0);
    assert.equal(emptyBundle.trends.daily.length, 0);
    assert.equal(emptyBundle.revenue.totalSimulatedBookingValue, 0);
    assert.ok(emptyBundle.insights.some((i) => i.id === 'commission-not-configured'));
    assert.ok(emptyBundle.insights.some((i) => i.id === 'gemini-key-notice'));
  });
});

describe('Phase 7 CSV Escaping, PII Sanitization, and AI Metrics Payload', () => {
  it('neutralizes spreadsheet formula injection characters cleanly', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
    assert.equal(escapeCsvCell('-1+1'), "'-1+1");
    assert.equal(escapeCsvCell('@evil'), "'@evil");
    assert.equal(escapeCsvCell('Nagpur, MH'), '"Nagpur, MH"');
  });

  it('omits vehicle registration numbers, private phone numbers, and unmasked emails from CSV exports', () => {
    const bookingsCsv = generateSanitizedAdminCsv({
      type: 'bookings',
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerPerformance: [],
    });
    assert.equal(bookingsCsv.rowCount, 4);
    assert.ok(!bookingsCsv.csvContent.includes('MH31ZZ9999'));
    assert.ok(!bookingsCsv.csvContent.includes('demo_showcase_1'));
    assert.ok(!bookingsCsv.csvContent.includes('+919822'));

    const usersCsv = generateSanitizedAdminCsv({
      type: 'users',
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerPerformance: [],
    });
    assert.equal(usersCsv.rowCount, 3);
    assert.ok(!usersCsv.csvContent.includes('+919822000001'));
    assert.ok(!usersCsv.csvContent.includes('aarav.driver@example.com'));
    assert.ok(usersCsv.csvContent.includes('aa***@example.com'));
  });

  it('builds strictly anonymized summary payloads for Gemini without PII', () => {
    const bundle = computeAdminAnalyticsBundle({
      users: baseUsers,
      listings: baseListings,
      bookings: baseBookings,
      payments: basePayments,
      ownerApplications: baseOwnerApps,
      reports: baseReports,
    });
    const payload = JSON.stringify(buildAnonymizedMetricsForGeminiSummary(bundle));
    assert.ok(!payload.includes('Aarav'));
    assert.ok(!payload.includes('aarav.driver@example.com'));
    assert.ok(!payload.includes('+919822'));
    assert.ok(!payload.includes('MH31'));
    assert.ok(payload.includes('DEMO/SIMULATED ONLY'));
  });
});
