import { Filter, RotateCcw } from 'lucide-react';
import type { AvailabilityStatus, ParkingCategory, SearchFilters } from '../types/parking';

interface FiltersSidebarProps {
  filters: SearchFilters;
  onChange: (next: SearchFilters) => void;
  onReset: () => void;
  resultCount: number;
}

export function FiltersSidebar({
  filters,
  onChange,
  onReset,
  resultCount,
}: FiltersSidebarProps) {
  const toggleCategory = (cat: ParkingCategory) => {
    const exists = filters.categories.includes(cat);
    const next = exists
      ? filters.categories.filter((c) => c !== cat)
      : [...filters.categories, cat];
    onChange({ ...filters, categories: next });
  };

  const availabilityOptions: Array<{
    value: AvailabilityStatus | 'all';
    label: string;
    dotColor?: string;
  }> = [
    { value: 'all', label: 'All Statuses' },
    { value: 'available', label: 'Available', dotColor: 'bg-[#00A99D]' },
    { value: 'occupied', label: 'Occupied', dotColor: 'bg-rose-500' },
    { value: 'unknown', label: 'Unknown', dotColor: 'bg-slate-400' },
  ];

  return (
    <aside
      aria-label="Parking filters"
      className="bg-white rounded-lg border border-[#E2E8F0] shadow-xs p-4 space-y-5"
    >
      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-[#102A43]" />
          <h2 className="font-display font-semibold text-base text-[#102A43]">Filters</h2>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="text-xs font-medium text-[#00A99D] hover:text-[#008F85] hover:underline flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>

      {/* Parking Type */}
      <div>
        <h3 className="text-xs font-semibold text-[#102A43] mb-2.5">Parking Type</h3>
        <div className="space-y-2.5">
          <label className="flex items-center gap-2.5 text-sm text-[#172B4D] cursor-pointer">
            <input
              type="checkbox"
              checked={filters.categories.includes('public')}
              onChange={() => toggleCategory('public')}
              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#102A43]"
            />
            <span className="w-4 h-4 rounded bg-[#102A43] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              P
            </span>
            <span>Public Parking</span>
          </label>

          <label className="flex items-start gap-2.5 text-sm text-[#172B4D] cursor-pointer">
            <input
              type="checkbox"
              checked={filters.categories.includes('private')}
              onChange={() => toggleCategory('private')}
              className="w-4 h-4 mt-0.5 rounded border-[#CBD5E1] accent-[#00A99D]"
            />
            <span className="w-4 h-4 mt-0.5 rounded bg-[#00A99D] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              P
            </span>
            <span className="leading-snug">
              Private Parking
              <span className="block text-[11px] text-[#64748B]">SidePark Share</span>
            </span>
          </label>

          <label className="flex items-center gap-2.5 text-sm text-[#172B4D] cursor-pointer">
            <input
              type="checkbox"
              checked={filters.categories.includes('premium')}
              onChange={() => toggleCategory('premium')}
              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#D97706]"
            />
            <span className="w-4 h-4 rounded bg-[#D97706] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              P
            </span>
            <span>Premium Parking</span>
          </label>
        </div>
      </div>

      {/* Availability */}
      <div className="border-t border-[#E2E8F0] pt-4">
        <h3 className="text-xs font-semibold text-[#102A43] mb-2.5">Availability</h3>
        <div className="space-y-1">
          {availabilityOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ ...filters, availability: opt.value })}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left transition-colors cursor-pointer ${
                filters.availability === opt.value
                  ? 'bg-[#E6F7F5] text-[#102A43] font-medium'
                  : 'text-[#64748B] hover:bg-[#F5F7FA] hover:text-[#172B4D]'
              }`}
            >
              {opt.dotColor ? (
                <span className={`w-2 h-2 rounded-full ${opt.dotColor} shrink-0`} />
              ) : (
                <span className="w-2 h-2 rounded-full border border-slate-400 shrink-0" />
              )}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Price Range (Hourly & Daily) */}
      <div className="border-t border-[#E2E8F0] pt-4 space-y-3.5">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-xs font-semibold text-[#102A43]">Hourly Price (₹/hour)</h3>
            <span className="text-xs font-semibold text-[#00A99D] tabular-nums">
              {filters.maxPricePerHour >= 100 ? '₹100+' : `Up to ₹${filters.maxPricePerHour}`}
            </span>
          </div>
          <input
            type="range"
            aria-label="Maximum price per hour in rupees"
            min={15}
            max={100}
            step={5}
            value={filters.maxPricePerHour}
            onChange={(e) =>
              onChange({ ...filters, maxPricePerHour: Number(e.target.value) })
            }
            className="w-full accent-[#00A99D] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#64748B] mt-0.5 tabular-nums">
            <span>₹0</span>
            <span>₹50</span>
            <span>₹100+</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-xs font-semibold text-[#102A43]">Daily Cap (₹/day)</h3>
            <span className="text-xs font-semibold text-[#00A99D] tabular-nums">
              {(filters.maxPricePerDay ?? 1000) >= 1000
                ? '₹1000+'
                : `Up to ₹${filters.maxPricePerDay}`}
            </span>
          </div>
          <input
            type="range"
            aria-label="Maximum daily price cap in rupees"
            min={100}
            max={1000}
            step={50}
            value={filters.maxPricePerDay ?? 1000}
            onChange={(e) =>
              onChange({ ...filters, maxPricePerDay: Number(e.target.value) })
            }
            className="w-full accent-[#00A99D] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#64748B] mt-0.5 tabular-nums">
            <span>₹100</span>
            <span>₹500</span>
            <span>₹1000+</span>
          </div>
        </div>
      </div>

      {/* Distance */}
      <div className="border-t border-[#E2E8F0] pt-4">
        <label htmlFor="distance-filter" className="block text-xs font-semibold text-[#102A43] mb-2">
          Distance
        </label>
        <select
          id="distance-filter"
          value={filters.maxDistanceKm === null ? 'any' : String(filters.maxDistanceKm)}
          onChange={(e) =>
            onChange({
              ...filters,
              maxDistanceKm: e.target.value === 'any' ? null : Number(e.target.value),
            })
          }
          className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
        >
          <option value="any">Any Distance</option>
          <option value="1">Within 1 km</option>
          <option value="2">Within 2 km</option>
          <option value="5">Within 5 km</option>
          <option value="10">Within 10 km</option>
        </select>
      </div>

      {/* Vehicle & Covered */}
      <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[#102A43] mb-2">Vehicle</h3>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'two_wheeler', label: '2W' },
                { id: 'car', label: 'Car' },
                { id: 'suv', label: 'SUV' },
              ] as const
            ).map((v) => {
              const isSelected =
                filters.vehicleType === v.id ||
                (v.id === 'two_wheeler' && filters.vehicleType === 'bike');
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onChange({ ...filters, vehicleType: v.id })}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white text-[#102A43] shadow-xs font-semibold'
                      : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-[#172B4D] cursor-pointer">
          <input
            type="checkbox"
            checked={filters.coveredOnly}
            onChange={(e) => onChange({ ...filters, coveredOnly: e.target.checked })}
            className="w-4 h-4 rounded border-[#CBD5E1] accent-[#00A99D]"
          />
          <span>Covered parking only</span>
        </label>
      </div>

      <p className="text-[11px] text-[#64748B] pt-1 border-t border-[#E2E8F0] tabular-nums">
        Showing {resultCount} Nagpur parking {resultCount === 1 ? 'space' : 'spaces'}
      </p>
    </aside>
  );
}
