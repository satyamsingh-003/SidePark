export type ParkingCategory = 'public' | 'private' | 'premium';
export type PropertyType = 'residential' | 'commercial' | 'municipal';
export type ParkingCoverType = 'covered' | 'open';
export type VehicleType = 'car' | 'bike' | 'both';
export type SupportedVehicleType = 'two_wheeler' | 'car' | 'suv';
export type AvailabilityStatus = 'available' | 'occupied' | 'unknown';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type ListingStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'paused'
  | 'unavailable';

export type BookingStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'payment_pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type BookingPaymentStatus = 'unpaid' | 'demo_pending' | 'simulated_paid';

export type ReportType =
  | 'available'
  | 'occupied'
  | 'location_incorrect'
  | 'temporarily_closed'
  | 'other';

export interface ParkingListing {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: ParkingCategory;
  propertyType: PropertyType;
  parkingType: ParkingCoverType;
  vehicleType: VehicleType;
  supportedVehicleTypes?: SupportedVehicleType[];
  totalSpaces: number;
  availableSpaces: number;
  availabilityStatus: AvailabilityStatus;
  listingStatus?: ListingStatus;
  pricePerHour: number;
  pricePerDay: number;
  approxArea: string;
  city: string;
  latitude: number;
  longitude: number;
  imageUrl: string;
  photos?: string[];
  securityFeatures?: string[];
  availableDays: string[];
  timeSlots: string;
  verificationStatus: VerificationStatus;
  rejectionReason?: string;
  suspendedByAdmin?: boolean;
  ownerConfirmedRights: boolean;
  isBookable: boolean;
  isDemo: boolean;
  rating?: number;
  reviewCount?: number;
  lastReportedAt?: string;
  createdAt: string;
  updatedAt: string;
  // Computed client-side relative to destination
  distanceKm?: number;
  recommendation?: RecommendationResult;
}

export interface PrivateListingAccess {
  listingId: string;
  ownerId: string;
  exactAddress: string;
  accessInstructions: string;
  updatedAt: string;
}

export interface BookingSlotLock {
  id: string;
  listingId: string;
  bookingId: string;
  date: string;
  slotIndex: number;
  bayIndex: number;
  status: 'pending' | 'payment_pending' | 'confirmed';
  createdAt: string;
}

