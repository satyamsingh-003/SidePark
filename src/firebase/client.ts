/**
 * SidePark AI — Frontend Prototype Client Adapter
 *
 * All operations in prototype mode are delegated to the localStorage-backed
 * demo engine (`src/demo/demoStore.ts`). No Firebase SDK initialization,
 * API keys, or environment variables are required.
 */

import {
  beginPendingSignup as demoBeginPendingSignup,
  demoAdminModerateBooking,
  demoAdminModerateListing,
  demoAdminModerateReport,
  demoAdminModerateUserStatus,
  demoAdminReviewOwnerApplication,
  demoAdminSaveCommission,
  demoCancelBookingAtomic,
  demoCompleteBookingAtomic,
  demoCompleteSimulatedBookingPayment,
  demoCreateBookingRequest,
  demoCreateNotification,
  demoCreateParkingListing,
  demoCreateParkingReport,
  demoDeleteOwnerListing,
  demoDownloadAdminCsv,
  demoEnsureUserProfile,
  demoExpireStalePendingBookings,
  demoFetchAdminAnalytics,
  demoFetchAdminLogs,
  demoFetchAdminSummary,
  demoFetchAllBookingsForAdmin,
  demoFetchAllListingsForAdmin,
  demoFetchAllOwnerApplicationsForAdmin,
  demoFetchAllPaymentsForAdmin,
  demoFetchAllReportsForAdmin,
  demoFetchAllUsersForAdmin,
  demoFetchApprovedReports,
  demoFetchDriverBookings,
  demoFetchListingSlotLocksForDate,
  demoFetchOwnerBookings,
  demoFetchOwnerListings,
  demoFetchPlatformSettingsForAdmin,
  demoFetchPrivateListingAccess,
  demoFetchSavedParking,
  demoFetchUserNotifications,
  demoFetchUserOwnerApplication,
  demoFetchUserPayments,
  demoFetchVerifiedListings,
  demoMarkNotificationRead,
  demoOwnerChangeListingStatus,
  demoOwnerRespondToBooking,
  demoSendPasswordReset,
  demoSignInWithEmail,
  demoSignInWithGoogle,
  demoSignInWithPhone,
  demoSignOut,
  demoSignUpWithEmail,
  demoSubmitOwnerApplication,
  demoToggleSavedParking,
  demoUpdateBookingStatus,
  demoUpdateOwnerListing,
  demoUpdateOwnerParkingListing,
  demoUpdateUserProfileSettings,
  demoUploadListingPhoto,
  demoVerifyCurrentUserEmail,
  endPendingSignup as demoEndPendingSignup,
  getDemoCurrentUser,
  isPendingSignup as demoIsPendingSignup,
  resetDemoData,
  setDemoAuthPersistence,
  subscribeDemoAuth,
  type DemoAuthUser,
} from '../demo/demoStore';
import type {
  AdminAnalyticsBundle,
  AdminCsvReportType,
  AdminLog,
  AppNotification,
  Booking,
  BookingSlotLock,
  ListingStatus,
  OwnerApplication,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformSettings,
  PrivateListingAccess,
  SavedParkingRecord,
  SupportedVehicleType,
  UserProfile,
} from '../types/parking';

export const DEMO_MODE = true;
export const isFirebaseConfigured = true;
export const FIREBASE_CONFIG_MISSING_ERROR = '';

export const auth: { readonly currentUser: DemoAuthUser | null } = {
  get currentUser() {
    return getDemoCurrentUser();
  },
};

export const db = null;
export const storage = null;
export const googleProvider = null;

export {
  demoBeginPendingSignup as beginPendingSignup,
  demoEndPendingSignup as endPendingSignup,
  demoIsPendingSignup as isPendingSignup,
  demoSendPasswordReset,
  demoSignInWithEmail,
  demoSignInWithGoogle,
  demoSignInWithPhone,
  demoSignOut,
  demoSignUpWithEmail,
  demoVerifyCurrentUserEmail,
  resetDemoData,
  setDemoAuthPersistence,
  subscribeDemoAuth,
  type DemoAuthUser,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path,
  };
  console.error('Demo Store Error:', JSON.stringify(errInfo));
  throw new Error(error instanceof Error ? error.message : String(error));
}

export async function testConnection(): Promise<void> {
  // No external backend connection needed in frontend prototype mode.
}

export async function ensureUserProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  emailVerified?: boolean;
}): Promise<UserProfile> {
  return demoEnsureUserProfile(params);
}

export async function updateUserProfileSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'fullName' | 'phone' | 'photoUrl' | 'preferredVehicle' | 'notificationsEnabled' | 'city'
    >
  >
): Promise<void> {
  return demoUpdateUserProfileSettings(uid, updates);
}

export async function fetchUserOwnerApplication(userId: string): Promise<OwnerApplication | null> {
  return demoFetchUserOwnerApplication(userId);
}

export async function fetchAllOwnerApplicationsForAdmin(): Promise<OwnerApplication[]> {
  return demoFetchAllOwnerApplicationsForAdmin();
}

