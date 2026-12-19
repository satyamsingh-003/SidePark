import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  createBookingRequest,
  fetchListingSlotLocksForDate,
  type CreateBookingResult,
} from '../firebase/client';
import type {
  Booking,
  BookingSlotLock,
  ParkingListing,
  PaymentRecord,
  UserProfile,
} from '../types/parking';
import {
  calculateBookingPriceBreakdown,
  checkBookingTimeConflict,
  computeAvailableTimeSlotsForDate,
  getEffectiveSupportedVehicles,
  isBookingVehicleCompatible,
  isListingOpenOnDate,
  isTimeRangeWithinOperatingHours,
  parseTimeRangeFromTimeSlots,
  parseTimeToMinutes,
} from '../utils/parkingLogic';

interface BookingModalProps {
  listing: ParkingListing | null;
  user: UserProfile | null;
  existingBookings: Booking[];
  onClose: () => void;
  onRequireAuth: () => void;
  onBookingCreated: () => void;
  onViewMyBookings?: () => void;
}

export function BookingModal({
  listing,
  user,
  existingBookings,
  onClose,
  onRequireAuth,
  onBookingCreated,
  onViewMyBookings,
}: BookingModalProps) {
  const getLocalYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  const todayStr = getLocalYmd(new Date());
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [vehicleType, setVehicleType] = useState<'car' | 'bike' | 'suv'>('car');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [notes, setNotes] = useState('');

  // Live slot lock state fetched from Firestore for selected listing & date
  const [slotLocks, setSlotLocks] = useState<BookingSlotLock[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Demo / Simulated payment choice (NO real gateway / card inputs)
  const [demoPaymentChoice, setDemoPaymentChoice] = useState<'pay_later' | 'pay_now_demo'>('pay_later');
  const [demoMethod, setDemoMethod] = useState<PaymentRecord['method']>('simulated_upi');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<CreateBookingResult | null>(null);

  useEffect(() => {
    if (!listing) return;
    const supported = getEffectiveSupportedVehicles(listing);
    const defaultVeh: 'car' | 'bike' | 'suv' = supported.includes('car')
      ? 'car'
      : supported.includes('suv')
      ? 'suv'
      : 'bike';
    setVehicleType(defaultVeh);

    const op = parseTimeRangeFromTimeSlots(listing.timeSlots);
    const toHHMM = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

    // Pick today if an upcoming open 1h slot remains, otherwise advance to the next open day
    const now = new Date();
    let chosenDate = getLocalYmd(now);
    let chosenStartMin = Math.max(op.startMinutes, 10 * 60);

    const todaySlots = computeAvailableTimeSlotsForDate({
      listing,
      date: chosenDate,
      slotLocks: [],
      existingBookings: [],
      nowMs: now.getTime(),
    });
    const firstTodayAvailable = todaySlots.find((s) => s.available);
    if (firstTodayAvailable) {
      chosenStartMin = firstTodayAvailable.startMinutes;
    } else {
      for (let offset = 1; offset <= 7; offset++) {
        const candidate = new Date(now.getTime() + offset * 86400000);
        const candidateStr = getLocalYmd(candidate);
        if (isListingOpenOnDate(listing, candidateStr).open) {
          chosenDate = candidateStr;
          chosenStartMin =
            Math.max(op.startMinutes, 10 * 60) + 60 <= op.endMinutes
              ? Math.max(op.startMinutes, 10 * 60)
              : op.startMinutes;
          break;
        }
      }
    }

    const safeStart =
      chosenStartMin + 60 <= op.endMinutes ? chosenStartMin : op.startMinutes;
    const safeEnd = Math.min(op.endMinutes, safeStart + 120);
    setDate(chosenDate);
    setStartTime(toHHMM(safeStart));
    setEndTime(toHHMM(Math.max(safeStart + 60, safeEnd)));

    setAcceptedTerms(false);
    setDemoPaymentChoice('pay_later');
    setErrorMsg(null);
    setCreatedResult(null);
  }, [listing]);

  useEffect(() => {
    if (!listing || listing.isDemo || !date) {
      setSlotLocks([]);
      return;
    }
    let active = true;
    setLoadingSlots(true);
    fetchListingSlotLocksForDate(listing.id, date)
      .then((locks) => {
        if (active) setSlotLocks(locks);
      })
      .catch(() => {
        if (active) setSlotLocks([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [listing, date]);

  const dayAvailability = useMemo(() => {
    if (!listing) return { open: true, weekday: null as string | null, reason: undefined };
    return isListingOpenOnDate(listing, date);
  }, [listing, date]);

  const availableTimeSlots = useMemo(() => {
    if (!listing) return [];
    return computeAvailableTimeSlotsForDate({
      listing,
      date,
      slotLocks,
      existingBookings,
    });
  }, [listing, date, slotLocks, existingBookings]);

  const pricing = useMemo(() => {
    if (!listing) {
      return {
        valid: false,
        hours: 0,
        hourlySubtotal: 0,
        dailyCapApplied: false,
        savings: 0,
        totalPrice: 0,
        error: '',
      };
    }
    return calculateBookingPriceBreakdown(
      startTime,
      endTime,
      listing.pricePerHour,
      listing.pricePerDay
    );
  }, [listing, startTime, endTime]);

  if (!listing) return null;

  const primaryPhoto = listing.photos?.[0] || listing.imageUrl;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      onRequireAuth();
      return;
    }

    if (user.accountStatus === 'suspended') {
      setErrorMsg(
        'Your account is currently suspended. You cannot place new parking bookings until an Admin reactivates your account.'
      );
      return;
    }

    if (listing.isDemo) {
      setErrorMsg(
        'This is a demonstration showcase listing. Book a verified live SidePark Share listing (or approve a submitted listing in Admin Console) to create real Firestore reservations.'
      );
      return;
    }

    if (listing.ownerId === user.uid) {
      setErrorMsg('You cannot book your own parking listing.');
      return;
    }

    if (!dayAvailability.open) {
      setErrorMsg(dayAvailability.reason || 'This parking space is closed on the chosen day.');
      return;
    }

    if (!pricing.valid) {
      setErrorMsg(pricing.error || 'Please select valid start and end times.');
      return;
    }

    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);
    const opCheck = isTimeRangeWithinOperatingHours(startMinutes, endMinutes, listing.timeSlots);
    if (!opCheck.valid) {
      setErrorMsg(opCheck.reason || 'Selected time falls outside listing operating hours.');
      return;
    }

    if (!isBookingVehicleCompatible(listing, vehicleType)) {
      setErrorMsg('This listing does not support the selected vehicle type.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMsg('Please accept the booking terms and cancellation policy before continuing.');
      return;
    }

    // Local conflict check before network call
    const localConflict = checkBookingTimeConflict(existingBookings, {
      listingId: listing.id,
      date,
      startMinutes,
      endMinutes,
      totalSpaces: listing.totalSpaces,
    });
    if (localConflict.hasConflict) {
      setErrorMsg(localConflict.message || 'Selected time slot overlaps an existing booking.');
      return;
    }

    setSubmitting(true);
    try {
      // Server-side schedule, operating-hours, vehicle & conflict validation
      const checkRes = await fetch('/api/bookings/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listing.id,
          date,
          startTime,
          endTime,
          vehicleType,
          availableDays: listing.availableDays,
          timeSlots: listing.timeSlots,
          supportedVehicleTypes: listing.supportedVehicleTypes,
          legacyVehicleType: listing.vehicleType,
          pricePerHour: listing.pricePerHour,
          pricePerDay: listing.pricePerDay,
          totalSpaces: listing.totalSpaces,
          existingBookings,
          slotLocks,
        }),
      });
      const checkData = await checkRes.json();
      if (!checkRes.ok) {
        setErrorMsg(checkData.error || 'Schedule validation failed.');
        setSubmitting(false);
        return;
      }

      const result = await createBookingRequest({
        listing,
        driverId: user.uid,
        driverName: user.fullName,
        driverPhone: user.phone,
        date,
        startTime,
        endTime,
        startMinutes,
        endMinutes,
        hours: pricing.hours,
        totalPrice: pricing.totalPrice,
        vehicleType,
        vehicleNumber,
        notes,
        payUpfrontDemo: demoPaymentChoice === 'pay_now_demo',
        demoPaymentMethod: demoMethod,
      });

      setCreatedResult(result);
      onBookingCreated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit booking request. Please try again.'
      );
      // Refresh slot locks in case of concurrent reservation conflict
      if (!listing.isDemo) {
        fetchListingSlotLocksForDate(listing.id, date)
          .then(setSlotLocks)
          .catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Book ${listing.title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0B1F33] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base">Book This Parking Space</h2>
            <p className="text-xs text-slate-300 truncate">{listing.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-4 custom-scroll">
          {/* Listing Summary Strip */}
          <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] flex items-center gap-3">
            <img
              src={primaryPhoto}
              alt={listing.title}
              referrerPolicy="no-referrer"
              className="w-16 h-14 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
            />
            <div className="min-w-0 flex-1 text-xs space-y-0.5">
              <p className="font-display font-bold text-sm text-[#172B4D] truncate">
                {listing.title}
              </p>
              <p className="text-[#64748B] flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-[#00A99D] shrink-0" />
                <span>
                  {listing.approxArea}, {listing.city || 'Nagpur'} · {listing.totalSpaces} bay(s)
                </span>
              </p>
              <p className="text-[11px] text-[#64748B]">
                Open: <strong className="text-[#172B4D]">{listing.availableDays.join(', ')}</strong> ·{' '}
                {listing.timeSlots}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-display font-bold text-base text-[#00A99D] tabular-nums">
                ₹{listing.pricePerHour}/hr
              </p>
              <p className="text-[11px] text-[#64748B] tabular-nums">
                ₹{listing.pricePerDay}/day cap
              </p>
            </div>
          </div>

          {!user && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Sign in to reserve this parking space and view live slot occupancy.
              </span>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3 py-1.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white font-semibold cursor-pointer shrink-0"
              >
                Login
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {createdResult ? (
            <div className="p-5 rounded-xl bg-[#E6F7F5] border border-[#00A99D]/30 text-[#102A43] space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-base">
                <CheckCircle2 className="w-5 h-5 text-[#00A99D] shrink-0" />
                Booking Submitted — Pending Owner Confirmation
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white/80 rounded-lg p-3 border border-[#00A99D]/20">
                <div>
                  <dt className="text-[#64748B]">Booking ID</dt>
                  <dd className="font-mono font-semibold text-[#172B4D] truncate">
                    #{createdResult.bookingId.slice(-8).toUpperCase()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Assigned Bay</dt>
                  <dd className="font-semibold text-[#172B4D]">Bay #{createdResult.bayIndex + 1}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Schedule</dt>
                  <dd className="font-semibold text-[#172B4D] tabular-nums">
                    {date} · {startTime}–{endTime}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Total (Demo)</dt>
                  <dd className="font-semibold text-[#00A99D] tabular-nums">
                    ₹{createdResult.totalPrice}{' '}
                    {createdResult.paymentRecord ? '(Paid Sim)' : '(Demo Pending)'}
                  </dd>
                </div>
              </dl>
              {createdResult.paymentRecord && (
                <p className="text-xs text-[#172B4D]">
                  Demo Payment Receipt:{' '}
                  <strong className="font-mono">{createdResult.paymentRecord.referenceCode}</strong>{' '}
                  (Simulated transaction — no real charge).
                </p>
              )}
              <p className="text-xs text-[#64748B] leading-relaxed">
                The parking owner has been notified. Exact plot address and gate entry instructions
                unlock automatically once the owner confirms your reservation.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onViewMyBookings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewMyBookings();
                    }}
                    className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
                  >
                    View My Bookings
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Date & Times */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bk-date" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Booking Date
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="bk-date"
                      type="date"
                      min={todayStr}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full h-10 pl-8 pr-2 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="bk-start" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Start Time
                  </label>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="bk-start"
                      type="time"
                      step={1800}
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full h-10 pl-8 pr-2 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="bk-end" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    End Time
                  </label>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="bk-end"
                      type="time"
                      step={1800}
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full h-10 pl-8 pr-2 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                    />
                  </div>
                </div>
              </div>

              {/* Live Available Time Slots Selector */}
              <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#172B4D]">
                    Quick Select Available 1-Hour Slots ({date})
                  </span>
                  {loadingSlots ? (
                    <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Checking bays...
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#64748B]">
                      Click a slot or customize exact times above
                    </span>
                  )}
                </div>

                {!dayAvailability.open ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    {dayAvailability.reason}
                  </p>
                ) : availableTimeSlots.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    Custom time slots apply within {listing.timeSlots}.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto custom-scroll pr-0.5">
                    {availableTimeSlots.map((slot) => {
                      const isSelectedRange =
                        startTime === slot.startTime && endTime === slot.endTime;
                      return (
                        <button
                          key={`${slot.startTime}-${slot.endTime}`}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => {
                            setStartTime(slot.startTime);
                            setEndTime(slot.endTime);
                          }}
                          className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
                            !slot.available
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : isSelectedRange
                              ? 'bg-[#E6F7F5] border-[#00A99D] text-[#102A43] cursor-pointer'
                              : 'bg-white border-[#E2E8F0] hover:border-[#00A99D] text-[#172B4D] cursor-pointer'
                          }`}
                        >
                          <span className="block text-[11px] font-semibold tabular-nums">
                            {slot.startTime}–{slot.endTime}
                          </span>
                          <span className="block text-[10px]">
                            {slot.available
                              ? `${slot.remainingSpaces}/${slot.totalSpaces} bay free`
                              : slot.reason || 'Unavailable'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Vehicle Type & Optional Registration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-veh-type" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Vehicle Type
                  </label>
                  <select
                    id="bk-veh-type"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as 'car' | 'bike' | 'suv')}
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  >
                    {getEffectiveSupportedVehicles(listing).includes('car') && (
                      <option value="car">Car (4-Wheeler)</option>
                    )}
                    {getEffectiveSupportedVehicles(listing).includes('suv') && (
                      <option value="suv">SUV (Large 4-Wheeler)</option>
                    )}
                    {getEffectiveSupportedVehicles(listing).includes('two_wheeler') && (
                      <option value="bike">Two-Wheeler (Bike / Scooter)</option>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="bk-veh-num" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Vehicle Registration Number (Optional)
                  </label>
                  <input
                    id="bk-veh-num"
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. MH 31 AB 1234"
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] uppercase focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
              </div>

              {/* Driver Contact Info Snapshot & Optional Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] text-xs space-y-0.5">
                  <span className="font-semibold text-[#172B4D] inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#00A99D]" />
                    Driver Contact
                  </span>
                  {user ? (
                    <p className="text-[#64748B] truncate">
                      {user.fullName} · {user.phone || user.email}
                    </p>
                  ) : (
                    <p className="text-[#64748B]">Sign in to attach driver contact details</p>
                  )}
                </div>

                <div>
                  <label htmlFor="bk-notes" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Arrival Note for Owner (Optional)
                  </label>
                  <input
                    id="bk-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ETA or parking note..."
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  />
                </div>
              </div>

              {/* Demo Payment Mode Selector */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-amber-700" />
                    Demo / Simulated Payment Mode
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold uppercase shrink-0 whitespace-nowrap">
                    No Real Charges
                  </span>
                </div>
                <p className="text-[11px] text-amber-900">
                  SidePark AI uses clearly-labelled simulated transactions only. No real card numbers, CVVs, or UPI PINs are collected.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDemoPaymentChoice('pay_later')}
                    className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer ${
                      demoPaymentChoice === 'pay_later'
                        ? 'bg-white border-[#00A99D] ring-1 ring-[#00A99D]/30 text-[#172B4D]'
                        : 'bg-white/60 border-[#E2E8F0] text-[#64748B]'
                    }`}
                  >
                    <span className="font-semibold block">Demo Pending (Pay After Confirm)</span>
                    <span className="text-[10px]">Reserve slot now; simulate payment anytime</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoPaymentChoice('pay_now_demo')}
                    className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer ${
                      demoPaymentChoice === 'pay_now_demo'
                        ? 'bg-white border-[#00A99D] ring-1 ring-[#00A99D]/30 text-[#172B4D]'
                        : 'bg-white/60 border-[#E2E8F0] text-[#64748B]'
                    }`}
                  >
                    <span className="font-semibold block">Instant Demo Checkout</span>
                    <span className="text-[10px]">Record simulated receipt immediately</span>
                  </button>
                </div>

                {demoPaymentChoice === 'pay_now_demo' && (
                  <div className="grid grid-cols-3 gap-2 pt-0.5">
                    {(
                      [
                        { id: 'simulated_upi', label: 'Demo UPI' },
                        { id: 'simulated_card', label: 'Demo Card' },
                        { id: 'simulated_wallet', label: 'Demo Wallet' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDemoMethod(m.id)}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          demoMethod === m.id
                            ? 'bg-[#102A43] text-white border-[#102A43]'
                            : 'bg-white text-[#64748B] border-[#E2E8F0]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Price Breakdown Summary */}
              <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs text-[#64748B] space-y-0.5">
                  <p className="font-semibold text-[#172B4D]">Estimated Price Breakdown</p>
                  {pricing.valid ? (
                    <>
                      <p className="tabular-nums">
                        {pricing.hours} hr(s) × ₹{listing.pricePerHour}/hr = ₹{pricing.hourlySubtotal}
                      </p>
                      {pricing.dailyCapApplied && (
                        <p className="text-[#007A71] font-medium tabular-nums">
                          Daily cap ₹{listing.pricePerDay} applied (You save ₹{pricing.savings}!)
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-rose-700">{pricing.error}</p>
                  )}
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-[11px] text-[#64748B]">Total Demo Amount</p>
                  <p className="font-display text-2xl font-bold text-[#00A99D] tabular-nums">
                    ₹{pricing.valid ? pricing.totalPrice : 0}
                  </p>
                </div>
              </div>

              {/* Booking Terms Checkbox */}
              <label
                htmlFor="bk-terms"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#172B4D] cursor-pointer"
              >
                <input
                  id="bk-terms"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-[#E2E8F0] accent-[#00A99D]"
                />
                <span>
                  I agree to SidePark AI&apos;s booking terms &amp; cancellation policy and confirm my
                  vehicle details are accurate. Bookings can be cancelled before session completion.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !pricing.valid || !dayAvailability.open}
                  className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {submitting
                    ? 'Reserving Slot Atomically...'
                    : `Confirm Booking Request (₹${pricing.valid ? pricing.totalPrice : 0})`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
