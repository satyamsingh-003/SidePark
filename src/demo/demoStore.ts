/**
 * LocalStorage-backed demo persistence & simulated auth engine.
 *
 * STRICTLY FOR FRONTEND PROTOTYPE DEMONSTRATION.
 * Separated from real backend/Firebase integrations so the app runs cleanly
 * with zero API keys, zero environment variables, and zero external requests.
 */

import {
  createInitialDemoState,
  encodeDemoToken,
  type DemoDatabaseState,
} from './demoSeed';
import type {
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
} from '../types/parking';
import {
  buildAnonymizedMetricsForGeminiSummary,
  computeAdminAnalyticsBundle,
  generateSanitizedAdminCsv,
} from '../utils/adminAnalytics';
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

const DB_STORAGE_KEY = 'sidepark_ai_demo_state_v1';
const SESSION_LOCAL_KEY = 'sidepark_ai_demo_session_v1';
const SESSION_TEMP_KEY = 'sidepark_ai_demo_session_temp_v1';

export interface DemoAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  phoneNumber: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  getIdTokenResult: () => Promise<{ claims: Record<string, unknown> }>;
  reload: () => Promise<void>;
}

type AuthListener = (user: DemoAuthUser | null) => void;
const authListeners = new Set<AuthListener>();
let memoryState: DemoDatabaseState | null = null;
let rememberSessionPref = true;
const pendingSignupEmails = new Set<string>();

function safeStorageGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeStorageSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

function safeStorageRemove(storage: Storage | undefined, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function getLocalStorage(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function getSessionStorage(): Storage | undefined {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined;
}

function readState(): DemoDatabaseState {
  if (memoryState) return memoryState;
  const raw = safeStorageGet(getLocalStorage(), DB_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DemoDatabaseState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.users) && Array.isArray(parsed.listings)) {
        memoryState = parsed;
        return memoryState;
      }
    } catch {
      // Fall back to fresh seed
    }
  }
  const initial = createInitialDemoState();
  memoryState = initial;
  persistState(initial);
  return memoryState;
}

function persistState(state: DemoDatabaseState): void {
  memoryState = state;
  safeStorageSet(getLocalStorage(), DB_STORAGE_KEY, JSON.stringify(state));
}

function readSessionUid(): string | null {
  return (
    safeStorageGet(getSessionStorage(), SESSION_TEMP_KEY) ||
    safeStorageGet(getLocalStorage(), SESSION_LOCAL_KEY) ||
    null
  );
}

function writeSessionUid(uid: string | null, persist = rememberSessionPref): void {
  safeStorageRemove(getLocalStorage(), SESSION_LOCAL_KEY);
  safeStorageRemove(getSessionStorage(), SESSION_TEMP_KEY);
  if (uid) {
    if (persist) {
      safeStorageSet(getLocalStorage(), SESSION_LOCAL_KEY, uid);
    } else {
      safeStorageSet(getSessionStorage(), SESSION_TEMP_KEY, uid);
    }
  }
}

function toDemoAuthUser(profile: UserProfile | null): DemoAuthUser | null {
  if (!profile) return null;
  const isAdmin = profile.role === 'admin' || profile.roles.includes('admin');
  return {
    uid: profile.uid,
    email: profile.email || null,
    displayName: profile.fullName || null,
    phoneNumber: profile.phone || null,
    photoURL: profile.photoUrl || null,
    emailVerified: Boolean(profile.emailVerified ?? true),
    getIdToken: async () => `demo-token-${profile.uid}`,
    getIdTokenResult: async () => ({
      claims: {
        email_verified: Boolean(profile.emailVerified ?? true),
        admin: isAdmin,
        demo: true,
      },
    }),
    reload: async () => {},
  };
}

function emitAuthChange(): void {
  const user = getDemoCurrentUser();
  for (const listener of authListeners) {
    listener(user);
  }
}

export function getDemoCurrentUser(): DemoAuthUser | null {
  const uid = readSessionUid();
  if (!uid) return null;
  const state = readState();
  const profile = state.users.find((u) => u.uid === uid) ?? null;
  return toDemoAuthUser(profile);
}

export function subscribeDemoAuth(callback: AuthListener): () => void {
  authListeners.add(callback);
  const current = getDemoCurrentUser();
  setTimeout(() => {
    if (authListeners.has(callback)) {
      callback(current);
    }
  }, 0);
  return () => {
    authListeners.delete(callback);
  };
}

export function setDemoAuthPersistence(rememberMe: boolean): void {
  rememberSessionPref = rememberMe;
  const activeUid = readSessionUid();
  if (activeUid) {
    writeSessionUid(activeUid, rememberMe);
  }
}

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

export async function demoSignInWithGoogle(): Promise<UserProfile> {
  const state = readState();
  const driver =
    state.users.find((u) => u.uid === 'demo_user_driver') ?? state.users[0];
  writeSessionUid(driver.uid, rememberSessionPref);
  emitAuthChange();
  return { ...driver };
}

export async function demoSignInWithEmail(email: string, password: string): Promise<UserProfile> {
  const state = readState();
  const normalizedEmail = email.trim().toLowerCase();
  const cred = state.credentials.find((c) => c.email.toLowerCase() === normalizedEmail);
  const profile = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (!profile) {
    const err = new Error('No demo account found for that email. Try driver@sidepark.demo, owner@sidepark.demo, admin@sidepark.demo, or create a new account.');
    (err as { code?: string }).code = 'auth/user-not-found';
    throw err;
  }

  if (cred && cred.demoPassToken !== encodeDemoToken(password)) {
    const err = new Error('Incorrect password for this demo account. Use "demo123" for pre-seeded demo accounts.');
    (err as { code?: string }).code = 'auth/invalid-credential';
    throw err;
  }

  if (profile.accountStatus === 'suspended') {
    const err = new Error('This demo account is currently suspended.');
    (err as { code?: string }).code = 'auth/user-disabled';
    throw err;
  }

  writeSessionUid(profile.uid, rememberSessionPref);
  emitAuthChange();
  return { ...profile };
}