export async function submitOwnerApplication(params: {
  user: UserProfile;
  propertyType: 'residential' | 'commercial';
  parkingCapacity: number;
  propertyAddress: string;
  contactPhone: string;
  city: string;
  ownershipConfirmed: boolean;
  notes?: string;
}): Promise<OwnerApplication> {
  return demoSubmitOwnerApplication(params);
}

export async function adminReviewOwnerApplication(params: {
  application: OwnerApplication;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  return demoAdminReviewOwnerApplication(params);
}

export function generateParkingListingId(): string {
  return `sp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function uploadParkingListingPhoto(
  _ownerId: string,
  _listingId: string,
  file: File
): Promise<string> {
  return demoUploadListingPhoto(file);
}

export async function deleteParkingListingPhoto(_photoUrl: string): Promise<void> {
  // Local data URLs require no remote deletion in prototype mode.
}

export async function fetchVerifiedListings(): Promise<ParkingListing[]> {
  return demoFetchVerifiedListings();
}

export async function fetchOwnerListings(ownerId: string): Promise<ParkingListing[]> {
  return demoFetchOwnerListings(ownerId);
}

export async function fetchAllListingsForAdmin(): Promise<ParkingListing[]> {
  return demoFetchAllListingsForAdmin();
}

export async function createParkingListing(params: {
  listingId?: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  propertyType: 'residential' | 'commercial';
  parkingType: 'covered' | 'open';
  vehicleType?: 'car' | 'bike' | 'both';
  supportedVehicleTypes?: SupportedVehicleType[];
  totalSpaces: number;
  pricePerHour: number;
  pricePerDay: number;
  approxArea: string;
  city?: string;
  exactAddress: string;
  accessInstructions: string;
  latitude: number;
  longitude: number;
  imageUrl?: string;
  photos?: string[];
  securityFeatures?: string[];
  availableDays: string[];
  timeSlots: string;
  ownerConfirmedRights: boolean;
  listingStatus?: 'draft' | 'pending_approval';
}): Promise<string> {
  return demoCreateParkingListing(params);
}

export async function updateOwnerParkingListing(params: {
  listing: ParkingListing;
  title: string;
  description: string;
  propertyType: 'residential' | 'commercial';
  parkingType: 'covered' | 'open';
  supportedVehicleTypes: SupportedVehicleType[];
  totalSpaces: number;
  pricePerHour: number;
  pricePerDay: number;
  approxArea: string;
  city: string;
  exactAddress: string;
  accessInstructions: string;
  latitude: number;
  longitude: number;
  photos: string[];
  securityFeatures: string[];
  availableDays: string[];
  timeSlots: string;
  targetStatus?: 'draft' | 'pending_approval';
}): Promise<void> {
  return demoUpdateOwnerParkingListing(params);
}

export async function ownerChangeListingStatus(
  listing: ParkingListing,
  nextStatus: ListingStatus
): Promise<void> {
  return demoOwnerChangeListingStatus(listing, nextStatus);
}

export async function updateOwnerListing(
  listingId: string,
  updates: Partial<
    Pick<
      ParkingListing,
      | 'title'
      | 'description'
      | 'parkingType'
      | 'vehicleType'
      | 'totalSpaces'
      | 'availableSpaces'
      | 'availabilityStatus'
      | 'listingStatus'
      | 'pricePerHour'
      | 'pricePerDay'
      | 'timeSlots'
      | 'availableDays'
    >
  >
): Promise<void> {
  return demoUpdateOwnerListing(listingId, updates);
}

export async function deleteOwnerListing(listingId: string): Promise<void> {
  return demoDeleteOwnerListing(listingId);
}

export async function fetchPrivateListingAccess(
  listingId: string
): Promise<PrivateListingAccess | null> {
  return demoFetchPrivateListingAccess(listingId);
}

export async function createNotification(params: {
  userId: string;
  actorId: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  relatedId?: string;
}): Promise<void> {
  return demoCreateNotification(params);
}

export async function fetchUserNotifications(userId: string): Promise<AppNotification[]> {
  return demoFetchUserNotifications(userId);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  return demoMarkNotificationRead(notificationId);
}

export async function fetchListingSlotLocksForDate(
  listingId: string,
  date: string
): Promise<BookingSlotLock[]> {
  return demoFetchListingSlotLocksForDate(listingId, date);
}

export interface CreateBookingResult {
  bookingId: string;
  bayIndex: number;
  totalPrice: number;
  paymentRecord?: PaymentRecord;
}

export async function createBookingRequest(params: {
  listing: ParkingListing;
  driverId: string;
  driverName: string;
  driverPhone?: string;
  date: string;
  startTime: string;
  endTime: string;
  startMinutes?: number;
  endMinutes?: number;
  hours?: number;
  totalPrice?: number;
  vehicleType: 'car' | 'bike' | 'suv';
  vehicleNumber?: string;
  notes?: string;
  payUpfrontDemo?: boolean;
  demoPaymentMethod?: PaymentRecord['method'];
}): Promise<CreateBookingResult> {
  return demoCreateBookingRequest(params);
}

export async function fetchDriverBookings(driverId: string): Promise<Booking[]> {
  return demoFetchDriverBookings(driverId);
}

export async function fetchOwnerBookings(ownerId: string): Promise<Booking[]> {
  return demoFetchOwnerBookings(ownerId);
}

export async function fetchAllBookingsForAdmin(): Promise<Booking[]> {
  return demoFetchAllBookingsForAdmin();
}

export async function ownerRespondToBooking(
  booking: Booking,
  decision: 'confirmed' | 'payment_pending' | 'rejected',
  actorId: string,
  rejectionReason?: string
): Promise<void> {
  return demoOwnerRespondToBooking(booking, decision, actorId, rejectionReason);
}

export async function completeSimulatedBookingPayment(params: {
  booking: Booking;
  method: PaymentRecord['method'];
}): Promise<PaymentRecord> {
  return demoCompleteSimulatedBookingPayment(params);
}

export async function cancelBookingAtomic(params: {
  booking: Booking;
  actorId: string;
  actorRole: 'driver' | 'owner' | 'admin';
  reason?: string;
}): Promise<void> {
  return demoCancelBookingAtomic(params);
}

export async function completeBookingAtomic(params: {
  booking: Booking;
  ownerId: string;
}): Promise<void> {
  return demoCompleteBookingAtomic(params);
}

export async function expireStalePendingBookings(
  bookings: Booking[],
  actorId: string
): Promise<number> {
  return demoExpireStalePendingBookings(bookings, actorId);
}

export async function updateBookingStatus(
  bookingId: string,
  status: 'completed' | 'cancelled'
): Promise<void> {
  return demoUpdateBookingStatus(bookingId, status);
}

export async function fetchUserPayments(
  uid: string,
  asOwner = false
): Promise<PaymentRecord[]> {
  return demoFetchUserPayments(uid, asOwner);
}

export async function fetchSavedParking(userId: string): Promise<SavedParkingRecord[]> {
  return demoFetchSavedParking(userId);
}

export async function toggleSavedParking(
  userId: string,
  listingId: string,
  currentlySaved: boolean
): Promise<boolean> {
  return demoToggleSavedParking(userId, listingId, currentlySaved);
}

export async function createParkingReport(params: {
  listing: ParkingListing;
  userId: string;
  userName: string;
  reportType: ParkingReport['reportType'];
  details?: string;
}): Promise<string> {
  return demoCreateParkingReport(params);
}

export async function fetchApprovedReports(): Promise<ParkingReport[]> {
  return demoFetchApprovedReports();
}

export async function fetchAllReportsForAdmin(): Promise<ParkingReport[]> {
  return demoFetchAllReportsForAdmin();
}

export async function adminModerateListing(params: {
  listing: ParkingListing;
  decision: 'approved' | 'rejected' | 'suspended';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  return demoAdminModerateListing(params);
}

export async function adminVerifyListing(params: {
  listing: ParkingListing;
  decision: 'verified' | 'rejected';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  return demoAdminModerateListing({
    listing: params.listing,
    decision: params.decision === 'verified' ? 'approved' : 'rejected',
    rejectionReason: params.rejectionReason,
    adminId: params.adminId,
    adminEmail: params.adminEmail,
  });
}

export async function adminModerateReport(params: {
  report: ParkingReport;
  decision: 'approved' | 'dismissed';
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  return demoAdminModerateReport(params);
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  return demoFetchAllUsersForAdmin();
}

export async function fetchAdminLogs(): Promise<AdminLog[]> {
  return demoFetchAdminLogs();
}

export async function fetchAllPaymentsForAdmin(): Promise<PaymentRecord[]> {
  return demoFetchAllPaymentsForAdmin();
}

export async function fetchPlatformSettingsForAdmin(): Promise<PlatformSettings | null> {
  return demoFetchPlatformSettingsForAdmin();
}

export async function fetchAdminAnalyticsFromApi(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<{
  analytics: AdminAnalyticsBundle;
  records: {
    users: UserProfile[];
    payments: PaymentRecord[];
    adminLogs: AdminLog[];
    platformSettings: PlatformSettings | null;
  };
  geminiConfigured: boolean;
}> {
  return demoFetchAdminAnalytics(params);
}

export async function adminModerateUserStatusViaApi(params: {
  uid: string;
  nextStatus: 'active' | 'suspended';
  reason: string;
}): Promise<void> {
  return demoAdminModerateUserStatus(params);
}

export async function adminModerateBookingViaApi(params: {
  bookingId: string;
  action: 'cancelled' | 'completed' | 'expired';
  reason: string;
}): Promise<void> {
  return demoAdminModerateBooking(params);
}

export async function adminSaveCommissionViaApi(
  commissionRatePercent: number | null
): Promise<void> {
  return demoAdminSaveCommission(commissionRatePercent);
}

export async function downloadAdminCsvViaApi(params: {
  type: AdminCsvReportType;
  startDate?: string;
  endDate?: string;
}): Promise<{ filename: string; rowCount: number }> {
  return demoDownloadAdminCsv(params);
}

export async function fetchAdminGeminiSummaryViaApi(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<{
  summary: string;
  highlights: string[];
  cautionaryNote: string;
  generatedAt: string;
}> {
  return demoFetchAdminSummary(params);
}
