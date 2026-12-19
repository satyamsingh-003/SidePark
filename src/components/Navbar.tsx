import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Calendar,
  ChevronDown,
  Handshake,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Search,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AppNotification, UserProfile } from '../types/parking';
import { canAccessRoleView, NAGPUR_LANDMARKS } from '../utils/parkingLogic';

export type ActiveNavSection = 'home' | 'find' | 'share' | 'assistant' | 'dashboard';
export type DashboardSection =
  | 'overview'
  | 'profile'
  | 'bookings'
  | 'listings'
  | 'owner-onboarding'
  | 'settings'
  | 'admin';

interface NavbarProps {
  activeSection: ActiveNavSection;
  onNavigate: (section: ActiveNavSection) => void;
  onNavigateDashboard: (section: DashboardSection) => void;
  selectedArea?: string;
  onSelectArea?: (area: string) => void;
  user: UserProfile | null;
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onOpenAuth: (tab?: 'login' | 'signup') => void;
  onLogout: () => void;
}

export function Navbar({
  activeSection,
  onNavigate,
  onNavigateDashboard,
  selectedArea,
  onSelectArea,
  user,
  notifications,
  onMarkNotificationRead,
  onOpenAuth,
  onLogout,
}: NavbarProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showLocationMenu, setShowLocationMenu] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);
  const locationMenuRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(target)) {
        setShowNotifications(false);
      }
      if (locationMenuRef.current && !locationMenuRef.current.contains(target)) {
        setShowLocationMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowUserMenu(false);
        setShowNotifications(false);
        setShowLocationMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const navItems: Array<{
    id: ActiveNavSection;
    label: string;
    icon: typeof Search;
  }> = [
    { id: 'home', label: 'Home', icon: MapPin },
    { id: 'find', label: 'Find Parking', icon: Search },
    { id: 'share', label: 'SidePark Share', icon: Handshake },
    { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  ];

  const handleNavClick = (id: ActiveNavSection) => {
    onNavigate(id);
    setShowMobileMenu(false);
    setShowNotifications(false);
    setShowUserMenu(false);
    setShowLocationMenu(false);
  };

  const handleDropdownNav = (section: DashboardSection) => {
    setShowUserMenu(false);
    setShowMobileMenu(false);
    setShowNotifications(false);
    onNavigateDashboard(section);
  };

  const isOwnerCapable = canAccessRoleView(user, 'owner');
  const isAdminUser = canAccessRoleView(user, 'admin');
  const activeAreaLabel = selectedArea?.trim() ? selectedArea : 'Nagpur';

  return (
    <header className="sticky top-0 z-[900] bg-[#0B1F33] text-white border-b border-white/10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00A99D] rounded"
        >
          <span className="w-8 h-8 rounded-lg bg-[#102A43] border border-[#00A99D]/40 flex items-center justify-center shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
                fill="#00A99D"
              />
              <text
                x="12"
                y="12"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="9"
                fontWeight="700"
                fontFamily="Manrope, sans-serif"
              >
                P
              </text>
            </svg>
          </span>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            SidePark <span className="text-[#00A99D]">AI</span>
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[#00A99D] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Location Selector, Notifications & Auth/Profile */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Nagpur Location Selector */}
          <div className="relative hidden md:block" ref={locationMenuRef}>
            <button
              type="button"
              aria-label="Select Nagpur locality"
              aria-expanded={showLocationMenu}
              onClick={() => {
                setShowLocationMenu((prev) => !prev);
                setShowNotifications(false);
                setShowUserMenu(false);
              }}
              className="h-9 px-3 rounded-lg bg-[#102A43] hover:bg-[#173654] border border-white/12 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-[#00A99D] shrink-0" />
              <span className="max-w-[110px] truncate">{activeAreaLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showLocationMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white text-[#172B4D] rounded-lg shadow-lg border border-[#E2E8F0] py-1.5 z-50">
                <div className="px-3.5 py-2 border-b border-[#E2E8F0]">
                  <p className="text-[11px] font-semibold text-[#64748B]">Service Region</p>
                  <p className="text-xs font-semibold text-[#102A43]">Nagpur, Maharashtra</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectArea?.('');
                    setShowLocationMenu(false);
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F5F7FA] font-medium text-[#172B4D] cursor-pointer"
                >
                  All Nagpur Areas
                </button>
                {NAGPUR_LANDMARKS.slice(1, 7).map((lm) => (
                  <button
                    key={lm.name}
                    type="button"
                    onClick={() => {
                      onSelectArea?.(lm.name);
                      setShowLocationMenu(false);
                    }}
                    className="w-full text-left px-3.5 py-1.5 text-xs hover:bg-[#E6F7F5] text-[#172B4D] hover:text-[#102A43] cursor-pointer"
                  >
                    {lm.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notifications */}
          <div className="relative" ref={notifMenuRef}>
            <button
              type="button"
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              aria-expanded={showNotifications}
              onClick={() => {
                setShowNotifications((prev) => !prev);
                setShowUserMenu(false);
                setShowLocationMenu(false);
              }}
              className="relative w-9 h-9 rounded-lg bg-[#102A43] hover:bg-[#173654] border border-white/12 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00A99D] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white text-[#172B4D] rounded-lg shadow-lg border border-[#E2E8F0] z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="font-display font-semibold text-sm text-[#102A43]">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    aria-label="Close notifications"
                    className="p-1 text-[#64748B] hover:text-[#172B4D] rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0] custom-scroll">
                  {!user ? (
                    <div className="p-4 text-xs text-[#64748B] text-center">
                      <p className="mb-3">Sign in to receive live booking, verification, and status alerts.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          onOpenAuth('login');
                        }}
                        className="px-3.5 py-2 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-medium cursor-pointer"
                      >
                        Login to SidePark AI
                      </button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="p-5 text-xs text-[#64748B] text-center">
                      No notifications yet. Activity updates will appear here.
                    </div>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 text-xs transition-colors ${n.read ? 'bg-white' : 'bg-[#E6F7F5]/60'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-[#172B4D]">{n.title}</p>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(n.id)}
                              className="text-[11px] font-medium text-[#00A99D] hover:underline shrink-0 cursor-pointer"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-[#64748B] mt-1 leading-relaxed">{n.message}</p>
                        <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                          {new Date(n.createdAt).toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Login / Profile */}
          {user ? (
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                aria-label="Open profile menu"
                aria-expanded={showUserMenu}
                onClick={() => {
                  setShowUserMenu((prev) => !prev);
                  setShowNotifications(false);
                  setShowLocationMenu(false);
                }}
                className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#102A43] hover:bg-[#173654] border border-white/15 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
              >
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-white/25 shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[#00A99D] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {user.fullName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[110px] truncate">{user.fullName.split(' ')[0]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
              </button>
              {showUserMenu && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 mt-2 w-60 bg-white text-[#172B4D] rounded-lg shadow-lg border border-[#E2E8F0] py-1.5 z-50"
                >
                  <div className="px-4 py-2.5 border-b border-[#E2E8F0]">
                    <p className="text-sm font-semibold truncate text-[#102A43]">{user.fullName}</p>
                    <p className="text-xs text-[#64748B] truncate">{user.email}</p>
                    <p className="text-[11px] text-[#00A99D] font-medium mt-0.5">
                      {isAdminUser
                        ? 'Driver · Owner · Admin'
                        : isOwnerCapable
                        ? 'Driver & Verified Owner'
                        : user.ownerStatus === 'pending_verification'
                        ? 'Driver · Owner Pending'
                        : 'Driver Account'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDropdownNav('overview')}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                  >
                    <LayoutGrid className="w-4 h-4 text-[#64748B]" />
                    <span>My Dashboard</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDropdownNav('profile')}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                  >
                    <UserIcon className="w-4 h-4 text-[#64748B]" />
                    <span>My Profile</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDropdownNav('bookings')}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Calendar className="w-4 h-4 text-[#64748B]" />
                    <span>My Bookings</span>
                  </button>

                  {isOwnerCapable ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleDropdownNav('listings')}
                      className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Building2 className="w-4 h-4 text-[#64748B]" />
                      <span>My Parking Listings</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleDropdownNav('owner-onboarding')}
                      className="w-full text-left px-4 py-2 text-sm text-[#00A99D] font-medium hover:bg-[#E6F7F5] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Handshake className="w-4 h-4 text-[#00A99D]" />
                      <span>Become a Parking Owner</span>
                    </button>
                  )}

                  {isAdminUser && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleDropdownNav('admin')}
                      className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Shield className="w-4 h-4 text-[#102A43]" />
                      <span>Admin Console</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDropdownNav('settings')}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-[#64748B]" />
                    <span>Settings</span>
                  </button>

                  <div className="my-1 border-t border-[#E2E8F0]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowUserMenu(false);
                      onLogout();
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Login
            </button>
          )}

          {/* Mobile menu toggle */}
          <button
            type="button"
            aria-label={showMobileMenu ? 'Close menu' : 'Open menu'}
            onClick={() => setShowMobileMenu((prev) => !prev)}
            className="lg:hidden w-9 h-9 rounded-lg bg-[#102A43] hover:bg-[#173654] border border-white/12 text-white flex items-center justify-center cursor-pointer"
          >
            {showMobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {showMobileMenu && (
        <div className="lg:hidden bg-[#102A43] border-t border-white/10 px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                  isActive ? 'bg-[#0B1F33] text-white border border-[#00A99D]/40' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 text-[#00A99D]" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {user && (
            <div className="pt-2.5 mt-1 border-t border-white/10 space-y-1">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Account Workspace
              </p>
              <button
                type="button"
                onClick={() => handleDropdownNav('bookings')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-[#00A99D]" />
                <span>My Bookings</span>
              </button>
              <button
                type="button"
                onClick={() => handleDropdownNav(isOwnerCapable ? 'listings' : 'owner-onboarding')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-[#00A99D]" />
                <span>{isOwnerCapable ? 'Owner Dashboard' : 'Become a Parking Owner'}</span>
              </button>
              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => handleDropdownNav('admin')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold text-[#E6F7F5] bg-[#0B1F33] border border-[#00A99D]/40 cursor-pointer"
                >
                  <Shield className="w-4 h-4 text-[#00A99D]" />
                  <span>Admin Console</span>
                </button>
              )}
            </div>
          )}
          <div className="pt-2.5 mt-1 border-t border-white/10 flex items-center justify-between text-xs text-slate-300 px-3">
            <span className="flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
              <span>Service Area: Nagpur, Maharashtra</span>
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
