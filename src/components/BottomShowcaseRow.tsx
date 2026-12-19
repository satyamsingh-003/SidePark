import { useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Compass,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wallet,
} from 'lucide-react';

interface BottomShowcaseRowProps {
  onOpenShareModal: () => void;
  onSubmitAssistantQuery: (query: string) => void;
}

const VALUE_PILLARS = [
  {
    icon: MapPin,
    title: 'Discover Nearby Parking',
    description:
      'Locate available public lots and private driveways near your Nagpur destination in seconds.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Compare Parking Options',
    description:
      'Review hourly pricing, distance, covered protection, and operating hours side by side.',
  },
  {
    icon: ShieldCheck,
    title: 'Book Private Parking',
    description:
      'Reserve verified residential or commercial bays in advance with clear arrival instructions.',
  },
  {
    icon: Wallet,
    title: 'Earn From Unused Space',
    description:
      'Turn idle residential driveways or office bays into steady income on your own schedule.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    icon: Search,
    title: 'Search Parking',
    description: 'Enter a Nagpur locality or landmark to inspect real-time map availability.',
  },
  {
    step: '02',
    icon: Compass,
    title: 'Choose Your Space',
    description: 'Filter by price, distance, vehicle fit, and covered or open bays.',
  },
  {
    step: '03',
    icon: CalendarCheck,
    title: 'Book Your Slot',
    description: 'Request your time window for private or premium spaces with transparent rates.',
  },
  {
    step: '04',
    icon: ShieldCheck,
    title: 'Park With Confidence',
    description: 'Follow directions and confirmed gate instructions straight to your reserved bay.',
  },
];

const EXAMPLE_QUESTIONS = [
  'Find covered car parking near Civil Lines',
  'Affordable parking near Sitabuldi under ₹30/hr',
  'Laxmi Nagar ke paas ₹40 se kam car parking',
  'Explain how SidePark Share works',
];

export function BottomShowcaseRow({
  onOpenShareModal,
  onSubmitAssistantQuery,
}: BottomShowcaseRowProps) {
  const [quickPrompt, setQuickPrompt] = useState('');

  const handleAssistantSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickPrompt.trim() || 'Find parking near Sitabuldi';
    onSubmitAssistantQuery(q);
    setQuickPrompt('');
  };

  return (
    <div className="space-y-8 pt-4">
      {/* Why SidePark AI */}
      <section aria-label="Why SidePark AI" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#102A43] tracking-tight">
              Why SidePark AI
            </h2>
            <p className="text-sm text-[#64748B] mt-1">
              Built for faster urban parking discovery and trusted space sharing across Nagpur.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {VALUE_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-xs space-y-3"
              >
                <div className="w-9 h-9 rounded-lg bg-[#E6F7F5] text-[#00A99D] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-semibold text-sm text-[#172B4D]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#64748B] leading-relaxed">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        aria-label="How SidePark AI works"
        className="bg-white rounded-lg border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#102A43] tracking-tight">
            How It Works
          </h2>
          <p className="text-sm text-[#64748B] mt-1">
            From search to arrival in four straightforward steps.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
          {HOW_IT_WORKS_STEPS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className={`space-y-2.5 ${
                  idx < HOW_IT_WORKS_STEPS.length - 1
                    ? 'lg:border-r lg:border-[#E2E8F0] lg:pr-5'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-[#00A99D] tabular-nums">
                    {item.step}
                  </span>
                  <Icon className="w-4 h-4 text-[#102A43]" />
                </div>
                <h3 className="font-display font-semibold text-sm text-[#172B4D]">
                  {item.title}
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SidePark Share & AI Parking Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* SidePark Share Feature Section */}
        <section
          aria-label="SidePark Share"
          className="lg:col-span-7 bg-[#102A43] text-white rounded-lg border border-[#102A43] shadow-xs overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch"
        >
          <div className="sm:col-span-7 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#00A99D]">SidePark Share</p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug text-balance">
                Turn Your Empty Parking Into Income.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Share your unused parking space with nearby drivers and earn from the space you
                already own.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={onOpenShareModal}
                className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>List Your Parking</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="sm:col-span-5 min-h-[200px] bg-[#0B1F33]">
            <img
              src="/src/assets/images/sidepark_share_driveway_1797416506313.jpg"
              alt="Residential driveway parking space shared on SidePark AI"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full"
            />
          </div>
        </section>

        {/* AI Parking Assistant Product Panel */}
        <section
          aria-label="AI Parking Assistant"
          className="lg:col-span-5 bg-white rounded-lg border border-[#E2E8F0] shadow-xs p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#E6F7F5] text-[#00A99D] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-[#102A43]">
                  AI Parking Assistant
                </h2>
                <p className="text-xs text-[#64748B]">
                  Ask natural-language questions grounded in Nagpur parking listings.
                </p>
              </div>
            </div>

            <div className="pt-2 space-y-1.5">
              <p className="text-[11px] font-medium text-[#64748B]">Example questions</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSubmitAssistantQuery(q)}
                    className="text-left px-2.5 py-2 rounded-md border border-[#E2E8F0] bg-[#F5F7FA] hover:bg-[#E6F7F5] hover:border-[#00A99D]/40 text-[11px] leading-snug font-medium text-[#172B4D] transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleAssistantSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              aria-label="Ask AI Parking Assistant"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="e.g. Covered car parking near Sitabuldi..."
              className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#172B4D] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:bg-white"
            />
            <button
              type="submit"
              aria-label="Ask AI Parking Assistant"
              className="h-10 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <span>Ask</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