export async function demoSignUpWithEmail(params: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<UserProfile> {
  const state = readState();
  const normalizedEmail = params.email.trim().toLowerCase();
  const exists = state.users.some((u) => u.email.toLowerCase() === normalizedEmail);
  if (exists) {
    const err = new Error('An account with this email already exists in local demo storage.');
    (err as { code?: string }).code = 'auth/email-already-in-use';
    throw err;
  }

  const now = new Date().toISOString();
  const uid = `demo_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const profile: UserProfile = {
    uid,
    fullName: params.fullName.trim().slice(0, 100) || 'SidePark Demo User',
    email: params.email.trim().slice(0, 160),
    phone: params.phone?.trim().slice(0, 24) || undefined,
    isDriver: true,
    isOwner: false,
    role: 'user',
    roles: ['driver'],
    accountStatus: 'pending_verification',
    ownerStatus: 'none',
    emailVerified: false,
    preferredVehicle: 'car',
    city: 'Nagpur',
    notificationsEnabled: true,
    createdAt: now,
    updatedAt: now,
  };

  state.users.unshift(profile);
  state.credentials.push({
    uid,
    email: normalizedEmail,
    demoPassToken: encodeDemoToken(params.password),
  });
  persistState(state);

  writeSessionUid(uid, rememberSessionPref);
  emitAuthChange();
  return { ...profile };
}

export async function demoSignInWithPhone(phone: string): Promise<UserProfile> {
  const state = readState();
  const cleanPhone = phone.trim();
  let profile = state.users.find((u) => u.phone === cleanPhone);
  if (!profile) {
    const now = new Date().toISOString();
    const uid = `demo_phone_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    profile = {
      uid,
      fullName: `Demo Driver (${cleanPhone.slice(-4)})`,
      email: `${uid}@phone.sidepark.demo`,
      phone: cleanPhone,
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
      createdAt: now,
      updatedAt: now,
    };
    state.users.unshift(profile);
    persistState(state);
  }
  writeSessionUid(profile.uid, rememberSessionPref);
  emitAuthChange();
  return { ...profile };
}

export async function demoSendPasswordReset(_email: string): Promise<void> {
  // Simulated password reset notification only — no external email sent in prototype mode.
}

export async function demoVerifyCurrentUserEmail(): Promise<UserProfile | null> {
  const uid = readSessionUid();
  if (!uid) return null;
  const state = readState();
  const idx = state.users.findIndex((u) => u.uid === uid);
  if (idx === -1) return null;
  state.users[idx] = {
    ...state.users[idx],
    emailVerified: true,
    accountStatus:
      state.users[idx].accountStatus === 'pending_verification'
        ? 'active'
        : state.users[idx].accountStatus,
    updatedAt: new Date().toISOString(),
  };
  persistState(state);
  emitAuthChange();
  return { ...state.users[idx] };
}

export async function demoSignOut(): Promise<void> {
  writeSessionUid(null);
  emitAuthChange();
}

export function resetDemoData(): void {
  const fresh = createInitialDemoState();
  persistState(fresh);
  writeSessionUid(null);
  emitAuthChange();
}

export async function demoEnsureUserProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  emailVerified?: boolean;
}): Promise<UserProfile> {
  const state = readState();
  const existing = state.users.find((u) => u.uid === params.uid);
  if (existing) {
    const next: UserProfile = {
      ...existing,
      fullName: existing.fullName || params.fullName,
      phone: existing.phone || params.phone,
      photoUrl: existing.photoUrl || params.photoUrl,
      emailVerified: params.emailVerified ?? existing.emailVerified,
      accountStatus:
        existing.accountStatus === 'pending_verification' && params.emailVerified
          ? 'active'
          : existing.accountStatus,
      updatedAt: new Date().toISOString(),
    };
    const idx = state.users.findIndex((u) => u.uid === params.uid);
    state.users[idx] = next;
    persistState(state);
    return { ...next };
  }

  const now = new Date().toISOString();
  const created: UserProfile = {
    uid: params.uid,
    fullName: params.fullName.trim().slice(0, 100) || 'SidePark Demo User',
    email: params.email.trim().slice(0, 160),
    phone: params.phone?.trim().slice(0, 24) || undefined,
    photoUrl: params.photoUrl?.trim().slice(0, 500) || undefined,
    isDriver: true,
    isOwner: false,
    role: 'user',
    roles: ['driver'],
    accountStatus: params.emailVerified === false ? 'pending_verification' : 'active',
    ownerStatus: 'none',
    emailVerified: params.emailVerified ?? true,
    preferredVehicle: 'car',
    city: 'Nagpur',
    notificationsEnabled: true,
    createdAt: now,
    updatedAt: now,
  };
  state.users.unshift(created);
  persistState(state);
  return { ...created };
}

export async function demoUpdateUserProfileSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'fullName' | 'phone' | 'photoUrl' | 'preferredVehicle' | 'notificationsEnabled' | 'city'
    >
  >
): Promise<void> {
  const state = readState();
  const idx = state.users.findIndex((u) => u.uid === uid);
  if (idx === -1) return;
  state.users[idx] = {
    ...state.users[idx],
    ...(updates.fullName !== undefined ? { fullName: updates.fullName.trim().slice(0, 100) } : {}),
    ...(updates.phone !== undefined ? { phone: updates.phone.trim().slice(0, 24) } : {}),
    ...(updates.photoUrl !== undefined ? { photoUrl: updates.photoUrl.trim().slice(0, 500) } : {}),
    ...(updates.preferredVehicle !== undefined ? { preferredVehicle: updates.preferredVehicle } : {}),
    ...(updates.notificationsEnabled !== undefined ? { notificationsEnabled: Boolean(updates.notificationsEnabled) } : {}),
    ...(updates.city !== undefined ? { city: updates.city.trim().slice(0, 64) } : {}),
    updatedAt: new Date().toISOString(),
  };
  persistState(state);
}

export async function demoFetchUserOwnerApplication(userId: string): Promise<OwnerApplication | null> {
  const state = readState();
  const found = state.ownerApplications.find((a) => a.userId === userId);
  return found ? { ...found } : null;
}