export interface Booking {
  id: string;
  bookingId?: string;
  listingId: string;
  listingTitle: string;
  listingArea?: string;
  listingPhoto?: string;
  driverId: string;
  driverName: string;
  driverPhoneMasked?: string;
  ownerId: string;
  listingOwnerId?: string;
  date: string;
  bookingDate?: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  hours: number;
  hourlyRate?: number;
  dailyRate?: number;
  dailyCapApplied?: boolean;
  totalPrice: number;
  totalAmount?: number;
  vehicleType: 'car' | 'bike' | 'suv';
  vehicleNumber?: string;
  vehicleRegistration?: string;
  bayIndex?: number;
  status: BookingStatus;
  bookingStatus?: BookingStatus;
  paymentMode?: 'DEMO_SIMULATED';
  paymentStatus: BookingPaymentStatus;
  rejectionReason?: string;
  cancellationReason?: string;
  notes?: string;
  expiresAt?: string;
  confirmedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParkingReport {
  id: string;
  listingId: string;
  listingTitle: string;
  userId: string;
  userName: string;
  reportType: ReportType;
  details?: string;
  approxArea: string;
  latitude: number;
  longitude: number;
  moderationStatus: 'pending' | 'approved' | 'dismissed';
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  actorId: string;
  type:
    | 'booking_request'
    | 'booking_submitted'
    | 'booking_accepted'
    | 'booking_rejected'
    | 'booking_confirmed'
    | 'booking_cancelled'
    | 'booking_completed'
    | 'booking_expired'
    | 'payment_status'
    | 'listing_approved'
    | 'listing_rejected'
    | 'report_update'
    | 'owner_application_update'
    | 'account_status_update';
  title: string;
  message: string;
  relatedId?: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  listingId: string;
  driverId: string;
  ownerId: string;
  amount: number;
  currency: 'INR';
  method: 'simulated_upi' | 'simulated_card' | 'simulated_wallet';
  mode: 'SIMULATED';
  status: 'simulated_success';
  referenceCode: string;
  createdAt: string;
}

export interface SavedParkingRecord {
  id: string;
  userId: string;
  listingId: string;
  createdAt: string;
}

export type UserRoleName = 'driver' | 'owner' | 'admin';
export type AccountStatus = 'active' | 'pending_verification' | 'suspended';
export type OwnerVerificationStatus = 'none' | 'pending_verification' | 'verified' | 'rejected';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  isDriver: boolean;
  isOwner: boolean;
  role: 'user' | 'admin';
  roles: UserRoleName[];
  accountStatus: AccountStatus;
  suspensionReason?: string;
  ownerStatus?: OwnerVerificationStatus;
  emailVerified?: boolean;
  preferredVehicle?: 'car' | 'bike';
  city?: string;
  notificationsEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerApplication {
  id: string;
  userId: string;
  applicantName: string;
  applicantEmail: string;
  contactPhone: string;
  propertyType: 'residential' | 'commercial';
  parkingCapacity: number;
  propertyAddress: string;
  city: string;
  ownershipConfirmed: boolean;
  notes?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType:
    | 'listing'
    | 'report'
    | 'booking'
    | 'user'
    | 'owner_application'
    | 'platform_settings'
    | 'export';
  targetId: string;
  details?: string;
  createdAt: string;
}

export interface SearchFilters {
  query: string;
  categories: ParkingCategory[];
  availability: AvailabilityStatus | 'all';
  maxPricePerHour: number;
  maxPricePerDay?: number;
  maxDistanceKm: number | null;
  vehicleType: 'all' | 'two_wheeler' | 'car' | 'suv' | 'bike';
  coveredOnly: boolean;
}

export interface RecommendationScoreBreakdown {
  distanceScore: number;
  availabilityScore: number;
  priceScore: number;
  vehicleScore: number;
  coveredScore: number;
  verificationScore: number;
  freshnessScore: number;
}

export interface RecommendationResult {
  score: number;
  reasons: string[];
  explanation: string;
  scoringMethod?: 'transparent_rule_based';
  breakdown?: RecommendationScoreBreakdown;
}

export interface ExtractedSearchFilters {
  destination?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  vehicleType?: SearchFilters['vehicleType'];
  maxPricePerHour?: number;
  maxPricePerDay?: number;
  coveredOnly?: boolean;
  categoryPreference?: ParkingCategory | 'all';
}

export interface SanitizedBookingSummary {
  shortId: string;
  listingId: string;
  listingTitle: string;
  listingArea: string;
  date: string;
  startTime: string;
  endTime: string;
  vehicleType: 'car' | 'bike' | 'suv';
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  totalPrice: number;
  dailyCapApplied: boolean;
  bayNumber?: number;
  rejectionReason?: string;
  cancellationReason?: string;
}

export interface RankedListingCandidate {
  id: string;
  title: string;
  category: ParkingCategory;
  approxArea: string;
  pricePerHour: number;
  pricePerDay: number;
  parkingType: ParkingCoverType;
  vehicleType: VehicleType;
  supportedVehicleTypes: SupportedVehicleType[];
  availableDays: string[];
  timeSlots: string;
  availabilityStatus: AvailabilityStatus;
  availableSpaces: number;
  totalSpaces: number;
  isBookable: boolean;
  isDemo: boolean;
  sourceType: 'demo_showcase' | 'live_verified';
  verificationStatus: VerificationStatus;
  distanceKm: number;
  score: number;
  scoringMethod: 'transparent_rule_based';
  breakdown: RecommendationScoreBreakdown;
  ruleExplanation: string;
  scheduleCompatible: boolean;
  vehicleCompatible: boolean;
  withinBudget: boolean;
}

export interface AssistantChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  languageDetected?: 'en' | 'hi' | 'hinglish';
  dataNote?: string;
  recommendedListings?: RankedListingCandidate[];
  extractedFilters?: ExtractedSearchFilters;
  shouldApplyFilters?: boolean;
  suggestedFollowUps?: string[];
  hasNoExactMatches?: boolean;
  bookingAssistanceUsed?: boolean;
  error?: string;
}

export interface NagpurLandmark {
  name: string;
  latitude: number;
  longitude: number;
  keywords: string[];
}

