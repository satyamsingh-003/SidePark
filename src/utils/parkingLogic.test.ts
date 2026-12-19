import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingHoursAndPrice,
  canAccessRoleView,
  canOwnerTransitionListingStatus,
  canPublishBookableListing,
  checkBookingTimeConflict,
  deriveLegacyVehicleType,
  deriveUserRoles,
  filterAndSortListings,
  formatFirebaseAuthError,
  getEffectiveListingStatus,
  haversineDistanceKm,
  isListingVisibleInPublicSearch,
  isValidPhoneNumber,
  resolveDestinationCoords,
  scoreParkingRecommendation,
  validateForgotPasswordEmail,
  validateListingFormInput,
  validateLoginFormInput,
  validateOwnerApplicationInput,
  validateProfilePhotoUrl,
  validateSignupFormInput,
} from './parkingLogic';
import type { Booking, ParkingListing } from '../types/parking';

const sampleListing: ParkingListing = {
  id: 'demo_laxmi_1',
  ownerId: 'demo_owner',
  ownerName: 'A. Deshmukh',
  title: 'Residential Parking – Laxmi Nagar',
  description: 'Shaded residential porch parking close to Mate Square.',
  category: 'private',
  propertyType: 'residential',
  parkingType: 'covered',
  vehicleType: 'car',
  supportedVehicleTypes: ['car'],
  totalSpaces: 1,
  availableSpaces: 1,
  availabilityStatus: 'available',
  listingStatus: 'approved',
  pricePerHour: 40,
  pricePerDay: 240,
  approxArea: 'Laxmi Nagar',
  city: 'Nagpur',
  latitude: 21.1281,
  longitude: 79.0631,
  imageUrl: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg',
  availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  timeSlots: '9 AM – 6 PM',
  verificationStatus: 'verified',
  ownerConfirmedRights: true,
  isBookable: true,
  isDemo: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

test('resolveDestinationCoords matches Nagpur neighborhoods', () => {
  const res = resolveDestinationCoords('Sitabuldi Main Road');
  assert.equal(res.matchedLandmark, true);
  assert.equal(res.name, 'Sitabuldi');
});

test('haversineDistanceKm returns realistic distance in Nagpur', () => {
  const d = haversineDistanceKm(21.1433, 79.0828, 21.1277, 79.0628);
  assert.ok(d > 1.5 && d < 3.5);
});

test('filterAndSortListings filters by category, price, and distance', () => {
  const publicListing: ParkingListing = {
    ...sampleListing,
    id: 'demo_pub_1',
    category: 'public',
    pricePerHour: 20,
    isBookable: false,
  };
  const { results } = filterAndSortListings([sampleListing, publicListing], {
    query: 'Laxmi Nagar',
    categories: ['private'],
    availability: 'available',
    maxPricePerHour: 50,
    maxDistanceKm: 2,
    vehicleType: 'car',
    coveredOnly: true,
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'demo_laxmi_1');
});

test('scoreParkingRecommendation produces transparent human explanation', () => {
  const rec = scoreParkingRecommendation(sampleListing, {
    distanceKm: 0.8,
    maxBudgetPerHour: 60,
    preferredVehicle: 'car',
    needsCovered: true,
  });
  assert.ok(rec.score >= 70);
  assert.ok(rec.explanation.includes('Recommended because'));
});

test('calculateBookingHoursAndPrice validates times and applies daily cap', () => {
  const ok = calculateBookingHoursAndPrice('09:00', '12:00', 40, 240);
  assert.equal(ok.valid, true);
  assert.equal(ok.hours, 3);
  assert.equal(ok.totalPrice, 120);

  const capped = calculateBookingHoursAndPrice('09:00', '18:00', 40, 240);
  assert.equal(capped.valid, true);
  assert.equal(capped.totalPrice, 240);

  const invalid = calculateBookingHoursAndPrice('14:00', '12:00', 40, 240);
  assert.equal(invalid.valid, false);
});

test('checkBookingTimeConflict prevents overlapping bookings beyond capacity', () => {
  const existing: Booking[] = [
    {
      id: 'b1',
      listingId: 'demo_laxmi_1',
      listingTitle: 'Residential Parking – Laxmi Nagar',
      driverId: 'd1',
      driverName: 'Driver 1',
      ownerId: 'demo_owner',
      date: '2026-12-20',
      startTime: '10:00',
      endTime: '13:00',
      startMinutes: 600,
      endMinutes: 780,
      hours: 3,
      totalPrice: 120,
      vehicleType: 'car',
      status: 'confirmed',
      paymentStatus: 'simulated_paid',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const overlap = checkBookingTimeConflict(existing, {
    listingId: 'demo_laxmi_1',
    date: '2026-12-20',
    startMinutes: 720,
    endMinutes: 840,
    totalSpaces: 1,
  });
  assert.equal(overlap.hasConflict, true);

  const freeSlot = checkBookingTimeConflict(existing, {
    listingId: 'demo_laxmi_1',
    date: '2026-12-20',
    startMinutes: 780,
    endMinutes: 900,
    totalSpaces: 1,
  });
  assert.equal(freeSlot.hasConflict, false);
});

test('validateListingFormInput and validateSignupFormInput enforce required rules', () => {
  const badListing = validateListingFormInput({
    title: 'Hi',
    description: 'Too short',
    approxArea: '',
    exactAddress: '123',
    pricePerHour: 0,
    pricePerDay: 0,
    totalSpaces: 0,
    ownerConfirmedRights: false,
  });
  assert.equal(badListing.valid, false);
  assert.ok(badListing.errors.length >= 4);

  const badSignup = validateSignupFormInput({
    fullName: 'R',
    email: 'invalid',
    phone: '123',
    password: '123',
    confirmPassword: '456',
    acceptedTerms: false,
  });
  assert.equal(badSignup.valid, false);

  const missingPhone = validateSignupFormInput({
    fullName: 'Aarav Deshmukh',
    email: 'aarav@example.com',
    phone: '',
    password: 'password123',
    confirmPassword: 'password123',
    acceptedTerms: true,
  });
  assert.equal(missingPhone.valid, false);

  const validSignup = validateSignupFormInput({
    fullName: 'Aarav Deshmukh',
    email: 'aarav@example.com',
    phone: '+91 9876543210',
    password: 'password123',
    confirmPassword: 'password123',
    acceptedTerms: true,
  });
  assert.equal(validSignup.valid, true);
});

test('login, forgot password, phone format, and RBAC role helpers behave securely', () => {
  assert.equal(isValidPhoneNumber('+91 9876543210'), true);
  assert.equal(isValidPhoneNumber('98765'), false);

  assert.equal(validateLoginFormInput({ email: 'bad', password: '123' }).valid, false);
  assert.equal(validateLoginFormInput({ email: 'driver@nagpur.in', password: '' }).valid, false);
  assert.equal(validateLoginFormInput({ email: 'driver@nagpur.in', password: 'secret' }).valid, true);

  assert.equal(validateForgotPasswordEmail('').valid, false);
  assert.equal(validateForgotPasswordEmail('driver@nagpur.in').valid, true);

  assert.deepEqual(deriveUserRoles({ isDriver: true, isOwner: false, role: 'user' }), ['driver']);
  assert.deepEqual(deriveUserRoles({ isDriver: true, isOwner: true, role: 'user' }), ['driver', 'owner']);
  assert.deepEqual(deriveUserRoles({ isDriver: true, isOwner: false, role: 'admin' }), ['driver', 'admin']);

  const driverOnly = {
    isDriver: true,
    isOwner: false,
    role: 'user' as const,
    roles: ['driver' as const],
  };
  assert.equal(canAccessRoleView(driverOnly, 'driver'), true);
  assert.equal(canAccessRoleView(driverOnly, 'owner'), false);
  assert.equal(canAccessRoleView(driverOnly, 'admin'), false);

  const ownerAccount = {
    isDriver: true,
    isOwner: true,
    role: 'user' as const,
    roles: ['driver' as const, 'owner' as const],
  };
  assert.equal(canAccessRoleView(ownerAccount, 'owner'), true);
  assert.equal(canAccessRoleView(ownerAccount, 'admin'), false);
});

test('formatFirebaseAuthError returns clear actionable messages', () => {
  assert.match(
    formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'email'),
    /Email\/Password sign-in is not enabled/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'phone'),
    /Phone OTP authentication is not enabled/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/invalid-credential' }, 'email'),
    /Invalid email address or password/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/email-already-in-use' }, 'email'),
    /already exists/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/too-many-requests' }, 'email'),
    /Too many attempts/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/missing-email' }, 'email'),
    /valid email address/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/user-disabled' }, 'email'),
    /disabled/
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/network-request-failed' }, 'email'),
    /Network error/
  );
});

test('pending verification owners cannot access owner publishing or view gates', () => {
  const pendingOwner = {
    isDriver: true,
    isOwner: false,
    role: 'user' as const,
    roles: ['driver' as const],
    ownerStatus: 'pending_verification' as const,
  };
  assert.equal(canAccessRoleView(pendingOwner, 'driver'), true);
  assert.equal(canAccessRoleView(pendingOwner, 'owner'), false);
  assert.equal(canPublishBookableListing(pendingOwner), false);

  const verifiedOwner = {
    isDriver: true,
    isOwner: true,
    role: 'user' as const,
    roles: ['driver' as const, 'owner' as const],
    ownerStatus: 'verified' as const,
  };
  assert.equal(canAccessRoleView(verifiedOwner, 'owner'), true);
  assert.equal(canPublishBookableListing(verifiedOwner), true);
});

test('validateOwnerApplicationInput and validateProfilePhotoUrl enforce Phase 3 rules', () => {
  const badApp = validateOwnerApplicationInput({
    propertyType: 'residential',
    parkingCapacity: 0,
    propertyAddress: 'Abc',
    contactPhone: '123',
    city: 'Nagpur',
    ownershipConfirmed: false,
  });
  assert.equal(badApp.valid, false);

  const goodApp = validateOwnerApplicationInput({
    propertyType: 'commercial',
    parkingCapacity: 6,
    propertyAddress: 'Plot 14, West High Court Road, Dharampeth, Nagpur',
    contactPhone: '+91 9823012345',
    city: 'Nagpur',
    ownershipConfirmed: true,
  });
  assert.equal(goodApp.valid, true);

  assert.equal(validateProfilePhotoUrl('javascript:alert(1)').valid, false);
  assert.equal(validateProfilePhotoUrl('https://example.com/avatar.png').valid, true);
  assert.equal(validateProfilePhotoUrl('').valid, true);
});

test('Phase 4 listing statuses, public search gating, daily price & SUV/two-wheeler filters', () => {
  const approvedLive: ParkingListing = {
    ...sampleListing,
    id: 'live_approved',
    isDemo: false,
    listingStatus: 'approved',
    verificationStatus: 'verified',
    availabilityStatus: 'available',
    supportedVehicleTypes: ['two_wheeler', 'car', 'suv'],
    pricePerHour: 35,
    pricePerDay: 220,
  };
  const draftListing: ParkingListing = {
    ...approvedLive,
    id: 'live_draft',
    listingStatus: 'draft',
    verificationStatus: 'pending',
    isBookable: false,
  };
  const pendingListing: ParkingListing = {
    ...approvedLive,
    id: 'live_pending',
    listingStatus: 'pending_approval',
    verificationStatus: 'pending',
    isBookable: false,
  };
  const rejectedListing: ParkingListing = {
    ...approvedLive,
    id: 'live_rejected',
    listingStatus: 'rejected',
    verificationStatus: 'rejected',
    isBookable: false,
  };
  const pausedListing: ParkingListing = {
    ...approvedLive,
    id: 'live_paused',
    listingStatus: 'paused',
    availabilityStatus: 'occupied',
    isBookable: false,
  };
  const unavailableListing: ParkingListing = {
    ...approvedLive,
    id: 'live_unavail',
    listingStatus: 'unavailable',
    availabilityStatus: 'occupied',
    isBookable: false,
  };
  const suspendedListing: ParkingListing = {
    ...approvedLive,
    id: 'live_suspended',
    suspendedByAdmin: true,
    isBookable: false,
  };

  assert.equal(isListingVisibleInPublicSearch(approvedLive), true);
  assert.equal(isListingVisibleInPublicSearch(draftListing), false);
  assert.equal(isListingVisibleInPublicSearch(pendingListing), false);
  assert.equal(isListingVisibleInPublicSearch(rejectedListing), false);
  assert.equal(isListingVisibleInPublicSearch(pausedListing), false);
  assert.equal(isListingVisibleInPublicSearch(unavailableListing), false);
  assert.equal(isListingVisibleInPublicSearch(suspendedListing), false);

  const allPool = [
    approvedLive,
    draftListing,
    pendingListing,
    rejectedListing,
    pausedListing,
    unavailableListing,
    suspendedListing,
  ];

  // SUV + daily price cap filter returns only approvedLive
  const suvWithinCap = filterAndSortListings(allPool, {
    query: '',
    categories: ['private'],
    availability: 'all',
    maxPricePerHour: 100,
    maxPricePerDay: 250,
    maxDistanceKm: null,
    vehicleType: 'suv',
    coveredOnly: false,
  });
  assert.equal(suvWithinCap.results.length, 1);
  assert.equal(suvWithinCap.results[0].id, 'live_approved');

  // Tight daily cap excludes approvedLive (220 > 180)
  const dailyTooHigh = filterAndSortListings(allPool, {
    query: '',
    categories: ['private'],
    availability: 'all',
    maxPricePerHour: 100,
    maxPricePerDay: 180,
    maxDistanceKm: null,
    vehicleType: 'two_wheeler',
    coveredOnly: false,
  });
  assert.equal(dailyTooHigh.results.length, 0);

  assert.equal(deriveLegacyVehicleType(['two_wheeler']), 'bike');
  assert.equal(deriveLegacyVehicleType(['suv']), 'car');
  assert.equal(deriveLegacyVehicleType(['two_wheeler', 'suv']), 'both');
});

test('Phase 4 owner transition guards & coordinate/schedule validation', () => {
  assert.equal(
    getEffectiveListingStatus({
      verificationStatus: 'pending',
      availabilityStatus: 'available',
    }),
    'pending_approval'
  );

  // Pending owner cannot self-approve
  assert.equal(
    canOwnerTransitionListingStatus(
      { listingStatus: 'pending_approval', verificationStatus: 'pending', availabilityStatus: 'available' },
      'approved'
    ).allowed,
    false
  );

  // Approved owner can pause, mark unavailable, and resume
  assert.equal(
    canOwnerTransitionListingStatus(
      { listingStatus: 'approved', verificationStatus: 'verified', availabilityStatus: 'available' },
      'paused'
    ).allowed,
    true
  );
  assert.equal(
    canOwnerTransitionListingStatus(
      { listingStatus: 'paused', verificationStatus: 'verified', availabilityStatus: 'occupied' },
      'approved'
    ).allowed,
    true
  );

  // Admin-suspended listing cannot be self-resumed by owner
  assert.equal(
    canOwnerTransitionListingStatus(
      {
        listingStatus: 'paused',
        verificationStatus: 'rejected',
        availabilityStatus: 'occupied',
        suspendedByAdmin: true,
      },
      'approved'
    ).allowed,
    false
  );

  const badCoords = validateListingFormInput({
    title: 'Covered Carport',
    description: 'Clean covered driveway with gate lighting.',
    approxArea: 'Sitabuldi',
    exactAddress: 'Plot 12, Sitabuldi Main Road',
    city: 'Nagpur',
    latitude: 19.0, // outside Nagpur bounds
    longitude: 79.08,
    supportedVehicleTypes: [],
    availableDays: [],
    timeSlots: '',
    pricePerHour: 40,
    pricePerDay: 240,
    totalSpaces: 1,
    ownerConfirmedRights: true,
  });
  assert.equal(badCoords.valid, false);
  assert.ok(badCoords.errors.length >= 4);
});

import {
  calculateBookingPriceBreakdown,
  canDriverCancelBooking,
  computeAvailableTimeSlotsForDate,
  getSlotBuckets,
  getWeekdayShort,
  isBookingExpired,
  isBookingVehicleCompatible,
  isListingOpenOnDate,
  isTimeRangeWithinOperatingHours,
  maskPhoneNumber,
  parseTimeRangeFromTimeSlots,
  pickAvailableBayIndex,
} from './parkingLogic';

test('Phase 5 schedule parsing, weekday availability, and slot buckets work accurately', () => {
  assert.equal(maskPhoneNumber('+91 9876543210'), '+91 ••••••3210');
  assert.equal(getWeekdayShort('2026-12-20'), 'Sun');
  assert.equal(getWeekdayShort('2026-12-21'), 'Mon');

  const op = parseTimeRangeFromTimeSlots('9 AM – 6 PM');
  assert.equal(op.startMinutes, 540);
  assert.equal(op.endMinutes, 1080);
  assert.equal(op.is24Hours, false);

  const op24 = parseTimeRangeFromTimeSlots('24 Hours');
  assert.equal(op24.startMinutes, 0);
  assert.equal(op24.endMinutes, 1440);
  assert.equal(op24.is24Hours, true);

  // sampleListing is Mon..Sat, closed Sunday
  assert.equal(isListingOpenOnDate(sampleListing, '2026-12-20').open, false);
  assert.equal(isListingOpenOnDate(sampleListing, '2026-12-21').open, true);

  assert.equal(isTimeRangeWithinOperatingHours(600, 720, '9 AM – 6 PM').valid, true);
  assert.equal(isTimeRangeWithinOperatingHours(480, 600, '9 AM – 6 PM').valid, false);

  assert.deepEqual(getSlotBuckets(600, 720), [20, 21, 22, 23]);
  assert.equal(isBookingVehicleCompatible(sampleListing, 'car'), true);
  assert.equal(isBookingVehicleCompatible(sampleListing, 'bike'), false);
});

test('Phase 5 multi-bay allocation, live slot availability, pricing cap, expiration, and cancellation guards', () => {
  const buckets = getSlotBuckets(600, 720); // 10:00-12:00 => [20,21,22,23]
  const bay0Taken = [
    { slotIndex: 20, bayIndex: 0 },
    { slotIndex: 21, bayIndex: 0 },
  ];
  assert.equal(
    pickAvailableBayIndex({ totalSpaces: 1, slots: buckets, occupiedLocks: bay0Taken }),
    null
  );
  assert.equal(
    pickAvailableBayIndex({ totalSpaces: 2, slots: buckets, occupiedLocks: bay0Taken }),
    1
  );

  const slots = computeAvailableTimeSlotsForDate({
    listing: {
      id: 'l_multi',
      totalSpaces: 2,
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      timeSlots: '9 AM – 6 PM',
    },
    date: '2026-12-21', // Mon
    slotLocks: [
      { date: '2026-12-21', slotIndex: 20, bayIndex: 0 },
      { date: '2026-12-21', slotIndex: 21, bayIndex: 0 },
      { date: '2026-12-21', slotIndex: 20, bayIndex: 1 },
      { date: '2026-12-21', slotIndex: 21, bayIndex: 1 },
    ],
    nowMs: new Date('2026-12-21T08:00:00').getTime(),
  });
  const tenAmSlot = slots.find((s) => s.startTime === '10:00');
  const elevenAmSlot = slots.find((s) => s.startTime === '11:00');
  assert.ok(tenAmSlot);
  assert.equal(tenAmSlot.available, false);
  assert.equal(tenAmSlot.remainingSpaces, 0);
  assert.ok(elevenAmSlot);
  assert.equal(elevenAmSlot.available, true);
  assert.equal(elevenAmSlot.remainingSpaces, 2);

  const breakdown = calculateBookingPriceBreakdown('09:00', '18:00', 40, 240);
  assert.equal(breakdown.valid, true);
  assert.equal(breakdown.hourlySubtotal, 360);
  assert.equal(breakdown.dailyCapApplied, true);
  assert.equal(breakdown.savings, 120);
  assert.equal(breakdown.totalPrice, 240);

  assert.equal(
    isBookingExpired(
      {
        status: 'pending',
        date: '2026-12-20',
        endMinutes: 720,
        expiresAt: '2026-12-20T12:00:00.000Z',
      },
      Date.parse('2026-12-20T13:00:00.000Z')
    ),
    true
  );
  assert.equal(
    isBookingExpired(
      {
        status: 'confirmed',
        date: '2026-12-20',
        endMinutes: 720,
        expiresAt: '2026-12-20T12:00:00.000Z',
      },
      Date.parse('2026-12-20T13:00:00.000Z')
    ),
    false
  );

  assert.equal(canDriverCancelBooking({ status: 'pending' }).allowed, true);
  assert.equal(canDriverCancelBooking({ status: 'confirmed' }).allowed, true);
  assert.equal(canDriverCancelBooking({ status: 'completed' }).allowed, false);
  assert.equal(canDriverCancelBooking({ status: 'rejected' }).allowed, false);
});

import {
  isBookingAssistanceQuery,
  parseNaturalLanguageParkingQuery,
  rankListingsForQuery,
  sanitizeBookingForAI,
} from './parkingLogic';

test('Phase 6 parseNaturalLanguageParkingQuery extracts English & Hindi/Hinglish filters', () => {
  const fixedNow = new Date('2026-12-21T08:00:00Z').getTime();

  const en = parseNaturalLanguageParkingQuery(
    'Find covered parking for SUV near Civil Lines under ₹50 per hour tomorrow from 10 AM to 2 PM',
    fixedNow
  );
  assert.equal(en.destination, 'Civil Lines');
  assert.equal(en.vehicleType, 'suv');
  assert.equal(en.coveredOnly, true);
  assert.equal(en.maxPricePerHour, 50);
  assert.equal(en.date, '2026-12-22');
  assert.equal(en.startTime, '10:00');
  assert.equal(en.endTime, '14:00');

  const hinglish = parseNaturalLanguageParkingQuery(
    'Sitabuldi ke paas 40 se kam chhaya mein car parking aaj shaam dikhao',
    fixedNow
  );
  assert.equal(hinglish.destination, 'Sitabuldi');
  assert.equal(hinglish.maxPricePerHour, 40);
  assert.equal(hinglish.coveredOnly, true);
  assert.equal(hinglish.vehicleType, 'car');
  assert.equal(hinglish.date, '2026-12-21');
  assert.equal(hinglish.startTime, '17:00');
  assert.equal(hinglish.endTime, '21:00');

  assert.equal(isBookingAssistanceQuery('Help me understand my booking status'), true);
  assert.equal(isBookingAssistanceQuery('Meri booking ka status batao'), true);
  assert.equal(isBookingAssistanceQuery('Find parking near Sadar'), false);
});

test('Phase 6 transparent rule-based ranker scores, filters schedule, handles no-matches, and strips PII', () => {
  const sundayClosed = { ...sampleListing, id: 'laxmi_closed_sun', availableDays: ['Mon', 'Tue'] };
  const liveAffordableSuv: ParkingListing = {
    ...sampleListing,
    id: 'live_sitabuldi_suv',
    title: 'Verified Courtyard Sitabuldi',
    approxArea: 'Sitabuldi',
    category: 'private',
    parkingType: 'covered',
    supportedVehicleTypes: ['car', 'suv'],
    pricePerHour: 45,
    pricePerDay: 250,
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    timeSlots: '8 AM – 10 PM',
    latitude: 21.1435,
    longitude: 79.0827,
    isDemo: false,
    isBookable: true,
    verificationStatus: 'verified',
    availabilityStatus: 'available',
    availableSpaces: 2,
    totalSpaces: 2,
  };

  const ranked = rankListingsForQuery([sundayClosed, liveAffordableSuv], {
    extracted: {
      destination: 'Sitabuldi',
      vehicleType: 'suv',
      maxPricePerHour: 50,
      coveredOnly: true,
      date: '2026-12-20', // Sunday
      startTime: '10:00',
      endTime: '13:00',
    },
  });

  assert.equal(ranked.hasNoExactMatches, false);
  assert.equal(ranked.exactMatches.length, 1);
  assert.equal(ranked.exactMatches[0].id, 'live_sitabuldi_suv');
  assert.equal(ranked.exactMatches[0].sourceType, 'live_verified');
  assert.equal(ranked.exactMatches[0].scoringMethod, 'transparent_rule_based');
  assert.ok(ranked.exactMatches[0].breakdown.distanceScore > 0);
  assert.ok(ranked.exactMatches[0].ruleExplanation.includes('Rule score'));

  // Impossible budget ₹5 yields hasNoExactMatches=true + provides alternatives
  const none = rankListingsForQuery([liveAffordableSuv], {
    extracted: { destination: 'Sitabuldi', maxPricePerHour: 5 },
  });
  assert.equal(none.hasNoExactMatches, true);
  assert.equal(none.exactMatches.length, 0);
  assert.equal(none.alternatives.length, 1);

  // PII sanitizer removes phone, vehicle registration, driverId, ownerId, and notes
  const sanitized = sanitizeBookingForAI({
    id: 'bk_1234567890',
    listingId: 'live_sitabuldi_suv',
    listingTitle: 'Verified Courtyard Sitabuldi',
    listingArea: 'Sitabuldi',
    driverId: 'secret_driver_uid',
    driverName: 'Private Name',
    driverPhoneMasked: '+91 ••••••3210',
    ownerId: 'secret_owner_uid',
    date: '2026-12-21',
    startTime: '10:00',
    endTime: '12:00',
    startMinutes: 600,
    endMinutes: 720,
    hours: 2,
    totalPrice: 90,
    dailyCapApplied: false,
    vehicleType: 'suv',
    vehicleNumber: 'MH31AB1234',
    bayIndex: 0,
    status: 'confirmed',
    paymentStatus: 'simulated_paid',
    notes: 'Private gate secret note',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const jsonStr = JSON.stringify(sanitized);
  assert.equal(jsonStr.includes('MH31AB1234'), false);
  assert.equal(jsonStr.includes('secret_driver_uid'), false);
  assert.equal(jsonStr.includes('3210'), false);
  assert.equal(jsonStr.includes('Private gate secret note'), false);
  assert.equal(sanitized.bayNumber, 1);
  assert.equal(sanitized.status, 'confirmed');
});