export async function demoFetchAllOwnerApplicationsForAdmin(): Promise<OwnerApplication[]> {
  const state = readState();
  return [...state.ownerApplications].sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (b.status === 'pending' && a.status !== 'pending') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function demoSubmitOwnerApplication(params: {
  user: UserProfile;
  propertyType: 'residential' | 'commercial';
  parkingCapacity: number;
  propertyAddress: string;
  contactPhone: string;
  city: string;
  ownershipConfirmed: boolean;
  notes?: string;
}): Promise<OwnerApplication> {
  const state = readState();
  const now = new Date().toISOString();
  const idx = state.ownerApplications.findIndex((a) => a.userId === params.user.uid);
  const application: OwnerApplication = {
    id: idx >= 0 ? state.ownerApplications[idx].id : params.user.uid,
    userId: params.user.uid,
    applicantName: params.user.fullName.trim().slice(0, 100),
    applicantEmail: params.user.email.trim().slice(0, 160),
    contactPhone: params.contactPhone.trim().slice(0, 24),
    propertyType: params.propertyType,
    parkingCapacity: Math.max(1, Math.round(params.parkingCapacity)),
    propertyAddress: params.propertyAddress.trim().slice(0, 300),
    city: params.city.trim().slice(0, 64),
    ownershipConfirmed: params.ownershipConfirmed,
    notes: params.notes?.trim().slice(0, 400),
    status: 'pending',
    createdAt: idx >= 0 ? state.ownerApplications[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) {
    state.ownerApplications[idx] = application;
  } else {
    state.ownerApplications.unshift(application);
  }
  const userIdx = state.users.findIndex((u) => u.uid === params.user.uid);
  if (userIdx >= 0 && !state.users[userIdx].isOwner) {
    state.users[userIdx] = {
      ...state.users[userIdx],
      ownerStatus: 'pending_verification',
      updatedAt: now,
    };
  }
  persistState(state);
  return { ...application };
}

export async function demoAdminReviewOwnerApplication(params: {
  application: OwnerApplication;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  const state = readState();
  const now = new Date().toISOString();
  const appIdx = state.ownerApplications.findIndex((a) => a.id === params.application.id);
  if (appIdx >= 0) {
    state.ownerApplications[appIdx] = {
      ...state.ownerApplications[appIdx],
      status: params.decision,
      reviewedBy: params.adminId,
      reviewedAt: now,
      rejectionReason: params.decision === 'rejected' ? params.rejectionReason?.trim().slice(0, 300) : undefined,
      updatedAt: now,
    };
  }
  const userIdx = state.users.findIndex((u) => u.uid === params.application.userId);
  if (userIdx >= 0) {
    const u = state.users[userIdx];
    const nextIsOwner = params.decision === 'approved';
    const nextOwnerStatus: OwnerVerificationStatus = nextIsOwner ? 'verified' : 'rejected';
    state.users[userIdx] = {
      ...u,
      isOwner: nextIsOwner,
      ownerStatus: nextOwnerStatus,
      roles: deriveUserRoles({ isDriver: u.isDriver, isOwner: nextIsOwner, role: u.role }),
      updatedAt: now,
    };
  }
  pushLog(state, {
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    action: params.decision === 'approved' ? 'APPROVE_OWNER_APP' : 'REJECT_OWNER_APP',
    targetType: 'owner_application',
    targetId: params.application.id,
    details: `Owner application for ${params.application.applicantName} (${params.application.propertyType}, ${params.application.parkingCapacity} bays) ${params.decision}.`,
  });
  pushNotification(state, {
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
  persistState(state);
}

function pushLog(
  state: DemoDatabaseState,
  entry: Omit<AdminLog, 'id' | 'createdAt'>
): void {
  state.adminLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
}

function pushNotification(
  state: DemoDatabaseState,
  entry: Omit<AppNotification, 'id' | 'read' | 'createdAt' | 'updatedAt'>
): void {
  const now = new Date().toISOString();
  state.notifications.unshift({
    id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
    read: false,
    createdAt: now,
    updatedAt: now,
  });
}

export async function demoUploadListingPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (JPG, PNG, WebP) can be uploaded.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Each parking photo must be 5 MB or smaller.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function demoFetchVerifiedListings(): Promise<ParkingListing[]> {
  const state = readState();
  return state.listings
    .filter((l) => getEffectiveListingStatus(l) === 'approved')
    .map((l) => ({ ...l }));
}

export async function demoFetchOwnerListings(ownerId: string): Promise<ParkingListing[]> {
  const state = readState();
  return state.listings
    .filter((l) => l.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((l) => ({ ...l }));
}

export async function demoFetchAllListingsForAdmin(): Promise<ParkingListing[]> {
  const state = readState();
  return [...state.listings]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((l) => ({ ...l }));
}

export async function demoCreateParkingListing(params: {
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
  const state = readState();
  const listingId = params.listingId || `sp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const cleanSupported: SupportedVehicleType[] =
    params.supportedVehicleTypes && params.supportedVehicleTypes.length > 0
      ? params.supportedVehicleTypes.slice(0, 3)
      : getEffectiveSupportedVehicles({ vehicleType: params.vehicleType ?? 'car' });
  const fallbackPhoto = '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg';
  const cleanPhotos = (
    params.photos && params.photos.length > 0 ? params.photos : [params.imageUrl || fallbackPhoto]
  )
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 6);
  const cleanSpaces = Math.max(1, Math.round(params.totalSpaces));
  const nextStatus: ListingStatus =
    params.listingStatus === 'draft' ? 'draft' : 'pending_approval';

  const listing: ParkingListing = {
    id: listingId,
    ownerId: params.ownerId,
    ownerName: params.ownerName.trim().slice(0, 100),
    title: params.title.trim().slice(0, 120),
    description: params.description.trim().slice(0, 800),
    category: 'private',
    propertyType: params.propertyType,
    parkingType: params.parkingType,
    vehicleType: deriveLegacyVehicleType(cleanSupported),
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
    imageUrl: cleanPhotos[0] || fallbackPhoto,
    photos: cleanPhotos,
    securityFeatures: (params.securityFeatures ?? []).map((s) => s.trim().slice(0, 64)).filter(Boolean),
    availableDays: params.availableDays.length > 0 ? params.availableDays.slice(0, 7) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    timeSlots: params.timeSlots.trim().slice(0, 100),
    verificationStatus: 'pending',
    ownerConfirmedRights: params.ownerConfirmedRights,
    isBookable: false,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };

  state.listings.unshift(listing);
  state.privateAccess[listingId] = {
    listingId,
    ownerId: params.ownerId,
    exactAddress: params.exactAddress.trim().slice(0, 250),
    accessInstructions: params.accessInstructions.trim().slice(0, 400),
    updatedAt: now,
  };
  persistState(state);
  return listingId;
}

export async function demoUpdateOwnerParkingListing(params: {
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
  const state = readState();
  const idx = state.listings.findIndex((l) => l.id === params.listing.id);
  if (idx === -1) return;
  const now = new Date().toISOString();
  const cleanSupported =
    params.supportedVehicleTypes.length > 0
      ? params.supportedVehicleTypes.slice(0, 3)
      : (['car'] as SupportedVehicleType[]);
  const fallbackPhoto = '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg';
  const cleanPhotos = (params.photos.length > 0 ? params.photos : [fallbackPhoto]).slice(0, 6);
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

  state.listings[idx] = {
    ...state.listings[idx],
    title: params.title.trim().slice(0, 120),
    description: params.description.trim().slice(0, 800),
    propertyType: params.propertyType,
    parkingType: params.parkingType,
    vehicleType: deriveLegacyVehicleType(cleanSupported),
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
    imageUrl: cleanPhotos[0] || fallbackPhoto,
    photos: cleanPhotos,
    securityFeatures: params.securityFeatures.map((s) => s.trim().slice(0, 64)).filter(Boolean),
    availableDays: params.availableDays.length > 0 ? params.availableDays.slice(0, 7) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    timeSlots: params.timeSlots.trim().slice(0, 100),
    verificationStatus: nextVerificationStatus,
    isBookable: nextBookable,
    rejectionReason: undefined,
    suspendedByAdmin: undefined,
    updatedAt: now,
  };

  state.privateAccess[params.listing.id] = {
    listingId: params.listing.id,
    ownerId: params.listing.ownerId,
    exactAddress: params.exactAddress.trim().slice(0, 250),
    accessInstructions: params.accessInstructions.trim().slice(0, 400),
    updatedAt: now,
  };
  persistState(state);
}

export async function demoOwnerChangeListingStatus(
  listing: ParkingListing,
  nextStatus: ListingStatus
): Promise<void> {
  const check = canOwnerTransitionListingStatus(listing, nextStatus);
  if (!check.allowed) {
    throw new Error(check.reason || 'Status transition is not allowed.');
  }
  const state = readState();
  const idx = state.listings.findIndex((l) => l.id === listing.id);
  if (idx === -1) return;
  const now = new Date().toISOString();
  const current = state.listings[idx];

  if (nextStatus === 'approved') {
    state.listings[idx] = {
      ...current,
      listingStatus: 'approved',
      verificationStatus: 'verified',
      availabilityStatus: 'available',
      isBookable: true,
      availableSpaces:
        current.availableSpaces > 0
          ? Math.min(current.availableSpaces, current.totalSpaces)
          : current.totalSpaces,
      rejectionReason: undefined,
      suspendedByAdmin: undefined,
      updatedAt: now,
    };
  } else if (nextStatus === 'paused' || nextStatus === 'unavailable') {
    state.listings[idx] = {
      ...current,
      listingStatus: nextStatus,
      verificationStatus: 'verified',
      availabilityStatus: 'occupied',
      isBookable: false,
      rejectionReason: undefined,
      suspendedByAdmin: undefined,
      updatedAt: now,
    };
  } else {
    state.listings[idx] = {
      ...current,
      listingStatus: nextStatus,
      verificationStatus: 'pending',
      availabilityStatus: nextStatus === 'draft' ? 'unknown' : 'available',
      isBookable: false,
      rejectionReason: undefined,
      suspendedByAdmin: undefined,
      updatedAt: now,
    };
  }
  persistState(state);
}

export async function demoUpdateOwnerListing(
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
  const state = readState();
  const idx = state.listings.findIndex((l) => l.id === listingId);
  if (idx === -1) return;
  state.listings[idx] = {
    ...state.listings[idx],
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  persistState(state);
}

export async function demoDeleteOwnerListing(listingId: string): Promise<void> {
  const state = readState();
  state.listings = state.listings.filter((l) => l.id !== listingId);
  delete state.privateAccess[listingId];
  persistState(state);
}

export async function demoFetchPrivateListingAccess(
  listingId: string
): Promise<PrivateListingAccess | null> {
  const state = readState();
  const access = state.privateAccess[listingId];
  if (!access) return null;

  const activeUser = getDemoCurrentUser();
  if (!activeUser) return null;
  const profile = state.users.find((u) => u.uid === activeUser.uid);
  const isAdmin = profile?.role === 'admin' || profile?.roles.includes('admin');
  const isOwner = access.ownerId === activeUser.uid;
  const hasGrant = Boolean(state.accessGrants[`${listingId}::${activeUser.uid}`]);

  if (isOwner || isAdmin || hasGrant) {
    return { ...access };
  }
  return null;
}

export async function demoCreateNotification(params: {
  userId: string;
  actorId: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  relatedId?: string;
}): Promise<void> {
  const state = readState();
  pushNotification(state, params);
  persistState(state);
}

export async function demoFetchUserNotifications(userId: string): Promise<AppNotification[]> {
  const state = readState();
  return state.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((n) => ({ ...n }));
}

export async function demoMarkNotificationRead(notificationId: string): Promise<void> {
  const state = readState();
  const idx = state.notifications.findIndex((n) => n.id === notificationId);
  if (idx >= 0) {
    state.notifications[idx] = {
      ...state.notifications[idx],
      read: true,
      updatedAt: new Date().toISOString(),
    };
    persistState(state);
  }
}

export async function demoFetchListingSlotLocksForDate(
  listingId: string,
  date: string
): Promise<BookingSlotLock[]> {
  const state = readState();
  return state.slotLocks
    .filter((l) => l.listingId === listingId && l.date === date)
    .map((l) => ({ ...l }));
}

export async function demoCreateBookingRequest(params: {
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
}): Promise<{
  bookingId: string;
  bayIndex: number;
  totalPrice: number;
  paymentRecord?: PaymentRecord;
}> {
  const state = readState();
  const liveListing = state.listings.find((l) => l.id === params.listing.id) ?? params.listing;
  if (liveListing.ownerId === params.driverId) {
    throw new Error('You cannot book your own parking listing.');
  }

  const startMinutes = params.startMinutes ?? parseTimeToMinutes(params.startTime);
  const endMinutes = params.endMinutes ?? parseTimeToMinutes(params.endTime);
  const slotBuckets = getSlotBuckets(startMinutes, endMinutes);
  if (slotBuckets.length === 0) {
    throw new Error('Please choose a valid time slot of at least 30 minutes.');
  }

  const dayCheck = isListingOpenOnDate({ availableDays: liveListing.availableDays }, params.date);
  if (!dayCheck.open) {
    throw new Error(dayCheck.reason || 'Listing is closed on the selected date.');
  }

  const opCheck = isTimeRangeWithinOperatingHours(startMinutes, endMinutes, liveListing.timeSlots);
  if (!opCheck.valid) {
    throw new Error(opCheck.reason || 'Selected hours are outside operating hours.');
  }

  if (!isBookingVehicleCompatible(liveListing, params.vehicleType)) {
    throw new Error('This parking space does not accommodate your selected vehicle type.');
  }

  const breakdown = calculateBookingPriceBreakdown(
    params.startTime,
    params.endTime,
    liveListing.pricePerHour,
    liveListing.pricePerDay
  );
  if (!breakdown.valid) {
    throw new Error(breakdown.error || 'Invalid booking duration.');
  }

  const totalSpaces = Math.max(1, Math.round(liveListing.totalSpaces));
  const occupiedKeys = new Set(
    state.slotLocks
      .filter((l) => l.listingId === liveListing.id && l.date === params.date)
      .map((l) => `${l.slotIndex}:${l.bayIndex}`)
  );

  let chosenBay: number | null = null;
  for (let b = 0; b < totalSpaces; b += 1) {
    if (slotBuckets.every((s) => !occupiedKeys.has(`${s}:${b}`))) {
      chosenBay = b;
      break;
    }
  }

  if (chosenBay === null) {
    throw new Error(
      `All ${totalSpaces} parking bay(s) on ${params.date} (${params.startTime}–${params.endTime}) are already reserved or pending approval. Please pick another time slot.`
    );
  }

  const now = new Date().toISOString();
  const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const isUpfrontPaid = Boolean(params.payUpfrontDemo);
  const cleanVehicleNum = params.vehicleNumber?.trim().toUpperCase().slice(0, 24);
  const primaryPhoto = liveListing.photos?.[0] || liveListing.imageUrl;

  const booking: Booking = {
    id: bookingId,
    bookingId,
    listingId: liveListing.id,
    listingTitle: liveListing.title,
    listingArea: liveListing.approxArea,
    listingPhoto: primaryPhoto,
    driverId: params.driverId,
    driverName: params.driverName.trim().slice(0, 100),
    driverPhoneMasked: maskPhoneNumber(params.driverPhone),
    ownerId: liveListing.ownerId,
    listingOwnerId: liveListing.ownerId,
    date: params.date,
    bookingDate: params.date,
    startTime: params.startTime,
    endTime: params.endTime,
    startMinutes,
    endMinutes,
    hours: breakdown.hours,
    hourlyRate: liveListing.pricePerHour,
    dailyRate: liveListing.pricePerDay,
    dailyCapApplied: breakdown.dailyCapApplied,
    totalPrice: breakdown.totalPrice,
    totalAmount: breakdown.totalPrice,
    vehicleType: params.vehicleType,
    vehicleNumber: cleanVehicleNum,
    vehicleRegistration: cleanVehicleNum,
    bayIndex: chosenBay,
    status: 'pending',
    bookingStatus: 'pending',
    paymentMode: 'DEMO_SIMULATED',
    paymentStatus: isUpfrontPaid ? 'simulated_paid' : 'demo_pending',
    notes: params.notes?.trim().slice(0, 300),
    createdAt: now,
    updatedAt: now,
  };

  state.bookings.unshift(booking);
  for (const slotIndex of slotBuckets) {
    state.slotLocks.push({
      id: `${params.date}_s${slotIndex}_b${chosenBay}`,
      listingId: liveListing.id,
      bookingId,
      date: params.date,
      slotIndex,
      bayIndex: chosenBay,
      status: 'pending',
      createdAt: now,
    });
  }

  let paymentRecord: PaymentRecord | undefined;
  if (isUpfrontPaid) {
    paymentRecord = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      bookingId,
      listingId: liveListing.id,
      driverId: params.driverId,
      ownerId: liveListing.ownerId,
      amount: breakdown.totalPrice,
      currency: 'INR',
      method: params.demoPaymentMethod ?? 'simulated_upi',
      mode: 'SIMULATED',
      status: 'simulated_success',
      referenceCode: `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      createdAt: now,
    };
    state.payments.unshift(paymentRecord);
  }

  pushNotification(state, {
    userId: params.driverId,
    actorId: params.driverId,
    type: 'booking_submitted',
    title: 'Booking Request Submitted (Demo)',
    message: `Your request for "${liveListing.title}" on ${params.date} (${params.startTime}–${params.endTime}) is saved locally in prototype mode.`,
    relatedId: bookingId,
  });
  pushNotification(state, {
    userId: liveListing.ownerId,
    actorId: params.driverId,
    type: 'booking_request',
    title: 'New Booking Request',
    message: `${params.driverName} requested Bay ${chosenBay + 1} at "${liveListing.title}" on ${params.date}.`,
    relatedId: bookingId,
  });

  persistState(state);
  return {
    bookingId,
    bayIndex: chosenBay,
    totalPrice: breakdown.totalPrice,
    paymentRecord,
  };
}

export async function demoFetchDriverBookings(driverId: string): Promise<Booking[]> {
  const state = readState();
  return state.bookings
    .filter((b) => b.driverId === driverId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) => ({ ...b }));
}

export async function demoFetchOwnerBookings(ownerId: string): Promise<Booking[]> {
  const state = readState();
  return state.bookings
    .filter((b) => b.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) => ({ ...b }));
}

export async function demoFetchAllBookingsForAdmin(): Promise<Booking[]> {
  const state = readState();
  return [...state.bookings]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) => ({ ...b }));
}

export async function demoOwnerRespondToBooking(
  booking: Booking,
  decision: 'confirmed' | 'payment_pending' | 'rejected',
  actorId: string,
  rejectionReason?: string
): Promise<void> {
  const state = readState();
  const idx = state.bookings.findIndex((b) => b.id === booking.id);
  if (idx === -1) return;
  const now = new Date().toISOString();

  if (decision === 'rejected') {
    const cleanReason = rejectionReason?.trim().slice(0, 300) || '';
    if (cleanReason.length < 3) {
      throw new Error('Please enter a short rejection reason (at least 3 characters).');
    }
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'rejected',
      bookingStatus: 'rejected',
      rejectionReason: cleanReason,
      updatedAt: now,
    };
    state.slotLocks = state.slotLocks.filter((l) => l.bookingId !== booking.id);
    pushNotification(state, {
      userId: booking.driverId,
      actorId,
      type: 'booking_rejected',
      title: 'Booking Request Declined',
      message: `Your request for "${booking.listingTitle}" on ${booking.date} was declined. Reason: ${cleanReason}`,
      relatedId: booking.id,
    });
  } else if (decision === 'confirmed') {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'confirmed',
      bookingStatus: 'confirmed',
      confirmedAt: now,
      updatedAt: now,
    };
    state.accessGrants[`${booking.listingId}::${booking.driverId}`] = {
      driverId: booking.driverId,
      ownerId: booking.ownerId,
      bookingId: booking.id,
      grantedAt: now,
    };
    state.slotLocks = state.slotLocks.map((l) =>
      l.bookingId === booking.id ? { ...l, status: 'confirmed' } : l
    );
    pushNotification(state, {
      userId: booking.driverId,
      actorId,
      type: 'booking_confirmed',
      title: 'Booking Confirmed!',
      message: `Your reservation at "${booking.listingTitle}" (${booking.date}, ${booking.startTime}–${booking.endTime}) is Confirmed. Exact address & gate instructions are now unlocked.`,
      relatedId: booking.id,
    });
  } else {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'payment_pending',
      bookingStatus: 'payment_pending',
      updatedAt: now,
    };
    pushNotification(state, {
      userId: booking.driverId,
      actorId,
      type: 'booking_accepted',
      title: 'Booking Accepted — Demo Payment Ready',
      message: `Your request for "${booking.listingTitle}" on ${booking.date} was accepted. Complete the Demo Payment to confirm your slot.`,
      relatedId: booking.id,
    });
  }
  persistState(state);
}

