import { DEMO_NAGPUR_LISTINGS } from '../data/nagpurListings';
import type {
  AdminLog,
  AppNotification,
  Booking,
  BookingSlotLock,
  OwnerApplication,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformSettings,
  PrivateListingAccess,
  SavedParkingRecord,
  UserProfile,
} from '../types/parking';
import { getSlotBuckets } from '../utils/parkingLogic';

export interface DemoCredentialRecord {
  uid: string;
  email: string;
  /** Lightweight obfuscation strictly for frontend prototype demo accounts. Never use for production auth. */
  demoPassToken: string;
}

export interface DemoDatabaseState {
  version: 1;
  credentials: DemoCredentialRecord[];
  users: UserProfile[];
  listings: ParkingListing[];
  privateAccess: Record<string, PrivateListingAccess>;
  accessGrants: Record<string, { driverId: string; ownerId: string; bookingId: string; grantedAt: string }>;
  bookings: Booking[];
  slotLocks: BookingSlotLock[];
  payments: PaymentRecord[];
  savedParking: SavedParkingRecord[];
  reports: ParkingReport[];
  ownerApplications: OwnerApplication[];
  notifications: AppNotification[];
  adminLogs: AdminLog[];
  platformSettings: PlatformSettings;
}

export const DEMO_PASS_HINT = 'demo123';

export function encodeDemoToken(raw: string): string {
  try {
    return btoa(unescape(encodeURIComponent(`sidepark-demo:${raw}`)));
  } catch {
    return `sidepark-demo:${raw}`;
  }
}

