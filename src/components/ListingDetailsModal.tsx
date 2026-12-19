import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { createParkingReport, fetchPrivateListingAccess } from '../firebase/client';
import type {
  Booking,
  ParkingListing,
  ParkingReport,
  PrivateListingAccess,
  ReportType,
  SupportedVehicleType,
  UserProfile,
} from '../types/parking';
import { getEffectiveListingStatus, getEffectiveSupportedVehicles } from '../utils/parkingLogic';

const VEHICLE_LABELS: Record<SupportedVehicleType, string> = {
  two_wheeler: 'Two-wheeler',
  car: 'Car',
  suv: 'SUV',
};

interface ListingDetailsModalProps {
  listing: ParkingListing | null;
  user: UserProfile | null;
  isSaved: boolean;
  reports: ParkingReport[];
  userBookings: Booking[];
  onClose: () => void;
  onToggleSave: (listingId: string) => void;
  onBookNow: (listing: ParkingListing) => void;
  onRequireAuth: () => void;
  onReportSubmitted: () => void;
}

export function ListingDetailsModal({
  listing,
  user,
  isSaved,
  reports,
  userBookings,
  onClose,
  onToggleSave,
  onBookNow,
  onRequireAuth,
  onReportSubmitted,
}: ListingDetailsModalProps) {
  const [privateAccess, setPrivateAccess] = useState<PrivateListingAccess | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [reportType, setReportType] = useState<ReportType>('available');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [reportErr, setReportErr] = useState<string | null>(null);

  const hasConfirmedAccess = Boolean(
    listing &&
      user &&
      (listing.ownerId === user.uid ||
        user.role === 'admin' ||
        userBookings.some(
          (b) => b.listingId === listing.id && (b.status === 'confirmed' || b.status === 'completed')
        ))
  );

  useEffect(() => {
    setActivePhotoIndex(0);
  }, [listing?.id]);

  useEffect(() => {
    let active = true;
    setPrivateAccess(null);
    if (!listing || !user || listing.isDemo || !hasConfirmedAccess) return;
    fetchPrivateListingAccess(listing.id)
      .then((res) => {
        if (active) setPrivateAccess(res);
      })
      .catch(() => {
        if (active) setPrivateAccess(null);
      });
    return () => {
      active = false;
    };
  }, [listing, user, hasConfirmedAccess]);

  if (!listing) return null;

  const photos =
    listing.photos && listing.photos.length > 0 ? listing.photos : [listing.imageUrl];
  const activePhotoUrl = photos[activePhotoIndex] ?? photos[0] ?? listing.imageUrl;
  const supportedVehicles = getEffectiveSupportedVehicles(listing);
  const listingReports = reports.filter((r) => r.listingId === listing.id);
  const effectiveStatus = getEffectiveListingStatus(listing);
  const canBook =
    effectiveStatus === 'approved' &&
    listing.verificationStatus === 'verified' &&
    listing.availabilityStatus === 'available' &&
    !listing.suspendedByAdmin &&
    listing.isBookable &&
    listing.category !== 'public';
  const directionsUrl = `https://www.openstreetmap.org/directions?to=${listing.latitude}%2C${listing.longitude}`;

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportErr(null);
    setReportMsg(null);
    if (!user) {
      onRequireAuth();
      return;
    }
    if (listing.isDemo) {
      setReportErr('Community reports write to Firestore for live published listings.');
      return;
    }
    setReportSubmitting(true);
    try {
      await createParkingReport({
        listing,
        userId: user.uid,
        userName: user.fullName,
        reportType,
        details: reportDetails,
      });
      setReportDetails('');
      setReportMsg('Thank you! Your report was submitted for admin review.');
      onReportSubmitted();
    } catch (err) {
      setReportErr(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Details for ${listing.title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-[#172B4D] truncate">
              {listing.title}
            </h2>
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
              <span>{listing.approxArea}, Nagpur</span>
              {listing.distanceKm !== undefined && (
                <span className="tabular-nums">· {listing.distanceKm} km from destination</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (user ? onToggleSave(listing.id) : onRequireAuth())}
              aria-label={isSaved ? 'Remove from saved parking' : 'Save parking'}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                isSaved
                  ? 'bg-[#E6F7F5] border-[#00A99D] text-[#00A99D]'
                  : 'border-[#E2E8F0] text-[#172B4D] hover:bg-[#F5F7FA]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#00A99D]' : ''}`} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close listing details"
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 custom-scroll">
          {/* Image Gallery & Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5 space-y-2">
              <div className="h-44 rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#F5F7FA]">
                <img
                  src={activePhotoUrl}
                  alt={listing.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              {photos.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {photos.map((photoUrl, idx) => (
                    <button
                      key={`${photoUrl}_${idx}`}
                      type="button"
                      onClick={() => setActivePhotoIndex(idx)}
                      aria-label={`View photo ${idx + 1}`}
                      className={`w-12 h-10 rounded-md overflow-hidden border shrink-0 cursor-pointer ${
                        idx === activePhotoIndex
                          ? 'border-[#00A99D] ring-2 ring-[#00A99D]/30'
                          : 'border-[#E2E8F0] opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={photoUrl}
                        alt={`${listing.title} thumbnail ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-bold text-[#00A99D] tabular-nums">
                  ₹{listing.pricePerHour}
                  <span className="text-xs font-medium text-[#64748B]"> /hour</span>
                </span>
                <span className="text-xs text-[#64748B] tabular-nums">
                  Daily cap: ₹{listing.pricePerDay}
                </span>
              </div>

              <p className="text-sm text-[#172B4D] leading-relaxed">{listing.description}</p>

              <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-[#172B4D]">
                <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <span className="text-[#64748B] block text-[10px]">Type</span>
                  <span className="font-semibold capitalize">
                    {listing.category} · {listing.parkingType}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <span className="text-[#64748B] block text-[10px]">Vehicles &amp; Bays</span>
                  <span className="font-semibold tabular-nums">
                    {supportedVehicles.map((v) => VEHICLE_LABELS[v]).join(', ')} ({listing.availableSpaces}/{listing.totalSpaces})
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <span className="text-[#64748B] block text-[10px]">Hours</span>
                  <span className="font-semibold">{listing.timeSlots}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <span className="text-[#64748B] block text-[10px]">Verification</span>
                  <span className="font-semibold text-[#00A99D] inline-flex items-center gap-1 capitalize">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {listing.verificationStatus}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Schedule, Security Features & Public Owner Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#172B4D]">
                <Calendar className="w-3.5 h-3.5 text-[#00A99D]" />
                <span>Available Days &amp; Security</span>
              </div>
              <p className="text-[#64748B]">
                Days: <strong className="text-[#172B4D]">{listing.availableDays.join(', ')}</strong>
              </p>
              {listing.securityFeatures && listing.securityFeatures.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {listing.securityFeatures.map((feat) => (
                    <span
                      key={feat}
                      className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[11px] text-[#172B4D]"
                    >
                      {feat}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#64748B]">Standard residential/commercial bay security</p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#172B4D]">
                <UserCheck className="w-3.5 h-3.5 text-[#102A43]" />
                <span>Parking Host</span>
              </div>
              <p className="font-semibold text-[#172B4D]">{listing.ownerName}</p>
              <p className="text-[11px] text-[#64748B]">
                {listing.isDemo
                  ? 'Demonstration Nagpur host record'
                  : listing.verificationStatus === 'verified'
                  ? 'Verified SidePark AI Owner · Direct contact hidden for privacy'
                  : 'Pending Admin verification'}
              </p>
            </div>
          </div>

          {/* Transparent Demo / Freshness Notice */}
          <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#64748B] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#64748B] shrink-0" />
              <span>
                {listing.isDemo
                  ? 'Demonstration Nagpur dataset — availability reflects sample/last-reported status, not live sensors.'
                  : `Last updated ${new Date(listing.lastReportedAt || listing.updatedAt).toLocaleString()}.`}
              </span>
            </span>
          </div>

          {/* Explainable AI Recommendation Box */}
          {listing.recommendation && (
            <div className="p-3.5 rounded-xl bg-[#E6F7F5]/65 border border-[#00A99D]/25 text-xs text-[#172B4D] space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold flex items-center gap-1.5 text-[#102A43]">
                  <Sparkles className="w-4 h-4 text-[#00A99D]" />
                  Explainable Match Score
                </span>
                <span className="font-bold tabular-nums text-[#00A99D]">
                  {listing.recommendation.score}/100 (Rule-Based)
                </span>
              </div>
              <p className="text-[#172B4D]/85 leading-relaxed">{listing.recommendation.explanation}</p>
            </div>
          )}

          {/* Private Residential Access Box */}
          {listing.category === 'private' && (
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-[#172B4D]">
                <Lock className="w-4 h-4 text-[#102A43]" />
                <span>Exact Access &amp; Gate Instructions</span>
              </div>
              {privateAccess ? (
                <div className="text-[#172B4D] space-y-1">
                  <p>
                    <strong>Address:</strong> {privateAccess.exactAddress}
                  </p>
                  {privateAccess.accessInstructions && (
                    <p>
                      <strong>Gate Note:</strong> {privateAccess.accessInstructions}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[#64748B]">
                  For homeowner privacy, exact plot numbers and gate instructions are revealed only after a booking is confirmed.
                </p>
              )}
            </div>
          )}

          {/* Action Bar: Directions & Book Now */}
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] inline-flex items-center gap-2"
            >
              <span>Get Directions (OpenStreetMap)</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            {canBook ? (
              <button
                type="button"
                onClick={() => onBookNow(listing)}
                className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
              >
                Book This Parking — ₹{listing.pricePerHour}/hr
              </button>
            ) : (
              <span className="h-10 px-4 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] text-[#64748B] text-xs font-medium inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#102A43]" />
                {listing.category === 'public'
                  ? 'Public parking — first-come, no online reservation'
                  : 'Currently unavailable for online reservation'}
              </span>
            )}
          </div>

          {/* Community Reports Section */}
          <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-[#172B4D] flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-[#00A99D]" />
                Community Status Reports
              </h3>
              <span className="text-[11px] text-[#64748B]">
                Moderated reports · not live telemetry
              </span>
            </div>

            {listingReports.length > 0 ? (
              <div className="space-y-2">
                {listingReports.slice(0, 3).map((rep) => (
                  <div
                    key={rep.id}
                    className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] text-xs flex items-start justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold capitalize text-[#172B4D]">
                        {rep.reportType.replace('_', ' ')}
                      </span>
                      {rep.details && <p className="text-[#64748B] mt-0.5">{rep.details}</p>}
                    </div>
                    <span className="text-[10px] text-[#64748B] shrink-0 tabular-nums">
                      {new Date(rep.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                No approved community reports for this location yet.
              </p>
            )}

            <form onSubmit={handleReportSubmit} className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2.5">
              <p className="text-xs font-semibold text-[#172B4D]">Report Current Condition</p>
              {reportErr && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {reportErr}
                </p>
              )}
              {reportMsg && (
                <p className="text-xs text-[#00A99D] font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {reportMsg}
                </p>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Report type"
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value as ReportType)}
                  className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                >
                  <option value="available">Parking Available</option>
                  <option value="occupied">Parking Occupied</option>
                  <option value="location_incorrect">Location Incorrect</option>
                  <option value="temporarily_closed">Temporarily Closed</option>
                  <option value="other">Other Issue</option>
                </select>
                <input
                  type="text"
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Optional observation note..."
                  className="flex-1 h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="h-9 px-3.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {reportSubmitting ? 'Sending...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
