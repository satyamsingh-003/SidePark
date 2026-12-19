import { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { NAGPUR_LANDMARKS } from '../utils/parkingLogic';

interface HeroSectionProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (value: string) => void;
  onOpenShareModal?: () => void;
}

export function HeroSection({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onOpenShareModal,
}: HeroSectionProps) {
  const [showSuggestions, setShowSuggestions] = useState(false);

  const filteredLandmarks = searchQuery.trim()
    ? NAGPUR_LANDMARKS.filter(
        (lm) =>
          lm.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          lm.keywords.some((k) => k.includes(searchQuery.toLowerCase()))
      )
    : NAGPUR_LANDMARKS.slice(0, 6);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    onSearchSubmit(searchQuery);
  };

  return (
    <section
      aria-label="Hero parking search"
      className="relative w-full overflow-hidden bg-[#0B1F33] border-b border-[#102A43]"
      style={{
        backgroundImage: 'url(/src/assets/images/hero_nagpur_urban_1797419244764.jpg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {/* Subtle Dark Navy Overlay for strong text legibility */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(11,31,51,0.92) 0%, rgba(11,31,51,0.78) 54%, rgba(11,31,51,0.46) 100%)',
        }}
      />

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
        <div className="max-w-2xl">
          <h1 className="font-display text-[32px] sm:text-[42px] lg:text-[48px] font-bold tracking-tight leading-[1.12] text-white text-balance">
            Find Parking. Share Space. Move Smarter.
          </h1>

          <p className="mt-3 font-display text-base sm:text-xl font-medium text-[#E6F7F5] leading-snug">
            Smart Parking Discovery &amp; Private Parking Sharing in Nagpur
          </p>

          <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
            Discover nearby parking, reserve private spaces and turn unused parking into an earning
            opportunity.
          </p>

          {/* Prominent Destination Search Bar */}
          <form onSubmit={handleSubmit} className="mt-7 relative">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <MapPin className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search destination in Nagpur"
                  value={searchQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    onSearchChange(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Search destination in Nagpur (e.g. Sitabuldi, Civil Lines, MIHAN)..."
                  className="w-full h-12 pl-10 pr-4 rounded-lg bg-white text-[#172B4D] placeholder:text-[#64748B] text-sm font-medium border border-[#E2E8F0] shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
                {showSuggestions && filteredLandmarks.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-lg shadow-lg border border-[#E2E8F0] py-1.5 z-30">
                    {filteredLandmarks.map((lm) => (
                      <button
                        key={lm.name}
                        type="button"
                        onMouseDown={() => {
                          onSearchChange(lm.name);
                          onSearchSubmit(lm.name);
                          setShowSuggestions(false);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs sm:text-sm text-[#172B4D] hover:bg-[#E6F7F5]/60 flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
                          {lm.name}, Nagpur
                        </span>
                        <span className="text-[11px] text-[#64748B]">Select area</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="h-12 px-6 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              >
                <span>Find Parking</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Clean Secondary CTA */}
          {onOpenShareModal && (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenShareModal}
                className="h-10 px-4 rounded-lg border border-white/30 bg-[#102A43]/75 hover:bg-[#102A43] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>List Your Parking</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#00A99D]" />
              </button>
              <span className="text-xs text-slate-300">
                Available across Sitabuldi, Civil Lines, Dharampeth, Laxmi Nagar &amp; MIHAN
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
