import { useEffect } from 'react';
import { Mail, MapPin, Shield, X } from 'lucide-react';

export type LegalTopic = 'support' | 'contact' | 'privacy' | 'terms' | null;

interface LegalInfoModalProps {
  topic: LegalTopic;
  onClose: () => void;
}

const TOPIC_CONTENT: Record<
  Exclude<LegalTopic, null>,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  support: {
    title: 'SidePark AI Support',
    subtitle: 'Driver & Parking Owner Assistance — Nagpur Operations',
    sections: [
      {
        heading: 'Finding & Reserving Parking',
        body: 'Use the Nagpur discovery map and filters to compare public lots, private SidePark Share spaces, and covered premium bays. Bookable slots require owner acceptance before simulated payment confirmation.',
      },
      {
        heading: 'Listing & Verification',
        body: 'Private and commercial parking owners can submit spaces via SidePark Share. All new owner listings enter a verification queue so drivers receive accurate area, hours, and vehicle compatibility details.',
      },
      {
        heading: 'Need Help With an Active Booking?',
        body: 'Open Dashboard → My Bookings to track approval status, complete payment, or cancel a pending reservation.',
      },
    ],
  },
  contact: {
    title: 'Contact SidePark AI',
    subtitle: 'Nagpur Smart Parking Discovery & Sharing Platform',
    sections: [
      {
        heading: 'Nagpur Service Desk',
        body: 'Coverage active across Sitabuldi, Civil Lines, Dharampeth, Laxmi Nagar, Ramdaspeth, Shankar Nagar, Sadar, Itwari, Manish Nagar, and MIHAN.',
      },
      {
        heading: 'Support & Partnerships',
        body: 'For commercial lot partnerships, residential society onboarding, or account assistance, reach out via your registered Dashboard or write to support@sidepark.ai.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Driver & Homeowner Privacy Standards',
    sections: [
      {
        heading: 'Private Address Protection',
        body: 'For SidePark Share residential listings, exact plot numbers and gate instructions are never shown publicly on the discovery map. Exact access instructions are disclosed only to drivers with a confirmed booking.',
      },
      {
        heading: 'Account & Booking Data',
        body: 'User profiles, vehicle preferences, and reservations are stored under strict Firebase role-based access rules so only you and authorized booking participants can access relevant trip records.',
      },
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    subtitle: 'SidePark AI Marketplace Guidelines',
    sections: [
      {
        heading: 'Parking Owner Authorization',
        body: 'Owners listing a space confirm they own or hold explicit legal authorization to share the parking bay during listed hours and maintain safe, unobstructed entry.',
      },
      {
        heading: 'Driver Conduct & Vehicle Compatibility',
        body: 'Drivers agree to park only within the booked slot, adhere to listed operating hours, and match the approved vehicle type (Car or Two-Wheeler).',
      },
    ],
  },
};

export function LegalInfoModal({ topic, onClose }: LegalInfoModalProps) {
  useEffect(() => {
    if (!topic) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [topic, onClose]);

  if (!topic) return null;
  const content = TOPIC_CONTENT[topic];

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={content.title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-xl shadow-xl border border-[#E2E8F0] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0B1F33] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-base">{content.title}</h2>
            <p className="text-xs text-slate-300 mt-0.5">{content.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${content.title}`}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {content.sections.map((item) => (
            <div key={item.heading} className="space-y-1">
              <h3 className="font-display font-semibold text-sm text-[#102A43]">{item.heading}</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">{item.body}</p>
            </div>
          ))}

          {topic === 'contact' && (
            <div className="p-3.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] flex flex-wrap items-center gap-4 text-xs text-[#172B4D]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
                Nagpur, Maharashtra
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#00A99D]" />
                support@sidepark.ai
              </span>
            </div>
          )}

          {(topic === 'privacy' || topic === 'terms') && (
            <div className="p-3 rounded-lg bg-[#E6F7F5]/60 border border-[#00A99D]/20 flex items-center gap-2 text-xs text-[#102A43]">
              <Shield className="w-4 h-4 text-[#00A99D] shrink-0" />
              <span>Protected by role-based Firestore security rules.</span>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-medium cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
