import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import type {
  AccountStatus,
  AdminAnalyticsBundle,
  AdminCsvReportType,
  AdminLog,
  AppNotification,
  Booking,
  BookingSlotLock,
  ListingStatus,
  OwnerApplication,
  OwnerVerificationStatus,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformSettings,
  PrivateListingAccess,
  SavedParkingRecord,
  SupportedVehicleType,
  UserProfile,
  UserRoleName,
} from '../types/parking';
import {
  calculateBookingPriceBreakdown,
  canDriverCancelBooking,
  canOwnerTransitionListingStatus,
  deriveLegacyVehicleType,
  deriveUserRoles,
  getEffectiveListingStatus,
  getEffectiveSupportedVehicles,
  getSlotBuckets,
  isBookingExpired,
  isBookingVehicleCompatible,
  isListingOpenOnDate,
  isTimeRangeWithinOperatingHours,
  maskPhoneNumber,
  parseTimeToMinutes,
} from '../utils/parkingLogic';

const env = import.meta.env;

const firebaseConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY?.trim() || undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID?.trim() || undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
  appId: env.VITE_FIREBASE_APP_ID?.trim() || undefined,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID?.trim() || undefined,
};

const firestoreDatabaseId = env.VITE_FIREBASE_DATABASE_ID?.trim() || undefined;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

export const FIREBASE_CONFIG_MISSING_ERROR =
  'Firebase is not configured. Please set the VITE_FIREBASE_* environment variables in your .env file (or Vercel project settings) and rebuild.';

const app: FirebaseApp | null = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

export const db: Firestore = app
  ? firestoreDatabaseId
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app)
  : (null as unknown as Firestore);

export const auth: Auth = app ? getAuth(app) : (null as unknown as Auth);
export const storage: FirebaseStorage = app
  ? getStorage(app)
  : (null as unknown as FirebaseStorage);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function ensureFirebaseConfigured(): void {
  if (!isFirebaseConfigured || !app || !db || !auth) {
    throw new Error(FIREBASE_CONFIG_MISSING_ERROR);
  }
}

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
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function toIsoString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

const pendingSignupEmails = new Set<string>();

export function beginPendingSignup(email: string): void {
  const key = email.trim().toLowerCase();
  if (key) pendingSignupEmails.add(key);
}

export function isPendingSignup(email: string | null | undefined): boolean {
  if (!email) return false;
  return pendingSignupEmails.has(email.trim().toLowerCase());
}

export function endPendingSignup(email: string): void {
  const key = email.trim().toLowerCase();
  if (key) pendingSignupEmails.delete(key);
}

