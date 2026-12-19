import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Compass,
  Filter,
  Lock,
  MapPin,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase/client';
import type {
  AssistantChatMessage,
  AssistantChatTurn,
  Booking,
  ExtractedSearchFilters,
  ParkingListing,
  RankedListingCandidate,
  UserProfile,
} from '../types/parking';
import { isBookingAssistanceQuery } from '../utils/parkingLogic';

interface AIAssistantPanelProps {
  isOpen: boolean;
  initialQuery: string;
  listings: ParkingListing[];
  destinationQuery: string;
  user: UserProfile | null;
  driverBookings: Booking[];
  onClose: () => void;
  onOpenListing: (listing: ParkingListing) => void;
  onFocusOnMap: (listing: ParkingListing, extracted?: ExtractedSearchFilters) => void;
  onApplyFiltersToMap: (extracted: ExtractedSearchFilters) => void;
  onBookNow: (listing: ParkingListing) => void;
  onRequireAuth: () => void;
}

const ENGLISH_PROMPTS = [
  'Find affordable car parking under ₹50/hr near Sitabuldi',
  'Find covered parking for an SUV near Civil Lines',
  'Explain how SidePark Share works',
  'Help me understand my booking status',
];

const HINGLISH_PROMPTS = [
  'Sitabuldi ke paas ₹40 se kam covered car parking dikhao',
  'Laxmi Nagar mein aaj shaam SUV parking milegi kya?',
  'Meri booking ka status samjhao',
];

function formatExtractedFilterChips(filters?: ExtractedSearchFilters): string[] {
  if (!filters) return [];
  const chips: string[] = [];
  if (filters.destination) chips.push(`Area: ${filters.destination}`);
  if (filters.vehicleType && filters.vehicleType !== 'all') {
    chips.push(
      `Vehicle: ${filters.vehicleType === 'two_wheeler' ? 'Two-Wheeler' : filters.vehicleType.toUpperCase()}`
    );
  }
  if (filters.maxPricePerHour !== undefined) chips.push(`Budget ≤ ₹${filters.maxPricePerHour}/hr`);
  if (filters.maxPricePerDay !== undefined) chips.push(`Day Cap ≤ ₹${filters.maxPricePerDay}`);
  if (filters.coveredOnly) chips.push('Covered Only');
  if (filters.date) chips.push(`Date: ${filters.date}`);
  if (filters.startTime && filters.endTime) {
    chips.push(`Time: ${filters.startTime}–${filters.endTime}`);
  }
  if (filters.categoryPreference && filters.categoryPreference !== 'all') {
    chips.push(`Category: ${filters.categoryPreference}`);
  }
  return chips;
}