export async function demoCompleteSimulatedBookingPayment(params: {
  booking: Booking;
  method: PaymentRecord['method'];
}): Promise<PaymentRecord> {
  const { booking, method } = params;
  const state = readState();
  const now = new Date().toISOString();
  const paymentRecord: PaymentRecord = {
    id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    bookingId: booking.id,
    listingId: booking.listingId,
    driverId: booking.driverId,
    ownerId: booking.ownerId,
    amount: booking.totalPrice,
    currency: 'INR',
    method,
    mode: 'SIMULATED',
    status: 'simulated_success',
    referenceCode: `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    createdAt: now,
  };
  const idx = state.bookings.findIndex((b) => b.id === booking.id);
  if (idx >= 0) {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'confirmed',
      bookingStatus: 'confirmed',
      paymentStatus: 'simulated_paid',
      confirmedAt: now,
      updatedAt: now,
    };
  }
  state.payments.unshift(paymentRecord);
  state.accessGrants[`${booking.listingId}::${booking.driverId}`] = {
    driverId: booking.driverId,
    ownerId: booking.ownerId,
    bookingId: booking.id,
    grantedAt: now,
  };
  state.slotLocks = state.slotLocks.map((l) =>
    l.bookingId === booking.id ? { ...l, status: 'confirmed' } : l
  );
  pushNotification(state, {
    userId: booking.ownerId,
    actorId: booking.driverId,
    type: 'booking_confirmed',
    title: 'Booking Confirmed (Demo Payment)',
    message: `${booking.driverName} completed Demo Payment (${paymentRecord.referenceCode}) for "${booking.listingTitle}".`,
    relatedId: booking.id,
  });
  persistState(state);
  return paymentRecord;
}

export async function demoCancelBookingAtomic(params: {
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
  const state = readState();
  const now = new Date().toISOString();
  const cleanReason =
    reason?.trim().slice(0, 300) ||
    (actorRole === 'owner'
      ? 'Cancelled by parking owner'
      : actorRole === 'admin'
      ? 'Cancelled by administrator'
      : 'Cancelled by driver');
  const idx = state.bookings.findIndex((b) => b.id === booking.id);
  if (idx >= 0) {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'cancelled',
      bookingStatus: 'cancelled',
      cancellationReason: cleanReason,
      cancelledAt: now,
      updatedAt: now,
    };
  }
  state.slotLocks = state.slotLocks.filter((l) => l.bookingId !== booking.id);
  const grantKey = `${booking.listingId}::${booking.driverId}`;
  if (state.accessGrants[grantKey]?.bookingId === booking.id) {
    delete state.accessGrants[grantKey];
  }
  pushNotification(state, {
    userId: actorRole === 'owner' ? booking.driverId : booking.ownerId,
    actorId,
    type: 'booking_cancelled',
    title: 'Booking Cancelled',
    message: `Booking for "${booking.listingTitle}" on ${booking.date} (${booking.startTime}–${booking.endTime}) was cancelled (${cleanReason}).`,
    relatedId: booking.id,
  });
  persistState(state);
}

export async function demoCompleteBookingAtomic(params: {
  booking: Booking;
  ownerId: string;
}): Promise<void> {
  if (params.booking.status !== 'confirmed') {
    throw new Error('Only confirmed bookings can be marked as completed.');
  }
  const state = readState();
  const now = new Date().toISOString();
  const idx = state.bookings.findIndex((b) => b.id === params.booking.id);
  if (idx >= 0) {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status: 'completed',
      bookingStatus: 'completed',
      completedAt: now,
      updatedAt: now,
    };
  }
  state.slotLocks = state.slotLocks.filter((l) => l.bookingId !== params.booking.id);
  pushNotification(state, {
    userId: params.booking.driverId,
    actorId: params.ownerId,
    type: 'booking_completed',
    title: 'Parking Session Completed',
    message: `Your parking session at "${params.booking.listingTitle}" on ${params.booking.date} has been marked Completed.`,
    relatedId: params.booking.id,
  });
  persistState(state);
}

export async function demoExpireStalePendingBookings(
  bookings: Booking[],
  actorId: string
): Promise<number> {
  const stale = bookings.filter((b) => isBookingExpired(b));
  if (stale.length === 0) return 0;
  const state = readState();
  const now = new Date().toISOString();
  for (const b of stale) {
    const idx = state.bookings.findIndex((x) => x.id === b.id);
    if (idx >= 0) {
      state.bookings[idx] = {
        ...state.bookings[idx],
        status: 'expired',
        bookingStatus: 'expired',
        updatedAt: now,
      };
    }
    state.slotLocks = state.slotLocks.filter((l) => l.bookingId !== b.id);
    pushNotification(state, {
      userId: b.driverId,
      actorId,
      type: 'booking_expired',
      title: 'Booking Request Expired',
      message: `Your unconfirmed booking request for "${b.listingTitle}" on ${b.date} expired after the scheduled slot ended.`,
      relatedId: b.id,
    });
  }
  persistState(state);
  return stale.length;
}

export async function demoUpdateBookingStatus(
  bookingId: string,
  status: 'completed' | 'cancelled'
): Promise<void> {
  const state = readState();
  const now = new Date().toISOString();
  const idx = state.bookings.findIndex((b) => b.id === bookingId);
  if (idx >= 0) {
    state.bookings[idx] = {
      ...state.bookings[idx],
      status,
      bookingStatus: status,
      ...(status === 'completed' ? { completedAt: now } : { cancelledAt: now }),
      updatedAt: now,
    };
    persistState(state);
  }
}

export async function demoFetchUserPayments(
  uid: string,
  asOwner = false
): Promise<PaymentRecord[]> {
  const state = readState();
  return state.payments
    .filter((p) => (asOwner ? p.ownerId === uid : p.driverId === uid))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => ({ ...p }));
}

export async function demoFetchSavedParking(userId: string): Promise<SavedParkingRecord[]> {
  const state = readState();
  return state.savedParking
    .filter((s) => s.userId === userId)
    .map((s) => ({ ...s }));
}

export async function demoToggleSavedParking(
  userId: string,
  listingId: string,
  currentlySaved: boolean
): Promise<boolean> {
  const state = readState();
  const savedId = `${userId}_${listingId}`;
  if (currentlySaved) {
    state.savedParking = state.savedParking.filter((s) => s.id !== savedId);
    persistState(state);
    return false;
  }
  state.savedParking.unshift({
    id: savedId,
    userId,
    listingId,
    createdAt: new Date().toISOString(),
  });
  persistState(state);
  return true;
}

export async function demoCreateParkingReport(params: {
  listing: ParkingListing;
  userId: string;
  userName: string;
  reportType: ParkingReport['reportType'];
  details?: string;
}): Promise<string> {
  const state = readState();
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  state.reports.unshift({
    id,
    listingId: params.listing.id,
    listingTitle: params.listing.title.slice(0, 120),
    userId: params.userId,
    userName: params.userName.slice(0, 100),
    reportType: params.reportType,
    details: params.details?.trim().slice(0, 400),
    approxArea: params.listing.approxArea.slice(0, 120),
    latitude: params.listing.latitude,
    longitude: params.listing.longitude,
    moderationStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  persistState(state);
  return id;
}

export async function demoFetchApprovedReports(): Promise<ParkingReport[]> {
  const state = readState();
  return state.reports
    .filter((r) => r.moderationStatus === 'approved')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({ ...r }));
}

export async function demoFetchAllReportsForAdmin(): Promise<ParkingReport[]> {
  const state = readState();
  return [...state.reports]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({ ...r }));
}

export async function demoAdminModerateListing(params: {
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
  const state = readState();
  const idx = state.listings.findIndex((l) => l.id === params.listing.id);
  const now = new Date().toISOString();
  if (idx >= 0) {
    const l = state.listings[idx];
    if (params.decision === 'approved') {
      state.listings[idx] = {
        ...l,
        listingStatus: 'approved',
        verificationStatus: 'verified',
        availabilityStatus: 'available',
        availableSpaces: l.availableSpaces > 0 ? Math.min(l.availableSpaces, l.totalSpaces) : l.totalSpaces,
        isBookable: l.category !== 'public',
        rejectionReason: undefined,
        suspendedByAdmin: false,
        updatedAt: now,
      };
    } else if (params.decision === 'rejected') {
      state.listings[idx] = {
        ...l,
        listingStatus: 'rejected',
        verificationStatus: 'rejected',
        isBookable: false,
        suspendedByAdmin: false,
        rejectionReason: cleanReason,
        updatedAt: now,
      };
    } else {
      state.listings[idx] = {
        ...l,
        listingStatus: 'paused',
        verificationStatus: 'rejected',
        availabilityStatus: 'occupied',
        isBookable: false,
        suspendedByAdmin: true,
        rejectionReason: cleanReason,
        updatedAt: now,
      };
    }
  }
  pushLog(state, {
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    action:
      params.decision === 'approved'
        ? 'APPROVE_LISTING'
        : params.decision === 'rejected'
        ? 'REJECT_LISTING'
        : 'SUSPEND_LISTING',
    targetType: 'listing',
    targetId: params.listing.id,
    details: `Listing "${params.listing.title}" marked ${params.decision}${cleanReason ? ` (${cleanReason})` : ''}.`,
  });
  pushNotification(state, {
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
        : `Your parking space "${params.listing.title}" was ${params.decision}. Reason: ${cleanReason}`,
    relatedId: params.listing.id,
  });
  persistState(state);
}

export async function demoAdminModerateReport(params: {
  report: ParkingReport;
  decision: 'approved' | 'dismissed';
  adminId: string;
  adminEmail: string;
}): Promise<void> {
  const state = readState();
  const now = new Date().toISOString();
  const idx = state.reports.findIndex((r) => r.id === params.report.id);
  if (idx >= 0) {
    state.reports[idx] = {
      ...state.reports[idx],
      moderationStatus: params.decision,
      updatedAt: now,
    };
  }
  if (
    params.decision === 'approved' &&
    (params.report.reportType === 'available' || params.report.reportType === 'occupied')
  ) {
    const lIdx = state.listings.findIndex((l) => l.id === params.report.listingId);
    if (lIdx >= 0) {
      state.listings[lIdx] = {
        ...state.listings[lIdx],
        availabilityStatus: params.report.reportType,
        lastReportedAt: now,
        updatedAt: now,
      };
    }
  }
  pushLog(state, {
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    action: params.decision === 'approved' ? 'APPROVE_REPORT' : 'DISMISS_REPORT',
    targetType: 'report',
    targetId: params.report.id,
    details: `Report (${params.report.reportType}) on "${params.report.listingTitle}" marked ${params.decision}.`,
  });
  pushNotification(state, {
    userId: params.report.userId,
    actorId: params.adminId,
    type: 'report_update',
    title: 'Community Report Reviewed',
    message: `Your report for "${params.report.listingTitle}" was ${params.decision}.`,
    relatedId: params.report.id,
  });
  persistState(state);
}

export async function demoFetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const state = readState();
  return state.users.map((u) => ({ ...u }));
}

export async function demoFetchAdminLogs(): Promise<AdminLog[]> {
  const state = readState();
  return [...state.adminLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function demoFetchAllPaymentsForAdmin(): Promise<PaymentRecord[]> {
  const state = readState();
  return [...state.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function demoFetchPlatformSettingsForAdmin(): Promise<PlatformSettings | null> {
  const state = readState();
  return { ...state.platformSettings };
}

export async function demoFetchAdminAnalytics(params?: {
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
  const state = readState();
  const analytics = computeAdminAnalyticsBundle({
    users: state.users,
    listings: state.listings,
    bookings: state.bookings,
    payments: state.payments,
    ownerApplications: state.ownerApplications,
    reports: state.reports,
    platformSettings: state.platformSettings,
    dateRange: {
      startDate: params?.startDate ?? '',
      endDate: params?.endDate ?? '',
    },
    geminiConfigured: false,
  });

  return {
    analytics,
    records: {
      users: state.users.map((u) => ({ ...u })),
      payments: [...state.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      adminLogs: [...state.adminLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      platformSettings: { ...state.platformSettings },
    },
    geminiConfigured: false,
  };
}

export async function demoAdminModerateUserStatus(params: {
  uid: string;
  nextStatus: 'active' | 'suspended';
  reason: string;
}): Promise<void> {
  const state = readState();
  const actor = getDemoCurrentUser();
  const idx = state.users.findIndex((u) => u.uid === params.uid);
  if (idx === -1) throw new Error('Target demo user not found.');
  const target = state.users[idx];
  const isTargetAdmin = target.role === 'admin' || target.roles.includes('admin');
  if (params.nextStatus === 'suspended' && (target.uid === actor?.uid || isTargetAdmin)) {
    throw new Error('Safety policy blocks suspending your own account or another Administrator.');
  }
  const now = new Date().toISOString();
  state.users[idx] = {
    ...target,
    accountStatus: params.nextStatus,
    suspensionReason: params.nextStatus === 'suspended' ? params.reason.trim().slice(0, 300) : undefined,
    updatedAt: now,
  };
  pushLog(state, {
    adminId: actor?.uid ?? 'demo_user_admin',
    adminEmail: actor?.email ?? 'admin@sidepark.demo',
    action: params.nextStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
    targetType: 'user',
    targetId: params.uid,
    details: `${target.fullName} marked ${params.nextStatus}. Reason: ${params.reason}`,
  });
  pushNotification(state, {
    userId: params.uid,
    actorId: actor?.uid ?? 'demo_user_admin',
    type: 'account_status_update',
    title:
      params.nextStatus === 'suspended'
        ? 'Account Suspended by Administrator'
        : 'Account Reactivated',
    message:
      params.nextStatus === 'suspended'
        ? `Your SidePark AI demo account was suspended. Reason: ${params.reason}`
        : `Your SidePark AI demo account is active again. Note: ${params.reason}`,
    relatedId: params.uid,
  });
  persistState(state);
}

export async function demoAdminModerateBooking(params: {
  bookingId: string;
  action: 'cancelled' | 'completed' | 'expired';
  reason: string;
}): Promise<void> {
  const state = readState();
  const actor = getDemoCurrentUser();
  const idx = state.bookings.findIndex((b) => b.id === params.bookingId);
  if (idx === -1) throw new Error('Booking record not found.');
  const booking = state.bookings[idx];
  const now = new Date().toISOString();

  state.bookings[idx] = {
    ...booking,
    status: params.action,
    bookingStatus: params.action,
    ...(params.action === 'cancelled'
      ? { cancellationReason: `Admin moderation: ${params.reason}`, cancelledAt: now }
      : params.action === 'completed'
      ? { completedAt: now }
      : { cancellationReason: `Admin expired: ${params.reason}` }),
    updatedAt: now,
  };
  state.slotLocks = state.slotLocks.filter((l) => l.bookingId !== booking.id);
  pushLog(state, {
    adminId: actor?.uid ?? 'demo_user_admin',
    adminEmail: actor?.email ?? 'admin@sidepark.demo',
    action: `MODERATE_BOOKING_${params.action.toUpperCase()}`,
    targetType: 'booking',
    targetId: booking.id,
    details: `Booking #${booking.id.slice(-8)} on "${booking.listingTitle}" marked ${params.action}. Reason: ${params.reason}`,
  });
  pushNotification(state, {
    userId: booking.driverId,
    actorId: actor?.uid ?? 'demo_user_admin',
    type:
      params.action === 'completed'
        ? 'booking_completed'
        : params.action === 'expired'
        ? 'booking_expired'
        : 'booking_cancelled',
    title: `Booking Updated by Admin (${params.action})`,
    message: `Your booking for "${booking.listingTitle}" (${booking.date}) was marked ${params.action}. Note: ${params.reason}`,
    relatedId: booking.id,
  });
  persistState(state);
}

