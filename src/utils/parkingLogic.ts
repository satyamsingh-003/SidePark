import type {
  Booking,
  ExtractedSearchFilters,
  ListingStatus,
  NagpurLandmark,
  ParkingListing,
  RankedListingCandidate,
  RecommendationResult,
  RecommendationScoreBreakdown,
  SanitizedBookingSummary,
  SearchFilters,
  SupportedVehicleType,
  UserProfile,
  UserRoleName,
} from '../types/parking';

export const NAGPUR_CENTER = {
  name: 'Nagpur Central (Zero Mile)',
  latitude: 21.1498,
  longitude: 79.0806,
};

export const NAGPUR_LANDMARKS: NagpurLandmark[] = [
  {
    name: 'Sitabuldi',
    latitude: 21.1433,
    longitude: 79.0828,
    keywords: ['sitabuldi', 'variety square', 'buldi', 'main road', 'jhansi rani'],
  },
  {
    name: 'Laxmi Nagar',
    latitude: 21.1277,
    longitude: 79.0628,
    keywords: ['laxmi nagar', 'laxminagar', 'aath rasta', 'mate square'],
  },
  {
    name: 'Dharampeth',
    latitude: 21.1404,
    longitude: 79.0604,
    keywords: ['dharampeth', 'whc road', 'traffic park', 'gokulpeth'],
  },
  {
    name: 'Civil Lines',
    latitude: 21.1536,
    longitude: 79.0706,
    keywords: ['civil lines', 'high court', 'seminary hills', 'walkar road'],
  },
  {
    name: 'Sadar',
    latitude: 21.1618,
    longitude: 79.0772,
    keywords: ['sadar', 'residency road', 'liberty', 'mount road'],
  },
  {
    name: 'Ramdaspeth',
    latitude: 21.1342,
    longitude: 79.0725,
    keywords: ['ramdaspeth', 'central bazar', 'panchsheel', 'krazy castle'],
  },
  {
    name: 'Shankar Nagar',
    latitude: 21.1346,
    longitude: 79.0569,
    keywords: ['shankar nagar', 'ambazari', 'vnit'],
  },
  {
    name: 'MIHAN & Wardha Road',
    latitude: 21.0871,
    longitude: 79.0631,
    keywords: ['mihan', 'airport', 'wardha road', 'chinchbhavan', 'sez'],
  },
  {
    name: 'Manish Nagar',
    latitude: 21.0897,
    longitude: 79.0793,
    keywords: ['manish nagar', 'besa', 'somalwada', 'beltarodi'],
  },
  {
    name: 'Itwari & Mahal',
    latitude: 21.1494,
    longitude: 79.1072,
    keywords: ['itwari', 'mahal', 'gandhibagh', 'railway station'],
  },
];

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function resolveDestinationCoords(query: string): {
  name: string;
  latitude: number;
  longitude: number;
  matchedLandmark: boolean;
} {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return { ...NAGPUR_CENTER, matchedLandmark: false };
  }

  for (const lm of NAGPUR_LANDMARKS) {
    if (
      lm.name.toLowerCase().includes(normalized) ||
      lm.keywords.some((kw) => normalized.includes(kw) || kw.includes(normalized))
    ) {
      return {
        name: lm.name,
        latitude: lm.latitude,
        longitude: lm.longitude,
        matchedLandmark: true,
      };
    }
  }

  return { ...NAGPUR_CENTER, matchedLandmark: false };
}

export function deriveLegacyVehicleType(
  supported: SupportedVehicleType[]
): 'car' | 'bike' | 'both' {
  const hasTwoWheeler = supported.includes('two_wheeler');
  const hasFourWheeler = supported.includes('car') || supported.includes('suv');
  if (hasTwoWheeler && hasFourWheeler) return 'both';
  if (hasTwoWheeler) return 'bike';
  return 'car';
}

export function getEffectiveSupportedVehicles(
  listing: Pick<ParkingListing, 'vehicleType' | 'supportedVehicleTypes'>
): SupportedVehicleType[] {
  if (Array.isArray(listing.supportedVehicleTypes) && listing.supportedVehicleTypes.length > 0) {
    return listing.supportedVehicleTypes;
  }
  if (listing.vehicleType === 'bike') return ['two_wheeler'];
  if (listing.vehicleType === 'both') return ['two_wheeler', 'car'];
  return ['car'];
}

export function getEffectiveListingStatus(
  listing: Pick<ParkingListing, 'listingStatus' | 'verificationStatus' | 'availabilityStatus'>
): ListingStatus {
  if (listing.listingStatus) return listing.listingStatus;
  if (listing.verificationStatus === 'pending') return 'pending_approval';
  if (listing.verificationStatus === 'rejected') return 'rejected';
  if (listing.availabilityStatus !== 'available') return 'unavailable';
  return 'approved';
}

export function isListingVisibleInPublicSearch(listing: ParkingListing): boolean {
  if (listing.verificationStatus !== 'verified') return false;
  if (listing.suspendedByAdmin) return false;
  if (listing.listingStatus && listing.listingStatus !== 'approved') return false;
  if (!listing.isDemo && listing.availabilityStatus !== 'available') return false;
  return true;
}

export function matchesVehicleFilter(
  listing: Pick<ParkingListing, 'vehicleType' | 'supportedVehicleTypes'>,
  filterVehicle: SearchFilters['vehicleType']
): boolean {
  if (filterVehicle === 'all') return true;
  const supported = getEffectiveSupportedVehicles(listing);
  const normalized: SupportedVehicleType =
    filterVehicle === 'bike' ? 'two_wheeler' : filterVehicle;
  return supported.includes(normalized);
}

