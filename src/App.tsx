import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ChevronDown, ChevronUp, Filter } from 'lucide-react';
import { AIAssistantPanel } from './components/AIAssistantPanel';
import { AuthDrawer, type AuthSuccessPayload } from './components/AuthDrawer';
import { BookingModal } from './components/BookingModal';
import { BottomShowcaseRow } from './components/BottomShowcaseRow';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FiltersSidebar } from './components/FiltersSidebar';
import { HeroSection } from './components/HeroSection';
import { LegalInfoModal, type LegalTopic } from './components/LegalInfoModal';
import { ListingCardsPanel } from './components/ListingCardsPanel';
import { ListingDetailsModal } from './components/ListingDetailsModal';
import { NagpurMap } from './components/NagpurMap';
import { Navbar, type ActiveNavSection, type DashboardSection } from './components/Navbar';
import { SideParkShareModal } from './components/SideParkShareModal';
import { DEMO_NAGPUR_LISTINGS } from './data/nagpurListings';
import {
  auth,
  ensureUserProfile,
  expireStalePendingBookings,
  fetchApprovedReports,
  fetchDriverBookings,
  fetchSavedParking,
  fetchUserNotifications,
  fetchUserOwnerApplication,
  fetchVerifiedListings,
  isFirebaseConfigured,
  isPendingSignup,
  markNotificationRead,
  testConnection,
  toggleSavedParking,
} from './firebase/client';
import type {
  AppNotification,
  Booking,
  ExtractedSearchFilters,
  ParkingListing,
  ParkingReport,
  SavedParkingRecord,
  SearchFilters,
  UserProfile,
} from './types/parking';
import { filterAndSortListings } from './utils/parkingLogic';

const INITIAL_FILTERS: SearchFilters = {
  query: '',
  categories: ['public', 'private', 'premium'],
  availability: 'all',
  maxPricePerHour: 100,
  maxPricePerDay: 1000,
  maxDistanceKm: null,
  vehicleType: 'all',
  coveredOnly: false,
};