export async function demoAdminSaveCommission(
  commissionRatePercent: number | null
): Promise<void> {
  const state = readState();
  const actor = getDemoCurrentUser();
  const normalized =
    commissionRatePercent === null
      ? null
      : Math.round(Math.max(0, Math.min(50, commissionRatePercent)) * 100) / 100;
  state.platformSettings = {
    id: 'finance',
    commissionRatePercent: normalized,
    updatedBy: actor?.uid ?? 'demo_user_admin',
    updatedAt: new Date().toISOString(),
  };
  pushLog(state, {
    adminId: actor?.uid ?? 'demo_user_admin',
    adminEmail: actor?.email ?? 'admin@sidepark.demo',
    action: 'UPDATE_COMMISSION_SETTINGS',
    targetType: 'platform_settings',
    targetId: 'finance',
    details:
      normalized === null
        ? 'Cleared platform commission rate configuration (now Not Configured).'
        : `Updated simulated platform commission rate to ${normalized}%.`,
  });
  persistState(state);
}

export async function demoDownloadAdminCsv(params: {
  type: AdminCsvReportType;
  startDate?: string;
  endDate?: string;
}): Promise<{ filename: string; rowCount: number }> {
  const state = readState();
  const actor = getDemoCurrentUser();
  const analytics = computeAdminAnalyticsBundle({
    users: state.users,
    listings: state.listings,
    bookings: state.bookings,
    payments: state.payments,
    ownerApplications: state.ownerApplications,
    reports: state.reports,
    platformSettings: state.platformSettings,
    dateRange: { startDate: params.startDate ?? '', endDate: params.endDate ?? '' },
  });

  const { filename, csvContent, rowCount } = generateSanitizedAdminCsv({
    type: params.type,
    users: state.users,
    listings: state.listings,
    bookings: state.bookings,
    payments: state.payments,
    ownerPerformance: analytics.ownerPerformance,
    dateRange: { startDate: params.startDate ?? '', endDate: params.endDate ?? '' },
  });

  pushLog(state, {
    adminId: actor?.uid ?? 'demo_user_admin',
    adminEmail: actor?.email ?? 'admin@sidepark.demo',
    action: `EXPORT_CSV_${params.type.toUpperCase()}`,
    targetType: 'export',
    targetId: params.type,
    details: `Exported ${rowCount} sanitized ${params.type} demo row(s).`,
  });
  persistState(state);

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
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

export async function demoFetchAdminSummary(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<{
  summary: string;
  highlights: string[];
  cautionaryNote: string;
  generatedAt: string;
}> {
  const state = readState();
  const analytics = computeAdminAnalyticsBundle({
    users: state.users,
    listings: state.listings,
    bookings: state.bookings,
    payments: state.payments,
    ownerApplications: state.ownerApplications,
    reports: state.reports,
    platformSettings: state.platformSettings,
    dateRange: { startDate: params?.startDate ?? '', endDate: params?.endDate ?? '' },
    geminiConfigured: false,
  });
  const m = buildAnonymizedMetricsForGeminiSummary(analytics);
  const o = analytics.overview;

  return {
    summary: `Demo Prototype Operational Summary: ${o.totalParkingListings} total Nagpur parking listings (${o.approvedListings} approved, ${o.pendingListingApprovals} pending review), ${o.totalBookingRequests} recorded demo bookings (${o.confirmedBookings} confirmed, ${o.pendingBookings} pending, ${o.completedBookings} completed), and ${o.totalRegisteredUsers} local demo profiles.`,
    highlights: [
      `Pending moderation queue: ${o.pendingListingApprovals} listing(s) and ${o.pendingOwnerApplications} owner application(s).`,
      `Simulated paid booking value stands at ₹${analytics.revenue.simulatedPaidBookingValue} (pending demo payments: ₹${analytics.revenue.pendingDemoPaymentValue}).`,
      analytics.revenue.commissionConfigured
        ? `Configured simulated commission rate is ${analytics.revenue.commissionRatePercent}%.`
        : 'Platform commission rate is Not Configured.',
      m.topLocalities?.[0]
        ? `Most active demo locality: ${m.topLocalities[0].locality}.`
        : 'Add more bookings to build locality demand rankings.',
    ],
    cautionaryNote:
      'Generated locally from simulated prototype data stored in browser localStorage. No external Gemini API or backend revenue data was used.',
    generatedAt: new Date().toISOString(),
  };
}