export function scoreParkingRecommendation(
  listing: ParkingListing,
  options: {
    distanceKm: number;
    maxBudgetPerHour?: number;
    maxBudgetPerDay?: number;
    preferredVehicle?: SearchFilters['vehicleType'];
    needsCovered?: boolean;
    requestedDate?: string;
    requestedStartTime?: string;
    requestedEndTime?: string;
    nowMs?: number;
  }
): RecommendationResult {
  const reasons: string[] = [];

  // 1. Distance from destination (up to 25 pts)
  let distanceScore = 0;
  if (options.distanceKm <= 1.2) {
    distanceScore = 25;
    reasons.push(`within ${options.distanceKm} km of destination`);
  } else if (options.distanceKm <= 3.0) {
    distanceScore = 18;
    reasons.push(`${options.distanceKm} km away`);
  } else if (options.distanceKm <= 6.0) {
    distanceScore = 9;
  }

  // 2. Availability & requested date/time compatibility (up to 25 pts)
  let availabilityScore = 0;
  let scheduleCompatible = true;
  if (options.requestedDate) {
    const dayCheck = isListingOpenOnDate(listing, options.requestedDate);
    if (!dayCheck.open) {
      scheduleCompatible = false;
    }
  }
  if (scheduleCompatible && options.requestedStartTime && options.requestedEndTime) {
    const sMin = parseTimeToMinutes(options.requestedStartTime);
    const eMin = parseTimeToMinutes(options.requestedEndTime);
    if (sMin >= 0 && eMin > sMin) {
      const opCheck = isTimeRangeWithinOperatingHours(sMin, eMin, listing.timeSlots);
      if (!opCheck.valid) {
        scheduleCompatible = false;
      }
    }
  }

  if (listing.availabilityStatus === 'available' && listing.availableSpaces > 0) {
    if (scheduleCompatible) {
      availabilityScore = 25;
      reasons.push(
        options.requestedDate || options.requestedStartTime
          ? `available & open during your requested schedule (${listing.timeSlots})`
          : `${listing.availableSpaces} bay(s) marked available`
      );
    } else {
      availabilityScore = 8;
    }
  } else if (listing.availabilityStatus === 'unknown' && scheduleCompatible) {
    availabilityScore = 10;
  }

  // 3. Hourly & daily price cap value (up to 20 pts)
  let priceScore = 0;
  const budgetHr = options.maxBudgetPerHour ?? 100;
  const budgetDay = options.maxBudgetPerDay;
  const hourlyOk = listing.pricePerHour <= budgetHr;
  const dailyOk = budgetDay === undefined || listing.pricePerDay <= budgetDay;
  if (hourlyOk && dailyOk) {
    if (listing.pricePerHour <= budgetHr * 0.65) {
      priceScore = 20;
      reasons.push(`budget-friendly ₹${listing.pricePerHour}/hr (₹${listing.pricePerDay}/day cap)`);
    } else {
      priceScore = 14;
      reasons.push(`fits budget at ₹${listing.pricePerHour}/hr`);
    }
  } else if (hourlyOk || dailyOk) {
    priceScore = 6;
  }

  // 4. Vehicle compatibility (up to 10 pts)
  let vehicleScore = 0;
  const vehicleOk =
    !options.preferredVehicle ||
    options.preferredVehicle === 'all' ||
    matchesVehicleFilter(listing, options.preferredVehicle);
  if (vehicleOk) {
    vehicleScore = 10;
    if (options.preferredVehicle && options.preferredVehicle !== 'all') {
      reasons.push(
        `supports ${
          options.preferredVehicle === 'two_wheeler' || options.preferredVehicle === 'bike'
            ? 'two-wheelers'
            : options.preferredVehicle.toUpperCase()
        }`
      );
    }
  }

  // 5. Covered vs open preference (up to 8 pts)
  let coveredScore = 0;
  if (options.needsCovered) {
    if (listing.parkingType === 'covered') {
      coveredScore = 8;
      reasons.push('covered parking');
    }
  } else {
    coveredScore = listing.parkingType === 'covered' ? 8 : 5;
  }

  // 6. Owner / listing verification status (up to 7 pts)
  let verificationScore = 0;
  if (listing.verificationStatus === 'verified' && !listing.suspendedByAdmin) {
    verificationScore = listing.isBookable ? 7 : 5;
    reasons.push(listing.isDemo ? 'verified demo showcase' : 'verified owner listing');
  }

  // 7. Listing freshness bonus (up to 5 pts)
  let freshnessScore = 0;
  const referenceTimestamp = listing.lastReportedAt || listing.updatedAt || listing.createdAt;
  const nowMs = options.nowMs ?? Date.now();
  if (referenceTimestamp) {
    const ageHours = (nowMs - new Date(referenceTimestamp).getTime()) / (1000 * 60 * 60);
    if (!Number.isNaN(ageHours)) {
      if (ageHours <= 24) freshnessScore = 5;
      else if (ageHours <= 168) freshnessScore = 3;
      else freshnessScore = 1;
    }
  }

  const breakdown: RecommendationScoreBreakdown = {
    distanceScore,
    availabilityScore,
    priceScore,
    vehicleScore,
    coveredScore,
    verificationScore,
    freshnessScore,
  };

  const totalScore = Math.min(
    100,
    distanceScore +
      availabilityScore +
      priceScore +
      vehicleScore +
      coveredScore +
      verificationScore +
      freshnessScore
  );

  const topReasons = reasons.slice(0, 3);
  const explanation =
    topReasons.length > 0
      ? `Recommended because it is ${topReasons.join(', ')} (Rule score: ${totalScore}/100).`
      : `Matches your Nagpur search criteria (Rule score: ${totalScore}/100).`;

  return {
    score: totalScore,
    reasons: topReasons,
    explanation,
    scoringMethod: 'transparent_rule_based',
    breakdown,
  };
}