async function checkServerAssignedAdmin(uid: string): Promise<boolean> {
  if (!isFirebaseConfigured || !db || !auth) {
    return false;
  }
  try {
    if (auth.currentUser?.uid === uid) {
      const tokenResult = await auth.currentUser.getIdTokenResult();
      if (tokenResult.claims.admin === true) {
        return true;
      }
    }
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  emailVerified?: boolean;
}): Promise<UserProfile> {
  const userRef = doc(db, 'users', params.uid);
  const isPhoneOnlyAccount = params.email.toLowerCase().endsWith('@phone.sidepark.ai');
  const derivedInitialStatus: AccountStatus =
    params.emailVerified === false && !isPhoneOnlyAccount ? 'pending_verification' : 'active';

  try {
    const [snap, hasServerAdmin] = await Promise.all([
      getDoc(userRef),
      checkServerAssignedAdmin(params.uid),
    ]);

    if (snap.exists()) {
      const data = snap.data();
      const isAdmin = hasServerAdmin || data.role === 'admin';
      const roleValue: 'user' | 'admin' = isAdmin ? 'admin' : 'user';
      const isDriver = data.isDriver !== undefined ? Boolean(data.isDriver) : true;
      const isOwner = Boolean(data.isOwner);
      const roles = deriveUserRoles({ isDriver, isOwner, role: roleValue });
      const ownerStatus: OwnerVerificationStatus =
        (data.ownerStatus as OwnerVerificationStatus) ?? (isOwner ? 'verified' : 'none');

      const currentStatus = data.accountStatus as AccountStatus | undefined;
      let nextStatus: AccountStatus = currentStatus ?? derivedInitialStatus;
      if (currentStatus === 'pending_verification' && params.emailVerified === true) {
        nextStatus = 'active';
      }

      const cleanIncomingName = params.fullName.trim().slice(0, 100);
      const cleanIncomingPhone = params.phone?.trim().slice(0, 24);
      const cleanIncomingPhoto = params.photoUrl?.trim().slice(0, 500);
      const emailPrefix = params.email.split('@')[0] || '';
      const shouldSyncName =
        Boolean(cleanIncomingName) &&
        cleanIncomingName !== 'SidePark User' &&
        cleanIncomingName !== emailPrefix &&
        (!data.fullName || data.fullName === 'SidePark User' || data.fullName === emailPrefix);
      const shouldSyncPhone = Boolean(cleanIncomingPhone) && !data.phone;
      const shouldSyncPhoto = Boolean(cleanIncomingPhoto) && !data.photoUrl;

      const nextFullName = shouldSyncName
        ? cleanIncomingName
        : String(data.fullName || cleanIncomingName || 'SidePark User');
      const nextPhone = shouldSyncPhone
        ? cleanIncomingPhone
        : data.phone
        ? String(data.phone)
        : undefined;
      const nextPhoto = shouldSyncPhoto
        ? cleanIncomingPhoto
        : data.photoUrl
        ? String(data.photoUrl)
        : undefined;

      if (
        (currentStatus === 'pending_verification' && nextStatus === 'active') ||
        shouldSyncName ||
        shouldSyncPhone ||
        shouldSyncPhoto
      ) {
        const updatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (currentStatus === 'pending_verification' && nextStatus === 'active') {
          updatePayload.accountStatus = 'active';
        }
        if (shouldSyncName) updatePayload.fullName = nextFullName;
        if (shouldSyncPhone) updatePayload.phone = nextPhone;
        if (shouldSyncPhoto) updatePayload.photoUrl = nextPhoto;
        await updateDoc(userRef, updatePayload);
      }

      return {
        uid: data.uid,
        fullName: nextFullName,
        email: data.email,
        phone: nextPhone,
        photoUrl: nextPhoto,
        isDriver,
        isOwner,
        role: roleValue,
        roles,
        accountStatus: nextStatus,
        suspensionReason: data.suspensionReason ? String(data.suspensionReason) : undefined,
        ownerStatus,
        emailVerified: params.emailVerified,
        preferredVehicle: data.preferredVehicle ?? 'car',
        city: data.city ?? 'Nagpur',
        notificationsEnabled: data.notificationsEnabled ?? true,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    }

    // New users ALWAYS start with Driver as their default role only
    const initialRoles: UserRoleName[] = deriveUserRoles({
      isDriver: true,
      isOwner: false,
      role: 'user',
    });

    const payload: Record<string, unknown> = {
      uid: params.uid,
      fullName: (params.fullName || 'SidePark User').trim().slice(0, 100),
      email: params.email.trim().slice(0, 160),
      isDriver: true,
      isOwner: false,
      role: 'user',
      roles: initialRoles,
      accountStatus: derivedInitialStatus,
      ownerStatus: 'none',
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.phone?.trim()) {
      payload.phone = params.phone.trim().slice(0, 24);
    }
    if (params.photoUrl?.trim()) {
      payload.photoUrl = params.photoUrl.trim().slice(0, 500);
    }

    await setDoc(userRef, payload);

    const effectiveRole: 'user' | 'admin' = hasServerAdmin ? 'admin' : 'user';
    const effectiveRoles = deriveUserRoles({
      isDriver: true,
      isOwner: false,
      role: effectiveRole,
    });

    return {
      uid: params.uid,
      fullName: String(payload.fullName),
      email: String(payload.email),
      phone: params.phone?.trim(),
      photoUrl: params.photoUrl?.trim(),
      isDriver: true,
      isOwner: false,
      role: effectiveRole,
      roles: effectiveRoles,
      accountStatus: derivedInitialStatus,
      ownerStatus: 'none',
      emailVerified: params.emailVerified,
      preferredVehicle: 'car',
      city: 'Nagpur',
      notificationsEnabled: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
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
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.fullName !== undefined) clean.fullName = updates.fullName.trim().slice(0, 100);
    if (updates.phone !== undefined) clean.phone = updates.phone.trim().slice(0, 24);
    if (updates.photoUrl !== undefined) clean.photoUrl = updates.photoUrl.trim().slice(0, 500);
    if (updates.preferredVehicle !== undefined) clean.preferredVehicle = updates.preferredVehicle;
    if (updates.notificationsEnabled !== undefined) clean.notificationsEnabled = Boolean(updates.notificationsEnabled);
    if (updates.city !== undefined) clean.city = updates.city.trim().slice(0, 64);
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapOwnerApplicationDoc(id: string, d: Record<string, unknown>): OwnerApplication {
  return {
    id,
    userId: String(d.userId ?? id),
    applicantName: String(d.applicantName ?? ''),
    applicantEmail: String(d.applicantEmail ?? ''),
    contactPhone: String(d.contactPhone ?? ''),
    propertyType: (d.propertyType as OwnerApplication['propertyType']) ?? 'residential',
    parkingCapacity: Number(d.parkingCapacity ?? 1),
    propertyAddress: String(d.propertyAddress ?? ''),
    city: String(d.city ?? 'Nagpur'),
    ownershipConfirmed: Boolean(d.ownershipConfirmed),
    notes: d.notes ? String(d.notes) : undefined,
    status: (d.status as OwnerApplication['status']) ?? 'pending',
    reviewedBy: d.reviewedBy ? String(d.reviewedBy) : undefined,
    reviewedAt: d.reviewedAt ? toIsoString(d.reviewedAt) : undefined,
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

export async function fetchUserOwnerApplication(userId: string): Promise<OwnerApplication | null> {
  const path = `ownerApplications/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'ownerApplications', userId));
    if (!snap.exists()) return null;
    return mapOwnerApplicationDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllOwnerApplicationsForAdmin(): Promise<OwnerApplication[]> {
  const path = 'ownerApplications';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapOwnerApplicationDoc(d.id, d.data()))
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
  const path = `ownerApplications/${params.user.uid}`;
  const appRef = doc(db, 'ownerApplications', params.user.uid);
  const cleanPhone = params.contactPhone.trim().slice(0, 24);
  const cleanAddress = params.propertyAddress.trim().slice(0, 300);
  const cleanCity = params.city.trim().slice(0, 64);
  const cleanNotes = params.notes?.trim().slice(0, 400);

  try {
    const existing = await getDoc(appRef);
    const basePayload: Record<string, unknown> = {
      userId: params.user.uid,
      applicantName: params.user.fullName.trim().slice(0, 100),
      applicantEmail: params.user.email.trim().slice(0, 160),
      contactPhone: cleanPhone,
      propertyType: params.propertyType,
      parkingCapacity: params.parkingCapacity,
      propertyAddress: cleanAddress,
      city: cleanCity,
      ownershipConfirmed: params.ownershipConfirmed,
      status: 'pending',
      updatedAt: serverTimestamp(),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
    };

    if (existing.exists()) {
      await updateDoc(appRef, {
        ...basePayload,
        reviewedBy: deleteField(),
        reviewedAt: deleteField(),
        rejectionReason: deleteField(),
      });
    } else {
      await setDoc(appRef, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }

    const now = new Date().toISOString();
    return {
      id: params.user.uid,
      userId: params.user.uid,
      applicantName: params.user.fullName,
      applicantEmail: params.user.email,
      contactPhone: cleanPhone,
      propertyType: params.propertyType,
      parkingCapacity: params.parkingCapacity,
      propertyAddress: cleanAddress,
      city: cleanCity,
      ownershipConfirmed: params.ownershipConfirmed,
      notes: cleanNotes,
      status: 'pending',
      createdAt: existing.exists() ? toIsoString(existing.data().createdAt) : now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminReviewOwnerApplication(params: {
  application: OwnerApplication;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  const path = `ownerApplications/${params.application.id}`;
  try {
    const userRef = doc(db, 'users', params.application.userId);
    const userSnap = await getDoc(userRef);
    const targetData = userSnap.exists() ? userSnap.data() : {};
    const targetRole = (targetData.role as 'user' | 'admin') ?? 'user';
    const isDriver = targetData.isDriver !== undefined ? Boolean(targetData.isDriver) : true;

    const batch = writeBatch(db);
    const appUpdate: Record<string, unknown> = {
      status: params.decision,
      reviewedBy: params.adminId,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.decision === 'rejected' && params.rejectionReason?.trim()) {
      appUpdate.rejectionReason = params.rejectionReason.trim().slice(0, 300);
    }
    batch.update(doc(db, 'ownerApplications', params.application.id), appUpdate);

    if (userSnap.exists()) {
      const nextIsOwner = params.decision === 'approved';
      const nextOwnerStatus: OwnerVerificationStatus =
        params.decision === 'approved' ? 'verified' : 'rejected';
      batch.update(userRef, {
        isOwner: nextIsOwner,
        ownerStatus: nextOwnerStatus,
        roles: deriveUserRoles({ isDriver, isOwner: nextIsOwner, role: targetRole }),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    batch.set(doc(db, 'adminLogs', logId), {
      adminId: params.adminId,
      adminEmail: params.adminEmail,
      action: params.decision === 'approved' ? 'APPROVE_OWNER_APP' : 'REJECT_OWNER_APP',
      targetType: 'owner_application',
      targetId: params.application.id,
      details: `Owner application for ${params.application.applicantName} (${params.application.propertyType}, ${params.application.parkingCapacity} bays) ${params.decision}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await createNotification({
      userId: params.application.userId,
      actorId: params.adminId,
      type: 'owner_application_update',
      title:
        params.decision === 'approved'
          ? 'Parking Owner Access Approved'
          : 'Parking Owner Application Declined',
      message:
        params.decision === 'approved'
          ? 'Your Parking Owner verification is approved! You can now add and manage Nagpur parking spaces from your Owner Dashboard.'
          : `Your Parking Owner application was declined.${params.rejectionReason ? ` Reason: ${params.rejectionReason}` : ''}`,
      relatedId: params.application.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function generateParkingListingId(): string {
  return `sp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function uploadParkingListingPhoto(
  ownerId: string,
  listingId: string,
  file: File
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (JPG, PNG, WebP) can be uploaded.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Each parking photo must be 5 MB or smaller.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'photo.jpg';
  const filePath = `parkingListings/${ownerId}/${listingId}/${Date.now()}_${safeName}`;
  const ref = storageRef(storage, filePath);
  await uploadBytes(ref, file, { contentType: file.type });
  return getDownloadURL(ref);
}

export async function deleteParkingListingPhoto(photoUrl: string): Promise<void> {
  if (!photoUrl || !photoUrl.includes('firebasestorage.googleapis.com')) {
    return;
  }
  try {
    const ref = storageRef(storage, photoUrl);
    await deleteObject(ref);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code !== 'storage/object-not-found') {
      throw err;
    }
  }
}

export async function fetchVerifiedListings(): Promise<ParkingListing[]> {
  if (!isFirebaseConfigured || !db) {
    return [];
  }
  const path = 'parkingListings';
  try {
    const q = query(
      collection(db, path),
      where('listingStatus', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapListingDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOwnerListings(ownerId: string): Promise<ParkingListing[]> {
  const path = 'parkingListings';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapListingDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllListingsForAdmin(): Promise<ParkingListing[]> {
  const path = 'parkingListings';
  try {
    const q = query(collection(db, path), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapListingDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapListingDoc(id: string, data: Record<string, unknown>): ParkingListing {
  const legacyVehicleType = (data.vehicleType as ParkingListing['vehicleType']) ?? 'car';
  const supportedVehicleTypes =
    Array.isArray(data.supportedVehicleTypes) && data.supportedVehicleTypes.length > 0
      ? (data.supportedVehicleTypes.map(String) as SupportedVehicleType[])
      : getEffectiveSupportedVehicles({ vehicleType: legacyVehicleType });
  const imageUrl = String(
    data.imageUrl ?? '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg'
  );
  const photos =
    Array.isArray(data.photos) && data.photos.length > 0
      ? data.photos.map(String)
      : [imageUrl];
  const verificationStatus =
    (data.verificationStatus as ParkingListing['verificationStatus']) ?? 'pending';
  const availabilityStatus =
    (data.availabilityStatus as ParkingListing['availabilityStatus']) ?? 'available';
  const listingStatus =
    (data.listingStatus as ListingStatus | undefined) ??
    getEffectiveListingStatus({ verificationStatus, availabilityStatus });

  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? 'Owner'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as ParkingListing['category']) ?? 'private',
    propertyType: (data.propertyType as ParkingListing['propertyType']) ?? 'residential',
    parkingType: (data.parkingType as ParkingListing['parkingType']) ?? 'covered',
    vehicleType: legacyVehicleType,
    supportedVehicleTypes,
    totalSpaces: Number(data.totalSpaces ?? 1),
    availableSpaces: Number(data.availableSpaces ?? 1),
    availabilityStatus,
    listingStatus,
    pricePerHour: Number(data.pricePerHour ?? 0),
    pricePerDay: Number(data.pricePerDay ?? 0),
    approxArea: String(data.approxArea ?? 'Nagpur'),
    city: String(data.city ?? 'Nagpur'),
    latitude: Number(data.latitude ?? 21.1458),
    longitude: Number(data.longitude ?? 79.0882),
    imageUrl,
    photos,
    securityFeatures: Array.isArray(data.securityFeatures)
      ? data.securityFeatures.map(String)
      : [],
    availableDays: Array.isArray(data.availableDays)
      ? data.availableDays.map(String)
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    timeSlots: String(data.timeSlots ?? '9 AM – 6 PM'),
    verificationStatus,
    rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
    suspendedByAdmin: Boolean(data.suspendedByAdmin),
    ownerConfirmedRights: Boolean(data.ownerConfirmedRights),
    isBookable: Boolean(data.isBookable),
    isDemo: Boolean(data.isDemo),
    rating: typeof data.rating === 'number' ? data.rating : undefined,
    reviewCount: typeof data.reviewCount === 'number' ? data.reviewCount : undefined,
    lastReportedAt: data.lastReportedAt ? toIsoString(data.lastReportedAt) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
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
  const listingId = params.listingId || generateParkingListingId();
  const batch = writeBatch(db);
  const listingRef = doc(db, 'parkingListings', listingId);
  const privateRef = doc(db, 'parkingListings', listingId, 'privateAccess', 'details');

  const cleanSupported: SupportedVehicleType[] =
    params.supportedVehicleTypes && params.supportedVehicleTypes.length > 0
      ? params.supportedVehicleTypes.slice(0, 3)
      : getEffectiveSupportedVehicles({ vehicleType: params.vehicleType ?? 'car' });
  const derivedVehicleType = deriveLegacyVehicleType(cleanSupported);
  const fallbackPhoto = '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg';
  const cleanPhotos = (
    params.photos && params.photos.length > 0
      ? params.photos
      : [params.imageUrl || fallbackPhoto]
  )
    .map((p) => p.trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, 6);
  const primaryImage = cleanPhotos[0] || fallbackPhoto;
  const cleanSecurity = (params.securityFeatures ?? [])
    .map((s) => s.trim().slice(0, 64))
    .filter(Boolean)
    .slice(0, 12);
  const cleanSpaces = Math.max(1, Math.round(params.totalSpaces));
  const nextStatus: ListingStatus =
    params.listingStatus === 'draft' ? 'draft' : 'pending_approval';

  batch.set(listingRef, {
    ownerId: params.ownerId,
    ownerName: params.ownerName.trim().slice(0, 100),
    title: params.title.trim().slice(0, 120),
    description: params.description.trim().slice(0, 800),
    category: 'private',
    propertyType: params.propertyType,
    parkingType: params.parkingType,
    vehicleType: derivedVehicleType,
    supportedVehicleTypes: cleanSupported,
    totalSpaces: cleanSpaces,
    availableSpaces: cleanSpaces,
    availabilityStatus: nextStatus === 'draft' ? 'unknown' : 'available',
    listingStatus: nextStatus,
    pricePerHour: Number(params.pricePerHour),
    pricePerDay: Number(params.pricePerDay),
    approxArea: params.approxArea.trim().slice(0, 120),
    city: (params.city?.trim() || 'Nagpur').slice(0, 64),
    latitude: Number(params.latitude),
    longitude: Number(params.longitude),
    imageUrl: primaryImage,
    photos: cleanPhotos,
    securityFeatures: cleanSecurity,
    availableDays: (params.availableDays.length > 0
      ? params.availableDays
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
    ).slice(0, 7),
    timeSlots: params.timeSlots.trim().slice(0, 100),
    verificationStatus: 'pending',
    ownerConfirmedRights: params.ownerConfirmedRights,
    isBookable: false,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(privateRef, {
    listingId,
    ownerId: params.ownerId,
    exactAddress: params.exactAddress.trim().slice(0, 250),
    accessInstructions: params.accessInstructions.trim().slice(0, 400),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return listingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `parkingListings/${listingId}`);
  }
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
  const listingId = params.listing.id;
  const cleanSupported =
    params.supportedVehicleTypes.length > 0
      ? params.supportedVehicleTypes.slice(0, 3)
      : (['car'] as SupportedVehicleType[]);
  const derivedVehicleType = deriveLegacyVehicleType(cleanSupported);
  const fallbackPhoto = '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg';
  const cleanPhotos = (params.photos.length > 0 ? params.photos : [fallbackPhoto])
    .map((p) => p.trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, 6);
  const primaryImage = cleanPhotos[0] || fallbackPhoto;
  const cleanSecurity = params.securityFeatures
    .map((s) => s.trim().slice(0, 64))
    .filter(Boolean)
    .slice(0, 12);
  const cleanSpaces = Math.max(1, Math.round(params.totalSpaces));
  const cleanAvailable = Math.min(Math.max(0, params.listing.availableSpaces), cleanSpaces);

  const isAlreadyApproved =
    params.listing.verificationStatus === 'verified' && !params.listing.suspendedByAdmin;

  let nextVerificationStatus = params.listing.verificationStatus;
  let nextListingStatus = getEffectiveListingStatus(params.listing);
  let nextAvailabilityStatus = params.listing.availabilityStatus;
  let nextBookable = params.listing.isBookable;

  if (isAlreadyApproved && !params.targetStatus) {
    nextVerificationStatus = 'verified';
    if (nextListingStatus !== 'paused' && nextListingStatus !== 'unavailable') {
      nextListingStatus = 'approved';
      nextAvailabilityStatus = 'available';
      nextBookable = true;
    } else {
      nextAvailabilityStatus = 'occupied';
      nextBookable = false;
    }
  } else {
    nextVerificationStatus = 'pending';
    nextListingStatus = params.targetStatus === 'draft' ? 'draft' : 'pending_approval';
    nextAvailabilityStatus = nextListingStatus === 'draft' ? 'unknown' : 'available';
    nextBookable = false;
  }

  const batch = writeBatch(db);
  const listingRef = doc(db, 'parkingListings', listingId);
  const privateRef = doc(db, 'parkingListings', listingId, 'privateAccess', 'details');

  batch.update(listingRef, {
    title: params.title.trim().slice(0, 120),
    description: params.description.trim().slice(0, 800),
    propertyType: params.propertyType,
    parkingType: params.parkingType,
    vehicleType: derivedVehicleType,
    supportedVehicleTypes: cleanSupported,
    totalSpaces: cleanSpaces,
    availableSpaces: cleanAvailable,
    availabilityStatus: nextAvailabilityStatus,
    listingStatus: nextListingStatus,
    pricePerHour: Number(params.pricePerHour),
    pricePerDay: Number(params.pricePerDay),
    approxArea: params.approxArea.trim().slice(0, 120),
    city: (params.city.trim() || 'Nagpur').slice(0, 64),
    latitude: Number(params.latitude),
    longitude: Number(params.longitude),
    imageUrl: primaryImage,
    photos: cleanPhotos,
    securityFeatures: cleanSecurity,
    availableDays: (params.availableDays.length > 0
      ? params.availableDays
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
    ).slice(0, 7),
    timeSlots: params.timeSlots.trim().slice(0, 100),
    verificationStatus: nextVerificationStatus,
    isBookable: nextBookable,
    rejectionReason: deleteField(),
    suspendedByAdmin: deleteField(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    privateRef,
    {
      listingId,
      ownerId: params.listing.ownerId,
      exactAddress: params.exactAddress.trim().slice(0, 250),
      accessInstructions: params.accessInstructions.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `parkingListings/${listingId}`);
  }
}

export async function ownerChangeListingStatus(
  listing: ParkingListing,
  nextStatus: ListingStatus
): Promise<void> {
  const check = canOwnerTransitionListingStatus(listing, nextStatus);
  if (!check.allowed) {
    throw new Error(check.reason || 'Status transition is not allowed.');
  }

  const path = `parkingListings/${listing.id}`;
  const updatePayload: Record<string, unknown> = {
    listingStatus: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (nextStatus === 'approved') {
    updatePayload.verificationStatus = 'verified';
    updatePayload.availabilityStatus = 'available';
    updatePayload.isBookable = true;
    updatePayload.availableSpaces =
      listing.availableSpaces > 0
        ? Math.min(listing.availableSpaces, listing.totalSpaces)
        : listing.totalSpaces;
    updatePayload.rejectionReason = deleteField();
    updatePayload.suspendedByAdmin = deleteField();
  } else if (nextStatus === 'paused' || nextStatus === 'unavailable') {
    updatePayload.verificationStatus = 'verified';
    updatePayload.availabilityStatus = 'occupied';
    updatePayload.isBookable = false;
    updatePayload.rejectionReason = deleteField();
    updatePayload.suspendedByAdmin = deleteField();
  } else {
    // draft or pending_approval (new or resubmitted)
    updatePayload.verificationStatus = 'pending';
    updatePayload.availabilityStatus = nextStatus === 'draft' ? 'unknown' : 'available';
    updatePayload.isBookable = false;
    updatePayload.rejectionReason = deleteField();
    updatePayload.suspendedByAdmin = deleteField();
  }

  try {
    await updateDoc(doc(db, 'parkingListings', listing.id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
  const path = `parkingListings/${listingId}`;
  try {
    await updateDoc(doc(db, 'parkingListings', listingId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOwnerListing(listingId: string): Promise<void> {
  const path = `parkingListings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'parkingListings', listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPrivateListingAccess(listingId: string): Promise<PrivateListingAccess | null> {
  const path = `parkingListings/${listingId}/privateAccess/details`;
  try {
    const snap = await getDoc(doc(db, 'parkingListings', listingId, 'privateAccess', 'details'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      listingId: String(d.listingId),
      ownerId: String(d.ownerId),
      exactAddress: String(d.exactAddress),
      accessInstructions: String(d.accessInstructions ?? ''),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    // Expected permission denial if caller doesn't have an access grant yet
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createNotification(params: {
  userId: string;
  actorId: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  relatedId?: string;
}): Promise<void> {
  const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      userId: params.userId,
      actorId: params.actorId,
      type: params.type,
      title: params.title.slice(0, 120),
      message: params.message.slice(0, 400),
      ...(params.relatedId ? { relatedId: params.relatedId.slice(0, 128) } : {}),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserNotifications(userId: string): Promise<AppNotification[]> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId),
          actorId: String(data.actorId),
          type: data.type as AppNotification['type'],
          title: String(data.title),
          message: String(data.message),
          relatedId: data.relatedId ? String(data.relatedId) : undefined,
          read: Boolean(data.read),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchListingSlotLocksForDate(
  listingId: string,
  date: string
): Promise<BookingSlotLock[]> {
  const path = `parkingListings/${listingId}/slotLocks`;
  try {
    const q = query(collection(db, path), where('date', '==', date), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        listingId: String(data.listingId ?? listingId),
        bookingId: String(data.bookingId ?? ''),
        date: String(data.date ?? date),
        slotIndex: Number(data.slotIndex ?? 0),
        bayIndex: Number(data.bayIndex ?? 0),
        status: (data.status as BookingSlotLock['status']) ?? 'pending',
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    // Non-fatal fallback if signed out
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
  const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `bookings/${bookingId}`;
  const startMinutes = params.startMinutes ?? parseTimeToMinutes(params.startTime);
  const endMinutes = params.endMinutes ?? parseTimeToMinutes(params.endTime);
  const slotBuckets = getSlotBuckets(startMinutes, endMinutes);

  if (slotBuckets.length === 0) {
    throw new Error('Please choose a valid time slot of at least 30 minutes.');
  }

  // Pre-fetch existing slotLocks for this listing & date to narrow candidate bays
  const preLocks = await fetchListingSlotLocksForDate(params.listing.id, params.date);
  const preOccupied = new Set(preLocks.map((l) => `${l.slotIndex}:${l.bayIndex}`));

  let resolvedBayIndex = 0;
  let authoritativeTotal = params.totalPrice ?? 0;
  let paymentRecord: PaymentRecord | undefined;

  try {
    await runTransaction(db, async (tx) => {
      const listingRef = doc(db, 'parkingListings', params.listing.id);
      const listingSnap = await tx.get(listingRef);
      if (!listingSnap.exists()) {
        throw new Error('This parking listing no longer exists.');
      }

      const lData = listingSnap.data();
      const liveOwnerId = String(lData.ownerId ?? '');
      if (liveOwnerId === params.driverId) {
        throw new Error('You cannot book your own parking listing.');
      }

      const liveStatus = (lData.listingStatus as ListingStatus | undefined) ?? 'approved';
      if (
        lData.verificationStatus !== 'verified' ||
        lData.availabilityStatus !== 'available' ||
        lData.isBookable !== true ||
        lData.suspendedByAdmin === true ||
        liveStatus !== 'approved'
      ) {
        throw new Error('This parking listing is no longer approved or available for booking.');
      }

      const liveDays = Array.isArray(lData.availableDays)
        ? lData.availableDays.map(String)
        : params.listing.availableDays;
      const dayCheck = isListingOpenOnDate({ availableDays: liveDays }, params.date);
      if (!dayCheck.open) {
        throw new Error(dayCheck.reason || 'Listing is closed on the selected date.');
      }

      const liveTimeSlots = String(lData.timeSlots ?? params.listing.timeSlots ?? '24 Hours');
      const opCheck = isTimeRangeWithinOperatingHours(startMinutes, endMinutes, liveTimeSlots);
      if (!opCheck.valid) {
        throw new Error(opCheck.reason || 'Selected hours are outside operating hours.');
      }

      const liveSupported = Array.isArray(lData.supportedVehicleTypes)
        ? (lData.supportedVehicleTypes.map(String) as SupportedVehicleType[])
        : undefined;
      const liveVehicleOk = isBookingVehicleCompatible(
        {
          vehicleType: (lData.vehicleType as ParkingListing['vehicleType']) ?? 'car',
          supportedVehicleTypes: liveSupported,
        },
        params.vehicleType
      );
      if (!liveVehicleOk) {
        throw new Error('This parking space does not accommodate your selected vehicle type.');
      }

      const breakdown = calculateBookingPriceBreakdown(
        params.startTime,
        params.endTime,
        Number(lData.pricePerHour ?? params.listing.pricePerHour),
        Number(lData.pricePerDay ?? params.listing.pricePerDay)
      );
      if (!breakdown.valid) {
        throw new Error(breakdown.error || 'Invalid booking duration.');
      }
      authoritativeTotal = breakdown.totalPrice;

      const totalSpaces = Math.max(1, Math.round(Number(lData.totalSpaces ?? 1)));
      // Prioritize bays that appeared free in pre-fetch, then fall back to checking all bays inside tx
      const bayOrder: number[] = [];
      for (let b = 0; b < totalSpaces; b += 1) {
        if (slotBuckets.every((s) => !preOccupied.has(`${s}:${b}`))) {
          bayOrder.push(b);
        }
      }
      for (let b = 0; b < totalSpaces; b += 1) {
        if (!bayOrder.includes(b)) bayOrder.push(b);
      }

      let chosenBay: number | null = null;
      for (const candidateBay of bayOrder) {
        const lockSnaps = await Promise.all(
          slotBuckets.map((slotIdx) =>
            tx.get(
              doc(
                db,
                'parkingListings',
                params.listing.id,
                'slotLocks',
                `${params.date}_s${slotIdx}_b${candidateBay}`
              )
            )
          )
        );
        if (lockSnaps.every((snap) => !snap.exists())) {
          chosenBay = candidateBay;
          break;
        }
      }

      if (chosenBay === null) {
        throw new Error(
          `All ${totalSpaces} parking bay(s) on ${params.date} (${params.startTime}–${params.endTime}) are already reserved or pending approval. Please pick another time slot.`
        );
      }

      resolvedBayIndex = chosenBay;
      const [yy, mm, dd] = params.date.split('-').map(Number);
      const endHour = Math.floor(endMinutes / 60);
      const endMin = endMinutes % 60;
      const slotEndDate = new Date(yy, mm - 1, dd, endHour, endMin, 0, 0);
      const expiresAtTs = Timestamp.fromDate(slotEndDate);

      const cleanVehicleNum = params.vehicleNumber?.trim().toUpperCase().slice(0, 24);
      const maskedPhone = maskPhoneNumber(params.driverPhone);
      const primaryPhoto = (
        params.listing.photos?.[0] ||
        String(lData.imageUrl ?? params.listing.imageUrl ?? '')
      ).slice(0, 500);

      const isUpfrontPaid = Boolean(params.payUpfrontDemo);
      const paymentStatus: Booking['paymentStatus'] = isUpfrontPaid
        ? 'simulated_paid'
        : 'demo_pending';

      const bookingPayload: Record<string, unknown> = {
        bookingId,
        listingId: params.listing.id,
        listingTitle: String(lData.title ?? params.listing.title).slice(0, 120),
        listingArea: String(lData.approxArea ?? params.listing.approxArea).slice(0, 120),
        ...(primaryPhoto ? { listingPhoto: primaryPhoto } : {}),
        driverId: params.driverId,
        driverName: params.driverName.trim().slice(0, 100),
        ...(maskedPhone ? { driverPhoneMasked: maskedPhone } : {}),
        ownerId: liveOwnerId,
        listingOwnerId: liveOwnerId,
        date: params.date,
        bookingDate: params.date,
        startTime: params.startTime,
        endTime: params.endTime,
        startMinutes,
        endMinutes,
        hours: breakdown.hours,
        hourlyRate: Number(lData.pricePerHour ?? params.listing.pricePerHour),
        dailyRate: Number(lData.pricePerDay ?? params.listing.pricePerDay),
        dailyCapApplied: breakdown.dailyCapApplied,
        totalPrice: breakdown.totalPrice,
        totalAmount: breakdown.totalPrice,
        vehicleType: params.vehicleType,
        bayIndex: chosenBay,
        status: 'pending',
        bookingStatus: 'pending',
        paymentMode: 'DEMO_SIMULATED',
        paymentStatus,
        expiresAt: expiresAtTs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanVehicleNum) {
        bookingPayload.vehicleNumber = cleanVehicleNum;
        bookingPayload.vehicleRegistration = cleanVehicleNum;
      }
      if (params.notes?.trim()) {
        bookingPayload.notes = params.notes.trim().slice(0, 300);
      }

      tx.set(doc(db, 'bookings', bookingId), bookingPayload);

      for (const slotIdx of slotBuckets) {
        const lockId = `${params.date}_s${slotIdx}_b${chosenBay}`;
        tx.set(doc(db, 'parkingListings', params.listing.id, 'slotLocks', lockId), {
          listingId: params.listing.id,
          bookingId,
          date: params.date,
          slotIndex: slotIdx,
          bayIndex: chosenBay,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
      }

      if (isUpfrontPaid) {
        const payId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const refCode = `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        const payMethod = params.demoPaymentMethod ?? 'simulated_upi';
        tx.set(doc(db, 'payments', payId), {
          bookingId,
          listingId: params.listing.id,
          driverId: params.driverId,
          ownerId: liveOwnerId,
          amount: breakdown.totalPrice,
          currency: 'INR',
          method: payMethod,
          mode: 'SIMULATED',
          status: 'simulated_success',
          referenceCode: refCode,
          createdAt: serverTimestamp(),
        });
        paymentRecord = {
          id: payId,
          bookingId,
          listingId: params.listing.id,
          driverId: params.driverId,
          ownerId: liveOwnerId,
          amount: breakdown.totalPrice,
          currency: 'INR',
          method: payMethod,
          mode: 'SIMULATED',
          status: 'simulated_success',
          referenceCode: refCode,
          createdAt: new Date().toISOString(),
        };
      }
    });

    await Promise.allSettled([
      createNotification({
        userId: params.listing.ownerId,
        actorId: params.driverId,
        type: 'booking_request',
        title: 'New Parking Booking Request',
        message: `${params.driverName} requested "${params.listing.title}" on ${params.date} (${params.startTime}–${params.endTime}, Bay #${resolvedBayIndex + 1}, ₹${authoritativeTotal}).`,
        relatedId: bookingId,
      }),
      createNotification({
        userId: params.driverId,
        actorId: params.driverId,
        type: 'booking_submitted',
        title: 'Booking Request Submitted',
        message: `Your request for "${params.listing.title}" on ${params.date} (${params.startTime}–${params.endTime}) is Pending Owner Confirmation.`,
        relatedId: bookingId,
      }),
    ]);

    return {
      bookingId,
      bayIndex: resolvedBayIndex,
      totalPrice: authoritativeTotal,
      paymentRecord,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already reserved') ||
        error.message.includes('cannot book') ||
        error.message.includes('no longer') ||
        error.message.includes('outside operating hours') ||
        error.message.includes('closed on') ||
        error.message.includes('accommodate'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchDriverBookings(driverId: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), where('driverId', '==', driverId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBookingDoc(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOwnerBookings(ownerId: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBookingDoc(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllBookingsForAdmin(): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBookingDoc(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapBookingDoc(id: string, d: Record<string, unknown>): Booking {
  const status = (d.status as Booking['status']) ?? 'pending';
  return {
    id,
    bookingId: d.bookingId ? String(d.bookingId) : id,
    listingId: String(d.listingId ?? ''),
    listingTitle: String(d.listingTitle ?? ''),
    listingArea: d.listingArea ? String(d.listingArea) : undefined,
    listingPhoto: d.listingPhoto ? String(d.listingPhoto) : undefined,
    driverId: String(d.driverId ?? ''),
    driverName: String(d.driverName ?? ''),
    driverPhoneMasked: d.driverPhoneMasked ? String(d.driverPhoneMasked) : undefined,
    ownerId: String(d.ownerId ?? ''),
    listingOwnerId: d.listingOwnerId ? String(d.listingOwnerId) : String(d.ownerId ?? ''),
    date: String(d.date ?? ''),
    bookingDate: d.bookingDate ? String(d.bookingDate) : String(d.date ?? ''),
    startTime: String(d.startTime ?? ''),
    endTime: String(d.endTime ?? ''),
    startMinutes: Number(d.startMinutes ?? 0),
    endMinutes: Number(d.endMinutes ?? 0),
    hours: Number(d.hours ?? 0),
    hourlyRate: typeof d.hourlyRate === 'number' ? d.hourlyRate : undefined,
    dailyRate: typeof d.dailyRate === 'number' ? d.dailyRate : undefined,
    dailyCapApplied: typeof d.dailyCapApplied === 'boolean' ? d.dailyCapApplied : undefined,
    totalPrice: Number(d.totalPrice ?? 0),
    totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : Number(d.totalPrice ?? 0),
    vehicleType: (d.vehicleType as Booking['vehicleType']) ?? 'car',
    vehicleNumber: d.vehicleNumber ? String(d.vehicleNumber) : undefined,
    vehicleRegistration: d.vehicleRegistration
      ? String(d.vehicleRegistration)
      : d.vehicleNumber
      ? String(d.vehicleNumber)
      : undefined,
    bayIndex: typeof d.bayIndex === 'number' ? d.bayIndex : undefined,
    status,
    bookingStatus: (d.bookingStatus as Booking['status']) ?? status,
    paymentMode: d.paymentMode === 'DEMO_SIMULATED' ? 'DEMO_SIMULATED' : 'DEMO_SIMULATED',
    paymentStatus: (d.paymentStatus as Booking['paymentStatus']) ?? 'unpaid',
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    cancellationReason: d.cancellationReason ? String(d.cancellationReason) : undefined,
    notes: d.notes ? String(d.notes) : undefined,
    expiresAt: d.expiresAt ? toIsoString(d.expiresAt) : undefined,
    confirmedAt: d.confirmedAt ? toIsoString(d.confirmedAt) : undefined,
    completedAt: d.completedAt ? toIsoString(d.completedAt) : undefined,
    cancelledAt: d.cancelledAt ? toIsoString(d.cancelledAt) : undefined,
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

async function fetchSlotLockRefsForBooking(listingId: string, bookingId: string) {
  const lockQuery = query(
    collection(db, 'parkingListings', listingId, 'slotLocks'),
    where('bookingId', '==', bookingId),
    limit(60)
  );
  const snap = await getDocs(lockQuery);
  return snap.docs.map((d) => d.ref);
}

export async function ownerRespondToBooking(
  booking: Booking,
  decision: 'confirmed' | 'payment_pending' | 'rejected',
  actorId: string,
  rejectionReason?: string
): Promise<void> {
  const path = `bookings/${booking.id}`;
  const cleanReason = rejectionReason?.trim().slice(0, 300) ?? '';
  if (decision === 'rejected' && cleanReason.length < 3) {
    throw new Error('Please provide a clear rejection reason (at least 3 characters).');
  }

  try {
    const lockRefs = await fetchSlotLockRefsForBooking(booking.listingId, booking.id);
    const grantRef = doc(db, 'parkingListings', booking.listingId, 'accessGrants', booking.driverId);
    const existingGrantSnap = await getDoc(grantRef);

    if (decision === 'rejected') {
      const batch = writeBatch(db);
      batch.update(doc(db, 'bookings', booking.id), {
        status: 'rejected',
        bookingStatus: 'rejected',
        rejectionReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
      for (const ref of lockRefs) {
        batch.delete(ref);
      }
      if (existingGrantSnap.exists() && existingGrantSnap.data().bookingId === booking.id) {
        batch.delete(grantRef);
      }
      await batch.commit();

      await createNotification({
        userId: booking.driverId,
        actorId,
        type: 'booking_rejected',
        title: 'Booking Request Declined',
        message: `Your booking for "${booking.listingTitle}" on ${booking.date} was declined. Reason: ${cleanReason}`,
        relatedId: booking.id,
      });
      return;
    }

    if (decision === 'confirmed') {
      await runTransaction(db, async (tx) => {
        const listingRef = doc(db, 'parkingListings', booking.listingId);
        const bookingRef = doc(db, 'bookings', booking.id);
        const [listingSnap, bookingSnap] = await Promise.all([tx.get(listingRef), tx.get(bookingRef)]);
        if (!listingSnap.exists() || !bookingSnap.exists()) {
          throw new Error('Booking or parking listing record could not be found.');
        }
        const lData = listingSnap.data();
        const bData = bookingSnap.data();
        if (bData.status !== 'pending' && bData.status !== 'payment_pending') {
          throw new Error(`Booking cannot be confirmed from "${String(bData.status)}" status.`);
        }
        if (
          lData.verificationStatus !== 'verified' ||
          lData.availabilityStatus !== 'available' ||
          lData.suspendedByAdmin === true ||
          lData.listingStatus !== 'approved'
        ) {
          throw new Error('Cannot confirm booking because this listing is paused, unavailable, or unapproved.');
        }

        tx.update(bookingRef, {
          status: 'confirmed',
          bookingStatus: 'confirmed',
          confirmedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(grantRef, {
          driverId: booking.driverId,
          ownerId: booking.ownerId,
          bookingId: booking.id,
          grantedAt: serverTimestamp(),
        });
        for (const ref of lockRefs) {
          tx.update(ref, { status: 'confirmed' });
        }
      });

      await createNotification({
        userId: booking.driverId,
        actorId,
        type: 'booking_confirmed',
        title: 'Booking Confirmed!',
        message: `Your reservation at "${booking.listingTitle}" (${booking.date}, ${booking.startTime}–${booking.endTime}) is Confirmed. Exact address and gate instructions are now unlocked.`,
        relatedId: booking.id,
      });
      return;
    }

    // Legacy payment_pending support
    await updateDoc(doc(db, 'bookings', booking.id), {
      status: 'payment_pending',
      bookingStatus: 'payment_pending',
      updatedAt: serverTimestamp(),
    });
    await createNotification({
      userId: booking.driverId,
      actorId,
      type: 'booking_accepted',
      title: 'Booking Accepted — Demo Payment Ready',
      message: `Your request for "${booking.listingTitle}" on ${booking.date} was accepted. Complete the Demo Payment to confirm your slot.`,
      relatedId: booking.id,
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Cannot confirm') || error.message.includes('rejection reason'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeSimulatedBookingPayment(params: {
  booking: Booking;
  method: PaymentRecord['method'];
}): Promise<PaymentRecord> {
  const { booking, method } = params;
  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const referenceCode = `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const lockRefs = await fetchSlotLockRefsForBooking(booking.listingId, booking.id);
  const batch = writeBatch(db);
  batch.update(doc(db, 'bookings', booking.id), {
    status: 'confirmed',
    bookingStatus: 'confirmed',
    paymentStatus: 'simulated_paid',
    confirmedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'payments', paymentId), {
    bookingId: booking.id,
    listingId: booking.listingId,
    driverId: booking.driverId,
    ownerId: booking.ownerId,
    amount: booking.totalPrice,
    currency: 'INR',
    method,
    mode: 'SIMULATED',
    status: 'simulated_success',
    referenceCode,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'parkingListings', booking.listingId, 'accessGrants', booking.driverId), {
    driverId: booking.driverId,
    ownerId: booking.ownerId,
    bookingId: booking.id,
    grantedAt: serverTimestamp(),
  });
  for (const ref of lockRefs) {
    batch.update(ref, { status: 'confirmed' });
  }

  try {
    await batch.commit();
    await createNotification({
      userId: booking.ownerId,
      actorId: booking.driverId,
      type: 'booking_confirmed',
      title: 'Booking Confirmed (Demo Payment)',
      message: `${booking.driverName} completed Demo Payment (${referenceCode}) for "${booking.listingTitle}" on ${booking.date}.`,
      relatedId: booking.id,
    });
    return {
      id: paymentId,
      bookingId: booking.id,
      listingId: booking.listingId,
      driverId: booking.driverId,
      ownerId: booking.ownerId,
      amount: booking.totalPrice,
      currency: 'INR',
      method,
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookings/${booking.id}`);
  }
}

export async function cancelBookingAtomic(params: {
  booking: Booking;
  actorId: string;
  actorRole: 'driver' | 'owner' | 'admin';
  reason?: string;
}): Promise<void> {
  const { booking, actorId, actorRole, reason } = params;
  const check = canDriverCancelBooking(booking);
  if (!check.allowed) {
    throw new Error(check.reason || 'This booking cannot be cancelled.');
  }

  const cleanReason =
    reason?.trim().slice(0, 300) ||
    (actorRole === 'owner'
      ? 'Cancelled by parking owner'
      : actorRole === 'admin'
      ? 'Cancelled by administrator'
      : 'Cancelled by driver');

  const path = `bookings/${booking.id}`;
  try {
    const lockRefs = await fetchSlotLockRefsForBooking(booking.listingId, booking.id);
    const grantRef = doc(db, 'parkingListings', booking.listingId, 'accessGrants', booking.driverId);
    const grantSnap = await getDoc(grantRef);

    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.id), {
      status: 'cancelled',
      bookingStatus: 'cancelled',
      cancellationReason: cleanReason,
      cancelledAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    for (const ref of lockRefs) {
      batch.delete(ref);
    }
    if (grantSnap.exists() && grantSnap.data().bookingId === booking.id) {
      batch.delete(grantRef);
    }
    await batch.commit();

    const notifyTarget = actorRole === 'owner' ? booking.driverId : booking.ownerId;
    await createNotification({
      userId: notifyTarget,
      actorId,
      type: 'booking_cancelled',
      title: 'Booking Cancelled',
      message: `Booking for "${booking.listingTitle}" on ${booking.date} (${booking.startTime}–${booking.endTime}) was cancelled (${cleanReason}). The parking slot has been released.`,
      relatedId: booking.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeBookingAtomic(params: {
  booking: Booking;
  ownerId: string;
}): Promise<void> {
  const { booking, ownerId } = params;
  if (booking.status !== 'confirmed') {
    throw new Error('Only confirmed bookings can be marked as completed.');
  }
  const path = `bookings/${booking.id}`;
  try {
    const lockRefs = await fetchSlotLockRefsForBooking(booking.listingId, booking.id);
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.id), {
      status: 'completed',
      bookingStatus: 'completed',
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    for (const ref of lockRefs) {
      batch.delete(ref);
    }
    await batch.commit();

    await createNotification({
      userId: booking.driverId,
      actorId: ownerId,
      type: 'booking_completed',
      title: 'Parking Session Completed',
      message: `Your parking session at "${booking.listingTitle}" on ${booking.date} has been marked Completed. Thank you for using SidePark AI!`,
      relatedId: booking.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function expireStalePendingBookings(
  bookings: Booking[],
  actorId: string
): Promise<number> {
  const stale = bookings.filter((b) => isBookingExpired(b));
  let count = 0;
  for (const b of stale) {
    try {
      const lockRefs = await fetchSlotLockRefsForBooking(b.listingId, b.id);
      const batch = writeBatch(db);
      batch.update(doc(db, 'bookings', b.id), {
        status: 'expired',
        bookingStatus: 'expired',
        updatedAt: serverTimestamp(),
      });
      for (const ref of lockRefs) {
        batch.delete(ref);
      }
      await batch.commit();
      count += 1;
      await createNotification({
        userId: b.driverId,
        actorId,
        type: 'booking_expired',
        title: 'Booking Request Expired',
        message: `Your unconfirmed booking request for "${b.listingTitle}" on ${b.date} (${b.startTime}–${b.endTime}) expired after the scheduled slot ended.`,
        relatedId: b.id,
      }).catch(() => {});
    } catch {
      // Skip non-fatal expiration failure on individual records
    }
  }
  return count;
}

export async function updateBookingStatus(
  bookingId: string,
  status: 'completed' | 'cancelled'
): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status,
      bookingStatus: status,
      ...(status === 'completed' ? { completedAt: serverTimestamp() } : { cancelledAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserPayments(uid: string, asOwner = false): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q = query(
      collection(db, path),
      where(asOwner ? 'ownerId' : 'driverId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          bookingId: String(data.bookingId),
          listingId: String(data.listingId),
          driverId: String(data.driverId),
          ownerId: String(data.ownerId),
          amount: Number(data.amount ?? 0),
          currency: 'INR' as const,
          method: data.method as PaymentRecord['method'],
          mode: 'SIMULATED' as const,
          status: 'simulated_success' as const,
          referenceCode: String(data.referenceCode),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSavedParking(userId: string): Promise<SavedParkingRecord[]> {
  const path = 'savedParking';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        listingId: String(data.listingId),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSavedParking(userId: string, listingId: string, currentlySaved: boolean): Promise<boolean> {
  const savedId = `${userId}_${listingId}`;
  const path = `savedParking/${savedId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedParking', savedId));
      return false;
    } else {
      await setDoc(doc(db, 'savedParking', savedId), {
        userId,
        listingId,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createParkingReport(params: {
  listing: ParkingListing;
  userId: string;
  userName: string;
  reportType: ParkingReport['reportType'];
  details?: string;
}): Promise<string> {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `parkingReports/${id}`;
  try {
    await setDoc(doc(db, 'parkingReports', id), {
      listingId: params.listing.id,
      listingTitle: params.listing.title.slice(0, 120),
      userId: params.userId,
      userName: params.userName.slice(0, 100),
      reportType: params.reportType,
      ...(params.details?.trim() ? { details: params.details.trim().slice(0, 400) } : {}),
      approxArea: params.listing.approxArea.slice(0, 120),
      latitude: params.listing.latitude,
      longitude: params.listing.longitude,
      moderationStatus: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchApprovedReports(): Promise<ParkingReport[]> {
  if (!isFirebaseConfigured || !db) {
    return [];
  }
  const path = 'parkingReports';
  try {
    const q = query(collection(db, path), where('moderationStatus', '==', 'approved'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapReportDoc(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllReportsForAdmin(): Promise<ParkingReport[]> {
  const path = 'parkingReports';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapReportDoc(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapReportDoc(id: string, d: Record<string, unknown>): ParkingReport {
  return {
    id,
    listingId: String(d.listingId ?? ''),
    listingTitle: String(d.listingTitle ?? ''),
    userId: String(d.userId ?? ''),
    userName: String(d.userName ?? ''),
    reportType: (d.reportType as ParkingReport['reportType']) ?? 'other',
    details: d.details ? String(d.details) : undefined,
    approxArea: String(d.approxArea ?? 'Nagpur'),
    latitude: Number(d.latitude ?? 21.1458),
    longitude: Number(d.longitude ?? 79.0882),
    moderationStatus: (d.moderationStatus as ParkingReport['moderationStatus']) ?? 'pending',
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

export async function adminModerateListing(params: {
  listing: ParkingListing;
  decision: 'approved' | 'rejected' | 'suspended';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  const cleanReason = params.rejectionReason?.trim().slice(0, 300) ?? '';
  if ((params.decision === 'rejected' || params.decision === 'suspended') && cleanReason.length < 3) {
    throw new Error('Please enter a clear reason (at least 3 characters) before rejecting or suspending a listing.');
  }

  const batch = writeBatch(db);
  const listingRef = doc(db, 'parkingListings', params.listing.id);

  if (params.decision === 'approved') {
    batch.update(listingRef, {
      listingStatus: 'approved',
      verificationStatus: 'verified',
      availabilityStatus: 'available',
      availableSpaces:
        params.listing.availableSpaces > 0
          ? Math.min(params.listing.availableSpaces, params.listing.totalSpaces)
          : params.listing.totalSpaces,
      isBookable: params.listing.category !== 'public',
      rejectionReason: deleteField(),
      suspendedByAdmin: false,
      updatedAt: serverTimestamp(),
    });
  } else if (params.decision === 'rejected') {
    batch.update(listingRef, {
      listingStatus: 'rejected',
      verificationStatus: 'rejected',
      isBookable: false,
      suspendedByAdmin: false,
      rejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
  } else {
    // suspended
    batch.update(listingRef, {
      listingStatus: 'paused',
      verificationStatus: 'rejected',
      availabilityStatus: 'occupied',
      isBookable: false,
      suspendedByAdmin: true,
      rejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
  }

  const actionName =
    params.decision === 'approved'
      ? 'APPROVE_LISTING'
      : params.decision === 'rejected'
      ? 'REJECT_LISTING'
      : 'SUSPEND_LISTING';
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  batch.set(doc(db, 'adminLogs', logId), {
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    action: actionName,
    targetType: 'listing',
    targetId: params.listing.id,
    details: `Listing "${params.listing.title}" marked ${params.decision}${cleanReason ? ` (${cleanReason})` : ''}.`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await createNotification({
      userId: params.listing.ownerId,
      actorId: params.adminId,
      type: params.decision === 'approved' ? 'listing_approved' : 'listing_rejected',
      title:
        params.decision === 'approved'
          ? 'Parking Listing Approved'
          : params.decision === 'suspended'
          ? 'Parking Listing Suspended by Admin'
          : 'Parking Listing Rejected',
      message:
        params.decision === 'approved'
          ? `Your parking space "${params.listing.title}" is now approved and visible to Nagpur drivers.`
          : params.decision === 'suspended'
          ? `Your parking space "${params.listing.title}" was suspended by an Admin. Reason: ${cleanReason}`
          : `Your parking space "${params.listing.title}" was not approved. Reason: ${cleanReason}`,
      relatedId: params.listing.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `parkingListings/${params.listing.id}`);
  }
}

export async function adminVerifyListing(params: {
  listing: ParkingListing;
  decision: 'verified' | 'rejected';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  return adminModerateListing({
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
  const batch = writeBatch(db);
  batch.update(doc(db, 'parkingReports', params.report.id), {
    moderationStatus: params.decision,
    updatedAt: serverTimestamp(),
  });
  if (params.decision === 'approved' && (params.report.reportType === 'available' || params.report.reportType === 'occupied')) {
    batch.update(doc(db, 'parkingListings', params.report.listingId), {
      availabilityStatus: params.report.reportType,
      updatedAt: serverTimestamp(),
    });
  }
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  batch.set(doc(db, 'adminLogs', logId), {
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    action: params.decision === 'approved' ? 'APPROVE_REPORT' : 'DISMISS_REPORT',
    targetType: 'report',
    targetId: params.report.id,
    details: `Report (${params.report.reportType}) on "${params.report.listingTitle}" marked ${params.decision}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    await createNotification({
      userId: params.report.userId,
      actorId: params.adminId,
      type: 'report_update',
      title: 'Community Report Reviewed',
      message: `Your report for "${params.report.listingTitle}" was ${params.decision}.`,
      relatedId: params.report.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `parkingReports/${params.report.id}`);
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const roleVal = (data.role as UserProfile['role']) ?? 'user';
      const isDriver = data.isDriver !== undefined ? Boolean(data.isDriver) : true;
      const isOwner = Boolean(data.isOwner);
      return {
        uid: String(data.uid),
        fullName: String(data.fullName ?? ''),
        email: String(data.email ?? ''),
        phone: data.phone ? String(data.phone) : undefined,
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        isDriver,
        isOwner,
        role: roleVal,
        roles: Array.isArray(data.roles)
          ? (data.roles.map(String) as UserRoleName[])
          : deriveUserRoles({ isDriver, isOwner, role: roleVal }),
        accountStatus: (data.accountStatus as AccountStatus) ?? 'active',
        suspensionReason: data.suspensionReason ? String(data.suspensionReason) : undefined,
        ownerStatus: (data.ownerStatus as OwnerVerificationStatus) ?? (isOwner ? 'verified' : 'none'),
        preferredVehicle: (data.preferredVehicle as 'car' | 'bike') ?? 'car',
        city: String(data.city ?? 'Nagpur'),
        notificationsEnabled: Boolean(data.notificationsEnabled),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminLogs(): Promise<AdminLog[]> {
  const path = 'adminLogs';
  try {
    const q = query(collection(db, path), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          adminId: String(data.adminId),
          adminEmail: String(data.adminEmail),
          action: String(data.action),
          targetType: data.targetType as AdminLog['targetType'],
          targetId: String(data.targetId),
          details: data.details ? String(data.details) : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllPaymentsForAdmin(): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          bookingId: String(data.bookingId ?? ''),
          listingId: String(data.listingId ?? ''),
          driverId: String(data.driverId ?? ''),
          ownerId: String(data.ownerId ?? ''),
          amount: Number(data.amount ?? 0),
          currency: 'INR' as const,
          method: (data.method as PaymentRecord['method']) ?? 'simulated_upi',
          mode: 'SIMULATED' as const,
          status: 'simulated_success' as const,
          referenceCode: String(data.referenceCode ?? ''),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPlatformSettingsForAdmin(): Promise<PlatformSettings | null> {
  const path = 'platformSettings/finance';
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'finance'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      commissionRatePercent:
        typeof data.commissionRatePercent === 'number' ? data.commissionRatePercent : null,
      updatedBy: String(data.updatedBy ?? ''),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  ensureFirebaseConfigured();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  const token = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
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
  const headers = await getAdminAuthHeaders();
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  const url = `/api/admin/analytics${qs.toString() ? `?${qs.toString()}` : ''}`;

  const resp = await fetch(url, { headers });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(payload.error || `Admin analytics request failed (${resp.status}).`);
  }
  return payload;
}

export async function adminModerateUserStatusViaApi(params: {
  uid: string;
  nextStatus: 'active' | 'suspended';
  reason: string;
}): Promise<void> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch(`/api/admin/users/${encodeURIComponent(params.uid)}/status`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      nextStatus: params.nextStatus,
      reason: params.reason,
    }),
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(payload.error || 'Unable to update user status.');
  }
}

export async function adminModerateBookingViaApi(params: {
  bookingId: string;
  action: 'cancelled' | 'completed' | 'expired';
  reason: string;
}): Promise<void> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch(`/api/admin/bookings/${encodeURIComponent(params.bookingId)}/moderate`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: params.action,
      reason: params.reason,
    }),
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(payload.error || 'Unable to moderate booking.');
  }
}

export async function adminSaveCommissionViaApi(commissionRatePercent: number | null): Promise<void> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/settings/commission', {
    method: 'POST',
    headers,
    body: JSON.stringify({ commissionRatePercent }),
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(payload.error || 'Unable to save platform commission settings.');
  }
}

export async function downloadAdminCsvViaApi(params: {
  type: AdminCsvReportType;
  startDate?: string;
  endDate?: string;
}): Promise<{ filename: string; rowCount: number }> {
  ensureFirebaseConfigured();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  const token = await currentUser.getIdToken();
  const qs = new URLSearchParams({ type: params.type });
  if (params.startDate) qs.set('startDate', params.startDate);
  if (params.endDate) qs.set('endDate', params.endDate);

  const resp = await fetch(`/api/admin/export-csv?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    const payload = await resp.json().catch(() => ({}));
    throw new Error(payload.error || `CSV export failed (${resp.status}).`);
  }

  const csvText = await resp.text();
  const disp = resp.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `sidepark-${params.type}.csv`;
  const rowCount = Number(resp.headers.get('X-Export-Row-Count') ?? '0');

  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { filename, rowCount };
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
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/insights-summary', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      startDate: params?.startDate ?? '',
      endDate: params?.endDate ?? '',
    }),
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(payload.error || 'Unable to generate AI executive summary.');
  }
  return payload;
}