export function AIAssistantPanel({
  isOpen,
  initialQuery,
  listings,
  destinationQuery,
  user,
  driverBookings,
  onClose,
  onOpenListing,
  onFocusOnMap,
  onApplyFiltersToMap,
  onBookNow,
  onRequireAuth,
}: AIAssistantPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [lastFailedQuery, setLastFailedQuery] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSentRef = useRef<string>('');

  const scrollToBottom = () => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }, 50);
  };

  const sendAssistantQuery = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: AssistantChatMessage = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };

    const historyTurns: AssistantChatTurn[] = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setQuery('');
    setLastFailedQuery(null);
    setLoading(true);
    scrollToBottom();

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const currentUser = auth?.currentUser ?? null;
      const wantsBookings = isBookingAssistanceQuery(clean) && Boolean(user && currentUser);
      let attachedBookings: Booking[] | undefined;

      if (wantsBookings && currentUser) {
        const idToken = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
        attachedBookings = driverBookings.slice(0, 10);
      }

      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(55000),
        body: JSON.stringify({
          query: clean,
          listings,
          destinationQuery,
          history: historyTurns,
          ...(attachedBookings ? { userBookings: attachedBookings } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errMsg = data.error || 'AI Parking Assistant could not process your request.';
        setLastFailedQuery(clean);
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: 'assistant',
            text: errMsg,
            error: errMsg,
            timestamp: new Date().toISOString(),
          },
        ]);
      } else {
        const recDetails: RankedListingCandidate[] = Array.isArray(data.recommendedDetails)
          ? data.recommendedDetails
          : [];
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            role: 'assistant',
            text: data.answer,
            timestamp: new Date().toISOString(),
            languageDetected: data.languageDetected,
            dataNote: data.dataNote,
            recommendedListings: recDetails,
            extractedFilters: data.extractedFilters,
            shouldApplyFilters: Boolean(data.shouldApplyFilters),
            suggestedFollowUps: Array.isArray(data.suggestedFollowUps)
              ? data.suggestedFollowUps
              : [],
            hasNoExactMatches: Boolean(data.hasNoExactMatches),
            bookingAssistanceUsed: Boolean(data.bookingAssistanceUsed),
          },
        ]);
      }
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Network error reaching AI Parking Assistant.';
      setLastFailedQuery(clean);
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          error: errMsg,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  };

  useEffect(() => {
    const cleanInit = initialQuery.trim();
    if (isOpen && cleanInit && cleanInit !== lastAutoSentRef.current) {
      lastAutoSentRef.current = cleanInit;
      void sendAssistantQuery(cleanInit);
    }
    if (!isOpen) {
      lastAutoSentRef.current = '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialQuery]);

  if (!isOpen) return null;

  const findFullListing = (id: string): ParkingListing | undefined =>
    listings.find((l) => l.id === id);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-2 sm:p-4 bg-[#0B1F33]/65"
      role="dialog"
      aria-modal="true"
      aria-label="SidePark AI Parking Assistant"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0B1F33] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#00A99D]/15 border border-[#00A99D]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#00A99D]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display font-bold text-base">AI Parking Assistant</h2>
                <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-medium text-[#00A99D]">
                  English + Hindi / Hinglish
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Grounded in live SidePark Share &amp; demo listings · Transparent rule-based ranking
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setLastFailedQuery(null);
                }}
                aria-label="Clear assistant chat"
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/10 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Parking Assistant"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Auth & Read-Only Booking Notice Bar */}
        <div className="px-4 sm:px-6 py-2 bg-[#F5F7FA] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] shrink-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00A99D] shrink-0" />
            <span>
              Rule-based scoring (distance, schedule, budget, vehicle, verification). Demo vs Live
              listings are clearly tagged.
            </span>
          </div>
          {user ? (
            <span className="inline-flex items-center gap-1 text-[#008F85] font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Booking insights active (read-only · {driverBookings.length} booking
              {driverBookings.length === 1 ? '' : 's'})
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
              className="inline-flex items-center gap-1 text-[#102A43] font-semibold hover:text-[#008F85] cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              Sign in for personal booking help
            </button>
          )}
        </div>

        {/* Conversation Thread + Sample Prompts */}
        <div
          ref={scrollRef}
          data-testid="ai-chat-thread"
          className="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scroll flex-1 bg-white"
        >
          {messages.length === 0 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2">
                <p className="font-display font-bold text-sm text-[#102A43]">
                  Ask me anything about parking in Nagpur
                </p>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Search by destination, hourly/daily budget, SUV/car/two-wheeler compatibility,
                  covered protection, date &amp; time availability, SidePark Share rules, or your own
                  booking status — in English, Hindi, or Hinglish.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#64748B]">Try English prompts:</p>
                <div className="flex flex-wrap gap-1.5">
                  {ENGLISH_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendAssistantQuery(sample)}
                      className="px-3 py-1.5 rounded-lg bg-[#F5F7FA] hover:bg-[#E6F7F5] border border-[#E2E8F0] hover:border-[#00A99D]/40 text-[#102A43] text-xs font-medium transition-colors text-left cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#64748B]">Ya Hindi / Hinglish mein poochein:</p>
                <div className="flex flex-wrap gap-1.5">
                  {HINGLISH_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendAssistantQuery(sample)}
                      className="px-3 py-1.5 rounded-lg bg-[#E6F7F5]/60 hover:bg-[#E6F7F5] border border-[#00A99D]/30 text-[#102A43] text-xs font-medium transition-colors text-left cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl rounded-tr-xs bg-[#102A43] text-white px-4 py-2.5 text-sm leading-relaxed shadow-xs">
                    {msg.text}
                  </div>
                </div>
              );
            }

            if (msg.error) {
              return (
                <div
                  key={msg.id}
                  role="alert"
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <div>
                      <p className="font-semibold">Assistant Could Not Respond</p>
                      <p className="mt-0.5 leading-relaxed">{msg.error}</p>
                    </div>
                  </div>
                  {lastFailedQuery && (
                    <button
                      type="button"
                      onClick={() => void sendAssistantQuery(lastFailedQuery)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                </div>
              );
            }

            const filterChips = formatExtractedFilterChips(msg.extractedFilters);

            return (
              <div key={msg.id} className="space-y-3">
                <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#102A43]">
                      <Sparkles className="w-3.5 h-3.5 text-[#00A99D]" />
                      SidePark AI Assistant
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {msg.bookingAssistanceUsed && (
                        <span className="px-2 py-0.5 rounded bg-[#E6F7F5] text-[#008F85] text-[10px] font-semibold">
                          Read-only Booking Help
                        </span>
                      )}
                      {msg.hasNoExactMatches && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                          Closest Alternatives Shown
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-[#172B4D] leading-relaxed whitespace-pre-line">
                    {msg.text}
                  </p>

                  {/* Extracted Natural-Language Filters & Sync to Map CTA */}
                  {filterChips.length > 0 && (
                    <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {filterChips.map((chip) => (
                          <span
                            key={chip}
                            className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[11px] font-medium text-[#102A43]"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                      {msg.extractedFilters && msg.shouldApplyFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            if (msg.extractedFilters) {
                              onApplyFiltersToMap(msg.extractedFilters);
                            }
                          }}
                          className="h-7 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Filter className="w-3 h-3" />
                          <span>Apply Filters to Map</span>
                        </button>
                      )}
                    </div>
                  )}

                  {msg.dataNote && (
                    <p className="text-[11px] text-[#64748B] pt-1.5 border-t border-[#E2E8F0]">
                      {msg.dataNote}
                    </p>
                  )}
                </div>

                {/* Ranked Recommendation Cards */}
                {msg.recommendedListings && msg.recommendedListings.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#102A43]">
                      Ranked Nagpur Recommendations (Rule-Based Score)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {msg.recommendedListings.map((rec) => {
                        const fullListing = findFullListing(rec.id);
                        return (
                          <div
                            key={`${msg.id}_${rec.id}`}
                            className="p-3.5 rounded-xl border border-[#E2E8F0] bg-white shadow-xs flex flex-col justify-between gap-2.5"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-display font-bold text-xs text-[#172B4D] leading-snug">
                                  {rec.title}
                                </p>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                    rec.sourceType === 'live_verified'
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'bg-slate-100 text-[#64748B] border border-[#E2E8F0]'
                                  }`}
                                >
                                  {rec.sourceType === 'live_verified' ? 'Live Verified' : 'Demo Showcase'}
                                </span>
                              </div>

                              <p className="text-[11px] text-[#64748B] flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-[#00A99D] shrink-0" />
                                <span className="truncate">
                                  {rec.approxArea} · {rec.distanceKm} km away
                                </span>
                              </p>

                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[#00A99D] tabular-nums">
                                  ₹{rec.pricePerHour}/hr · ₹{rec.pricePerDay}/day
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#E6F7F5] text-[#102A43] text-[10px] font-bold tabular-nums">
                                  Rule Score: {rec.score}/100
                                </span>
                              </div>

                              <p className="text-[11px] text-[#64748B] flex items-center gap-1">
                                <CalendarClock className="w-3 h-3 shrink-0 text-[#102A43]" />
                                <span className="capitalize">
                                  {rec.parkingType} · {rec.timeSlots} · {rec.availabilityStatus}
                                </span>
                              </p>

                              <p className="text-[11px] text-[#172B4D] bg-[#F5F7FA] rounded-lg px-2.5 py-1.5 leading-snug">
                                {rec.ruleExplanation}
                              </p>
                            </div>

                            {fullListing && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => onFocusOnMap(fullListing, msg.extractedFilters)}
                                  className="flex-1 min-w-[96px] h-8 px-2.5 rounded-lg bg-[#E6F7F5] hover:bg-[#d1f2ee] text-[#102A43] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <Compass className="w-3.5 h-3.5 text-[#00A99D]" />
                                  <span>Show on Map</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenListing(fullListing);
                                  }}
                                  className="flex-1 min-w-[96px] h-8 px-2.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <span>Details</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                                {fullListing.isBookable && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onBookNow(fullListing);
                                    }}
                                    className="w-full h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <CalendarCheck className="w-3.5 h-3.5" />
                                    <span>Book This Parking</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Suggested Follow-Ups */}
                {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {msg.suggestedFollowUps.map((followUp) => (
                      <button
                        key={`${msg.id}_fu_${followUp}`}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendAssistantQuery(followUp)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#E6F7F5] border border-[#E2E8F0] hover:border-[#00A99D]/40 text-[11px] font-medium text-[#102A43] cursor-pointer"
                      >
                        {followUp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div
              data-testid="ai-assistant-loading"
              className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#64748B] flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#00A99D] animate-pulse" />
              <span>Ranking Nagpur listings &amp; generating grounded Gemini response...</span>
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendAssistantQuery(query);
          }}
          className="p-4 bg-[#F5F7FA] border-t border-[#E2E8F0] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            aria-label="Ask a Nagpur parking question"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask in English or Hindi/Hinglish (e.g. SUV covered parking near Sitabuldi under ₹50)..."
            className="flex-1 min-w-0 h-11 px-3.5 rounded-lg bg-white border border-[#E2E8F0] text-sm text-[#172B4D] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="h-11 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? 'Sending...' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