export function filterAndSortListings(
  listings: ParkingListing[],
  filters: SearchFilters
): {
  results: ParkingListing[];
  destination: { name: string; latitude: number; longitude: number; matchedLandmark: boolean };
} {
  const destination = resolveDestinationCoords(filters.query);
  const normalizedQuery = filters.query.trim().toLowerCase();

  const enriched = listings.map((listing) => {
    const distanceKm = haversineDistanceKm(
      destination.latitude,
      destination.longitude,
      listing.latitude,
      listing.longitude
    );
    const recommendation = scoreParkingRecommendation(listing, {
      distanceKm,
      maxBudgetPerHour: filters.maxPricePerHour,
      preferredVehicle: filters.vehicleType,
      needsCovered: filters.coveredOnly,
    });
    return {
      ...listing,
      distanceKm,
      recommendation,
    };
  });

  const filtered = enriched.filter((item) => {
    if (!isListingVisibleInPublicSearch(item)) {
      return false;
    }
    if (filters.categories.length > 0 && !filters.categories.includes(item.category)) {
      return false;
    }
    if (filters.availability !== 'all' && item.availabilityStatus !== filters.availability) {
      return false;
    }
    if (filters.maxPricePerHour < 100 && item.pricePerHour > filters.maxPricePerHour) {
      return false;
    }
    if (
      filters.maxPricePerDay !== undefined &&
      filters.maxPricePerDay < 1000 &&
      item.pricePerDay > filters.maxPricePerDay
    ) {
      return false;
    }
    if (
      filters.maxDistanceKm !== null &&
      (item.distanceKm ?? 999) > filters.maxDistanceKm
    ) {
      return false;
    }
    if (!matchesVehicleFilter(item, filters.vehicleType)) {
      return false;
    }
    if (filters.coveredOnly && item.parkingType !== 'covered') {
      return false;
    }
    if (normalizedQuery && !destination.matchedLandmark) {
      const hay = `${item.title} ${item.approxArea} ${item.description}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    const scoreDiff = (b.recommendation?.score ?? 0) - (a.recommendation?.score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  return { results: filtered, destination };
}

export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return -1;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours === 24 && minutes === 0) return 1440;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return -1;
  return hours * 60 + minutes;
}

export function minutesToTimeStr(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function maskPhoneNumber(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return undefined;
  const last4 = digits.slice(-4);
  return phone.trim().startsWith('+') ? `+91 ••••••${last4}` : `••••••${last4}`;
}

const WEEKDAY_SHORTS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getWeekdayShort(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return WEEKDAY_SHORTS[dt.getUTCDay()];
}

function parseFlexibleTimeToken(token: string): number {
  const normalized = token.trim().toUpperCase();
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/.exec(normalized);
  if (!match) return -1;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? '0');
  const meridiem = match[3];
  if (minutes < 0 || minutes > 59) return -1;
  if (meridiem) {
    if (hours < 1 || hours > 12) return -1;
    if (meridiem === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
    return hours * 60 + minutes;
  }
  if (hours === 24 && minutes === 0) return 1440;
  if (hours < 0 || hours > 23) return -1;
  return hours * 60 + minutes;
}

export function parseTimeRangeFromTimeSlots(timeSlots?: string): {
  startMinutes: number;
  endMinutes: number;
  is24Hours: boolean;
} {
  const raw = (timeSlots ?? '').trim();
  const lower = raw.toLowerCase();
  if (!raw || lower.includes('24 hour') || lower.includes('24x7') || lower.includes('24/7')) {
    return { startMinutes: 0, endMinutes: 1440, is24Hours: true };
  }
  const parts = raw.split(/\s*[–—-]\s*/);
  if (parts.length >= 2) {
    const startMinutes = parseFlexibleTimeToken(parts[0]);
    const endMinutes = parseFlexibleTimeToken(parts[1]);
    if (startMinutes >= 0 && endMinutes > startMinutes && endMinutes <= 1440) {
      return {
        startMinutes,
        endMinutes,
        is24Hours: startMinutes === 0 && endMinutes === 1440,
      };
    }
  }
  return { startMinutes: 360, endMinutes: 1320, is24Hours: false };
}

export function isListingOpenOnDate(
  listing: Pick<ParkingListing, 'availableDays'>,
  dateStr: string
): { open: boolean; weekday: string | null; reason?: string } {
  const weekday = getWeekdayShort(dateStr);
  if (!weekday) {
    return { open: false, weekday: null, reason: 'Please choose a valid calendar date.' };
  }
  const days = Array.isArray(listing.availableDays) && listing.availableDays.length > 0
    ? listing.availableDays.map((d) => d.trim().slice(0, 3).toLowerCase())
    : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const open = days.includes(weekday.toLowerCase());
  return open
    ? { open: true, weekday }
    : {
        open: false,
        weekday,
        reason: `This space is closed on ${weekday}. Available days: ${listing.availableDays.join(', ')}.`,
      };
}

export function isTimeRangeWithinOperatingHours(
  startMinutes: number,
  endMinutes: number,
  timeSlots?: string
): { valid: boolean; startMinutes: number; endMinutes: number; reason?: string } {
  const op = parseTimeRangeFromTimeSlots(timeSlots);
  if (startMinutes < op.startMinutes || endMinutes > op.endMinutes) {
    return {
      valid: false,
      startMinutes: op.startMinutes,
      endMinutes: op.endMinutes,
      reason: `Selected time must fall within operating hours (${timeSlots || '24 Hours'}).`,
    };
  }
  return { valid: true, startMinutes: op.startMinutes, endMinutes: op.endMinutes };
}

export function isBookingVehicleCompatible(
  listing: Pick<ParkingListing, 'vehicleType' | 'supportedVehicleTypes'>,
  vehicleType: 'car' | 'bike' | 'suv'
): boolean {
  const supported = getEffectiveSupportedVehicles(listing);
  const mapped: SupportedVehicleType = vehicleType === 'bike' ? 'two_wheeler' : vehicleType;
  return supported.includes(mapped);
}

export function getSlotBuckets(startMinutes: number, endMinutes: number): number[] {
  if (endMinutes <= startMinutes) return [];
  const startBucket = Math.floor(startMinutes / 30);
  const endBucket = Math.ceil(endMinutes / 30);
  const buckets: number[] = [];
  for (let idx = Math.max(0, startBucket); idx < Math.min(48, endBucket); idx += 1) {
    buckets.push(idx);
  }
  return buckets;
}

export function pickAvailableBayIndex(params: {
  totalSpaces: number;
  slots: number[];
  occupiedLocks: Array<{ slotIndex: number; bayIndex: number }>;
}): number | null {
  const capacity = Math.max(1, Math.round(params.totalSpaces));
  const occupiedKeys = new Set(
    params.occupiedLocks.map((l) => `${l.slotIndex}:${l.bayIndex}`)
  );
  for (let bay = 0; bay < capacity; bay += 1) {
    const bayFree = params.slots.every((s) => !occupiedKeys.has(`${s}:${bay}`));
    if (bayFree) return bay;
  }
  return null;
}

export interface AvailableTimeSlotOption {
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  remainingSpaces: number;
  totalSpaces: number;
  available: boolean;
  isPast: boolean;
  reason?: string;
}

export function computeAvailableTimeSlotsForDate(params: {
  listing: Pick<ParkingListing, 'id' | 'totalSpaces' | 'availableDays' | 'timeSlots'>;
  date: string;
  slotLocks?: Array<{ date: string; slotIndex: number; bayIndex: number; status?: string }>;
  existingBookings?: Booking[];
  nowMs?: number;
}): AvailableTimeSlotOption[] {
  const { listing, date, slotLocks = [], existingBookings = [] } = params;
  const now = new Date(params.nowMs ?? Date.now());
  const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const currentMinutesNow = now.getHours() * 60 + now.getMinutes();
  const dayCheck = isListingOpenOnDate(listing, date);
  const op = parseTimeRangeFromTimeSlots(listing.timeSlots);
  const capacity = Math.max(1, Math.round(listing.totalSpaces));
  const activeStatuses = new Set(['pending', 'accepted', 'payment_pending', 'confirmed']);

  const firstHourStart = Math.ceil(op.startMinutes / 60) * 60;
  const slots: AvailableTimeSlotOption[] = [];

  for (let startMin = firstHourStart; startMin + 60 <= op.endMinutes; startMin += 60) {
    const endMin = startMin + 60;
    const buckets = getSlotBuckets(startMin, endMin);
    const isPastDate = date < todayLocal;
    const isPastSlot = isPastDate || (date === todayLocal && endMin <= currentMinutesNow + 15);

    // Count occupied bays from slotLocks when present, plus existingBookings fallback
    const lockedBaysPerSlot = buckets.map((bIdx) => {
      const bays = new Set(
        slotLocks
          .filter((l) => l.date === date && l.slotIndex === bIdx)
          .map((l) => l.bayIndex)
      );
      return bays.size;
    });
    const maxLockedCount = lockedBaysPerSlot.length > 0 ? Math.max(...lockedBaysPerSlot) : 0;

    const overlappingBookingCount = existingBookings.filter(
      (b) =>
        b.listingId === listing.id &&
        b.date === date &&
        activeStatuses.has(b.status) &&
        startMin < b.endMinutes &&
        endMin > b.startMinutes
    ).length;

    const used = Math.max(maxLockedCount, overlappingBookingCount);
    const remainingSpaces = Math.max(0, capacity - used);
    const available = dayCheck.open && !isPastSlot && remainingSpaces > 0;

    let reason: string | undefined;
    if (!dayCheck.open) reason = dayCheck.reason;
    else if (isPastSlot) reason = 'Time already passed';
    else if (remainingSpaces === 0) reason = 'Booked';

    slots.push({
      startTime: minutesToTimeStr(startMin),
      endTime: minutesToTimeStr(endMin),
      startMinutes: startMin,
      endMinutes: endMin,
      remainingSpaces,
      totalSpaces: capacity,
      available,
      isPast: isPastSlot,
      reason,
    });
  }

  return slots;
}

export function calculateBookingPriceBreakdown(
  startTime: string,
  endTime: string,
  pricePerHour: number,
  pricePerDay: number
): {
  valid: boolean;
  hours: number;
  hourlySubtotal: number;
  dailyCapApplied: boolean;
  savings: number;
  totalPrice: number;
  error?: string;
} {
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);
  if (startMinutes < 0 || endMinutes < 0) {
    return {
      valid: false,
      hours: 0,
      hourlySubtotal: 0,
      dailyCapApplied: false,
      savings: 0,
      totalPrice: 0,
      error: 'Please select valid start and end times.',
    };
  }
  if (endMinutes <= startMinutes) {
    return {
      valid: false,
      hours: 0,
      hourlySubtotal: 0,
      dailyCapApplied: false,
      savings: 0,
      totalPrice: 0,
      error: 'End time must be after start time.',
    };
  }
  const diffMinutes = endMinutes - startMinutes;
  if (diffMinutes < 30) {
    return {
      valid: false,
      hours: 0,
      hourlySubtotal: 0,
      dailyCapApplied: false,
      savings: 0,
      totalPrice: 0,
      error: 'Minimum booking duration is 30 minutes.',
    };
  }
  const hours = Math.round((diffMinutes / 60) * 10) / 10;
  const hourlySubtotal = Math.round(hours * pricePerHour);
  const dailyCapApplied = pricePerDay > 0 && hours >= 8 && hourlySubtotal > pricePerDay;
  const totalPrice = dailyCapApplied ? Math.round(pricePerDay) : hourlySubtotal;
  const savings = Math.max(0, hourlySubtotal - totalPrice);
  return {
    valid: true,
    hours,
    hourlySubtotal,
    dailyCapApplied,
    savings,
    totalPrice,
  };
}

export function calculateBookingHoursAndPrice(
  startTime: string,
  endTime: string,
  pricePerHour: number,
  pricePerDay: number
): { valid: boolean; hours: number; totalPrice: number; error?: string } {
  const res = calculateBookingPriceBreakdown(startTime, endTime, pricePerHour, pricePerDay);
  return {
    valid: res.valid,
    hours: res.hours,
    totalPrice: res.totalPrice,
    error: res.error,
  };
}

export function isBookingExpired(
  booking: Pick<Booking, 'status' | 'date' | 'endMinutes' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (booking.status !== 'pending' && booking.status !== 'payment_pending') {
    return false;
  }
  if (booking.expiresAt) {
    const exp = Date.parse(booking.expiresAt);
    if (!Number.isNaN(exp) && nowMs > exp) {
      return true;
    }
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(booking.date);
  if (!match) return false;
  const endHour = Math.floor(booking.endMinutes / 60);
  const endMin = booking.endMinutes % 60;
  const slotEndLocal = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    endHour,
    endMin,
    0,
    0
  ).getTime();
  return nowMs > slotEndLocal;
}

export function canDriverCancelBooking(booking: Pick<Booking, 'status'>): {
  allowed: boolean;
  reason?: string;
} {
  if (booking.status === 'completed') {
    return { allowed: false, reason: 'Completed bookings cannot be cancelled.' };
  }
  if (booking.status === 'rejected' || booking.status === 'cancelled' || booking.status === 'expired') {
    return { allowed: false, reason: `Booking is already ${booking.status}.` };
  }
  return { allowed: true };
}

export function checkBookingTimeConflict(
  existingBookings: Booking[],
  candidate: {
    listingId: string;
    date: string;
    startMinutes: number;
    endMinutes: number;
    totalSpaces: number;
    excludeBookingId?: string;
  }
): { hasConflict: boolean; overlappingCount: number; message?: string } {
  const activeStatuses = new Set(['pending', 'accepted', 'payment_pending', 'confirmed']);
  const overlapping = existingBookings.filter((b) => {
    if (candidate.excludeBookingId && b.id === candidate.excludeBookingId) return false;
    if (b.listingId !== candidate.listingId) return false;
    if (b.date !== candidate.date) return false;
    if (!activeStatuses.has(b.status)) return false;
    return candidate.startMinutes < b.endMinutes && candidate.endMinutes > b.startMinutes;
  });

  const capacity = Math.max(1, candidate.totalSpaces);
  if (overlapping.length >= capacity) {
    return {
      hasConflict: true,
      overlappingCount: overlapping.length,
      message: `All ${capacity} space(s) are already reserved or pending approval during this time slot on ${candidate.date}.`,
    };
  }
  return { hasConflict: false, overlappingCount: overlapping.length };
}

export function validateListingFormInput(input: {
  title: string;
  description: string;
  approxArea: string;
  exactAddress: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  supportedVehicleTypes?: SupportedVehicleType[];
  availableDays?: string[];
  timeSlots?: string;
  accessInstructions?: string;
  pricePerHour: number;
  pricePerDay: number;
  totalSpaces: number;
  ownerConfirmedRights: boolean;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (input.title.trim().length < 3 || input.title.trim().length > 120) {
    errors.push('Parking title must be between 3 and 120 characters.');
  }
  if (input.description.trim().length < 10 || input.description.trim().length > 800) {
    errors.push('Description must be between 10 and 800 characters.');
  }
  if (input.approxArea.trim().length < 2) {
    errors.push('Approximate Nagpur neighborhood is required.');
  }
  if (input.city !== undefined && (input.city.trim().length < 2 || input.city.trim().length > 64)) {
    errors.push('City must be between 2 and 64 characters.');
  }
  if (input.exactAddress.trim().length < 5) {
    errors.push('Exact access address is required (kept confidential until booking confirmation).');
  }
  if (
    input.latitude !== undefined &&
    (!Number.isFinite(input.latitude) || input.latitude < 20.0 || input.latitude > 22.5)
  ) {
    errors.push('Map latitude must fall within the Nagpur service region (20.0 to 22.5).');
  }
  if (
    input.longitude !== undefined &&
    (!Number.isFinite(input.longitude) || input.longitude < 78.0 || input.longitude > 80.5)
  ) {
    errors.push('Map longitude must fall within the Nagpur service region (78.0 to 80.5).');
  }
  if (
    input.supportedVehicleTypes !== undefined &&
    input.supportedVehicleTypes.length === 0
  ) {
    errors.push('Select at least one supported vehicle type (Two-wheeler, Car, or SUV).');
  }
  if (input.availableDays !== undefined && input.availableDays.length === 0) {
    errors.push('Select at least one available day of the week.');
  }
  if (input.timeSlots !== undefined && input.timeSlots.trim().length < 3) {
    errors.push('Available time slots are required (e.g. 9 AM – 6 PM).');
  }
  if (
    input.accessInstructions !== undefined &&
    input.accessInstructions.trim().length > 400
  ) {
    errors.push('Entry and exit instructions must be 400 characters or fewer.');
  }
  if (!Number.isFinite(input.pricePerHour) || input.pricePerHour < 5 || input.pricePerHour > 10000) {
    errors.push('Hourly price must be between ₹5 and ₹10,000.');
  }
  if (!Number.isFinite(input.pricePerDay) || input.pricePerDay < input.pricePerHour || input.pricePerDay > 50000) {
    errors.push('Daily price must be at least the hourly rate and up to ₹50,000.');
  }
  if (!Number.isInteger(input.totalSpaces) || input.totalSpaces < 1 || input.totalSpaces > 500) {
    errors.push('Number of spaces must be a whole number between 1 and 500.');
  }
  if (!input.ownerConfirmedRights) {
    errors.push('You must confirm legal rights or authorization to offer this parking space.');
  }
  return { valid: errors.length === 0, errors };
}

export function canOwnerTransitionListingStatus(
  listing: Pick<ParkingListing, 'listingStatus' | 'verificationStatus' | 'availabilityStatus' | 'suspendedByAdmin'>,
  nextStatus: ListingStatus
): { allowed: boolean; reason?: string } {
  const current = getEffectiveListingStatus(listing);
  if (nextStatus === current) return { allowed: true };

  if (listing.suspendedByAdmin) {
    if (nextStatus === 'pending_approval' || nextStatus === 'draft') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'This listing was suspended by an Admin. Edit and resubmit it for approval.',
    };
  }

  if (listing.verificationStatus === 'pending' || current === 'draft' || current === 'pending_approval') {
    if (nextStatus === 'draft' || nextStatus === 'pending_approval') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Listings awaiting approval cannot become publicly Approved without Admin review.',
    };
  }

  if (listing.verificationStatus === 'rejected' || current === 'rejected') {
    if (nextStatus === 'draft' || nextStatus === 'pending_approval') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Rejected listings must be edited and resubmitted for Admin approval.',
    };
  }

  // Verified / approved listing: owner may pause, mark unavailable, or resume
  if (nextStatus === 'approved' || nextStatus === 'paused' || nextStatus === 'unavailable') {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: 'Invalid listing status transition for owner.',
  };
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhoneNumber(phone: string): boolean {
  const trimmed = phone.trim();
  if (!trimmed) return false;
  if (!/^[+]?[\d\s()-]{10,18}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function validateLoginFormInput(input: {
  email: string;
  password: string;
}): { valid: boolean; error?: string } {
  if (!input.email.trim()) {
    return { valid: false, error: 'Please enter your email address.' };
  }
  if (!isValidEmailFormat(input.email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!input.password) {
    return { valid: false, error: 'Please enter your password.' };
  }
  return { valid: true };
}

export function validateForgotPasswordEmail(email: string): { valid: boolean; error?: string } {
  if (!email.trim()) {
    return {
      valid: false,
      error: 'Enter your email address above first so we can send a password reset link.',
    };
  }
  if (!isValidEmailFormat(email)) {
    return { valid: false, error: 'Please enter a valid email address for password reset.' };
  }
  return { valid: true };
}

export function validateSignupFormInput(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
}): { valid: boolean; error?: string } {
  if (input.fullName.trim().length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!isValidEmailFormat(input.email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!input.phone.trim()) {
    return { valid: false, error: 'Please enter your mobile number.' };
  }
  if (!isValidPhoneNumber(input.phone)) {
    return {
      valid: false,
      error: 'Please enter a valid 10-digit mobile number (e.g. +91 9876543210).',
    };
  }
  if (input.password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  if (!input.acceptedTerms) {
    return { valid: false, error: 'Please accept the Terms and Conditions to create an account.' };
  }
  return { valid: true };
}

export function deriveUserRoles(params: {
  isDriver?: boolean;
  isOwner?: boolean;
  role?: 'user' | 'admin';
}): UserRoleName[] {
  const roles: UserRoleName[] = [];
  if (params.isDriver !== false) {
    roles.push('driver');
  }
  if (params.isOwner) {
    roles.push('owner');
  }
  if (params.role === 'admin') {
    roles.push('admin');
  }
  return roles.length > 0 ? roles : ['driver'];
}

export function canAccessRoleView(
  user: Pick<UserProfile, 'isDriver' | 'isOwner' | 'role' | 'roles' | 'ownerStatus'> | null,
  view: 'driver' | 'owner' | 'admin'
): boolean {
  if (!user) return false;
  if (view === 'driver') {
    return user.isDriver || user.roles.includes('driver');
  }
  if (view === 'owner') {
    if (user.role === 'admin' || user.roles.includes('admin')) {
      return true;
    }
    const verifiedStatus = user.ownerStatus === undefined || user.ownerStatus === 'verified';
    return (user.isOwner || user.roles.includes('owner')) && verifiedStatus;
  }
  return user.role === 'admin' || user.roles.includes('admin');
}

export function canPublishBookableListing(
  user: Pick<UserProfile, 'isOwner' | 'role' | 'roles' | 'ownerStatus'> | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin' && user.roles.includes('admin')) {
    return true;
  }
  return (
    user.isOwner === true &&
    (user.ownerStatus === undefined || user.ownerStatus === 'verified')
  );
}

export function validateProfilePhotoUrl(url: string): { valid: boolean; error?: string } {
  const trimmed = url.trim();
  if (!trimmed) return { valid: true };
  if (trimmed.length > 500) {
    return { valid: false, error: 'Profile photo URL must be 500 characters or fewer.' };
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('https://')) {
    return { valid: true };
  }
  return {
    valid: false,
    error: 'Profile photo URL must start with https:// or use a preset avatar.',
  };
}

export function validateOwnerApplicationInput(input: {
  propertyType: string;
  parkingCapacity: number;
  propertyAddress: string;
  contactPhone: string;
  city: string;
  ownershipConfirmed: boolean;
}): { valid: boolean; error?: string } {
  if (input.propertyType !== 'residential' && input.propertyType !== 'commercial') {
    return { valid: false, error: 'Please select Residential or Commercial property type.' };
  }
  if (!Number.isInteger(input.parkingCapacity) || input.parkingCapacity < 1 || input.parkingCapacity > 500) {
    return { valid: false, error: 'Parking space capacity must be a whole number between 1 and 500.' };
  }
  if (input.propertyAddress.trim().length < 5 || input.propertyAddress.trim().length > 300) {
    return { valid: false, error: 'Property address must be between 5 and 300 characters.' };
  }
  if (!isValidPhoneNumber(input.contactPhone)) {
    return { valid: false, error: 'Please enter a valid 10-digit contact mobile number.' };
  }
  if (input.city.trim().length < 2 || input.city.trim().length > 64) {
    return { valid: false, error: 'City must be between 2 and 64 characters.' };
  }
  if (!input.ownershipConfirmed) {
    return {
      valid: false,
      error: 'You must confirm property ownership or legal authorization to apply.',
    };
  }
  return { valid: true };
}

export function formatFirebaseAuthError(
  err: unknown,
  context: 'email' | 'phone' | 'google' = 'email'
): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/operation-not-allowed') {
    if (context === 'phone') {
      return 'Firebase Phone OTP authentication is not enabled yet. Enable "Phone" under Firebase Console → Authentication → Sign-in method (and add test phone numbers or billing) to use Phone OTP.';
    }
    return 'Email/Password sign-in is not enabled in Firebase Console yet. Enable "Email/Password" under Firebase Console → Authentication → Sign-in method, or use "Continue with Google".';
  }
  if (code === 'auth/billing-not-enabled') {
    return 'Firebase Phone SMS requires Blaze billing or configured test phone numbers in Firebase Console → Authentication → Sign-in method → Phone.';
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Firebase Auth in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email address or password. Please check your credentials and try again.';
  }
  if (code === 'auth/invalid-email' || code === 'auth/missing-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please use at least 6 characters.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email address already exists. Please log in instead.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Contact SidePark AI support for assistance.';
  }
  if (code === 'auth/invalid-verification-code') {
    return 'The 6-digit OTP code is invalid or expired. Please check and try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting Firebase Authentication. Please check your connection and retry.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

function formatDateLocalYmd(ms: number): string {
  const ist = new Date(ms + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function isBookingAssistanceQuery(query: string): boolean {
  const lower = query.toLowerCase();
  return (
    /\b(my booking|booking status|my reservation|payment status|confirmed booking|pending booking|rejected booking|cancelled booking)\b/.test(
      lower
    ) ||
    /\b(meri booking|mera booking|booking ka status|payment hua|confirm hua)\b/.test(lower)
  );
}

export function sanitizeBookingForAI(booking: Booking): SanitizedBookingSummary {
  return {
    shortId: booking.id.slice(-8),
    listingId: booking.listingId,
    listingTitle: booking.listingTitle,
    listingArea: booking.listingArea || 'Nagpur',
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    vehicleType: booking.vehicleType,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    totalPrice: booking.totalPrice,
    dailyCapApplied: Boolean(booking.dailyCapApplied),
    bayNumber: booking.bayIndex !== undefined ? booking.bayIndex + 1 : undefined,
    rejectionReason: booking.rejectionReason,
    cancellationReason: booking.cancellationReason,
  };
}

export function parseNaturalLanguageParkingQuery(
  query: string,
  nowMs = Date.now()
): ExtractedSearchFilters {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const extracted: ExtractedSearchFilters = {};

  // 1. Destination / landmark detection
  for (const lm of NAGPUR_LANDMARKS) {
    if (
      lower.includes(lm.name.toLowerCase()) ||
      lm.keywords.some((kw) => lower.includes(kw))
    ) {
      extracted.destination = lm.name;
      break;
    }
  }

  // 2. Vehicle type (English + Hindi/Hinglish)
  if (/\bsuv\b|\bbadi gaadi\b|\bxuv\b|\bfortuner\b|\binnova\b/.test(lower)) {
    extracted.vehicleType = 'suv';
  } else if (
    /\b(two[- ]?wheeler|bike|scooter|scooty|motorcycle|activa|moped)\b/.test(lower)
  ) {
    extracted.vehicleType = 'two_wheeler';
  } else if (/\b(car|sedan|hatchback|gaadi|gadi|four[- ]?wheeler)\b/.test(lower)) {
    extracted.vehicleType = 'car';
  }

  // 3. Covered preference (English + Hindi/Hinglish)
  if (
    /\b(covered|shaded|shade|roof|basement|indoor|chhaya|chaya|chhat|dhaka)\b/.test(lower)
  ) {
    extracted.coveredOnly = true;
  }

  // 4. Budget extraction (hourly and daily)
  const hrMatch =
    /(?:under|below|less than|within|upto|up to|max|<=?)\s*(?:₹|rs\.?|inr)?\s*(\d{1,4})\s*(?:\/?\s*(?:hr|hour|hrs|per hour|ghanta|ghante))?/i.exec(
      lower
    ) ||
    /(?:₹|rs\.?|inr)?\s*(\d{1,4})\s*(?:rupees|rs|₹)?\s*(?:se kam|ke andar|tak|below|under)/i.exec(
      lower
    );

  if (hrMatch) {
    const val = Number(hrMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 2000) {
      if (/\b(day|daily|din)\b/.test(lower) && val >= 80) {
        extracted.maxPricePerDay = val;
      } else {
        extracted.maxPricePerHour = val;
      }
    }
  } else if (/\b(affordable|cheap|budget|low cost|inexpensive|sasta|sasti|saste|kam daam)\b/.test(lower)) {
    extracted.maxPricePerHour = 40;
  }

  // 5. Category preference
  if (/\b(sidepark share|private|driveway|home|residential)\b/.test(lower)) {
    extracted.categoryPreference = 'private';
  } else if (/\b(public|municipal|civic)\b/.test(lower)) {
    extracted.categoryPreference = 'public';
  } else if (/\b(premium|executive|ev|charging)\b/.test(lower)) {
    extracted.categoryPreference = 'premium';
  }

  // 6. Date extraction (YYYY-MM-DD, today/aaj, tomorrow/kal)
  const isoDateMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(lower);
  if (isoDateMatch) {
    extracted.date = isoDateMatch[1];
  } else if (/\b(today|aaj)\b/.test(lower)) {
    extracted.date = formatDateLocalYmd(nowMs);
  } else if (/\b(tomorrow|kal)\b/.test(lower)) {
    extracted.date = formatDateLocalYmd(nowMs + 24 * 60 * 60 * 1000);
  }

  // 7. Time window extraction
  const rangeMatch =
    /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–|se|till)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(
      lower
    );
  if (rangeMatch) {
    const startRaw = `${rangeMatch[1]}${rangeMatch[2] ? `:${rangeMatch[2]}` : ''} ${
      rangeMatch[3] || rangeMatch[6] || ''
    }`.trim();
    const endRaw = `${rangeMatch[4]}${rangeMatch[5] ? `:${rangeMatch[5]}` : ''} ${
      rangeMatch[6] || ''
    }`.trim();
    const sMin = parseFlexibleTimeToken(startRaw);
    const eMin = parseFlexibleTimeToken(endRaw);
    if (sMin >= 0 && eMin > sMin && eMin <= 1440) {
      extracted.startTime = minutesToTimeStr(sMin);
      extracted.endTime = minutesToTimeStr(eMin);
    }
  } else if (/\b(morning|subah|savere)\b/.test(lower)) {
    extracted.startTime = '09:00';
    extracted.endTime = '12:00';
  } else if (/\b(afternoon|dopahar|noon)\b/.test(lower)) {
    extracted.startTime = '12:00';
    extracted.endTime = '16:00';
  } else if (/\b(evening|shaam|sham)\b/.test(lower)) {
    extracted.startTime = '17:00';
    extracted.endTime = '21:00';
  } else if (/\b(night|raat|overnight)\b/.test(lower)) {
    extracted.startTime = '20:00';
    extracted.endTime = '23:00';
  }

  return extracted;
}

export function rankListingsForQuery(
  listings: ParkingListing[],
  params: {
    destinationQuery?: string;
    extracted: ExtractedSearchFilters;
    maxResults?: number;
    nowMs?: number;
  }
): {
  destination: { name: string; latitude: number; longitude: number; matchedLandmark: boolean };
  exactMatches: RankedListingCandidate[];
  alternatives: RankedListingCandidate[];
  hasNoExactMatches: boolean;
} {
  const destInput = params.extracted.destination || params.destinationQuery || '';
  const dest = resolveDestinationCoords(destInput);
  const { extracted, nowMs = Date.now(), maxResults = 6 } = params;

  const visiblePool = listings.filter((l) => isListingVisibleInPublicSearch(l));

  const scoredAll: RankedListingCandidate[] = visiblePool.map((l) => {
    const distanceKm = haversineDistanceKm(dest.latitude, dest.longitude, l.latitude, l.longitude);
    const supported = getEffectiveSupportedVehicles(l);
    const vehicleCompatible =
      !extracted.vehicleType ||
      extracted.vehicleType === 'all' ||
      matchesVehicleFilter(l, extracted.vehicleType);

    let scheduleCompatible = true;
    if (extracted.date && !isListingOpenOnDate(l, extracted.date).open) {
      scheduleCompatible = false;
    }
    if (scheduleCompatible && extracted.startTime && extracted.endTime) {
      const sMin = parseTimeToMinutes(extracted.startTime);
      const eMin = parseTimeToMinutes(extracted.endTime);
      if (sMin >= 0 && eMin > sMin && !isTimeRangeWithinOperatingHours(sMin, eMin, l.timeSlots).valid) {
        scheduleCompatible = false;
      }
    }

    const withinBudget =
      (extracted.maxPricePerHour === undefined || l.pricePerHour <= extracted.maxPricePerHour) &&
      (extracted.maxPricePerDay === undefined || l.pricePerDay <= extracted.maxPricePerDay);

    const rec = scoreParkingRecommendation(l, {
      distanceKm,
      maxBudgetPerHour: extracted.maxPricePerHour,
      maxBudgetPerDay: extracted.maxPricePerDay,
      preferredVehicle: extracted.vehicleType,
      needsCovered: extracted.coveredOnly,
      requestedDate: extracted.date,
      requestedStartTime: extracted.startTime,
      requestedEndTime: extracted.endTime,
      nowMs,
    });

    return {
      id: l.id,
      title: l.title,
      category: l.category,
      approxArea: l.approxArea,
      pricePerHour: l.pricePerHour,
      pricePerDay: l.pricePerDay,
      parkingType: l.parkingType,
      vehicleType: l.vehicleType,
      supportedVehicleTypes: supported,
      availableDays: l.availableDays,
      timeSlots: l.timeSlots,
      availabilityStatus: l.availabilityStatus,
      availableSpaces: l.availableSpaces,
      totalSpaces: l.totalSpaces,
      isBookable: l.isBookable,
      isDemo: l.isDemo,
      sourceType: l.isDemo ? 'demo_showcase' : 'live_verified',
      verificationStatus: l.verificationStatus,
      distanceKm,
      score: rec.score,
      scoringMethod: 'transparent_rule_based',
      breakdown: rec.breakdown ?? {
        distanceScore: 0,
        availabilityScore: 0,
        priceScore: 0,
        vehicleScore: 0,
        coveredScore: 0,
        verificationScore: 0,
        freshnessScore: 0,
      },
      ruleExplanation: rec.explanation,
      scheduleCompatible,
      vehicleCompatible,
      withinBudget,
    };
  });

  const exactMatches = scoredAll
    .filter((c) => {
      if (c.availabilityStatus === 'occupied' || c.availableSpaces <= 0) return false;
      if (!c.vehicleCompatible) return false;
      if (!c.withinBudget) return false;
      if (!c.scheduleCompatible) return false;
      if (extracted.coveredOnly && c.parkingType !== 'covered') return false;
      if (
        extracted.categoryPreference &&
        extracted.categoryPreference !== 'all' &&
        c.category !== extracted.categoryPreference
      ) {
        return false;
      }
      if (dest.matchedLandmark && c.distanceKm > 5.0) return false;
      return true;
    })
    .sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm)
    .slice(0, maxResults);

  const exactIdSet = new Set(exactMatches.map((m) => m.id));

  // Best available fallback alternatives when exact criteria yield few or zero matches
  const alternatives = scoredAll
    .filter((c) => !exactIdSet.has(c.id) && c.availabilityStatus === 'available' && c.availableSpaces > 0)
    .sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm)
    .slice(0, maxResults);

  return {
    destination: dest,
    exactMatches,
    alternatives,
    hasNoExactMatches: exactMatches.length === 0,
  };
}
