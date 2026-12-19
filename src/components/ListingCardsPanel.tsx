import { useState } from 'react';
import {
  ArrowRight,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  Star,
} from 'lucide-react';
import type { ParkingListing, SupportedVehicleType } from '../types/parking';
import { getEffectiveSupportedVehicles } from '../utils/parkingLogic';

const VEHICLE_LABELS: Record<SupportedVehicleType, string> = {
  two_wheeler: '2-Wheeler',
  car: 'Car',
  suv: 'SUV',
};

interface ListingCardsPanelProps {
  listings: ParkingListing[];
  selectedListingId: string | null;
  onSelectListing: (listing: ParkingListing) => void;
  onOpenDetails: (listing: ParkingListing) => void;
  onBookNow: (listing: ParkingListing) => void;
  onResetFilters: () => void;
}

function AvailabilityIndicator({ status }: { status: ParkingListing['availabilityStatus'] }) {
  if (status === 'available') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007A71] shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-[#00A99D]" />
        Available
      </span>
    );
  }
  if (status === 'occupied') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-700 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
        Occupied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] shrink-0">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      Unknown
    </span>
  );
}

function ListingThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-[#F5F7FA] flex items-center justify-center text-[#64748B]">
        <Car className="w-6 h-6" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
}

export function ListingCardsPanel({
  listings,
  selectedListingId,
  onSelectListing,
  onOpenDetails,
  onBookNow,
  onResetFilters,
}: ListingCardsPanelProps) {
  return (
    <div
      data-testid="parking-listings-panel"
      className="space-y-2.5 lg:max-h-[580px] lg:overflow-y-auto lg:pr-1 custom-scroll"
    >
      {listings.length === 0 ? (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-6 text-center shadow-xs">
          <p className="font-display font-semibold text-sm text-[#172B4D]">
            No matching Nagpur parking spaces found
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            Try widening your distance or price filter, or search another Nagpur locality.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-3 px-4 py-2 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-medium cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        listings.map((listing) => {
          const isSelected = listing.id === selectedListingId;
          const canBook = listing.isBookable && listing.category !== 'public';

          return (
            <article
              key={listing.id}
              onClick={() => onSelectListing(listing)}
              className={`bg-white rounded-lg border p-3.5 transition-colors duration-150 cursor-pointer ${
                isSelected
                  ? 'border-[#00A99D] ring-1 ring-[#00A99D]/25 shadow-sm'
                  : 'border-[#E2E8F0] hover:border-slate-300 shadow-xs'
              }`}
            >
              <div className="flex gap-3">
                {/* Compact Thumbnail */}
                <div className="w-24 h-24 rounded-md overflow-hidden shrink-0 border border-[#E2E8F0] bg-[#F5F7FA]">
                  <ListingThumbnail src={listing.imageUrl} alt={listing.title} />
                </div>

                {/* Core Information */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-semibold text-sm text-[#172B4D] leading-snug line-clamp-1">
                      {listing.title}
                    </h3>
                    <AvailabilityIndicator status={listing.availabilityStatus} />
                  </div>

                  {/* Price & Distance */}
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <p className="font-display text-base font-bold text-[#102A43] tabular-nums">
                      ₹{listing.pricePerHour}
                      <span className="text-xs font-normal text-[#64748B]"> /hr</span>
                      {listing.pricePerDay > 0 && (
                        <span className="text-[11px] font-normal text-[#64748B] ml-1.5">
                          · ₹{listing.pricePerDay}/day
                        </span>
                      )}
                    </p>
                    {listing.distanceKm !== undefined && (
                      <span className="inline-flex items-center gap-1 text-xs text-[#64748B] tabular-nums">
                        <MapPin className="w-3 h-3 text-[#00A99D]" />
                        {listing.distanceKm} km
                      </span>
                    )}
                  </div>

                  {/* Clean Unboxed Metadata */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#64748B]">
                    {listing.rating && (
                      <>
                        <span className="inline-flex items-center gap-1 font-medium text-[#172B4D] tabular-nums">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          {listing.rating.toFixed(1)}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="capitalize">
                      {listing.category === 'private' ? 'Private Share' : listing.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{listing.parkingType}</span>
                    {listing.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Demo</span>
                      </>
                    )}
                  </div>

                  {/* Vehicle & Operating Hours + Verified status only when verified */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1">
                      {getEffectiveSupportedVehicles(listing).length === 1 &&
                      getEffectiveSupportedVehicles(listing)[0] === 'two_wheeler' ? (
                        <Bike className="w-3 h-3" />
                      ) : (
                        <Car className="w-3 h-3" />
                      )}
                      {getEffectiveSupportedVehicles(listing)
                        .map((v) => VEHICLE_LABELS[v])
                        .join(', ')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {listing.timeSlots}
                    </span>
                    {listing.verificationStatus === 'verified' && (
                      <span className="inline-flex items-center gap-1 font-medium text-[#007A71]">
                        <CheckCircle2 className="w-3 h-3 text-[#00A99D]" />
                        Verified
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Actions */}
              <div
                className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenDetails(listing)}
                  className="flex-1 h-8 px-3 rounded-md border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-[#102A43] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>View Details</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                {canBook ? (
                  <button
                    type="button"
                    onClick={() => onBookNow(listing)}
                    className="flex-1 h-8 px-3 rounded-md bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Book Now
                  </button>
                ) : (
                  <span className="flex-1 h-8 px-2 rounded-md bg-[#F5F7FA] border border-[#E2E8F0] text-[#64748B] text-[11px] font-medium flex items-center justify-center text-center whitespace-nowrap">
                    Walk-in Public Bay
                  </span>
                )}
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
