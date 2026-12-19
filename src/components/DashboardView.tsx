import { useCallback, useEffect, useMemo, useState } from 'react';
import { sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import {
  AlertCircle,
  Ban,
  BarChart3,
  Bell,
  Bookmark,
  Building2,
  Calendar,
  Camera,
  Car,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Edit3,
  Eye,
  FileSpreadsheet,
  Flag,
  Handshake,
  LayoutDashboard,
  Lock,
  LogOut,
  MailCheck,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldOff,
  Trash2,
  User as UserIcon,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminModerateBookingViaApi,
  adminModerateListing,
  adminModerateReport,
  adminModerateUserStatusViaApi,
  adminReviewOwnerApplication,
  adminSaveCommissionViaApi,
  auth,
  cancelBookingAtomic,
  completeBookingAtomic,
  completeSimulatedBookingPayment,
  deleteOwnerListing,
  downloadAdminCsvViaApi,
  ensureUserProfile,
  expireStalePendingBookings,
  fetchAdminAnalyticsFromApi,
  fetchAdminGeminiSummaryViaApi,
  fetchAdminLogs,
  fetchAllBookingsForAdmin,
  fetchAllListingsForAdmin,
  fetchAllOwnerApplicationsForAdmin,
  fetchAllPaymentsForAdmin,
  fetchAllReportsForAdmin,
  fetchAllUsersForAdmin,
  fetchOwnerBookings,
  fetchOwnerListings,
  fetchPlatformSettingsForAdmin,
  fetchPrivateListingAccess,
  fetchUserOwnerApplication,
  fetchUserPayments,
  FIREBASE_CONFIG_MISSING_ERROR,
  isFirebaseConfigured,
  markNotificationRead,
  ownerChangeListingStatus,
  ownerRespondToBooking,
  submitOwnerApplication,
  updateUserProfileSettings,
} from '../firebase/client';
import type {
  AdminAnalyticsBundle,
  AdminLog,
  AppNotification,
  Booking,
  BookingDateRangeFilter,
  ListingStatus,
  OwnerApplication,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformSettings,
  PrivateListingAccess,
  SupportedVehicleType,
  UserProfile,
} from '../types/parking';
import {
  canAccessRoleView,
  canDriverCancelBooking,
  formatFirebaseAuthError,
  getEffectiveListingStatus,
  getEffectiveSupportedVehicles,
  isValidPhoneNumber,
  validateOwnerApplicationInput,
  validateProfilePhotoUrl,
} from '../utils/parkingLogic';
import { computeAdminAnalyticsBundle } from '../utils/adminAnalytics';
import { AdminAnalyticsPanel } from './admin/AdminAnalyticsPanel';
import { AdminExportsAndLogsPanel } from './admin/AdminExportsAndLogsPanel';
import { AdminUsersAndOwnersPanel } from './admin/AdminUsersAndOwnersPanel';
import { BOOKING_STATUS_META, BookingDetailsModal } from './BookingDetailsModal';
import type { DashboardSection } from './Navbar';

const PRESET_AVATARS = [
  { label: 'Nagpur Hub', url: '/src/assets/images/hero_nagpur_urban_1797419244764.jpg' },
  { label: 'Residential Bay', url: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg' },
  { label: 'Commercial Hub', url: '/src/assets/images/parking_commercial_sitabuldi_1797416486974.jpg' },
  { label: 'Clear Photo', url: '' },
];

const VEHICLE_LABELS: Record<SupportedVehicleType, string> = {
  two_wheeler: '2-Wheeler',
  car: 'Car',
  suv: 'SUV',
};

const LISTING_STATUS_META: Record<
  ListingStatus,
  { label: string; className: string }
> = {
  draft: {
    label: 'Draft',
    className: 'bg-slate-100 text-slate-700 border border-slate-300',
  },
  pending_approval: {
    label: 'Pending Approval',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  approved: {
    label: 'Approved',
    className: 'bg-[#E6F7F5] text-[#007A71] border border-[#00A99D]/30',
  },
  rejected: {
    label: 'Rejected',
    className: 'bg-rose-50 text-rose-700 border border-rose-200',
  },
  paused: {
    label: 'Paused',
    className: 'bg-slate-100 text-slate-700 border border-slate-300',
  },
  unavailable: {
    label: 'Unavailable',
    className: 'bg-orange-50 text-orange-800 border border-orange-200',
  },
};

interface DashboardViewProps {
  user: UserProfile | null;
  activeSection: DashboardSection;
  onChangeSection: (section: DashboardSection) => void;
  driverBookings: Booking[];
  savedListings: ParkingListing[];
  notifications: AppNotification[];
  onOpenAuth: () => void;
  onOpenShareModal: () => void;
  onEditListing?: (listing: ParkingListing) => void;
  onOpenListing: (listing: ParkingListing) => void;
  onSearchParking?: (query: string) => void;
  onRefreshData: () => Promise<void>;
  onUserUpdated: (next: UserProfile) => void;
  onLogout: () => void;
}

export function DashboardView({
  user,
  activeSection,
  onChangeSection,
  driverBookings,
  savedListings,
  notifications,
  onOpenAuth,
  onOpenShareModal,
  onEditListing,
  onOpenListing,
  onSearchParking,
  onRefreshData,
  onUserUpdated,
  onLogout,
}: DashboardViewProps) {
  const [ownerListings, setOwnerListings] = useState<ParkingListing[]>([]);
  const [ownerBookings, setOwnerBookings] = useState<Booking[]>([]);
  const [driverPayments, setDriverPayments] = useState<PaymentRecord[]>([]);
  const [ownerPayments, setOwnerPayments] = useState<PaymentRecord[]>([]);
  const [ownerApplication, setOwnerApplication] = useState<OwnerApplication | null>(null);
  const [ownerStatusFilter, setOwnerStatusFilter] = useState<'all' | ListingStatus>('all');
  const [listingActionBusyId, setListingActionBusyId] = useState<string | null>(null);

  // Phase 5 Booking management state
  const [driverBookingFilter, setDriverBookingFilter] = useState<
    'all' | 'upcoming' | 'pending' | 'confirmed' | 'completed' | 'closed'
  >('all');
  const [ownerBookingFilter, setOwnerBookingFilter] = useState<
    'pending' | 'confirmed' | 'completed' | 'closed' | 'all'
  >('pending');
  const [bookingBusyId, setBookingBusyId] = useState<string | null>(null);
  const [rejectReasonByBooking, setRejectReasonByBooking] = useState<Record<string, string>>({});
  const [inspectingBooking, setInspectingBooking] = useState<{
    booking: Booking;
    viewerRole: 'driver' | 'owner' | 'admin';
  } | null>(null);
  const [cancelConfirmTarget, setCancelConfirmTarget] = useState<{
    booking: Booking;
    actorRole: 'driver' | 'owner';
  } | null>(null);
  const [cancelConfirmReason, setCancelConfirmReason] = useState('');

  // Admin state
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminListings, setAdminListings] = useState<ParkingListing[]>([]);
  const [adminReports, setAdminReports] = useState<ParkingReport[]>([]);
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);
  const [adminOwnerApps, setAdminOwnerApps] = useState<OwnerApplication[]>([]);
  const [adminPayments, setAdminPayments] = useState<PaymentRecord[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [adminLoadError, setAdminLoadError] = useState<string | null>(null);

  // Phase 7 Admin Analytics & Sub-tabs
  const [adminConsoleSubTab, setAdminConsoleSubTab] = useState<
    'overview' | 'queues' | 'users_owners' | 'exports_logs'
  >('overview');
  const [adminDateRange, setAdminDateRange] = useState<BookingDateRangeFilter>({
    startDate: '',
    endDate: '',
  });
  const [adminAnalyticsData, setAdminAnalyticsData] = useState<AdminAnalyticsBundle | null>(null);
  const [adminAnalyticsLoading, setAdminAnalyticsLoading] = useState(false);
  const [adminAnalyticsError, setAdminAnalyticsError] = useState<string | null>(null);
  const [geminiAdminConfigured, setGeminiAdminConfigured] = useState(false);
  const [adminBookingPage, setAdminBookingPage] = useState(1);
  const [moderatingBookingTarget, setModeratingBookingTarget] = useState<Booking | null>(null);
  const [bookingModStatus, setBookingModStatus] = useState<'cancelled' | 'completed' | 'expired'>('cancelled');
  const [bookingModReason, setBookingModReason] = useState('');
  const [bookingModBusy, setBookingModBusy] = useState(false);
  const [bookingModError, setBookingModError] = useState<string | null>(null);

  const [rejectReasonByApp, setRejectReasonByApp] = useState<Record<string, string>>({});
  const [rejectReasonByListing, setRejectReasonByListing] = useState<Record<string, string>>({});
  const [adminListingFilter, setAdminListingFilter] = useState<
    'pending_approval' | 'approved' | 'rejected' | 'paused_or_unavailable' | 'all'
  >('pending_approval');
  const [adminListingSearch, setAdminListingSearch] = useState('');
  const [inspectingListing, setInspectingListing] = useState<ParkingListing | null>(null);
  const [inspectingPrivateAccess, setInspectingPrivateAccess] =
    useState<PrivateListingAccess | null>(null);

  // Driver quick search
  const [quickSearch, setQuickSearch] = useState('');

  // Simulated Payment Modal state
  const [payingBooking, setPayingBooking] = useState<Booking | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentRecord['method']>('simulated_upi');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Profile & Settings form state
  const [editName, setEditName] = useState(user?.fullName ?? '');
  const [editPhone, setEditPhone] = useState(user?.phone ?? '');
  const [editCity, setEditCity] = useState(user?.city ?? 'Nagpur');
  const [editPhotoUrl, setEditPhotoUrl] = useState(user?.photoUrl ?? '');
  const [editVehicle, setEditVehicle] = useState<'car' | 'bike'>(user?.preferredVehicle ?? 'car');
  const [editNotifs, setEditNotifs] = useState<boolean>(user?.notificationsEnabled ?? true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Owner onboarding state
  const [onboardPropertyType, setOnboardPropertyType] = useState<'residential' | 'commercial'>('residential');
  const [onboardCapacity, setOnboardCapacity] = useState<number>(2);
  const [onboardAddress, setOnboardAddress] = useState('');
  const [onboardPhone, setOnboardPhone] = useState(user?.phone ?? '');
  const [onboardCity, setOnboardCity] = useState(user?.city ?? 'Nagpur');
  const [onboardNotes, setOnboardNotes] = useState('');
  const [onboardConfirmed, setOnboardConfirmed] = useState(false);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  useEffect(() => {
    if (user) {
      setEditName(user.fullName);
      setEditPhone(user.phone ?? '');
      setEditCity(user.city ?? 'Nagpur');
      setEditPhotoUrl(user.photoUrl ?? '');
      setEditVehicle(user.preferredVehicle ?? 'car');
      setEditNotifs(user.notificationsEnabled ?? true);
      setOnboardPhone(user.phone ?? '');
      setOnboardCity(user.city ?? 'Nagpur');
    }
  }, [user]);

  const isOwnerCapable = canAccessRoleView(user, 'owner');
  const isAdminUser = canAccessRoleView(user, 'admin');

  const loadRoleData = async () => {
    if (!user) return;
    setAdminLoadError(null);
    try {
      const [payRes, appRes] = await Promise.allSettled([
        fetchUserPayments(user.uid, false),
        fetchUserOwnerApplication(user.uid),
      ]);
      if (payRes.status === 'fulfilled') setDriverPayments(payRes.value);
      if (appRes.status === 'fulfilled') setOwnerApplication(appRes.value ?? null);

      if (isOwnerCapable) {
        const [listingsRes, bookingsRes, ownerPayRes] = await Promise.allSettled([
          fetchOwnerListings(user.uid),
          fetchOwnerBookings(user.uid),
          fetchUserPayments(user.uid, true),
        ]);
        if (listingsRes.status === 'fulfilled') setOwnerListings(listingsRes.value);
        if (bookingsRes.status === 'fulfilled') {
          const expiredCount = await expireStalePendingBookings(bookingsRes.value, user.uid);
          if (expiredCount > 0) {
            const refreshedOwnerBookings = await fetchOwnerBookings(user.uid).catch(
              () => bookingsRes.value
            );
            setOwnerBookings(refreshedOwnerBookings);
          } else {
            setOwnerBookings(bookingsRes.value);
          }
        }
        if (ownerPayRes.status === 'fulfilled') setOwnerPayments(ownerPayRes.value);
      } else {
        setOwnerListings([]);
        setOwnerBookings([]);
        setOwnerPayments([]);
      }

      if (isAdminUser) {
        const adminResults = await Promise.allSettled([
          fetchAllUsersForAdmin(),
          fetchAllListingsForAdmin(),
          fetchAllReportsForAdmin(),
          fetchAllBookingsForAdmin(),
          fetchAdminLogs(),
          fetchAllOwnerApplicationsForAdmin(),
          fetchAllPaymentsForAdmin(),
          fetchPlatformSettingsForAdmin(),
        ]);
        if (adminResults[0].status === 'fulfilled') setAdminUsers(adminResults[0].value);
        if (adminResults[1].status === 'fulfilled') setAdminListings(adminResults[1].value);
        if (adminResults[2].status === 'fulfilled') setAdminReports(adminResults[2].value);
        if (adminResults[3].status === 'fulfilled') setAdminBookings(adminResults[3].value);
        if (adminResults[4].status === 'fulfilled') setAdminLogs(adminResults[4].value);
        if (adminResults[5].status === 'fulfilled') setAdminOwnerApps(adminResults[5].value);
        if (adminResults[6].status === 'fulfilled') setAdminPayments(adminResults[6].value);
        if (adminResults[7].status === 'fulfilled') setPlatformSettings(adminResults[7].value);

        const failedCount = adminResults.filter((r) => r.status === 'rejected').length;
        if (failedCount > 0) {
          setAdminLoadError(
            `${failedCount} Admin Console query could not load. Verify your account exists in Firestore /admins/${user.uid} and Firestore security rules are deployed.`
          );
        }
      } else {
        setAdminOwnerApps([]);
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    }
  };

  const loadAdminAnalytics = useCallback(async () => {
    if (!user || !isAdminUser) return;
    setAdminAnalyticsLoading(true);
    setAdminAnalyticsError(null);
    try {
      const result = await fetchAdminAnalyticsFromApi(adminDateRange);
      setAdminAnalyticsData(result.analytics);
      setGeminiAdminConfigured(result.geminiConfigured);
    } catch (err) {
      setAdminAnalyticsError(
        err instanceof Error ? err.message : 'Unable to fetch server analytics.'
      );
    } finally {
      setAdminAnalyticsLoading(false);
    }
  }, [user, isAdminUser, adminDateRange]);

  useEffect(() => {
    void loadRoleData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, user?.role, user?.isOwner, user?.ownerStatus, activeSection]);

  useEffect(() => {
    if (isAdminUser && activeSection === 'admin') {
      void loadAdminAnalytics();
    }
  }, [isAdminUser, activeSection, loadAdminAnalytics]);

  useEffect(() => {
    if (!inspectingListing) {
      setInspectingPrivateAccess(null);
      return;
    }
    let active = true;
    fetchPrivateListingAccess(inspectingListing.id)
      .then((priv) => {
        if (active) setInspectingPrivateAccess(priv);
      })
      .catch(() => {
        if (active) setInspectingPrivateAccess(null);
      });
    return () => {
      active = false;
    };
  }, [inspectingListing]);

  // Protected Route Gate
  if (!user) {
    return (
      <section
        aria-label="Protected Dashboard Sign-In Required"
        className="max-w-3xl mx-auto my-8 px-4"
      >
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-8 text-center shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#E6F7F5] border border-[#00A99D]/20 flex items-center justify-center">
            <Lock className="w-6 h-6 text-[#00A99D]" />
          </div>
          <h1 className="mt-3 font-display font-bold text-xl text-[#172B4D]">
            Sign in to access your SidePark AI Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B] max-w-md mx-auto">
            This protected workspace holds your private profile, Nagpur parking bookings, saved spaces, and owner listings.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-5 h-10 px-6 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-sm font-semibold cursor-pointer"
          >
            Login or Create Account
          </button>
        </div>
      </section>
    );
  }

  const handleSimulatedPayment = async () => {
    if (!payingBooking) return;
    setPaySubmitting(true);
    setErrorMessage(null);
    try {
      const receipt = await completeSimulatedBookingPayment({
        booking: payingBooking,
        method: payMethod,
      });
      setStatusMessage(
        `Simulated payment (${receipt.referenceCode}) completed! Booking "${payingBooking.listingTitle}" is now Confirmed.`
      );
      setPayingBooking(null);
      await onRefreshData();
      await loadRoleData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Payment simulation failed.');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (editName.trim().length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }
    if (editPhone.trim() && !isValidPhoneNumber(editPhone)) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (editCity.trim().length < 2 || editCity.trim().length > 64) {
      setErrorMessage('City must be between 2 and 64 characters.');
      return;
    }
    const photoCheck = validateProfilePhotoUrl(editPhotoUrl);
    if (!photoCheck.valid) {
      setErrorMessage(photoCheck.error || 'Invalid profile photo URL.');
      return;
    }

    setSavingSettings(true);
    try {
      const cleanName = editName.trim();
      const cleanPhone = editPhone.trim();
      const cleanCity = editCity.trim();
      const cleanPhoto = editPhotoUrl.trim();
      await updateUserProfileSettings(user.uid, {
        fullName: cleanName,
        phone: cleanPhone,
        city: cleanCity,
        photoUrl: cleanPhoto,
        preferredVehicle: editVehicle,
        notificationsEnabled: editNotifs,
      });
      onUserUpdated({
        ...user,
        fullName: cleanName,
        phone: cleanPhone || undefined,
        city: cleanCity,
        photoUrl: cleanPhoto || undefined,
        preferredVehicle: editVehicle,
        notificationsEnabled: editNotifs,
      });
      setStatusMessage('Profile details and preferences saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleOwnerOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const validation = validateOwnerApplicationInput({
      propertyType: onboardPropertyType,
      parkingCapacity: Number(onboardCapacity),
      propertyAddress: onboardAddress,
      contactPhone: onboardPhone,
      city: onboardCity,
      ownershipConfirmed: onboardConfirmed,
    });
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Please complete all required Parking Owner fields.');
      return;
    }

    setOnboardingSubmitting(true);
    try {
      const submittedApp = await submitOwnerApplication({
        user,
        propertyType: onboardPropertyType,
        parkingCapacity: Number(onboardCapacity),
        propertyAddress: onboardAddress,
        contactPhone: onboardPhone,
        city: onboardCity,
        ownershipConfirmed: onboardConfirmed,
        notes: onboardNotes,
      });
      setOwnerApplication(submittedApp);
      onUserUpdated({
        ...user,
        ownerStatus: 'pending_verification',
      });
      setStatusMessage(
        'Parking Owner application submitted with Pending Verification status. You will be able to publish publicly bookable listings once an Admin approves your application.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Owner application submission failed.');
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setVerifyingEmail(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setStatusMessage(`Verification email sent to ${user.email}. Check your inbox and click the link.`);
    } catch (err) {
      setErrorMessage(formatFirebaseAuthError(err, 'email'));
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleRefreshVerificationStatus = async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setVerifyingEmail(true);
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        await auth.currentUser.getIdToken(true);
      }
      const refreshed = await ensureUserProfile({
        uid: auth.currentUser.uid,
        fullName: auth.currentUser.displayName || user.fullName,
        email: auth.currentUser.email || user.email,
        phone: auth.currentUser.phoneNumber || user.phone,
        emailVerified: auth.currentUser.emailVerified,
      });
      onUserUpdated(refreshed);
      setStatusMessage(
        auth.currentUser.emailVerified
          ? 'Email address verified! Your account status is now Active.'
          : 'Email is still unverified. Please click the verification link sent to your inbox.'
      );
    } catch (err) {
      setErrorMessage(formatFirebaseAuthError(err, 'email'));
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleSendResetFromSettings = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!isFirebaseConfigured || !auth) {
      setErrorMessage(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    try {
      await sendPasswordResetEmail(auth, user.email);
      setStatusMessage(`Password reset email sent to ${user.email}.`);
    } catch (err) {
      setErrorMessage(formatFirebaseAuthError(err, 'email'));
    }
  };

  // Resolve effective section respecting RBAC boundaries
  const effectiveSection: DashboardSection =
    activeSection === 'admin' && !isAdminUser
      ? 'overview'
      : activeSection === 'listings' && !isOwnerCapable
      ? 'owner-onboarding'
      : activeSection === 'owner-onboarding' && isOwnerCapable
      ? 'listings'
      : activeSection;

  const totalOwnerEarnings = ownerPayments.reduce((sum, p) => sum + p.amount, 0);
  const pendingAdminListings = adminListings.filter(
    (l) => getEffectiveListingStatus(l) === 'pending_approval'
  );
  const verifiedAdminListings = adminListings.filter(
    (l) => getEffectiveListingStatus(l) === 'approved' && !l.suspendedByAdmin
  );
  const rejectedOrSuspendedAdminListings = adminListings.filter(
    (l) => getEffectiveListingStatus(l) === 'rejected' || Boolean(l.suspendedByAdmin)
  );
  const pausedOrUnavailableAdminListings = adminListings.filter((l) => {
    const st = getEffectiveListingStatus(l);
    return (st === 'paused' || st === 'unavailable') && !l.suspendedByAdmin;
  });
  const pendingAdminReports = adminReports.filter((r) => r.moderationStatus === 'pending');
  const pendingAdminOwnerApps = adminOwnerApps.filter((a) => a.status === 'pending');

  const fallbackAnalyticsBundle = useMemo(() => {
    if (!isAdminUser) return null;
    if (
      adminUsers.length === 0 &&
      adminListings.length === 0 &&
      adminBookings.length === 0
    ) {
      return null;
    }
    return computeAdminAnalyticsBundle({
      users: adminUsers,
      listings: adminListings,
      bookings: adminBookings,
      payments: adminPayments,
      ownerApplications: adminOwnerApps,
      reports: adminReports,
      platformSettings,
      dateRange: adminDateRange,
      geminiConfigured: geminiAdminConfigured,
    });
  }, [
    isAdminUser,
    adminUsers,
    adminListings,
    adminBookings,
    adminPayments,
    adminOwnerApps,
    adminReports,
    platformSettings,
    adminDateRange,
    geminiAdminConfigured,
  ]);

  const effectiveAdminAnalytics = adminAnalyticsData ?? fallbackAnalyticsBundle;
  const totalPendingAdminQueue =
    pendingAdminOwnerApps.length + pendingAdminListings.length + pendingAdminReports.length;

  const ownerStatusBadgeLabel =
    isOwnerCapable
      ? 'Verified Owner'
      : user.ownerStatus === 'pending_verification' || ownerApplication?.status === 'pending'
      ? 'Owner Pending Verification'
      : user.ownerStatus === 'rejected' || ownerApplication?.status === 'rejected'
      ? 'Owner Application Declined'
      : 'Not Applied';

  const tabs: Array<{
    id: DashboardSection;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
  }> = [
    { id: 'overview', label: 'Driver Dashboard', icon: LayoutDashboard, visible: true },
    { id: 'profile', label: 'My Profile', icon: UserIcon, visible: true },
    { id: 'bookings', label: 'My Bookings', icon: Calendar, visible: true },
    { id: 'listings', label: 'Owner Dashboard', icon: Building2, visible: isOwnerCapable },
    {
      id: 'owner-onboarding',
      label:
        ownerApplication?.status === 'pending' || user.ownerStatus === 'pending_verification'
          ? 'Owner Verification (Pending)'
          : 'Become a Parking Owner',
      icon: Handshake,
      visible: !isOwnerCapable,
    },
    { id: 'settings', label: 'Settings', icon: Settings, visible: true },
    { id: 'admin', label: 'Admin Console', icon: Shield, visible: isAdminUser },
  ];

  const todayStr = new Date().toISOString().slice(0, 10);

  const handleConfirmCancelDialog = async () => {
    if (!cancelConfirmTarget) return;
    setBookingBusyId(cancelConfirmTarget.booking.id);
    setErrorMessage(null);
    try {
      await cancelBookingAtomic({
        booking: cancelConfirmTarget.booking,
        actorId: user.uid,
        actorRole: cancelConfirmTarget.actorRole,
        reason: cancelConfirmReason,
      });
      setStatusMessage(
        `Booking #${cancelConfirmTarget.booking.id.slice(-8).toUpperCase()} cancelled and slot released.`
      );
      setCancelConfirmTarget(null);
      setCancelConfirmReason('');
      await onRefreshData();
      await loadRoleData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setBookingBusyId(null);
    }
  };

  const renderBookingsCard = (maxItems?: number) => {
    const filteredBookings = maxItems
      ? driverBookings
      : driverBookings.filter((b) => {
          if (driverBookingFilter === 'all') return true;
          if (driverBookingFilter === 'upcoming') {
            return (
              b.date >= todayStr &&
              (b.status === 'pending' ||
                b.status === 'payment_pending' ||
                b.status === 'confirmed')
            );
          }
          if (driverBookingFilter === 'pending') {
            return b.status === 'pending' || b.status === 'payment_pending';
          }
          if (driverBookingFilter === 'confirmed') return b.status === 'confirmed';
          if (driverBookingFilter === 'completed') return b.status === 'completed';
          return (
            b.status === 'cancelled' || b.status === 'rejected' || b.status === 'expired'
          );
        });

    const items = maxItems ? filteredBookings.slice(0, maxItems) : filteredBookings;

    return (
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#00A99D]" />
              My Bookings ({driverBookings.length})
            </h2>
            {!maxItems && (
              <p className="text-[11px] text-[#64748B]">
                Track booking confirmations, view unlocked access notes, or cancel active reservations.
              </p>
            )}
          </div>
          {maxItems && driverBookings.length > maxItems && (
            <button
              type="button"
              onClick={() => onChangeSection('bookings')}
              className="text-xs font-semibold text-[#00A99D] hover:text-[#008F85] hover:underline cursor-pointer"
            >
              View all ({driverBookings.length})
            </button>
          )}
        </div>

        {!maxItems && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'pending', label: 'Pending' },
                { id: 'confirmed', label: 'Confirmed' },
                { id: 'completed', label: 'Completed' },
                { id: 'closed', label: 'Cancelled / Rejected / Expired' },
              ] as const
            ).map((tab) => {
              const active = driverBookingFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDriverBookingFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#102A43] text-white border-[#102A43]'
                      : 'bg-[#F5F7FA] text-[#64748B] border-[#E2E8F0] hover:text-[#172B4D]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">
            {driverBookings.length === 0
              ? 'No parking bookings yet. Explore verified SidePark Share & Premium spaces in Nagpur to reserve a slot.'
              : 'No bookings match the selected status filter.'}
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((b) => {
              const badge = BOOKING_STATUS_META[b.status] ?? BOOKING_STATUS_META.pending;
              const cancelCheck = canDriverCancelBooking(b);
              const isBusy = bookingBusyId === b.id;
              const regNum = b.vehicleRegistration || b.vehicleNumber;
              return (
                <div
                  key={b.id}
                  className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/75 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {b.listingPhoto ? (
                        <img
                          src={b.listingPhoto}
                          alt={b.listingTitle}
                          referrerPolicy="no-referrer"
                          className="w-14 h-12 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-14 h-12 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0">
                          <Car className="w-4 h-4 text-[#64748B]" />
                        </div>
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#172B4D] truncate">
                            {b.listingTitle}
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] tabular-nums">
                          {b.date} · {b.startTime}–{b.endTime} ({b.hours} hrs) · Bay #
                          {(b.bayIndex ?? 0) + 1} · <strong className="text-[#00A99D]">₹{b.totalPrice}</strong>
                        </p>
                        <p className="text-[11px] text-[#64748B] uppercase">
                          #{b.id.slice(-8)} · {b.vehicleType}
                          {regNum ? ` (${regNum})` : ''} · Demo Payment:{' '}
                          <span className="font-semibold text-[#172B4D]">
                            {b.paymentStatus.replace('_', ' ')}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectingBooking({ booking: b, viewerRole: 'driver' })
                        }
                        className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#102A43]" />
                        View Details
                      </button>

                      {b.status === 'payment_pending' && (
                        <button
                          type="button"
                          onClick={() => setPayingBooking(b)}
                          className="h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                        >
                          Complete Demo Pay
                        </button>
                      )}

                      {cancelCheck.allowed && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setCancelConfirmReason('');
                            setCancelConfirmTarget({ booking: b, actorRole: 'driver' });
                          }}
                          className="h-8 px-3 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {b.rejectionReason && (
                    <p className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      <strong>Declined reason:</strong> {b.rejectionReason}
                    </p>
                  )}
                  {b.cancellationReason && (
                    <p className="text-[11px] text-[#64748B] bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1.5">
                      <strong>Cancellation note:</strong> {b.cancellationReason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Role/Section Tabs */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {user.photoUrl ? (
              <img
                src={user.photoUrl}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-[#E2E8F0] shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#102A43] text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display font-bold text-xl text-[#172B4D]">
                  {user.fullName}&apos;s Workspace
                </h1>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                    user.accountStatus === 'active'
                      ? 'bg-[#E6F7F5] text-[#00A99D] border border-[#00A99D]/25'
                      : user.accountStatus === 'pending_verification'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {user.accountStatus.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                {user.email} · {user.city || 'Nagpur'}, Maharashtra · Roles:{' '}
                <span className="font-semibold text-[#172B4D] capitalize">
                  {user.roles.join(', ')}
                </span>
              </p>
            </div>
          </div>

          {!isOwnerCapable && (
            <button
              type="button"
              onClick={() => onChangeSection('owner-onboarding')}
              className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start md:self-auto cursor-pointer"
            >
              <Handshake className="w-4 h-4" />
              {ownerApplication?.status === 'pending'
                ? 'Owner Verification Pending'
                : 'Become a Parking Space Owner'}
            </button>
          )}
        </div>

        <nav
          aria-label="Dashboard sections"
          className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]"
        >
          {tabs
            .filter((t) => t.visible)
            .map((t) => {
              const Icon = t.icon;
              const isActive = effectiveSection === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeSection(t.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#102A43] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
        </nav>
      </div>

      {/* Suspended Account Warning Banner */}
      {user.accountStatus === 'suspended' && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5"
        >
          <Ban className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Your account is currently suspended.</p>
            <p className="mt-0.5 text-rose-800">
              New bookings and listing submissions are disabled until an Admin reactivates your account.
              {user.suspensionReason ? ` Reason: ${user.suspensionReason}` : ''}
            </p>
          </div>
        </div>
      )}

      {/* Feedback Banners */}
      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-[#E6F7F5] border border-[#00A99D]/30 text-[#102A43] text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#00A99D] shrink-0" />
            {statusMessage}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[#102A43] hover:underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-700 hover:underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* DRIVER DASHBOARD OVERVIEW */}
      {effectiveSection === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-5">
            {/* Quick Parking Search */}
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#00A99D]" />
                  Quick Parking Search ({user.city || 'Nagpur'})
                </h2>
                <span className="text-[11px] text-[#64748B]">Jump directly to live map &amp; verified bays</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSearchParking?.(quickSearch);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <MapPin className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Search parking destination in Nagpur"
                    value={quickSearch}
                    onChange={(e) => setQuickSearch(e.target.value)}
                    placeholder="Search Sitabuldi, Laxmi Nagar, Civil Lines, MIHAN..."
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Find Parking
                </button>
              </form>
            </div>

            {renderBookingsCard(4)}

            {/* Saved Parking */}
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[#00A99D]" />
                Saved Parking ({savedListings.length})
              </h2>
              {savedListings.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No saved spaces yet. Bookmark any parking card for quick access.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {savedListings.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-[#E2E8F0] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-[#172B4D] truncate">{item.title}</p>
                        <p className="text-[11px] text-[#64748B] tabular-nums">
                          ₹{item.pricePerHour}/hr · {item.approxArea}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenListing(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Simulated Payment History */}
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#102A43]" />
                Simulated Payment History ({driverPayments.length})
              </h2>
              {driverPayments.length === 0 ? (
                <p className="text-xs text-[#64748B]">No simulated payment transactions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="py-2 pr-3">Reference</th>
                        <th className="py-2 pr-3">Method</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2">Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]/60">
                      {driverPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 pr-3 font-mono text-[#172B4D]">{p.referenceCode}</td>
                          <td className="py-2 pr-3 capitalize text-[#172B4D]">{p.method.replace('simulated_', '')}</td>
                          <td className="py-2 pr-3 font-semibold text-[#172B4D] tabular-nums">₹{p.amount}</td>
                          <td className="py-2 text-amber-700 font-semibold">SIMULATED</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Profile Snapshot & Notifications */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <Car className="w-4 h-4 text-[#00A99D]" />
                  Profile Information
                </h2>
                <button
                  type="button"
                  onClick={() => onChangeSection('profile')}
                  className="text-xs font-semibold text-[#00A99D] hover:text-[#008F85] hover:underline cursor-pointer"
                >
                  Edit Profile
                </button>
              </div>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Full Name</dt>
                  <dd className="font-semibold text-[#172B4D] truncate">{user.fullName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">City</dt>
                  <dd className="font-semibold text-[#172B4D]">{user.city || 'Nagpur'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Active Roles</dt>
                  <dd className="font-semibold text-[#172B4D] capitalize">{user.roles.join(', ')}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Account Verification</dt>
                  <dd className="font-semibold text-[#00A99D] capitalize">
                    {user.accountStatus.replace('_', ' ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Owner Status</dt>
                  <dd className="font-semibold text-[#172B4D]">{ownerStatusBadgeLabel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Default Vehicle</dt>
                  <dd className="font-semibold text-[#172B4D] capitalize">{user.preferredVehicle || 'car'}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#102A43]" />
                Notifications
              </h2>
              {notifications.length === 0 ? (
                <p className="text-xs text-[#64748B]">You&apos;re all caught up.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto custom-scroll">
                  {notifications.slice(0, 8).map((n) => (
                    <div
                      key={n.id}
                      className={`p-2.5 rounded-lg border text-xs ${
                        n.read ? 'bg-white border-[#E2E8F0]' : 'bg-[#E6F7F5]/65 border-[#00A99D]/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[#172B4D]">{n.title}</p>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={async () => {
                              await markNotificationRead(n.id);
                              await onRefreshData();
                            }}
                            className="text-[11px] text-[#00A99D] hover:underline shrink-0 cursor-pointer"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                      <p className="text-[#64748B] mt-0.5">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MY PROFILE */}
      {effectiveSection === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display font-bold text-lg text-[#172B4D] flex items-center gap-2">
                  <UserIcon className="w-5 h-5 text-[#00A99D]" />
                  My Profile Details
                </h2>
                <span className="text-[11px] font-medium text-[#64748B]">
                  Roles &amp; verification fields are read-only
                </span>
              </div>

              <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover border border-[#E2E8F0] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[#102A43] text-white font-display font-bold text-xl flex items-center justify-center shrink-0">
                    {user.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-display font-bold text-base text-[#172B4D] truncate">{user.fullName}</p>
                  <p className="text-xs text-[#64748B] truncate">{user.email}</p>
                  <p className="text-[11px] text-[#00A99D] font-semibold mt-0.5">
                    {user.city || 'Nagpur'} · {ownerStatusBadgeLabel}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Full Name</dt>
                  <dd className="mt-1 font-semibold text-sm text-[#172B4D]">{user.fullName}</dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Email Address</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] break-all">{user.email}</dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Mobile Number</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] tabular-nums">
                    {user.phone || 'Not added yet'}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">City</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D]">{user.city || 'Nagpur'}</dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Account Verification Status</dt>
                  <dd className="mt-1 font-semibold capitalize text-[#00A99D]">
                    {user.accountStatus.replace('_', ' ')} ({user.emailVerified ? 'Email Verified' : 'Email Pending'})
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Owner Verification Status</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D]">{ownerStatusBadgeLabel}</dd>
                </div>
                <div className="sm:col-span-2 p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B] font-medium">Active Roles</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-2">
                    {user.roles.map((roleName) => (
                      <span
                        key={roleName}
                        className="px-2.5 py-1 rounded-md bg-[#E6F7F5] border border-[#00A99D]/25 text-[#102A43] font-semibold capitalize"
                      >
                        {roleName === 'owner'
                          ? 'Parking Space Owner'
                          : roleName === 'admin'
                          ? 'Administrator'
                          : 'Driver'}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Edit Permitted Profile Fields */}
            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-4"
            >
              <h3 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#00A99D]" />
                Edit Profile Information
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="profile-edit-name" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Full Name
                  </label>
                  <input
                    id="profile-edit-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
                <div>
                  <label htmlFor="profile-edit-phone" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Phone Number
                  </label>
                  <input
                    id="profile-edit-phone"
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
                <div>
                  <label htmlFor="profile-edit-city" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    City
                  </label>
                  <input
                    id="profile-edit-city"
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    placeholder="Nagpur"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
                <div>
                  <label htmlFor="profile-edit-photo" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Profile Photo URL (https:// or preset)
                  </label>
                  <input
                    id="profile-edit-photo"
                    type="text"
                    value={editPhotoUrl}
                    onChange={(e) => setEditPhotoUrl(e.target.value)}
                    placeholder="https://example.com/photo.jpg"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-[#64748B]">Quick photo presets:</span>
                {PRESET_AVATARS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setEditPhotoUrl(preset.url)}
                    className={`px-2.5 py-1 rounded border cursor-pointer ${
                      editPhotoUrl === preset.url
                        ? 'bg-[#E6F7F5] border-[#00A99D] text-[#102A43] font-semibold'
                        : 'border-[#E2E8F0] text-[#64748B] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {savingSettings ? 'Saving Profile...' : 'Save Profile Changes'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-3">
              <h3 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                <MailCheck className="w-4 h-4 text-[#00A99D]" />
                Account &amp; Email Verification
              </h3>
              {user.emailVerified ? (
                <p className="text-xs text-[#102A43] bg-[#E6F7F5] border border-[#00A99D]/30 rounded-lg p-3">
                  Your email address <strong>{user.email}</strong> is verified.
                </p>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    Your email is awaiting verification. Check your inbox for the Firebase verification link, then refresh below.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={verifyingEmail}
                      onClick={handleResendVerification}
                      className="h-9 px-3.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Resend Verification Email
                    </button>
                    <button
                      type="button"
                      disabled={verifyingEmail}
                      onClick={handleRefreshVerificationStatus}
                      className="h-9 px-3.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh Status
                    </button>
                  </div>
                </div>
              )}
            </div>

            {!isOwnerCapable && (
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-3">
                <h3 className="font-display font-bold text-base text-[#172B4D]">
                  Parking Owner Access
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {ownerApplication?.status === 'pending'
                    ? 'Your Parking Owner application is Pending Verification. An Admin must approve your property details before you can publish publicly bookable spaces.'
                    : 'Have a driveway, residential porch, or commercial bay in Nagpur? Submit an Owner Verification application to unlock listing management on this same account.'}
                </p>
                <button
                  type="button"
                  onClick={() => onChangeSection('owner-onboarding')}
                  className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                >
                  {ownerApplication?.status === 'pending'
                    ? 'View Pending Application'
                    : 'Apply for Owner Access'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MY BOOKINGS */}
      {effectiveSection === 'bookings' && (
        <div className="space-y-5">{renderBookingsCard()}</div>
      )}

      {/* OWNER ONBOARDING */}
      {effectiveSection === 'owner-onboarding' && !isOwnerCapable && (
        <div className="max-w-2xl mx-auto bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6F7F5] border border-[#00A99D]/25 flex items-center justify-center">
              <Handshake className="w-5 h-5 text-[#00A99D]" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#172B4D]">
                Parking Owner Onboarding
              </h2>
              <p className="text-xs text-[#64748B]">
                Submit your property details for Admin verification. Approved accounts use both Driver and Parking Owner features seamlessly.
              </p>
            </div>
          </div>

          {ownerApplication?.status === 'pending' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-display font-bold text-sm">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Application Status: Pending Verification</span>
                </div>
                <p className="text-xs leading-relaxed">
                  Your owner application has been received and is awaiting Admin review.{' '}
                  <strong>Pending owners cannot publish publicly bookable listings</strong> until verification is approved.
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Property Type</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] capitalize">
                    {ownerApplication.propertyType}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Parking Space Capacity</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] tabular-nums">
                    {ownerApplication.parkingCapacity} spaces
                  </dd>
                </div>
                <div className="sm:col-span-2 p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Property Address</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D]">
                    {ownerApplication.propertyAddress} ({ownerApplication.city})
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Contact Phone</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] tabular-nums">
                    {ownerApplication.contactPhone}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Submitted On</dt>
                  <dd className="mt-1 font-semibold text-[#172B4D] tabular-nums">
                    {new Date(ownerApplication.createdAt).toLocaleString()}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => onChangeSection('overview')}
                className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
              >
                Back to Driver Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleOwnerOnboarding} className="space-y-4">
              {ownerApplication?.status === 'rejected' && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
                  <p className="font-semibold">Previous Application Declined</p>
                  {ownerApplication.rejectionReason && (
                    <p>Reason: {ownerApplication.rejectionReason}</p>
                  )}
                  <p>Update your property details below to resubmit for Admin verification.</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onboard-prop-type" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Property Type
                  </label>
                  <select
                    id="onboard-prop-type"
                    value={onboardPropertyType}
                    onChange={(e) => setOnboardPropertyType(e.target.value as 'residential' | 'commercial')}
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  >
                    <option value="residential">Residential Property</option>
                    <option value="commercial">Commercial Property</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="onboard-capacity" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Parking Space Capacity (Bays)
                  </label>
                  <input
                    id="onboard-capacity"
                    type="number"
                    min={1}
                    max={500}
                    value={onboardCapacity}
                    onChange={(e) => setOnboardCapacity(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="onboard-address" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Property Address
                </label>
                <input
                  id="onboard-address"
                  type="text"
                  value={onboardAddress}
                  onChange={(e) => setOnboardAddress(e.target.value)}
                  placeholder="e.g. Plot 24, Near Mate Square, Laxmi Nagar, Nagpur"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onboard-phone" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Contact Mobile Number
                  </label>
                  <input
                    id="onboard-phone"
                    type="tel"
                    value={onboardPhone}
                    onChange={(e) => setOnboardPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>

                <div>
                  <label htmlFor="onboard-city" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    City
                  </label>
                  <input
                    id="onboard-city"
                    type="text"
                    value={onboardCity}
                    onChange={(e) => setOnboardCity(e.target.value)}
                    placeholder="Nagpur"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="onboard-notes" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Additional Property / Access Note (Optional)
                </label>
                <input
                  id="onboard-notes"
                  type="text"
                  value={onboardNotes}
                  onChange={(e) => setOnboardNotes(e.target.value)}
                  placeholder="e.g. Covered stilt parking with CCTV and security gate"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <label htmlFor="onboard-confirm" className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#172B4D] cursor-pointer">
                <input
                  id="onboard-confirm"
                  type="checkbox"
                  checked={onboardConfirmed}
                  onChange={(e) => setOnboardConfirmed(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-[#E2E8F0] accent-[#00A99D]"
                />
                <span>
                  I confirm property ownership or explicit legal authorization to list parking spaces on SidePark AI, and understand my application starts with <strong>Pending Verification</strong> status.
                </span>
              </label>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => onChangeSection('overview')}
                  className="h-10 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Back to Dashboard
                </button>
                <button
                  type="submit"
                  disabled={onboardingSubmitting}
                  className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {onboardingSubmitting ? 'Submitting Application...' : 'Submit Owner Application'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* MY PARKING LISTINGS (OWNER DASHBOARD) */}
      {effectiveSection === 'listings' && isOwnerCapable && (
        <div className="space-y-5">
          {/* Owner Profile & Verification Banner */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-sm text-[#172B4D]">
                  Owner Profile: {user.fullName}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#E6F7F5] border border-[#00A99D]/30 text-[#00A99D] text-[11px] font-semibold">
                  {user.role === 'admin' ? 'Admin · Verified Owner' : 'Verified Parking Owner'}
                </span>
              </div>
              <p className="text-xs text-[#64748B]">
                {user.city || 'Nagpur'} · Contact: {user.phone || user.email}
                {ownerApplication
                  ? ` · ${ownerApplication.propertyType} (${ownerApplication.parkingCapacity} bays)`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeSection('profile')}
              className="h-8 px-3 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] self-start sm:self-auto cursor-pointer"
            >
              Edit Owner Profile
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <p className="text-xs text-[#64748B]">My Listed Spaces</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
                {ownerListings.length}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <p className="text-xs text-[#64748B]">Pending Booking Requests</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#102A43] tabular-nums">
                {ownerBookings.filter((b) => b.status === 'pending').length}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <p className="text-xs text-[#64748B] flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-[#00A99D]" />
                Demo / Simulated Earnings Summary
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#00A99D] tabular-nums">
                ₹{totalOwnerEarnings}
              </p>
              <p className="text-[10px] text-amber-700 font-medium mt-0.5">
                SIMULATED / DEMO DATA — No real payouts processed
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* My Listings (Full Phase 4 6-status lifecycle) */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-base text-[#172B4D]">
                    My Parking Listings ({ownerListings.length})
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Manage drafts, approvals, pricing, photos, pauses, and space availability.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenShareModal}
                  className="h-9 px-3.5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Parking Space
                </button>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'approved', label: 'Approved' },
                    { id: 'pending_approval', label: 'Pending Approval' },
                    { id: 'draft', label: 'Draft' },
                    { id: 'rejected', label: 'Rejected' },
                    { id: 'paused', label: 'Paused' },
                    { id: 'unavailable', label: 'Unavailable' },
                  ] as const
                ).map((tab) => {
                  const count =
                    tab.id === 'all'
                      ? ownerListings.length
                      : ownerListings.filter((l) => getEffectiveListingStatus(l) === tab.id).length;
                  const active = ownerStatusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOwnerStatusFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#102A43] text-white border-[#102A43]'
                          : 'bg-[#F5F7FA] text-[#64748B] border-[#E2E8F0] hover:text-[#172B4D]'
                      }`}
                    >
                      {tab.label} ({count})
                    </button>
                  );
                })}
              </div>

              {ownerListings.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">
                  You haven&apos;t listed a parking space yet. Click &ldquo;Add Parking Space&rdquo; to earn from unused residential or commercial bays.
                </p>
              ) : (
                <div className="space-y-3">
                  {ownerListings
                    .filter(
                      (l) =>
                        ownerStatusFilter === 'all' ||
                        getEffectiveListingStatus(l) === ownerStatusFilter
                    )
                    .map((l) => {
                      const effectiveStatus = getEffectiveListingStatus(l);
                      const badge = LISTING_STATUS_META[effectiveStatus];
                      const supported = getEffectiveSupportedVehicles(l);
                      const isBusy = listingActionBusyId === l.id;

                      const runOwnerListingAction = async (fn: () => Promise<void>, successText: string) => {
                        setErrorMessage(null);
                        setStatusMessage(null);
                        setListingActionBusyId(l.id);
                        try {
                          await fn();
                          setStatusMessage(successText);
                          await loadRoleData();
                          await onRefreshData();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to update parking listing.'
                          );
                        } finally {
                          setListingActionBusyId(null);
                        }
                      };

                      return (
                        <div
                          key={l.id}
                          className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/55 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row gap-3">
                            <img
                              src={l.photos?.[0] || l.imageUrl}
                              alt={l.title}
                              referrerPolicy="no-referrer"
                              className="w-20 h-16 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-display font-bold text-sm text-[#172B4D] truncate">
                                  {l.title}
                                </p>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge.className}`}
                                  >
                                    {badge.label}
                                  </span>
                                  {l.suspendedByAdmin && (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-rose-100 text-rose-800 border border-rose-300">
                                      Suspended
                                    </span>
                                  )}
                                </div>
                              </div>

                              <p className="text-xs text-[#64748B] tabular-nums">
                                {l.approxArea}, {l.city} · ₹{l.pricePerHour}/hr · ₹{l.pricePerDay}/day ·{' '}
                                {l.availableSpaces}/{l.totalSpaces} bays ·{' '}
                                {supported.map((v) => VEHICLE_LABELS[v]).join(', ')}
                              </p>
                              <p className="text-[11px] text-[#64748B]">
                                {l.photos?.length || 1} photo{(l.photos?.length || 1) === 1 ? '' : 's'} ·{' '}
                                {l.availableDays.join(', ')} ({l.timeSlots})
                              </p>
                            </div>
                          </div>

                          {l.rejectionReason && (
                            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
                              <strong>
                                {l.suspendedByAdmin ? 'Suspension Reason:' : 'Rejection Reason:'}
                              </strong>{' '}
                              {l.rejectionReason}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E2E8F0]">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => (onEditListing ? onEditListing(l) : onOpenListing(l))}
                              className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#102A43]" />
                              Edit &amp; Photos
                            </button>

                            {(effectiveStatus === 'draft' ||
                              effectiveStatus === 'rejected' ||
                              l.suspendedByAdmin) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void runOwnerListingAction(
                                    () => ownerChangeListingStatus(l, 'pending_approval'),
                                    `"${l.title}" submitted for Admin approval.`
                                  )
                                }
                                className="h-8 px-2.5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Submit for Approval
                              </button>
                            )}

                            {effectiveStatus === 'approved' && !l.suspendedByAdmin && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runOwnerListingAction(
                                      () => ownerChangeListingStatus(l, 'paused'),
                                      `"${l.title}" paused and hidden from public search.`
                                    )
                                  }
                                  className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                                  Pause
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runOwnerListingAction(
                                      () => ownerChangeListingStatus(l, 'unavailable'),
                                      `"${l.title}" marked Unavailable.`
                                    )
                                  }
                                  className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <Ban className="w-3.5 h-3.5 text-orange-600" />
                                  Mark Unavailable
                                </button>
                              </>
                            )}

                            {(effectiveStatus === 'paused' || effectiveStatus === 'unavailable') &&
                              !l.suspendedByAdmin &&
                              l.verificationStatus === 'verified' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runOwnerListingAction(
                                      () => ownerChangeListingStatus(l, 'approved'),
                                      `"${l.title}" resumed and live in Nagpur search!`
                                    )
                                  }
                                  className="h-8 px-2.5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  {effectiveStatus === 'paused'
                                    ? 'Resume Listing'
                                    : 'Mark Available'}
                                </button>
                              )}

                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Delete ${l.title}`}
                              onClick={() =>
                                void runOwnerListingAction(
                                  () => deleteOwnerListing(l.id),
                                  `Deleted "${l.title}".`
                                )
                              }
                              className="h-8 w-8 ml-auto rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Incoming Booking Requests & Owner Schedule */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
              <div>
                <h2 className="font-display font-bold text-base text-[#172B4D]">
                  Booking Requests &amp; Schedule ({ownerBookings.length})
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Confirm, reject with reason, complete finished sessions, or cancel reservations.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'pending', label: 'Pending' },
                    { id: 'confirmed', label: 'Confirmed' },
                    { id: 'completed', label: 'Completed' },
                    { id: 'closed', label: 'Closed' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((tab) => {
                  const count = ownerBookings.filter((b) => {
                    if (tab.id === 'all') return true;
                    if (tab.id === 'pending')
                      return b.status === 'pending' || b.status === 'payment_pending';
                    if (tab.id === 'confirmed') return b.status === 'confirmed';
                    if (tab.id === 'completed') return b.status === 'completed';
                    return (
                      b.status === 'cancelled' ||
                      b.status === 'rejected' ||
                      b.status === 'expired'
                    );
                  }).length;
                  const active = ownerBookingFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOwnerBookingFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#102A43] text-white border-[#102A43]'
                          : 'bg-[#F5F7FA] text-[#64748B] border-[#E2E8F0] hover:text-[#172B4D]'
                      }`}
                    >
                      {tab.label} ({count})
                    </button>
                  );
                })}
              </div>

              {(() => {
                const visibleOwnerBookings = ownerBookings.filter((b) => {
                  if (ownerBookingFilter === 'all') return true;
                  if (ownerBookingFilter === 'pending')
                    return b.status === 'pending' || b.status === 'payment_pending';
                  if (ownerBookingFilter === 'confirmed') return b.status === 'confirmed';
                  if (ownerBookingFilter === 'completed') return b.status === 'completed';
                  return (
                    b.status === 'cancelled' ||
                    b.status === 'rejected' ||
                    b.status === 'expired'
                  );
                });

                if (visibleOwnerBookings.length === 0) {
                  return (
                    <p className="text-xs text-[#64748B] py-4">
                      No booking requests match this tab.
                    </p>
                  );
                }

                return (
                  <div className="space-y-3 max-h-[600px] overflow-y-auto custom-scroll pr-0.5">
                    {visibleOwnerBookings.map((b) => {
                      const badge = BOOKING_STATUS_META[b.status] ?? BOOKING_STATUS_META.pending;
                      const isBusy = bookingBusyId === b.id;
                      const regNum = b.vehicleRegistration || b.vehicleNumber;
                      const rejectReason = rejectReasonByBooking[b.id] ?? '';

                      return (
                        <div
                          key={b.id}
                          className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/55 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-display font-bold text-xs text-[#172B4D] truncate">
                                {b.driverName}
                                {b.driverPhoneMasked ? ` (${b.driverPhoneMasked})` : ''}
                              </p>
                              <p className="text-xs font-medium text-[#172B4D] truncate">
                                {b.listingTitle}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          <p className="text-xs text-[#64748B] tabular-nums">
                            {b.date} · {b.startTime}–{b.endTime} · Bay #{(b.bayIndex ?? 0) + 1} ·{' '}
                            <strong className="text-[#00A99D]">₹{b.totalPrice}</strong>
                          </p>
                          <p className="text-[11px] text-[#64748B] uppercase">
                            #{b.id.slice(-8)} · {b.vehicleType}
                            {regNum ? ` (${regNum})` : ''} · Demo:{' '}
                            {b.paymentStatus.replace('_', ' ')}
                          </p>

                          {(b.status === 'pending' || b.status === 'payment_pending') && (
                            <div className="space-y-2 pt-1 border-t border-[#E2E8F0]">
                              <input
                                type="text"
                                aria-label={`Decline reason for ${b.driverName}`}
                                value={rejectReason}
                                onChange={(e) =>
                                  setRejectReasonByBooking((prev) => ({
                                    ...prev,
                                    [b.id]: e.target.value,
                                  }))
                                }
                                placeholder="Required reason if rejecting (min 3 chars)..."
                                className="w-full h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBookingBusyId(b.id);
                                    setErrorMessage(null);
                                    try {
                                      await ownerRespondToBooking(b, 'confirmed', user.uid);
                                      setStatusMessage(
                                        `Booking #${b.id.slice(-8).toUpperCase()} Confirmed! Exact address unlocked for ${b.driverName}.`
                                      );
                                      await loadRoleData();
                                    } catch (err) {
                                      setErrorMessage(
                                        err instanceof Error ? err.message : 'Unable to confirm booking.'
                                      );
                                    } finally {
                                      setBookingBusyId(null);
                                    }
                                  }}
                                  className="h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Confirm Booking
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBookingBusyId(b.id);
                                    setErrorMessage(null);
                                    try {
                                      await ownerRespondToBooking(
                                        b,
                                        'rejected',
                                        user.uid,
                                        rejectReason
                                      );
                                      setStatusMessage(
                                        `Booking #${b.id.slice(-8).toUpperCase()} rejected and slot released.`
                                      );
                                      await loadRoleData();
                                    } catch (err) {
                                      setErrorMessage(
                                        err instanceof Error ? err.message : 'Unable to reject booking.'
                                      );
                                    } finally {
                                      setBookingBusyId(null);
                                    }
                                  }}
                                  className="h-8 px-3 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectingBooking({ booking: b, viewerRole: 'owner' })
                                  }
                                  className="h-8 px-2.5 ml-auto rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#172B4D] cursor-pointer"
                                >
                                  Details
                                </button>
                              </div>
                            </div>
                          )}

                          {b.status === 'confirmed' && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E2E8F0]">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBookingBusyId(b.id);
                                  setErrorMessage(null);
                                  try {
                                    await completeBookingAtomic({ booking: b, ownerId: user.uid });
                                    setStatusMessage(
                                      `Booking #${b.id.slice(-8).toUpperCase()} marked Completed.`
                                    );
                                    await loadRoleData();
                                  } catch (err) {
                                    setErrorMessage(
                                      err instanceof Error ? err.message : 'Unable to mark completed.'
                                    );
                                  } finally {
                                    setBookingBusyId(null);
                                  }
                                }}
                                className="h-8 px-3 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Mark Completed
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setCancelConfirmReason('');
                                  setCancelConfirmTarget({ booking: b, actorRole: 'owner' });
                                }}
                                className="h-8 px-3 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectingBooking({ booking: b, viewerRole: 'owner' })
                                }
                                className="h-8 px-2.5 ml-auto rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#172B4D] cursor-pointer"
                              >
                                Details
                              </button>
                            </div>
                          )}

                          {b.status !== 'pending' &&
                            b.status !== 'payment_pending' &&
                            b.status !== 'confirmed' && (
                              <div className="flex justify-end pt-1 border-t border-[#E2E8F0]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectingBooking({ booking: b, viewerRole: 'owner' })
                                  }
                                  className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#172B4D] cursor-pointer"
                                >
                                  View Details
                                </button>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {effectiveSection === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#172B4D] flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#00A99D]" />
              Account Preferences
            </h2>
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold text-[#172B4D] mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#172B4D] mb-1">
                Mobile Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              />
            </div>
            <div>
              <label htmlFor="prof-city" className="block text-xs font-semibold text-[#172B4D] mb-1">
                City
              </label>
              <input
                id="prof-city"
                type="text"
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                placeholder="Nagpur"
                className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              />
            </div>
            <div>
              <label htmlFor="prof-veh" className="block text-xs font-semibold text-[#172B4D] mb-1">
                Default Vehicle
              </label>
              <select
                id="prof-veh"
                value={editVehicle}
                onChange={(e) => setEditVehicle(e.target.value as 'car' | 'bike')}
                className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              >
                <option value="car">Car</option>
                <option value="bike">Bike</option>
              </select>
            </div>
            <label className="flex items-center gap-2.5 text-xs text-[#64748B] cursor-pointer">
              <input
                type="checkbox"
                checked={editNotifs}
                onChange={(e) => setEditNotifs(e.target.checked)}
                className="w-4 h-4 rounded border-[#E2E8F0] accent-[#00A99D]"
              />
              <span>Enable booking and listing alerts in Notifications</span>
            </label>
            <button
              type="submit"
              disabled={savingSettings}
              className="h-10 px-5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save Preferences'}
            </button>
          </form>

          <div className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-4">
            <h3 className="font-display font-bold text-base text-[#172B4D]">Security &amp; Session</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Send a password reset link to <strong>{user.email}</strong> or sign out of your current SidePark AI session.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleSendResetFromSettings}
                className="w-full h-10 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#172B4D] text-xs font-semibold cursor-pointer"
              >
                Send Password Reset Email
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full h-10 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout of SidePark AI</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN DASHBOARD */}
      {effectiveSection === 'admin' && isAdminUser && (
        <div className="space-y-5">
          {adminLoadError && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>{adminLoadError}</span>
            </div>
          )}

          {/* Phase 7 Admin Console Sub-Navigation */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-2 flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'overview',
                  label: 'Analytics & Insights',
                  icon: BarChart3,
                },
                {
                  id: 'queues',
                  label: `Verification & Reports (${totalPendingAdminQueue})`,
                  icon: Shield,
                },
                {
                  id: 'users_owners',
                  label: `Users & Owners (${adminUsers.length})`,
                  icon: Users,
                },
                {
                  id: 'exports_logs',
                  label: 'Bookings, CSV & Audit Logs',
                  icon: FileSpreadsheet,
                },
              ] as const
            ).map((sub) => {
              const Icon = sub.icon;
              const active = adminConsoleSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setAdminConsoleSubTab(sub.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#00A99D] text-white'
                      : 'text-[#64748B] hover:bg-[#F5F7FA] hover:text-[#172B4D]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: ANALYTICS, REVENUE, LOCALITIES & INSIGHTS */}
          {adminConsoleSubTab === 'overview' && (
            <AdminAnalyticsPanel
              analytics={effectiveAdminAnalytics}
              loading={adminAnalyticsLoading}
              error={adminAnalyticsError}
              dateRange={adminDateRange}
              onDateRangeChange={setAdminDateRange}
              onRefresh={() => {
                void loadRoleData();
                void loadAdminAnalytics();
              }}
              onSaveCommission={async (rate) => {
                await adminSaveCommissionViaApi(rate);
                await loadRoleData();
                await loadAdminAnalytics();
              }}
              geminiConfigured={geminiAdminConfigured}
              onGenerateAiSummary={async () => {
                return fetchAdminGeminiSummaryViaApi(adminDateRange);
              }}
            />
          )}

          {/* SUB-TAB 2: VERIFICATION QUEUES & COMMUNITY REPORTS */}
          {adminConsoleSubTab === 'queues' && (
            <div className="space-y-5">
              {/* Owner Verification Applications Queue */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                    <Handshake className="w-4 h-4 text-[#00A99D]" />
                    Owner Verification Applications ({pendingAdminOwnerApps.length} pending)
                  </h2>
                  <span className="text-[11px] text-[#64748B]">
                    Only Admins can approve or reject Owner access
                  </span>
                </div>
                {adminOwnerApps.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No Parking Owner applications submitted yet.</p>
                ) : (
                  <div className="space-y-3">
                    {adminOwnerApps.map((appItem) => (
                      <div
                        key={appItem.id}
                        className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display font-bold text-sm text-[#172B4D]">
                              {appItem.applicantName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                appItem.status === 'approved'
                                  ? 'bg-[#E6F7F5] text-[#00A99D] border border-[#00A99D]/25'
                                  : appItem.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {appItem.status}
                            </span>
                          </div>
                          <p className="text-[#64748B]">
                            {appItem.applicantEmail} · {appItem.contactPhone} ·{' '}
                            <strong className="capitalize text-[#172B4D]">{appItem.propertyType}</strong> ({appItem.parkingCapacity} spaces)
                          </p>
                          <p className="text-[#172B4D]">
                            Address: {appItem.propertyAddress} ({appItem.city})
                          </p>
                        </div>

                        {appItem.status === 'pending' && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <input
                              type="text"
                              aria-label={`Rejection reason for ${appItem.applicantName}`}
                              value={rejectReasonByApp[appItem.id] ?? ''}
                              onChange={(e) =>
                                setRejectReasonByApp((prev) => ({
                                  ...prev,
                                  [appItem.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional decline reason"
                              className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] w-44"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminReviewOwnerApplication({
                                    application: appItem,
                                    decision: 'approved',
                                    adminId: user.uid,
                                    adminEmail: user.email,
                                  });
                                  setStatusMessage(`Approved Parking Owner access for ${appItem.applicantName}.`);
                                  await loadRoleData();
                                  await loadAdminAnalytics();
                                  await onRefreshData();
                                } catch (err) {
                                  setErrorMessage(err instanceof Error ? err.message : 'Unable to approve owner.');
                                }
                              }}
                              className="h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                            >
                              Approve Owner
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminReviewOwnerApplication({
                                    application: appItem,
                                    decision: 'rejected',
                                    rejectionReason: rejectReasonByApp[appItem.id],
                                    adminId: user.uid,
                                    adminEmail: user.email,
                                  });
                                  setStatusMessage(`Declined Parking Owner application for ${appItem.applicantName}.`);
                                  await loadRoleData();
                                  await loadAdminAnalytics();
                                } catch (err) {
                                  setErrorMessage(err instanceof Error ? err.message : 'Unable to reject owner.');
                                }
                              }}
                              className="h-8 px-3 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Parking Listing Verification & Moderation */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#00A99D]" />
                      Parking Listing Verification &amp; Moderation ({adminListings.length})
                    </h2>
                    <p className="text-[11px] text-[#64748B]">
                      Review pending submissions, inspect photos &amp; exact access details, approve/reject listings, or suspend inappropriate spaces.
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Filter admin listings"
                      value={adminListingSearch}
                      onChange={(e) => setAdminListingSearch(e.target.value)}
                      placeholder="Search title, owner, locality..."
                      className="h-8 pl-8 pr-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] w-56 focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        id: 'pending_approval',
                        label: `Pending Approval (${pendingAdminListings.length})`,
                      },
                      {
                        id: 'approved',
                        label: `Approved (${verifiedAdminListings.length})`,
                      },
                      {
                        id: 'rejected',
                        label: `Rejected / Suspended (${rejectedOrSuspendedAdminListings.length})`,
                      },
                      {
                        id: 'paused_or_unavailable',
                        label: `Paused / Unavailable (${pausedOrUnavailableAdminListings.length})`,
                      },
                      { id: 'all', label: `All (${adminListings.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAdminListingFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        adminListingFilter === tab.id
                          ? 'bg-[#102A43] text-white border-[#102A43]'
                          : 'bg-[#F5F7FA] text-[#64748B] border-[#E2E8F0] hover:text-[#172B4D]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const searchLower = adminListingSearch.trim().toLowerCase();
                  const visibleAdminListings = adminListings.filter((l) => {
                    const st = getEffectiveListingStatus(l);
                    const matchesTab =
                      adminListingFilter === 'all'
                        ? true
                        : adminListingFilter === 'pending_approval'
                        ? st === 'pending_approval'
                        : adminListingFilter === 'approved'
                        ? st === 'approved' && !l.suspendedByAdmin
                        : adminListingFilter === 'rejected'
                        ? st === 'rejected' || Boolean(l.suspendedByAdmin)
                        : (st === 'paused' || st === 'unavailable') && !l.suspendedByAdmin;
                    if (!matchesTab) return false;
                    if (!searchLower) return true;
                    return `${l.title} ${l.ownerName} ${l.approxArea}`.toLowerCase().includes(searchLower);
                  });

                  if (visibleAdminListings.length === 0) {
                    return (
                      <p className="text-xs text-[#64748B] py-4">
                        No parking listings match the selected filter.
                      </p>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      {visibleAdminListings.map((l) => {
                        const st = getEffectiveListingStatus(l);
                        const badge = LISTING_STATUS_META[st];
                        const supported = getEffectiveSupportedVehicles(l);
                        const reasonInput = rejectReasonByListing[l.id] ?? '';

                        const runAdminListingModeration = async (
                          decision: 'approved' | 'rejected' | 'suspended'
                        ) => {
                          setErrorMessage(null);
                          setStatusMessage(null);
                          try {
                            await adminModerateListing({
                              listing: l,
                              decision,
                              rejectionReason: reasonInput,
                              adminId: user.uid,
                              adminEmail: user.email,
                            });
                            setStatusMessage(
                              `Listing "${l.title}" marked ${decision} and logged to Admin Audit Logs.`
                            );
                            await loadRoleData();
                            await loadAdminAnalytics();
                            await onRefreshData();
                          } catch (err) {
                            setErrorMessage(
                              err instanceof Error ? err.message : 'Unable to moderate listing.'
                            );
                          }
                        };

                        return (
                          <div
                            key={l.id}
                            className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/55 space-y-3"
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <img
                                  src={l.photos?.[0] || l.imageUrl}
                                  alt={l.title}
                                  referrerPolicy="no-referrer"
                                  className="w-20 h-16 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
                                />
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-display font-bold text-sm text-[#172B4D]">
                                      {l.title}
                                    </p>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                    {l.suspendedByAdmin && (
                                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-rose-100 text-rose-800 border border-rose-300">
                                        Suspended
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#64748B] tabular-nums">
                                    Owner: <strong className="text-[#172B4D]">{l.ownerName}</strong> ·{' '}
                                    {l.approxArea}, {l.city} · ₹{l.pricePerHour}/hr · ₹{l.pricePerDay}/day
                                  </p>
                                  <p className="text-[11px] text-[#64748B]">
                                    {l.propertyType} ({l.parkingType}) · {l.totalSpaces} bays ·{' '}
                                    {supported.map((v) => VEHICLE_LABELS[v]).join(', ')} ·{' '}
                                    {l.photos?.length || 1} photo{(l.photos?.length || 1) === 1 ? '' : 's'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setInspectingListing(l)}
                                  className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-[#102A43]" />
                                  Inspect
                                </button>

                                {st !== 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => void runAdminListingModeration('approved')}
                                    className="h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}

                                {st === 'pending_approval' && (
                                  <>
                                    <input
                                      type="text"
                                      aria-label={`Rejection reason for ${l.title}`}
                                      value={reasonInput}
                                      onChange={(e) =>
                                        setRejectReasonByListing((prev) => ({
                                          ...prev,
                                          [l.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Required reason to reject..."
                                      className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] w-44"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void runAdminListingModeration('rejected')}
                                      className="h-8 px-3 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}

                                {st === 'approved' && (
                                  <>
                                    <input
                                      type="text"
                                      aria-label={`Suspension reason for ${l.title}`}
                                      value={reasonInput}
                                      onChange={(e) =>
                                        setRejectReasonByListing((prev) => ({
                                          ...prev,
                                          [l.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Reason to suspend..."
                                      className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] w-40"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void runAdminListingModeration('suspended')}
                                      className="h-8 px-3 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <ShieldOff className="w-3.5 h-3.5" />
                                      Suspend
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {l.rejectionReason && (
                              <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                                <strong>Reason recorded:</strong> {l.rejectionReason}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Community Reports Moderation */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
                <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#00A99D]" />
                  Moderate Community Reports ({pendingAdminReports.length})
                </h2>
                {pendingAdminReports.length === 0 ? (
                  <p className="text-xs text-[#64748B]">All community reports have been moderated.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingAdminReports.map((r) => (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-xl border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-semibold text-xs text-[#172B4D]">
                            {r.listingTitle} — <span className="capitalize">{r.reportType.replace('_', ' ')}</span>
                          </p>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            By {r.userName} {r.details ? `· "${r.details}"` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await adminModerateReport({
                                  report: r,
                                  decision: 'approved',
                                  adminId: user.uid,
                                  adminEmail: user.email,
                                });
                                await loadRoleData();
                                await loadAdminAnalytics();
                                await onRefreshData();
                              } catch (err) {
                                setErrorMessage(err instanceof Error ? err.message : 'Unable to approve report.');
                              }
                            }}
                            className="h-8 px-3 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await adminModerateReport({
                                  report: r,
                                  decision: 'dismissed',
                                  adminId: user.uid,
                                  adminEmail: user.email,
                                });
                                await loadRoleData();
                                await loadAdminAnalytics();
                              } catch (err) {
                                setErrorMessage(err instanceof Error ? err.message : 'Unable to dismiss report.');
                              }
                            }}
                            className="h-8 px-3 rounded-lg border border-[#E2E8F0] text-[#172B4D] hover:bg-[#F5F7FA] text-xs font-semibold cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 3: USER MANAGEMENT & OWNER PERFORMANCE */}
          {adminConsoleSubTab === 'users_owners' && (
            <AdminUsersAndOwnersPanel
              currentAdminUid={user.uid}
              users={adminUsers}
              ownerPerformance={effectiveAdminAnalytics?.ownerPerformance ?? []}
              onModerateUserStatus={async ({ uid, nextStatus, reason }) => {
                await adminModerateUserStatusViaApi({ uid, nextStatus, reason });
                setStatusMessage(
                  `User account status updated to ${nextStatus} and logged to Admin Audit Logs.`
                );
                await loadRoleData();
                await loadAdminAnalytics();
              }}
            />
          )}

          {/* SUB-TAB 4: PLATFORM BOOKINGS MODERATION, CSV EXPORTS & AUDIT LOGS */}
          {adminConsoleSubTab === 'exports_logs' && (
            <div className="space-y-5">
              {/* Paginated Admin Bookings & Moderation */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#00A99D]" />
                      Platform Bookings &amp; Moderation ({adminBookings.length})
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Inspect booking records or moderate stuck/policy reservations with automatic slot lock release.
                    </p>
                  </div>
                </div>

                {adminBookings.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No reservations placed yet.</p>
                ) : (
                  (() => {
                    const ADMIN_BOOKING_PAGE_SIZE = 10;
                    const totalPages = Math.max(
                      1,
                      Math.ceil(adminBookings.length / ADMIN_BOOKING_PAGE_SIZE)
                    );
                    const safePage = Math.min(adminBookingPage, totalPages);
                    const pagedBookings = adminBookings.slice(
                      (safePage - 1) * ADMIN_BOOKING_PAGE_SIZE,
                      safePage * ADMIN_BOOKING_PAGE_SIZE
                    );
                    return (
                      <>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                              <tr>
                                <th className="py-2 pr-3">Booking ID</th>
                                <th className="py-2 pr-3">Listing</th>
                                <th className="py-2 pr-3">Driver</th>
                                <th className="py-2 pr-3">Schedule</th>
                                <th className="py-2 pr-3">Amount</th>
                                <th className="py-2 pr-3">Status</th>
                                <th className="py-2 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0]/60">
                              {pagedBookings.map((b) => {
                                const badge =
                                  BOOKING_STATUS_META[b.status] ?? BOOKING_STATUS_META.pending;
                                const canModerate =
                                  b.status === 'pending' ||
                                  b.status === 'payment_pending' ||
                                  b.status === 'confirmed';
                                return (
                                  <tr key={b.id} className="hover:bg-[#F5F7FA]/60">
                                    <td className="py-2 pr-3 font-mono text-[#172B4D]">
                                      #{b.id.slice(-8)}
                                    </td>
                                    <td className="py-2 pr-3 font-medium text-[#172B4D]">
                                      {b.listingTitle}
                                    </td>
                                    <td className="py-2 pr-3 text-[#64748B]">{b.driverName}</td>
                                    <td className="py-2 pr-3 tabular-nums text-[#64748B]">
                                      {b.date} · {b.startTime}–{b.endTime}
                                    </td>
                                    <td className="py-2 pr-3 font-semibold text-[#00A99D] tabular-nums">
                                      ₹{b.totalPrice}
                                    </td>
                                    <td className="py-2 pr-3">
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge.className}`}
                                      >
                                        {badge.label}
                                      </span>
                                    </td>
                                    <td className="py-2 text-right whitespace-nowrap space-x-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setInspectingBooking({ booking: b, viewerRole: 'admin' })
                                        }
                                        className="text-xs font-semibold text-[#00A99D] hover:underline cursor-pointer"
                                      >
                                        Inspect
                                      </button>
                                      {canModerate && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setModeratingBookingTarget(b);
                                            setBookingModStatus('cancelled');
                                            setBookingModReason('');
                                            setBookingModError(null);
                                          }}
                                          className="text-xs font-semibold text-[#102A43] hover:underline cursor-pointer"
                                        >
                                          Moderate
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        {totalPages > 1 && (
                          <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] tabular-nums">
                            <span>
                              Page {safePage} of {totalPages}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={safePage <= 1}
                                onClick={() => setAdminBookingPage((p) => Math.max(1, p - 1))}
                                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
                              >
                                Prev
                              </button>
                              <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() =>
                                  setAdminBookingPage((p) => Math.min(totalPages, p + 1))
                                }
                                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
              </div>

              <AdminExportsAndLogsPanel
                adminLogs={adminLogs}
                dateRange={adminDateRange}
                onDownloadCsv={async (reportType) => {
                  const result = await downloadAdminCsvViaApi({
                    type: reportType,
                    startDate: adminDateRange.startDate,
                    endDate: adminDateRange.endDate,
                  });
                  await loadRoleData();
                  return result;
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* ADMIN LISTING INSPECTION MODAL */}
      {inspectingListing && isAdminUser && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect listing ${inspectingListing.title}`}
          onClick={() => setInspectingListing(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">{inspectingListing.title}</h3>
                <p className="text-xs text-slate-300">
                  Admin Listing Review · Owner: {inspectingListing.ownerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingListing(null)}
                aria-label="Close listing review modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 custom-scroll text-xs">
              {/* Photos */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(inspectingListing.photos?.length
                  ? inspectingListing.photos
                  : [inspectingListing.imageUrl]
                ).map((url, idx) => (
                  <img
                    key={`${url}_${idx}`}
                    src={url}
                    alt={`${inspectingListing.title} photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-28 object-cover rounded-lg border border-[#E2E8F0]"
                  />
                ))}
              </div>

              <p className="text-sm text-[#172B4D] leading-relaxed">{inspectingListing.description}</p>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Property &amp; Cover</dt>
                  <dd className="mt-0.5 font-semibold capitalize text-[#172B4D]">
                    {inspectingListing.propertyType} · {inspectingListing.parkingType}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Vehicles &amp; Capacity</dt>
                  <dd className="mt-0.5 font-semibold text-[#172B4D]">
                    {getEffectiveSupportedVehicles(inspectingListing)
                      .map((v) => VEHICLE_LABELS[v])
                      .join(', ')}{' '}
                    ({inspectingListing.totalSpaces} bays)
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Pricing</dt>
                  <dd className="mt-0.5 font-semibold text-[#172B4D] tabular-nums">
                    ₹{inspectingListing.pricePerHour}/hr · ₹{inspectingListing.pricePerDay}/day
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Locality &amp; Coordinates</dt>
                  <dd className="mt-0.5 font-semibold text-[#172B4D] tabular-nums">
                    {inspectingListing.approxArea}, {inspectingListing.city} ({inspectingListing.latitude.toFixed(4)}, {inspectingListing.longitude.toFixed(4)})
                  </dd>
                </div>
                <div className="sm:col-span-2 p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <dt className="text-[#64748B]">Schedule &amp; Security Features</dt>
                  <dd className="mt-0.5 font-semibold text-[#172B4D]">
                    {inspectingListing.availableDays.join(', ')} ({inspectingListing.timeSlots})
                    {inspectingListing.securityFeatures?.length
                      ? ` · ${inspectingListing.securityFeatures.join(', ')}`
                      : ''}
                  </dd>
                </div>
                <div className="sm:col-span-2 p-3 rounded-lg bg-[#E6F7F5]/60 border border-[#00A99D]/25">
                  <dt className="text-[#102A43] font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Private Access Address &amp; Instructions
                  </dt>
                  <dd className="mt-1 text-[#172B4D] space-y-1">
                    {inspectingPrivateAccess ? (
                      <>
                        <p>
                          <strong>Address:</strong> {inspectingPrivateAccess.exactAddress}
                        </p>
                        {inspectingPrivateAccess.accessInstructions && (
                          <p>
                            <strong>Instructions:</strong>{' '}
                            {inspectingPrivateAccess.accessInstructions}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-[#64748B]">No private access record stored.</p>
                    )}
                  </dd>
                </div>
              </dl>

              <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
                <input
                  type="text"
                  aria-label="Rejection or suspension reason"
                  value={rejectReasonByListing[inspectingListing.id] ?? ''}
                  onChange={(e) =>
                    setRejectReasonByListing((prev) => ({
                      ...prev,
                      [inspectingListing.id]: e.target.value,
                    }))
                  }
                  placeholder="Required reason if rejecting or suspending this listing..."
                  className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D]"
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectingListing(null)}
                    className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
                  >
                    Close
                  </button>
                  {getEffectiveListingStatus(inspectingListing) !== 'approved' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminModerateListing({
                            listing: inspectingListing,
                            decision: 'approved',
                            adminId: user.uid,
                            adminEmail: user.email,
                          });
                          setStatusMessage(`Approved "${inspectingListing.title}".`);
                          setInspectingListing(null);
                          await loadRoleData();
                          await onRefreshData();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to approve listing.'
                          );
                        }
                      }}
                      className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                    >
                      Approve Listing
                    </button>
                  )}
                  {getEffectiveListingStatus(inspectingListing) === 'pending_approval' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminModerateListing({
                            listing: inspectingListing,
                            decision: 'rejected',
                            rejectionReason: rejectReasonByListing[inspectingListing.id],
                            adminId: user.uid,
                            adminEmail: user.email,
                          });
                          setStatusMessage(`Rejected "${inspectingListing.title}".`);
                          setInspectingListing(null);
                          await loadRoleData();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to reject listing.'
                          );
                        }
                      }}
                      className="h-9 px-4 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                    >
                      Reject with Reason
                    </button>
                  )}
                  {getEffectiveListingStatus(inspectingListing) === 'approved' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminModerateListing({
                            listing: inspectingListing,
                            decision: 'suspended',
                            rejectionReason: rejectReasonByListing[inspectingListing.id],
                            adminId: user.uid,
                            adminEmail: user.email,
                          });
                          setStatusMessage(`Suspended "${inspectingListing.title}".`);
                          setInspectingListing(null);
                          await loadRoleData();
                          await onRefreshData();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to suspend listing.'
                          );
                        }
                      }}
                      className="h-9 px-4 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                    >
                      Suspend Listing
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SIMULATED PAYMENT MODAL */}
      {payingBooking && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Simulated Payment Checkout"
          onClick={() => setPayingBooking(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-[#E2E8F0] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4">
              <h3 className="font-display font-bold text-base">Complete Booking Payment</h3>
              <p className="text-xs text-[#00A99D] mt-0.5">
                SIMULATED PAYMENT MODE — No real money is charged
              </p>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This is a clearly labelled simulated payment gateway for demonstration purposes. Ready for future Razorpay / UPI gateway integration.
                </span>
              </div>

              <div className="flex items-center justify-between text-sm">
                <span className="text-[#64748B]">{payingBooking.listingTitle}</span>
                <span className="font-display font-bold text-lg text-[#00A99D] tabular-nums">
                  ₹{payingBooking.totalPrice}
                </span>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#172B4D] mb-1.5">
                  Simulated Payment Method
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'simulated_upi', label: 'UPI (Sim)' },
                      { id: 'simulated_card', label: 'Card (Sim)' },
                      { id: 'simulated_wallet', label: 'Wallet (Sim)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayMethod(m.id)}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                        payMethod === m.id
                          ? 'bg-[#E6F7F5] border-[#00A99D] text-[#102A43]'
                          : 'border-[#E2E8F0] text-[#64748B] hover:border-[#102A43]/40'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingBooking(null)}
                  className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={paySubmitting}
                  onClick={handleSimulatedPayment}
                  className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {paySubmitting ? 'Processing Simulation...' : `Confirm Simulated Pay ₹${payingBooking.totalPrice}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INLINE CANCEL CONFIRMATION DIALOG */}
      {cancelConfirmTarget && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Booking Cancellation"
          onClick={() => setCancelConfirmTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-[#E2E8F0] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Cancel Parking Booking?</h3>
              <button
                type="button"
                onClick={() => setCancelConfirmTarget(null)}
                aria-label="Close cancel confirmation"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#172B4D] leading-relaxed">
                Are you sure you want to cancel the reservation for{' '}
                <strong>{cancelConfirmTarget.booking.listingTitle}</strong> on{' '}
                <strong>
                  {cancelConfirmTarget.booking.date} ({cancelConfirmTarget.booking.startTime}–
                  {cancelConfirmTarget.booking.endTime})
                </strong>
                ? The reserved slot lock will be released immediately.
              </p>
              <input
                type="text"
                aria-label="Cancellation reason"
                value={cancelConfirmReason}
                onChange={(e) => setCancelConfirmReason(e.target.value)}
                placeholder="Optional cancellation reason..."
                className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D]"
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelConfirmTarget(null)}
                  className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Keep Booking
                </button>
                <button
                  type="button"
                  disabled={bookingBusyId === cancelConfirmTarget.booking.id}
                  onClick={handleConfirmCancelDialog}
                  className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {bookingBusyId === cancelConfirmTarget.booking.id
                    ? 'Cancelling...'
                    : 'Yes, Cancel Booking'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN BOOKING MODERATION MODAL */}
      {moderatingBookingTarget && isAdminUser && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/60"
          role="dialog"
          aria-modal="true"
          aria-label="Moderate Platform Booking"
          onClick={() => setModeratingBookingTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-[#E2E8F0] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                Moderate Booking #{moderatingBookingTarget.id.slice(-8)}
              </h3>
              <button
                type="button"
                onClick={() => setModeratingBookingTarget(null)}
                aria-label="Close booking moderation dialog"
                className="p-1 rounded text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#172B4D]">
                <strong>{moderatingBookingTarget.listingTitle}</strong> ·{' '}
                {moderatingBookingTarget.date} ({moderatingBookingTarget.startTime}–
                {moderatingBookingTarget.endTime})
              </p>

              <label className="block space-y-1">
                <span className="font-semibold text-[#172B4D]">Moderation Action</span>
                <select
                  value={bookingModStatus}
                  onChange={(e) =>
                    setBookingModStatus(e.target.value as 'cancelled' | 'completed' | 'expired')
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[#172B4D]"
                >
                  <option value="cancelled">Cancel Booking &amp; Release Slot Lock</option>
                  <option value="expired">Mark Expired &amp; Release Slot Lock</option>
                  <option value="completed">Mark Completed</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[#172B4D]">Required Audit Reason</span>
                <textarea
                  rows={2}
                  value={bookingModReason}
                  onChange={(e) => setBookingModReason(e.target.value)}
                  placeholder="Enter reason (minimum 3 characters)..."
                  className="w-full p-2.5 rounded-lg border border-[#E2E8F0] text-[#172B4D]"
                />
              </label>

              {bookingModError && <p className="text-rose-700 font-medium">{bookingModError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModeratingBookingTarget(null)}
                  className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-[#172B4D] font-semibold hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bookingModBusy}
                  onClick={async () => {
                    if (bookingModReason.trim().length < 3) {
                      setBookingModError('Enter a reason of at least 3 characters.');
                      return;
                    }
                    setBookingModBusy(true);
                    setBookingModError(null);
                    try {
                      await adminModerateBookingViaApi({
                        bookingId: moderatingBookingTarget.id,
                        action: bookingModStatus,
                        reason: bookingModReason.trim(),
                      });
                      setStatusMessage(
                        `Booking #${moderatingBookingTarget.id.slice(-8)} moderated to ${bookingModStatus} and logged.`
                      );
                      setModeratingBookingTarget(null);
                      await onRefreshData();
                      await loadRoleData();
                      await loadAdminAnalytics();
                    } catch (err) {
                      setBookingModError(
                        err instanceof Error ? err.message : 'Unable to moderate booking.'
                      );
                    } finally {
                      setBookingModBusy(false);
                    }
                  }}
                  className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {bookingModBusy ? 'Updating...' : 'Apply & Log'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOOKING DETAILS MODAL */}
      <BookingDetailsModal
        booking={inspectingBooking?.booking ?? null}
        viewerRole={inspectingBooking?.viewerRole ?? 'driver'}
        onClose={() => setInspectingBooking(null)}
        onSimulatePay={(b) => setPayingBooking(b)}
        onCompleteBooking={async (b) => {
          await completeBookingAtomic({ booking: b, ownerId: user.uid });
          setStatusMessage(`Booking #${b.id.slice(-8).toUpperCase()} marked Completed.`);
          await loadRoleData();
        }}
        onCancelBooking={async (b, reason) => {
          const actorRole =
            inspectingBooking?.viewerRole === 'admin'
              ? 'admin'
              : inspectingBooking?.viewerRole === 'owner'
              ? 'owner'
              : 'driver';
          await cancelBookingAtomic({
            booking: b,
            actorId: user.uid,
            actorRole,
            reason,
          });
          setStatusMessage(`Booking #${b.id.slice(-8).toUpperCase()} cancelled and slot released.`);
          await onRefreshData();
          await loadRoleData();
        }}
      />
    </section>
  );
}