export interface PlatformSettings {
  id: string;
  commissionRatePercent: number | null;
  updatedBy: string;
  updatedAt: string;
}

export interface BookingDateRangeFilter {
  startDate: string;
  endDate: string;
}

export type BookingTrendGranularity = 'daily' | 'weekly' | 'monthly';

export interface BookingTrendPoint {
  key: string;
  label: string;
  total: number;
  confirmed: number;
  pending: number;
  completed: number;
  cancelled: number;
  rejectedOrExpired: number;
  simulatedValue: number;
}

export interface AdminAnalyticsOverview {
  totalRegisteredUsers: number;
  activeDrivers: number;
  registeredParkingOwners: number;
  pendingOwnerApplications: number;
  suspendedUsers: number;
  adminAccounts: number;
  dualRoleUsers: number;
  totalParkingListings: number;
  liveParkingListings: number;
  demoShowcaseListings: number;
  approvedListings: number;
  pendingListingApprovals: number;
  rejectedOrSuspendedListings: number;
  pausedOrUnavailableListings: number;
  totalBookingRequests: number;
  pendingBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  completedBookings: number;
  rejectedBookings: number;
  expiredBookings: number;
}

export interface RevenueAnalyticsSummary {
  isDemoSimulatedOnly: true;
  totalSimulatedBookingValue: number;
  simulatedPaidBookingValue: number;
  pendingDemoPaymentValue: number;
  excludedCancelledRejectedExpiredValue: number;
  commissionConfigured: boolean;
  commissionRatePercent: number | null;
  estimatedPlatformCommission: number | null;
  estimatedOwnerEarnings: number | null;
}

export interface LocalityAnalyticsRow {
  locality: string;
  bookingCount: number;
  confirmedOrCompletedCount: number;
  listingCount: number;
  simulatedValue: number;
}

export interface TopListingAnalyticsRow {
  listingId: string;
  title: string;
  approxArea: string;
  isDemo: boolean;
  listingStatus: string;
  bookingCount: number;
  confirmedOrCompletedCount: number;
  simulatedValue: number;
}

export interface DistributionBucket {
  key: string;
  label: string;
  count: number;
  percentage: number;
}

export interface ParkingAnalyticsSummary {
  liveVsDemoSplit: {
    liveCount: number;
    demoCount: number;
  };
  popularLocalities: LocalityAnalyticsRow[];
  topBookedListings: TopListingAnalyticsRow[];
  vehicleDistribution: DistributionBucket[];
  coverDistribution: DistributionBucket[];
  listingStatusDistribution: DistributionBucket[];
  availabilityStatusDistribution: DistributionBucket[];
  telemetryDisclaimer: string;
}

export interface OwnerPerformanceRow {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerStatus: OwnerVerificationStatus;
  accountStatus: AccountStatus;
  totalListings: number;
  approvedListings: number;
  pendingListings: number;
  rejectedOrSuspendedListings: number;
  bookingRequests: number;
  confirmedCount: number;
  completedCount: number;
  cancelledCount: number;
  rejectedCount: number;
  confirmationRatePercent: number | null;
  cancellationRatePercent: number | null;
  smallSampleNotice: boolean;
  scoreBasisNote: string;
  simulatedGrossEarnings: number;
  listingTitles: Array<{
    id: string;
    title: string;
    approxArea: string;
    status: string;
    pricePerHour: number;
  }>;
}

export interface PlatformInsightAlert {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'approvals' | 'cancellations' | 'conflicts' | 'confirmations' | 'configuration';
  title: string;
  description: string;
  metricValue: string;
  recommendedAction: string;
}

export type AdminCsvReportType = 'bookings' | 'listings' | 'users' | 'owners' | 'payments';

export interface AdminAnalyticsBundle {
  generatedAt: string;
  dateRange: BookingDateRangeFilter;
  overview: AdminAnalyticsOverview;
  bookingStatusDistribution: DistributionBucket[];
  trends: {
    daily: BookingTrendPoint[];
    weekly: BookingTrendPoint[];
    monthly: BookingTrendPoint[];
  };
  revenue: RevenueAnalyticsSummary;
  parking: ParkingAnalyticsSummary;
  ownerPerformance: OwnerPerformanceRow[];
  insights: PlatformInsightAlert[];
}