function getRelativeDateIso(offsetDays: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function getRelativeTimestampIso(offsetHours: number): string {
  const dt = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
  return dt.toISOString();
}

export function createInitialDemoState(): DemoDatabaseState {
  const nowIso = new Date().toISOString();
  const today = getRelativeDateIso(0);
  const tomorrow = getRelativeDateIso(1);
  const yesterday = getRelativeDateIso(-1);
  const threeDaysAgo = getRelativeDateIso(-3);
  const sixDaysAgo = getRelativeDateIso(-6);

  const users: UserProfile[] = [
    {
      uid: 'demo_user_driver',
      fullName: 'Rohan Kulkarni',
      email: 'driver@sidepark.demo',
      phone: '+919823011223',
      isDriver: true,
      isOwner: false,
      role: 'user',
      roles: ['driver'],
      accountStatus: 'active',
      ownerStatus: 'none',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-720),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_user_owner',
      fullName: 'Ananya Deshmukh',
      email: 'owner@sidepark.demo',
      phone: '+919823044556',
      isDriver: true,
      isOwner: true,
      role: 'user',
      roles: ['driver', 'owner'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-960),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_user_admin',
      fullName: 'Satyam Singh',
      email: 'admin@sidepark.demo',
      phone: '+919823099887',
      isDriver: true,
      isOwner: true,
      role: 'admin',
      roles: ['driver', 'owner', 'admin'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-1440),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_owner_kulkarni',
      fullName: 'S. Kulkarni',
      email: 's.kulkarni@sidepark.demo',
      phone: '+919822100112',
      isDriver: true,
      isOwner: true,
      role: 'user',
      roles: ['driver', 'owner'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-600),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_owner_heritage',
      fullName: 'Civil Lines Business Arcade',
      email: 'arcade@sidepark.demo',
      isDriver: false,
      isOwner: true,
      role: 'user',
      roles: ['owner'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-540),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_owner_mihan',
      fullName: 'MIHAN Mobility Hub',
      email: 'mihan.hub@sidepark.demo',
      isDriver: false,
      isOwner: true,
      role: 'user',
      roles: ['owner'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-480),
      updatedAt: nowIso,
    },
    {
      uid: 'demo_owner_joshi',
      fullName: 'M. Joshi',
      email: 'm.joshi@sidepark.demo',
      isDriver: true,
      isOwner: true,
      role: 'user',
      roles: ['driver', 'owner'],
      accountStatus: 'active',
      ownerStatus: 'verified',
      emailVerified: true,
      preferredVehicle: 'bike',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: getRelativeTimestampIso(-400),
      updatedAt: nowIso,
    },
  ];

  const credentials: DemoCredentialRecord[] = [
    { uid: 'demo_user_driver', email: 'driver@sidepark.demo', demoPassToken: encodeDemoToken(DEMO_PASS_HINT) },
    { uid: 'demo_user_owner', email: 'owner@sidepark.demo', demoPassToken: encodeDemoToken(DEMO_PASS_HINT) },
    { uid: 'demo_user_admin', email: 'admin@sidepark.demo', demoPassToken: encodeDemoToken(DEMO_PASS_HINT) },
  ];

  // Assign demo_laxminagar_private_1 to demo_user_owner so Owner Dashboard shows live-managed bookings & listings
  const listings: ParkingListing[] = DEMO_NAGPUR_LISTINGS.map((item) =>
    item.id === 'demo_laxminagar_private_1'
      ? { ...item, ownerId: 'demo_user_owner', ownerName: 'Ananya Deshmukh' }
      : { ...item }
  );

  // Add one pending submission for the Admin moderation queue (not shown in public approved list)
  listings.push({
    id: 'demo_pending_pratapnagar_1',
    ownerId: 'demo_user_owner',
    ownerName: 'Ananya Deshmukh',
    title: 'Covered Veranda Parking – Pratap Nagar',
    description:
      'Gated bungalow veranda close to Pratap Nagar Square and Ring Road. Suitable for hatchbacks, sedans, and two-wheelers.',
    category: 'private',
    propertyType: 'residential',
    parkingType: 'covered',
    vehicleType: 'both',
    supportedVehicleTypes: ['two_wheeler', 'car'],
    totalSpaces: 2,
    availableSpaces: 2,
    availabilityStatus: 'available',
    listingStatus: 'pending_approval',
    pricePerHour: 30,
    pricePerDay: 190,
    approxArea: 'Pratap Nagar (Ring Road)',
    city: 'Nagpur',
    latitude: 21.1195,
    longitude: 79.0558,
    imageUrl: '/src/assets/images/sidepark_share_driveway_1797416506313.jpg',
    photos: ['/src/assets/images/sidepark_share_driveway_1797416506313.jpg'],
    securityFeatures: ['Gated Entry', 'Boundary Wall', 'Well-Lit Area'],
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    timeSlots: '8 AM – 8 PM',
    verificationStatus: 'pending',
    ownerConfirmedRights: true,
    isBookable: false,
    isDemo: false,
    createdAt: getRelativeTimestampIso(-18),
    updatedAt: getRelativeTimestampIso(-18),
  });

  const privateAccess: Record<string, PrivateListingAccess> = {
    demo_laxminagar_private_1: {
      listingId: 'demo_laxminagar_private_1',
      ownerId: 'demo_user_owner',
      exactAddress: 'Plot 14, Lane 3 near Mate Square, Laxmi Nagar, Nagpur 440022 (Demo Address)',
      accessInstructions: 'Use the white side gate beside the letterbox. Demo intercom code: #204.',
      updatedAt: nowIso,
    },
    demo_ramdaspeth_private_1: {
      listingId: 'demo_ramdaspeth_private_1',
      ownerId: 'demo_owner_kulkarni',
      exactAddress: 'Plot 28, Central Bazar Road Courtyard, Ramdaspeth, Nagpur 440010 (Demo Address)',
      accessInstructions: 'Show booking pass ID to courtyard watchman on arrival. Bay B1–B3 on left.',
      updatedAt: nowIso,
    },
    demo_civillines_premium_1: {
      listingId: 'demo_civillines_premium_1',
      ownerId: 'demo_owner_heritage',
      exactAddress: 'Basement Level 1, GPO Square Arcade, Civil Lines, Nagpur 440001 (Demo Address)',
      accessInstructions: 'Enter via North boom barrier. EV charger bays are numbered EV-02 and EV-03.',
      updatedAt: nowIso,
    },
    demo_mihan_premium_1: {
      listingId: 'demo_mihan_premium_1',
      ownerId: 'demo_owner_mihan',
      exactAddress: 'Block C Mobility Deck, Wardha Road SEZ Gate, MIHAN, Nagpur 441108 (Demo Address)',
      accessInstructions: 'Proceed straight to Level 1 Covered Deck; present demo QR/Booking ID at kiosk.',
      updatedAt: nowIso,
    },
    demo_shankarnagar_private_1: {
      listingId: 'demo_shankarnagar_private_1',
      ownerId: 'demo_owner_joshi',
      exactAddress: 'Bungalow 9, Off North Ambazari Rd, Shankar Nagar, Nagpur 440010 (Demo Address)',
      accessInstructions: 'Ring bell at shaded gate before parking; leave 2 ft clearance on right.',
      updatedAt: nowIso,
    },
    demo_manishnagar_private_1: {
      listingId: 'demo_manishnagar_private_1',
      ownerId: 'demo_owner_patil',
      exactAddress: 'Row House 5, Besa-Manish Nagar Rd, Nagpur 440015 (Demo Address)',
      accessInstructions: 'Covered carport behind green sliding gate. Demo padlock code: 4410.',
      updatedAt: nowIso,
    },
    demo_pending_pratapnagar_1: {
      listingId: 'demo_pending_pratapnagar_1',
      ownerId: 'demo_user_owner',
      exactAddress: 'Plot 42, Ring Road Lane, Pratap Nagar, Nagpur 440022 (Demo Address)',
      accessInstructions: 'Enter via south sliding gate and park under the tiled veranda.',
      updatedAt: nowIso,
    },
  };

  const bookings: Booking[] = [
    {
      id: 'bk_demo_1001',
      bookingId: 'bk_demo_1001',
      listingId: 'demo_laxminagar_private_1',
      listingTitle: 'Residential Parking – Laxmi Nagar',
      listingArea: 'Laxmi Nagar (near Mate Square)',
      listingPhoto: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg',
      driverId: 'demo_user_driver',
      driverName: 'Rohan Kulkarni',
      driverPhoneMasked: '+91••••••1223',
      ownerId: 'demo_user_owner',
      listingOwnerId: 'demo_user_owner',
      date: tomorrow,
      bookingDate: tomorrow,
      startTime: '10:00',
      endTime: '13:00',
      startMinutes: 600,
      endMinutes: 780,
      hours: 3,
      hourlyRate: 40,
      dailyRate: 260,
      dailyCapApplied: false,
      totalPrice: 120,
      totalAmount: 120,
      vehicleType: 'car',
      vehicleNumber: 'MH31AB4512',
      vehicleRegistration: 'MH31AB4512',
      bayIndex: 0,
      status: 'confirmed',
      bookingStatus: 'confirmed',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'simulated_paid',
      notes: 'Client meeting near Mate Square.',
      confirmedAt: getRelativeTimestampIso(-6),
      createdAt: getRelativeTimestampIso(-8),
      updatedAt: getRelativeTimestampIso(-6),
    },
    {
      id: 'bk_demo_1002',
      bookingId: 'bk_demo_1002',
      listingId: 'demo_laxminagar_private_1',
      listingTitle: 'Residential Parking – Laxmi Nagar',
      listingArea: 'Laxmi Nagar (near Mate Square)',
      listingPhoto: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg',
      driverId: 'demo_owner_joshi',
      driverName: 'M. Joshi',
      ownerId: 'demo_user_owner',
      listingOwnerId: 'demo_user_owner',
      date: tomorrow,
      bookingDate: tomorrow,
      startTime: '14:00',
      endTime: '17:00',
      startMinutes: 840,
      endMinutes: 1020,
      hours: 3,
      hourlyRate: 40,
      dailyRate: 260,
      dailyCapApplied: false,
      totalPrice: 120,
      totalAmount: 120,
      vehicleType: 'car',
      vehicleNumber: 'MH31XY8821',
      vehicleRegistration: 'MH31XY8821',
      bayIndex: 0,
      status: 'pending',
      bookingStatus: 'pending',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'demo_pending',
      createdAt: getRelativeTimestampIso(-2),
      updatedAt: getRelativeTimestampIso(-2),
    },
    {
      id: 'bk_demo_1003',
      bookingId: 'bk_demo_1003',
      listingId: 'demo_mihan_premium_1',
      listingTitle: 'MIHAN Tech Park EV Covered Hub',
      listingArea: 'MIHAN (Wardha Road)',
      listingPhoto: '/src/assets/images/parking_premium_mihan_1797416489674.jpg',
      driverId: 'demo_user_driver',
      driverName: 'Rohan Kulkarni',
      driverPhoneMasked: '+91••••••1223',
      ownerId: 'demo_owner_mihan',
      listingOwnerId: 'demo_owner_mihan',
      date: yesterday,
      bookingDate: yesterday,
      startTime: '09:00',
      endTime: '17:00',
      startMinutes: 540,
      endMinutes: 1020,
      hours: 8,
      hourlyRate: 60,
      dailyRate: 350,
      dailyCapApplied: true,
      totalPrice: 350,
      totalAmount: 350,
      vehicleType: 'car',
      vehicleNumber: 'MH31AB4512',
      vehicleRegistration: 'MH31AB4512',
      bayIndex: 2,
      status: 'completed',
      bookingStatus: 'completed',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'simulated_paid',
      confirmedAt: getRelativeTimestampIso(-30),
      completedAt: getRelativeTimestampIso(-18),
      createdAt: getRelativeTimestampIso(-34),
      updatedAt: getRelativeTimestampIso(-18),
    },
    {
      id: 'bk_demo_1004',
      bookingId: 'bk_demo_1004',
      listingId: 'demo_ramdaspeth_private_1',
      listingTitle: 'Private Courtyard – Ramdaspeth',
      listingArea: 'Ramdaspeth (Central Bazar Rd)',
      listingPhoto: '/src/assets/images/sidepark_share_driveway_1797416506313.jpg',
      driverId: 'demo_user_driver',
      driverName: 'Rohan Kulkarni',
      driverPhoneMasked: '+91••••••1223',
      ownerId: 'demo_owner_kulkarni',
      listingOwnerId: 'demo_owner_kulkarni',
      date: threeDaysAgo,
      bookingDate: threeDaysAgo,
      startTime: '11:00',
      endTime: '14:00',
      startMinutes: 660,
      endMinutes: 840,
      hours: 3,
      hourlyRate: 35,
      dailyRate: 220,
      dailyCapApplied: false,
      totalPrice: 105,
      totalAmount: 105,
      vehicleType: 'car',
      bayIndex: 0,
      status: 'cancelled',
      bookingStatus: 'cancelled',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'unpaid',
      cancellationReason: 'Meeting rescheduled to next week',
      cancelledAt: getRelativeTimestampIso(-76),
      createdAt: getRelativeTimestampIso(-80),
      updatedAt: getRelativeTimestampIso(-76),
    },
    {
      id: 'bk_demo_1005',
      bookingId: 'bk_demo_1005',
      listingId: 'demo_civillines_premium_1',
      listingTitle: 'Executive Covered Garage – Civil Lines',
      listingArea: 'Civil Lines (GPO Square)',
      listingPhoto: '/src/assets/images/parking_premium_mihan_1797416489674.jpg',
      driverId: 'demo_user_owner',
      driverName: 'Ananya Deshmukh',
      driverPhoneMasked: '+91••••••4556',
      ownerId: 'demo_owner_heritage',
      listingOwnerId: 'demo_owner_heritage',
      date: sixDaysAgo,
      bookingDate: sixDaysAgo,
      startTime: '10:00',
      endTime: '15:00',
      startMinutes: 600,
      endMinutes: 900,
      hours: 5,
      hourlyRate: 70,
      dailyRate: 450,
      dailyCapApplied: false,
      totalPrice: 350,
      totalAmount: 350,
      vehicleType: 'suv',
      vehicleNumber: 'MH31DE9090',
      vehicleRegistration: 'MH31DE9090',
      bayIndex: 1,
      status: 'completed',
      bookingStatus: 'completed',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'simulated_paid',
      confirmedAt: getRelativeTimestampIso(-148),
      completedAt: getRelativeTimestampIso(-136),
      createdAt: getRelativeTimestampIso(-150),
      updatedAt: getRelativeTimestampIso(-136),
    },
    {
      id: 'bk_demo_1006',
      bookingId: 'bk_demo_1006',
      listingId: 'demo_laxminagar_private_1',
      listingTitle: 'Residential Parking – Laxmi Nagar',
      listingArea: 'Laxmi Nagar (near Mate Square)',
      listingPhoto: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg',
      driverId: 'demo_user_admin',
      driverName: 'Satyam Singh',
      ownerId: 'demo_user_owner',
      listingOwnerId: 'demo_user_owner',
      date: today,
      bookingDate: today,
      startTime: '15:00',
      endTime: '17:00',
      startMinutes: 900,
      endMinutes: 1020,
      hours: 2,
      hourlyRate: 40,
      dailyRate: 260,
      dailyCapApplied: false,
      totalPrice: 80,
      totalAmount: 80,
      vehicleType: 'car',
      bayIndex: 0,
      status: 'confirmed',
      bookingStatus: 'confirmed',
      paymentMode: 'DEMO_SIMULATED',
      paymentStatus: 'simulated_paid',
      confirmedAt: getRelativeTimestampIso(-4),
      createdAt: getRelativeTimestampIso(-5),
      updatedAt: getRelativeTimestampIso(-4),
    },
  ];

  const slotLocks: BookingSlotLock[] = [];
  for (const bk of bookings) {
    if (bk.status === 'pending' || bk.status === 'payment_pending' || bk.status === 'confirmed') {
      const buckets = getSlotBuckets(bk.startMinutes, bk.endMinutes);
      const bayIdx = bk.bayIndex ?? 0;
      for (const slotIndex of buckets) {
        slotLocks.push({
          id: `${bk.date}_s${slotIndex}_b${bayIdx}`,
          listingId: bk.listingId,
          bookingId: bk.id,
          date: bk.date,
          slotIndex,
          bayIndex: bayIdx,
          status: bk.status,
          createdAt: bk.createdAt,
        });
      }
    }
  }

  const accessGrants: DemoDatabaseState['accessGrants'] = {
    'demo_laxminagar_private_1::demo_user_driver': {
      driverId: 'demo_user_driver',
      ownerId: 'demo_user_owner',
      bookingId: 'bk_demo_1001',
      grantedAt: getRelativeTimestampIso(-6),
    },
    'demo_laxminagar_private_1::demo_user_admin': {
      driverId: 'demo_user_admin',
      ownerId: 'demo_user_owner',
      bookingId: 'bk_demo_1006',
      grantedAt: getRelativeTimestampIso(-4),
    },
  };

  const payments: PaymentRecord[] = [
    {
      id: 'pay_demo_1001',
      bookingId: 'bk_demo_1001',
      listingId: 'demo_laxminagar_private_1',
      driverId: 'demo_user_driver',
      ownerId: 'demo_user_owner',
      amount: 120,
      currency: 'INR',
      method: 'simulated_upi',
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode: 'DEMO-8K2M1P',
      createdAt: getRelativeTimestampIso(-8),
    },
    {
      id: 'pay_demo_1003',
      bookingId: 'bk_demo_1003',
      listingId: 'demo_mihan_premium_1',
      driverId: 'demo_user_driver',
      ownerId: 'demo_owner_mihan',
      amount: 350,
      currency: 'INR',
      method: 'simulated_card',
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode: 'DEMO-4R9T7Q',
      createdAt: getRelativeTimestampIso(-34),
    },
    {
      id: 'pay_demo_1005',
      bookingId: 'bk_demo_1005',
      listingId: 'demo_civillines_premium_1',
      driverId: 'demo_user_owner',
      ownerId: 'demo_owner_heritage',
      amount: 350,
      currency: 'INR',
      method: 'simulated_wallet',
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode: 'DEMO-7H3X5N',
      createdAt: getRelativeTimestampIso(-150),
    },
    {
      id: 'pay_demo_1006',
      bookingId: 'bk_demo_1006',
      listingId: 'demo_laxminagar_private_1',
      driverId: 'demo_user_admin',
      ownerId: 'demo_user_owner',
      amount: 80,
      currency: 'INR',
      method: 'simulated_upi',
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode: 'DEMO-2L6W9C',
      createdAt: getRelativeTimestampIso(-5),
    },
  ];

  const savedParking: SavedParkingRecord[] = [
    {
      id: 'demo_user_driver_demo_laxminagar_private_1',
      userId: 'demo_user_driver',
      listingId: 'demo_laxminagar_private_1',
      createdAt: getRelativeTimestampIso(-48),
    },
    {
      id: 'demo_user_driver_demo_mihan_premium_1',
      userId: 'demo_user_driver',
      listingId: 'demo_mihan_premium_1',
      createdAt: getRelativeTimestampIso(-24),
    },
  ];

  const reports: ParkingReport[] = [
    {
      id: 'rep_demo_1',
      listingId: 'demo_sitabuldi_public_1',
      listingTitle: 'Sitabuldi Main Road Public Lot',
      userId: 'demo_user_driver',
      userName: 'Rohan Kulkarni',
      reportType: 'available',
      details: 'About 10+ bays open near the Metro west entrance.',
      approxArea: 'Sitabuldi (Variety Square)',
      latitude: 21.1438,
      longitude: 79.0825,
      moderationStatus: 'approved',
      createdAt: getRelativeTimestampIso(-3),
      updatedAt: getRelativeTimestampIso(-2),
    },
    {
      id: 'rep_demo_2',
      listingId: 'demo_sadar_public_1',
      listingTitle: 'Sadar Residency Road Public Bay',
      userId: 'demo_owner_joshi',
      userName: 'M. Joshi',
      reportType: 'occupied',
      details: 'Evening market crowd filled all marked bays.',
      approxArea: 'Sadar (Residency Road)',
      latitude: 21.1614,
      longitude: 79.0778,
      moderationStatus: 'approved',
      createdAt: getRelativeTimestampIso(-5),
      updatedAt: getRelativeTimestampIso(-4),
    },
    {
      id: 'rep_demo_3',
      listingId: 'demo_itwari_public_1',
      listingTitle: 'Itwari Metro Station Civic Lot',
      userId: 'demo_user_driver',
      userName: 'Rohan Kulkarni',
      reportType: 'available',
      details: 'Fresh slots opened on the north side near the feeder lane.',
      approxArea: 'Itwari (Central Avenue)',
      latitude: 21.1499,
      longitude: 79.1066,
      moderationStatus: 'pending',
      createdAt: getRelativeTimestampIso(-1),
      updatedAt: getRelativeTimestampIso(-1),
    },
  ];

  const ownerApplications: OwnerApplication[] = [
    {
      id: 'demo_owner_app_pending',
      userId: 'demo_user_driver',
      applicantName: 'Rohan Kulkarni',
      applicantEmail: 'driver@sidepark.demo',
      contactPhone: '+919823011223',
      propertyType: 'residential',
      parkingCapacity: 2,
      propertyAddress: 'Plot 7, Bajaj Nagar Main Lane, Nagpur 440010 (Demo)',
      city: 'Nagpur',
      ownershipConfirmed: true,
      notes: 'Shaded residential driveway near Bajaj Nagar Square.',
      status: 'pending',
      createdAt: getRelativeTimestampIso(-12),
      updatedAt: getRelativeTimestampIso(-12),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif_demo_1',
      userId: 'demo_user_driver',
      actorId: 'demo_user_owner',
      type: 'booking_confirmed',
      title: 'Booking Confirmed!',
      message: `Your reservation at "Residential Parking – Laxmi Nagar" (${tomorrow}, 10:00–13:00) is confirmed. Exact demo address & gate instructions are unlocked.`,
      relatedId: 'bk_demo_1001',
      read: false,
      createdAt: getRelativeTimestampIso(-6),
      updatedAt: getRelativeTimestampIso(-6),
    },
    {
      id: 'notif_demo_2',
      userId: 'demo_user_owner',
      actorId: 'demo_owner_joshi',
      type: 'booking_request',
      title: 'New Booking Request',
      message: `M. Joshi requested "Residential Parking – Laxmi Nagar" on ${tomorrow} (14:00–17:00). Review in Owner Dashboard.`,
      relatedId: 'bk_demo_1002',
      read: false,
      createdAt: getRelativeTimestampIso(-2),
      updatedAt: getRelativeTimestampIso(-2),
    },
    {
      id: 'notif_demo_3',
      userId: 'demo_user_admin',
      actorId: 'demo_user_owner',
      type: 'owner_application_update',
      title: 'Items Awaiting Review',
      message: '1 pending listing approval, 1 owner application, and 1 community report are ready in the Admin console.',
      relatedId: 'demo_pending_pratapnagar_1',
      read: false,
      createdAt: getRelativeTimestampIso(-1),
      updatedAt: getRelativeTimestampIso(-1),
    },
  ];

  const adminLogs: AdminLog[] = [
    {
      id: 'log_demo_1',
      adminId: 'demo_user_admin',
      adminEmail: 'admin@sidepark.demo',
      action: 'APPROVE_LISTING',
      targetType: 'listing',
      targetId: 'demo_laxminagar_private_1',
      details: 'Approved Residential Parking – Laxmi Nagar for SidePark Share demo.',
      createdAt: getRelativeTimestampIso(-72),
    },
    {
      id: 'log_demo_2',
      adminId: 'demo_user_admin',
      adminEmail: 'admin@sidepark.demo',
      action: 'APPROVE_REPORT',
      targetType: 'report',
      targetId: 'rep_demo_1',
      details: 'Approved community availability update for Sitabuldi Main Road Public Lot.',
      createdAt: getRelativeTimestampIso(-2),
    },
  ];

  const platformSettings: PlatformSettings = {
    id: 'finance',
    commissionRatePercent: 10,
    updatedBy: 'demo_user_admin',
    updatedAt: getRelativeTimestampIso(-48),
  };

  return {
    version: 1,
    credentials,
    users,
    listings,
    privateAccess,
    accessGrants,
    bookings,
    slotLocks,
    payments,
    savedParking,
    reports,
    ownerApplications,
    notifications,
    adminLogs,
    platformSettings,
  };
}
