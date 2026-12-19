import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { fetchPrivateListingAccess } from '../firebase/client';
import type { Booking, BookingStatus, PrivateListingAccess } from '../types/parking';
import { canDriverCancelBooking } from '../utils/parkingLogic';

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Pending',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  accepted: {
    label: 'Accepted',
    className: 'bg-[#E6F7F5] text-[#007A71] border border-[#00A99D]/30',
  },
  payment_pending: {
    label: 'Payment Pending',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-[#E6F7F5] text-[#007A71] border border-[#00A99D]/35',
  },
  completed: {
    label: 'Completed',
    className: 'bg-slate-100 text-[#102A43] border border-slate-300',
  },
  rejected: {
    label: 'Rejected',
    className: 'bg-rose-50 text-rose-700 border border-rose-200',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-slate-100 text-slate-600 border border-slate-300',
  },
  expired: {
    label: 'Expired',
    className: 'bg-orange-50 text-orange-800 border border-orange-200',
  },
};

interface BookingDetailsModalProps {
  booking: Booking | null;
  viewerRole: 'driver' | 'owner' | 'admin';
  onClose: () => void;
  onCancelBooking?: (booking: Booking, reason: string) => Promise<void>;
  onCompleteBooking?: (booking: Booking) => Promise<void>;
  onSimulatePay?: (booking: Booking) => void;
}