function SideParkApp() {
  const discoveryRef = useRef<HTMLDivElement | null>(null);

  const [activeNav, setActiveNav] = useState<ActiveNavSection>('home');
  const [dashboardSection, setDashboardSection] = useState<DashboardSection>('overview');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authErrorNotice, setAuthErrorNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(INITIAL_FILTERS);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Firebase Auth & User Profile
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  // Data state
  const [firestoreListings, setFirestoreListings] = useState<ParkingListing[]>([]);
  const [approvedReports, setApprovedReports] = useState<ParkingReport[]>([]);
  const [driverBookings, setDriverBookings] = useState<Booking[]>([]);
  const [savedRecords, setSavedRecords] = useState<SavedParkingRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Interactive modals & drawers
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    DEMO_NAGPUR_LISTINGS[0]?.id ?? null
  );
  const [detailsListing, setDetailsListing] = useState<ParkingListing | null>(null);
  const [bookingListing, setBookingListing] = useState<ParkingListing | null>(null);
  const [authDrawerOpen, setAuthDrawerOpen] = useState(false);
  const [authDrawerTab, setAuthDrawerTab] = useState<'login' | 'signup'>('login');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<ParkingListing | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInitialQuery, setAssistantInitialQuery] = useState('');
  const [legalTopic, setLegalTopic] = useState<LegalTopic>(null);

  // Startup Firestore connectivity check
  useEffect(() => {
    void testConnection();
  }, []);

  // Load public verified listings & approved community reports
  const loadPublicData = useCallback(async () => {
    try {
      const [liveListings, liveReports] = await Promise.all([
        fetchVerifiedListings(),
        fetchApprovedReports(),
      ]);
      setFirestoreListings(liveListings);
      setApprovedReports(liveReports);
    } catch (err) {
      console.error('Public Firestore load notice:', err);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  // Load authenticated user records
  const loadUserScopedData = useCallback(async (uid: string) => {
    try {
      const [bookings, saved, notifs] = await Promise.all([
        fetchDriverBookings(uid),
        fetchSavedParking(uid),
        fetchUserNotifications(uid),
      ]);
      const expiredCount = await expireStalePendingBookings(bookings, uid).catch(() => 0);
      const effectiveBookings =
        expiredCount > 0 ? await fetchDriverBookings(uid) : bookings;
      setDriverBookings(effectiveBookings);
      setSavedRecords(saved);
      setNotifications(notifs);
    } catch (err) {
      console.error('User data load notice:', err);
    }
  }, []);

  // Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setDriverBookings([]);
        setSavedRecords([]);
        setNotifications([]);
        setAuthReady(true);
        return;
      }
      if (isPendingSignup(fbUser.email)) {
        return;
      }
      try {
        if (fbUser.emailVerified) {
          const tokenResult = await fbUser.getIdTokenResult();
          if (!tokenResult.claims.email_verified) {
            await fbUser.getIdToken(true);
          }
        }
        const [profile, ownerApp] = await Promise.all([
          ensureUserProfile({
            uid: fbUser.uid,
            fullName: fbUser.displayName || fbUser.email?.split('@')[0] || 'SidePark User',
            email: fbUser.email || `${fbUser.uid}@phone.sidepark.ai`,
            phone: fbUser.phoneNumber || undefined,
            photoUrl: fbUser.photoURL || undefined,
            emailVerified: fbUser.emailVerified,
          }),
          fetchUserOwnerApplication(fbUser.uid).catch(() => null),
        ]);
        const effectiveOwnerStatus =
          profile.isOwner
            ? 'verified'
            : ownerApp?.status === 'pending'
            ? 'pending_verification'
            : ownerApp?.status === 'rejected'
            ? 'rejected'
            : profile.ownerStatus ?? 'none';
        setUser({ ...profile, ownerStatus: effectiveOwnerStatus });
        await loadUserScopedData(fbUser.uid);
      } catch (err) {
        console.error('Profile sync failed:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadUserScopedData]);

  // Combine Firestore verified listings with clearly labelled Nagpur demo listings
  const allListings = useMemo(() => {
    const liveIds = new Set(firestoreListings.map((l) => l.id));
    const merged = [
      ...firestoreListings,
      ...DEMO_NAGPUR_LISTINGS.filter((d) => !liveIds.has(d.id)),
    ];
    return merged;
  }, [firestoreListings]);

  const { results: filteredListings, destination } = useMemo(
    () => filterAndSortListings(allListings, filters),
    [allListings, filters]
  );

  // Keep selectedListingId valid when filters change
  useEffect(() => {
    if (
      filteredListings.length > 0 &&
      !filteredListings.some((l) => l.id === selectedListingId)
    ) {
      setSelectedListingId(filteredListings[0].id);
    }
  }, [filteredListings, selectedListingId]);

  const savedIdSet = useMemo(
    () => new Set(savedRecords.map((s) => s.listingId)),
    [savedRecords]
  );

  const savedListings = useMemo(
    () => allListings.filter((l) => savedIdSet.has(l.id)),
    [allListings, savedIdSet]
  );

  const closeAllOverlays = useCallback(() => {
    setDetailsListing(null);
    setBookingListing(null);
    setShareModalOpen(false);
    setEditingListing(null);
    setAssistantOpen(false);
    setAuthDrawerOpen(false);
    setLegalTopic(null);
  }, []);

  const handleNavigate = (section: ActiveNavSection) => {
    if (section === 'share') {
      setEditingListing(null);
      setShareModalOpen(true);
      return;
    }
    if (section === 'assistant') {
      setAssistantInitialQuery('');
      setAssistantOpen(true);
      return;
    }
    closeAllOverlays();
    if (section === 'dashboard') {
      setDashboardSection('overview');
    }
    setActiveNav(section);
    if (section === 'find') {
      setTimeout(() => {
        discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else if (section === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNavigateDashboard = (section: DashboardSection) => {
    closeAllOverlays();
    setDashboardSection(section);
    setActiveNav('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    if (isFirebaseConfigured && auth) {
      await signOut(auth);
    }
    setAuthNotice(null);
    setAuthErrorNotice(null);
    setDashboardSection('overview');
    setActiveNav('home');
  };

  const handleRefreshAll = async () => {
    await loadPublicData();
    if (user) {
      await loadUserScopedData(user.uid);
    }
  };

  const handleToggleSave = async (listingId: string) => {
    if (!user) {
      setAuthDrawerTab('login');
      setAuthDrawerOpen(true);
      return;
    }
    const target = allListings.find((l) => l.id === listingId);
    if (target?.isDemo) {
      // Allow local session bookmark preview for demo cards without failing Firestore exists() check
      setSavedRecords((prev) => {
        const exists = prev.some((s) => s.listingId === listingId);
        return exists
          ? prev.filter((s) => s.listingId !== listingId)
          : [
              ...prev,
              {
                id: `${user.uid}_${listingId}`,
                userId: user.uid,
                listingId,
                createdAt: new Date().toISOString(),
              },
            ];
      });
      return;
    }
    await toggleSavedParking(user.uid, listingId, savedIdSet.has(listingId));
    await loadUserScopedData(user.uid);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#172B4D]">
      <Navbar
        activeSection={activeNav}
        onNavigate={handleNavigate}
        onNavigateDashboard={handleNavigateDashboard}
        selectedArea={filters.query}
        onSelectArea={(area) => {
          setFilters((prev) => ({ ...prev, query: area }));
          setActiveNav('find');
          setTimeout(() => {
            discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 60);
        }}
        user={user}
        notifications={notifications}
        onMarkNotificationRead={async (id) => {
          await markNotificationRead(id);
          if (user) await loadUserScopedData(user.uid);
        }}
        onOpenAuth={(tab = 'login') => {
          setAuthDrawerTab(tab);
          setAuthDrawerOpen(true);
        }}
        onLogout={handleLogout}
      />

      {authNotice && (
        <div className="bg-[#E6F7F5] border-b border-[#00A99D]/25 px-4 py-2 text-xs text-[#102A43] flex items-center justify-between gap-3">
          <span>{authNotice}</span>
          <button
            type="button"
            onClick={() => setAuthNotice(null)}
            className="text-[#008F85] font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {authErrorNotice && (
        <div
          role="alert"
          className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-900 flex items-center justify-between gap-3"
        >
          <span>{authErrorNotice}</span>
          <button
            type="button"
            onClick={() => setAuthErrorNotice(null)}
            className="text-rose-700 font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeNav === 'dashboard' ? (
        <main className="flex-1">
          <DashboardView
            user={user}
            activeSection={dashboardSection}
            onChangeSection={setDashboardSection}
            driverBookings={driverBookings}
            savedListings={savedListings}
            notifications={notifications}
            onOpenAuth={() => {
              setAuthDrawerTab('login');
              setAuthDrawerOpen(true);
            }}
            onOpenShareModal={() => {
              setEditingListing(null);
              setShareModalOpen(true);
            }}
            onEditListing={(l) => {
              setEditingListing(l);
              setShareModalOpen(true);
            }}
            onOpenListing={(l) => setDetailsListing(l)}
            onSearchParking={(queryText) => {
              setFilters((prev) => ({ ...prev, query: queryText }));
              setActiveNav('find');
              setTimeout(() => {
                discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 60);
            }}
            onRefreshData={handleRefreshAll}
            onUserUpdated={(next) => setUser(next)}
            onLogout={handleLogout}
          />
        </main>
      ) : (
        <main className="flex-1">
          <HeroSection
            searchQuery={filters.query}
            onSearchChange={(val) => setFilters((prev) => ({ ...prev, query: val }))}
            onSearchSubmit={(val) => {
              setFilters((prev) => ({ ...prev, query: val }));
              discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            onOpenShareModal={() => setShareModalOpen(true)}
          />

          <div
            ref={discoveryRef}
            className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 space-y-8"
          >
            {/* Section Heading & Mobile Collapsible Filters Trigger */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#102A43] tracking-tight">
                    Discover Parking in Nagpur
                  </h2>
                  <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                    Showing parking near <strong className="text-[#172B4D]">{destination.name}</strong> ·{' '}
                    <span className="tabular-nums">{filteredListings.length}</span> spaces available to explore
                  </p>
                </div>
              </div>

              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((prev) => !prev)}
                  aria-expanded={mobileFiltersOpen}
                  className="w-full h-10 px-4 rounded-lg bg-white border border-[#E2E8F0] shadow-xs flex items-center justify-between text-sm font-medium text-[#172B4D] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-[#102A43]" />
                    <span>Parking Filters ({filteredListings.length} found)</span>
                  </span>
                  {mobileFiltersOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {mobileFiltersOpen && (
                  <div className="mt-2.5">
                    <FiltersSidebar
                      filters={filters}
                      onChange={setFilters}
                      onReset={() => setFilters(INITIAL_FILTERS)}
                      resultCount={filteredListings.length}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 3-Column Discovery Grid: Filters | Interactive Nagpur Map | Synchronized Listing Cards */}
            <section
              aria-label="Nagpur parking discovery workspace"
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              <div className="hidden lg:block lg:col-span-3">
                <FiltersSidebar
                  filters={filters}
                  onChange={setFilters}
                  onReset={() => setFilters(INITIAL_FILTERS)}
                  resultCount={filteredListings.length}
                />
              </div>

              <div className="lg:col-span-5 space-y-2">
                <NagpurMap
                  listings={filteredListings}
                  selectedListingId={selectedListingId}
                  destination={destination}
                  onSelectListing={(l) => setSelectedListingId(l.id)}
                  onOpenDetails={(l) => setDetailsListing(l)}
                />
                <p className="px-1 text-[11px] text-[#64748B]">
                  Includes clearly labelled demonstration data · Live SidePark Share listings sync via Firestore
                </p>
              </div>

              <div className="lg:col-span-4">
                <ListingCardsPanel
                  listings={filteredListings}
                  selectedListingId={selectedListingId}
                  onSelectListing={(l) => setSelectedListingId(l.id)}
                  onOpenDetails={(l) => setDetailsListing(l)}
                  onBookNow={(l) => setBookingListing(l)}
                  onResetFilters={() => setFilters(INITIAL_FILTERS)}
                />
              </div>
            </section>

            {/* Product Sections: Why SidePark AI | How It Works | SidePark Share | AI Assistant */}
            <BottomShowcaseRow
              onOpenShareModal={() => setShareModalOpen(true)}
              onSubmitAssistantQuery={(q) => {
                setAssistantInitialQuery(q);
                setAssistantOpen(true);
              }}
            />
          </div>
        </main>
      )}

      {/* Professional Multi-Column Footer */}
      <footer className="bg-[#0B1F33] text-slate-300 border-t border-white/10 mt-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8">
            {/* Brand & Description */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-md bg-[#102A43] border border-[#00A99D]/40 flex items-center justify-center shrink-0">
                  <span className="font-display font-bold text-xs text-[#00A99D]">P</span>
                </span>
                <span className="font-display text-base font-bold text-white">
                  SidePark <span className="text-[#00A99D]">AI</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                Smart parking discovery and private parking sharing built for drivers and property
                owners across Nagpur, Maharashtra.
              </p>
            </div>

            {/* Product */}
            <div className="lg:col-span-3 space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-white">Product</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('find')}
                    className="hover:text-white cursor-pointer"
                  >
                    Find Parking
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav('home');
                      setTimeout(() => {
                        document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
                      }, 60);
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    How It Works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('assistant')}
                    className="hover:text-white cursor-pointer"
                  >
                    AI Parking Assistant
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('dashboard')}
                    className="hover:text-white cursor-pointer"
                  >
                    Driver Dashboard
                  </button>
                </li>
              </ul>
            </div>

            {/* Parking Owners */}
            <div className="lg:col-span-3 space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-white">Parking Owners</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('share')}
                    className="hover:text-white cursor-pointer"
                  >
                    SidePark Share
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setShareModalOpen(true)}
                    className="hover:text-white cursor-pointer"
                  >
                    List Your Parking
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigateDashboard(user?.isOwner ? 'listings' : 'owner-onboarding')}
                    className="hover:text-white cursor-pointer"
                  >
                    Owner Dashboard
                  </button>
                </li>
              </ul>
            </div>

            {/* Support & Legal */}
            <div className="lg:col-span-2 space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-white">Support &amp; Legal</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTopic('support')}
                    className="hover:text-white cursor-pointer"
                  >
                    Support
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTopic('contact')}
                    className="hover:text-white cursor-pointer"
                  >
                    Contact
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTopic('privacy')}
                    className="hover:text-white cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTopic('terms')}
                    className="hover:text-white cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <span>&copy; {new Date().getFullYear()} SidePark AI. All rights reserved.</span>
            <span>Service Coverage: Nagpur, Maharashtra</span>
          </div>
        </div>
      </footer>

      {/* Right-Side Auth Drawer */}
      <AuthDrawer
        isOpen={authDrawerOpen}
        initialTab={authDrawerTab}
        onClose={() => setAuthDrawerOpen(false)}
        onAuthSuccess={(payload?: AuthSuccessPayload) => {
          if (payload?.notice) {
            setAuthNotice(payload.notice);
          } else if (!payload?.errorNotice) {
            setAuthNotice(null);
          }
          if (payload?.errorNotice) {
            setAuthErrorNotice(payload.errorNotice);
          } else {
            setAuthErrorNotice(null);
          }
          if (payload?.profile) {
            setUser(payload.profile);
            setAuthReady(true);
            void loadUserScopedData(payload.profile.uid);
          } else if (authReady && auth?.currentUser) {
            void loadUserScopedData(auth.currentUser.uid);
          }
        }}
      />

      {/* SidePark Share Listing Modal */}
      <SideParkShareModal
        isOpen={shareModalOpen}
        user={user}
        editingListing={editingListing}
        onClose={() => {
          setShareModalOpen(false);
          setEditingListing(null);
        }}
        onRequireAuth={() => {
          setShareModalOpen(false);
          setEditingListing(null);
          setAuthDrawerTab('login');
          setAuthDrawerOpen(true);
        }}
        onOpenOwnerOnboarding={() => {
          handleNavigateDashboard('owner-onboarding');
        }}
        onListingCreated={() => {
          void handleRefreshAll();
        }}
      />

      {/* Parking Listing Details & Community Reports Modal */}
      <ListingDetailsModal
        listing={detailsListing}
        user={user}
        isSaved={detailsListing ? savedIdSet.has(detailsListing.id) : false}
        reports={approvedReports}
        userBookings={driverBookings}
        onClose={() => setDetailsListing(null)}
        onToggleSave={handleToggleSave}
        onBookNow={(l) => {
          setDetailsListing(null);
          setBookingListing(l);
        }}
        onRequireAuth={() => {
          setAuthDrawerTab('login');
          setAuthDrawerOpen(true);
        }}
        onReportSubmitted={() => {
          void loadPublicData();
        }}
      />

      {/* Booking Workflow Modal */}
      <BookingModal
        listing={bookingListing}
        user={user}
        existingBookings={driverBookings}
        onClose={() => setBookingListing(null)}
        onRequireAuth={() => {
          setBookingListing(null);
          setAuthDrawerTab('login');
          setAuthDrawerOpen(true);
        }}
        onBookingCreated={() => {
          void handleRefreshAll();
        }}
        onViewMyBookings={() => handleNavigateDashboard('bookings')}
      />

      {/* AI Parking Assistant Modal */}
      <AIAssistantPanel
        isOpen={assistantOpen}
        initialQuery={assistantInitialQuery}
        listings={allListings}
        destinationQuery={filters.query}
        user={user}
        driverBookings={driverBookings}
        onClose={() => setAssistantOpen(false)}
        onOpenListing={(l) => setDetailsListing(l)}
        onFocusOnMap={(listing, extracted?: ExtractedSearchFilters) => {
          setAssistantOpen(false);
          setActiveNav('find');
          if (extracted?.destination) {
            setFilters((prev) => ({
              ...prev,
              query: extracted.destination ?? prev.query,
            }));
          }
          setSelectedListingId(listing.id);
          setTimeout(() => {
            discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
        onApplyFiltersToMap={(extracted: ExtractedSearchFilters) => {
          setAssistantOpen(false);
          setActiveNav('find');
          setFilters((prev) => ({
            ...prev,
            query: extracted.destination ?? prev.query,
            maxPricePerHour:
              extracted.maxPricePerHour !== undefined
                ? Math.min(100, Math.max(10, extracted.maxPricePerHour))
                : prev.maxPricePerHour,
            maxPricePerDay:
              extracted.maxPricePerDay !== undefined
                ? Math.min(1000, Math.max(50, extracted.maxPricePerDay))
                : prev.maxPricePerDay,
            vehicleType: extracted.vehicleType ?? prev.vehicleType,
            coveredOnly:
              extracted.coveredOnly !== undefined ? extracted.coveredOnly : prev.coveredOnly,
            categories:
              extracted.categoryPreference && extracted.categoryPreference !== 'all'
                ? [extracted.categoryPreference]
                : prev.categories,
          }));
          setTimeout(() => {
            discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
        onBookNow={(l) => {
          setAssistantOpen(false);
          setBookingListing(l);
        }}
        onRequireAuth={() => {
          setAuthDrawerTab('login');
          setAuthDrawerOpen(true);
        }}
      />

      {/* Footer Support & Legal Info Modal */}
      <LegalInfoModal topic={legalTopic} onClose={() => setLegalTopic(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SideParkApp />
    </ErrorBoundary>
  );
}