export function BookingDetailsModal({
  booking,
  viewerRole,
  onClose,
  onCancelBooking,
  onCompleteBooking,
  onSimulatePay,
}: BookingDetailsModalProps) {
  const [privateAccess, setPrivateAccess] = useState<PrivateListingAccess | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const accessUnlocked = Boolean(
    booking &&
      (viewerRole === 'owner' ||
        viewerRole === 'admin' ||
        booking.status === 'confirmed' ||
        booking.status === 'completed')
  );

  useEffect(() => {
    setConfirmingCancel(false);
    setCancelReason('');
    setActionError(null);
    setPrivateAccess(null);
    if (!booking || !accessUnlocked) return;
    let active = true;
    fetchPrivateListingAccess(booking.listingId)
      .then((res) => {
        if (active) setPrivateAccess(res);
      })
      .catch(() => {
        if (active) setPrivateAccess(null);
      });
    return () => {
      active = false;
    };
  }, [booking, accessUnlocked]);

  if (!booking) return null;

  const badge = BOOKING_STATUS_META[booking.status] ?? BOOKING_STATUS_META.pending;
  const cancelCheck = canDriverCancelBooking(booking);
  const displayReg = booking.vehicleRegistration || booking.vehicleNumber || 'Not provided';

  const handleConfirmCancel = async () => {
    if (!onCancelBooking) return;
    setActionError(null);
    setBusy(true);
    try {
      await onCancelBooking(booking, cancelReason);
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Booking details for ${booking.listingTitle}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-mono text-[#00A99D]">
              BOOKING #{(booking.bookingId || booking.id).slice(-8).toUpperCase()}
            </p>
            <h2 className="font-display font-bold text-base truncate">{booking.listingTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking details"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 custom-scroll text-xs">
          {/* Top Summary */}
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
            {booking.listingPhoto ? (
              <img
                src={booking.listingPhoto}
                alt={booking.listingTitle}
                referrerPolicy="no-referrer"
                className="w-16 h-14 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
              />
            ) : (
              <div className="w-16 h-14 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0">
                <Car className="w-5 h-5 text-[#64748B]" />
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#172B4D] truncate">
                  {booking.listingTitle}
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge.className}`}>
                  {badge.label}
                </span>
              </div>
              {booking.listingArea && (
                <p className="text-[#64748B] flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
                  <span>{booking.listingArea}, Nagpur</span>
                </p>
              )}
              <p className="text-[#64748B] tabular-nums">
                Assigned Bay: <strong className="text-[#172B4D]">Bay #{(booking.bayIndex ?? 0) + 1}</strong>
              </p>
            </div>
          </div>

          {/* Schedule, Vehicle & Pricing */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] space-y-1">
              <dt className="text-[#64748B] flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#00A99D]" />
                Schedule
              </dt>
              <dd className="font-semibold text-[#172B4D] tabular-nums">
                {booking.date} · {booking.startTime} – {booking.endTime} ({booking.hours} hrs)
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] space-y-1">
              <dt className="text-[#64748B] flex items-center gap-1.5 font-medium">
                <Car className="w-3.5 h-3.5 text-[#00A99D]" />
                Vehicle Info
              </dt>
              <dd className="font-semibold text-[#172B4D] uppercase">
                {booking.vehicleType} · {displayReg}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] space-y-1">
              <dt className="text-[#64748B] flex items-center gap-1.5 font-medium">
                <CreditCard className="w-3.5 h-3.5 text-[#102A43]" />
                Price &amp; Demo Payment
              </dt>
              <dd className="font-semibold text-[#172B4D] tabular-nums">
                <span className="text-[#00A99D] text-sm">₹{booking.totalPrice}</span>{' '}
                {booking.dailyCapApplied ? '(Daily cap applied)' : ''} ·{' '}
                <span className="text-amber-800 uppercase text-[11px]">
                  {booking.paymentStatus.replace('_', ' ')} (Demo)
                </span>
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] space-y-1">
              <dt className="text-[#64748B] flex items-center gap-1.5 font-medium">
                <UserIcon className="w-3.5 h-3.5 text-[#102A43]" />
                Driver Details
              </dt>
              <dd className="font-semibold text-[#172B4D]">
                {booking.driverName}
                {booking.driverPhoneMasked ? ` · ${booking.driverPhoneMasked}` : ''}
              </dd>
            </div>
          </dl>

          {booking.notes && (
            <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
              <p className="font-semibold text-[#172B4D]">Arrival Note</p>
              <p className="text-[#64748B] mt-0.5">{booking.notes}</p>
            </div>
          )}

          {booking.rejectionReason && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
              <p className="font-semibold">Owner Rejection Reason</p>
              <p className="mt-0.5">{booking.rejectionReason}</p>
            </div>
          )}

          {booking.cancellationReason && (
            <div className="p-3 rounded-lg bg-slate-100 border border-slate-300 text-[#172B4D]">
              <p className="font-semibold">Cancellation Reason</p>
              <p className="mt-0.5 text-[#64748B]">{booking.cancellationReason}</p>
            </div>
          )}

          {/* Private Address & Entry Instructions */}
          <div className="p-3.5 rounded-xl bg-[#E6F7F5]/60 border border-[#00A99D]/25 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#102A43]">
              {accessUnlocked ? (
                <ShieldCheck className="w-4 h-4 text-[#00A99D]" />
              ) : (
                <Lock className="w-4 h-4 text-[#102A43]" />
              )}
              <span>Exact Address &amp; Entry Instructions</span>
            </div>
            {accessUnlocked ? (
              privateAccess ? (
                <div className="text-[#172B4D] space-y-1">
                  <p>
                    <strong>Exact Address:</strong> {privateAccess.exactAddress}
                  </p>
                  {privateAccess.accessInstructions && (
                    <p>
                      <strong>Gate Instructions:</strong> {privateAccess.accessInstructions}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[#64748B]">
                  Access unlocked. No additional gate note was entered by the owner.
                </p>
              )
            ) : (
              <p className="text-[#64748B]">
                Protected for host privacy. Exact residential address and gate instructions unlock
                automatically once the owner confirms this booking.
              </p>
            )}
          </div>

          {/* Timestamps */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#64748B] pt-1 border-t border-[#E2E8F0]">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Requested: {new Date(booking.createdAt).toLocaleString()}
            </span>
            {booking.confirmedAt && (
              <span className="inline-flex items-center gap-1 text-[#007A71]">
                <CheckCircle2 className="w-3 h-3" />
                Confirmed: {new Date(booking.confirmedAt).toLocaleString()}
              </span>
            )}
            {booking.completedAt && (
              <span>Completed: {new Date(booking.completedAt).toLocaleString()}</span>
            )}
            {booking.cancelledAt && (
              <span>Cancelled: {new Date(booking.cancelledAt).toLocaleString()}</span>
            )}
          </div>

          {actionError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Inline Cancel Confirmation Dialog */}
          {confirmingCancel && cancelCheck.allowed && onCancelBooking && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
              <p className="font-semibold text-rose-900">
                Confirm Booking Cancellation?
              </p>
              <p className="text-rose-800">
                Cancelling releases the reserved bay and time slot immediately for other drivers.
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Optional cancellation reason (e.g. change of plans)..."
                className="w-full h-9 px-3 rounded-lg border border-rose-200 bg-white text-xs text-[#172B4D]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingCancel(false)}
                  className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[#172B4D] font-semibold cursor-pointer"
                >
                  Keep Booking
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmCancel}
                  className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Cancelling...' : 'Yes, Cancel Booking'}
                </button>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            {viewerRole === 'driver' && booking.status === 'payment_pending' && onSimulatePay && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSimulatePay(booking);
                }}
                className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white font-semibold cursor-pointer"
              >
                Complete Demo Payment
              </button>
            )}
            {viewerRole === 'owner' && booking.status === 'confirmed' && onCompleteBooking && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onCompleteBooking(booking);
                    onClose();
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Unable to mark completed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                Mark Completed
              </button>
            )}
            {cancelCheck.allowed && onCancelBooking && !confirmingCancel && (
              <button
                type="button"
                onClick={() => setConfirmingCancel(true)}
                className="h-9 px-4 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer"
              >
                Cancel Booking
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#172B4D] font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
