/**
 * Local rule-based Nagpur Parking Assistant for frontend prototype mode.
 * Uses the existing deterministic ranking & NLP parser from parkingLogic.ts
 * with zero external Gemini API or backend server calls.
 */

import type {
  Booking,
  ExtractedSearchFilters,
  ParkingListing,
  RankedListingCandidate,
} from '../types/parking';
import {
  isBookingAssistanceQuery,
  parseNaturalLanguageParkingQuery,
  rankListingsForQuery,
  sanitizeBookingForAI,
} from '../utils/parkingLogic';

export interface LocalAssistantResponse {
  answer: string;
  languageDetected: 'en' | 'hi' | 'hinglish';
  recommendedIds: string[];
  recommendedDetails: RankedListingCandidate[];
  extractedFilters: ExtractedSearchFilters;
  shouldApplyFilters: boolean;
  hasNoExactMatches: boolean;
  suggestedFollowUps: string[];
  bookingAssistanceUsed: boolean;
  dataNote: string;
}

function detectLanguage(text: string): 'en' | 'hi' | 'hinglish' {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/\b(kaha|chahiye|paas|mera|meri|sasta|gaadi|baje|mein|hai|kya|dikhao|karna|wala)\b/i.test(text)) {
    return 'hinglish';
  }
  return 'en';
}

export function runLocalAssistantQuery(params: {
  query: string;
  listings: ParkingListing[];
  destinationQuery?: string;
  userBookings?: Booking[];
  isSignedIn: boolean;
}): LocalAssistantResponse {
  const cleanQuery = params.query.trim();
  const languageDetected = detectLanguage(cleanQuery);
  const extracted = parseNaturalLanguageParkingQuery(cleanQuery);
  const bookingQuestion = isBookingAssistanceQuery(cleanQuery);

  const ranked = rankListingsForQuery(params.listings, {
    destinationQuery: params.destinationQuery,
    extracted,
    maxResults: 6,
  });

  const pool = ranked.exactMatches.length > 0 ? ranked.exactMatches : ranked.alternatives;
  const top = pool.slice(0, 3);

  let answer = '';
  let bookingAssistanceUsed = false;

  if (bookingQuestion) {
    if (!params.isSignedIn) {
      answer =
        languageDetected === 'hinglish'
          ? 'Apne demo bookings dekhne ke liye pehle Login drawer se sign in karein (demo account: driver@sidepark.demo / demo123).'
          : 'Please sign in first using the Login drawer (for example, driver@sidepark.demo / demo123) to review your local demo bookings.';
    } else {
      bookingAssistanceUsed = true;
      const sanitized = (params.userBookings ?? []).slice(0, 5).map(sanitizeBookingForAI);
      if (sanitized.length === 0) {
        answer =
          languageDetected === 'hinglish'
            ? 'Aapke paas abhi koi demo booking nahi hai. Koi bhi private ya premium Nagpur parking select karke demo booking request try karein.'
            : 'You do not have any demo bookings saved in this session yet. Select any bookable private or premium Nagpur listing to create a simulated reservation.';
      } else {
        const summaryLines = sanitized.map(
          (b) =>
            `• ${b.listingTitle} (${b.date}, ${b.startTime}–${b.endTime}) — Status: ${b.status}, Payment: ${b.paymentStatus} (₹${b.totalPrice})`
        );
        answer = `Here are your latest local demo bookings (read-only):\n${summaryLines.join('\n')}`;
      }
    }
  } else if (/share|list my|rent out|owner|bech|kiraya/i.test(cleanQuery)) {
    answer =
      languageDetected === 'hinglish'
        ? 'SidePark Share demo mein Owner account (owner@sidepark.demo / demo123) se login karke aap apna driveway ya commercial spot add, edit, pause, aur bookings manage kar sakte hain. Exact gate details sirf confirmed booking ke baad dikhte hain.'
        : 'In this SidePark Share prototype, sign in with the demo owner account (owner@sidepark.demo / demo123) or submit an Owner Application from your Dashboard to add and manage Nagpur parking spaces. Exact gate instructions stay hidden until a booking is confirmed.';
  } else if (top.length === 0) {
    answer =
      'No Nagpur demo listings matched those filters right now. Try clearing a price or distance filter to browse all available public, private, and premium spots.';
  } else {
    const intro = ranked.hasNoExactMatches
      ? languageDetected === 'hinglish'
        ? `${ranked.destination.name} ke liye exact match nahi mila, par yeh sabse close Nagpur options hain:`
        : `No listing matched every strict filter near ${ranked.destination.name}, so here are the closest demo options:`
      : languageDetected === 'hinglish'
      ? `${ranked.destination.name} ke paas best Nagpur parking options (rule-based score ke hisaab se):`
      : `Here are the top Nagpur parking matches near ${ranked.destination.name} using rule-based scoring:`;

    const bullets = top.map(
      (c, i) =>
        `${i + 1}. ${c.title} — ₹${c.pricePerHour}/hr (₹${c.pricePerDay}/day), ${c.distanceKm.toFixed(1)} km, ${c.parkingType === 'covered' ? 'Covered' : 'Open'}, ${c.availabilityStatus}.`
    );
    answer = `${intro}\n${bullets.join('\n')}`;
  }

  return {
    answer,
    languageDetected,
    recommendedIds: bookingQuestion ? [] : top.map((c) => c.id),
    recommendedDetails: bookingQuestion ? [] : top,
    extractedFilters: extracted,
    shouldApplyFilters: !bookingQuestion && Object.keys(extracted).length > 0,
    hasNoExactMatches: ranked.hasNoExactMatches,
    suggestedFollowUps: bookingQuestion
      ? ['Find covered parking in Laxmi Nagar', 'How does SidePark Share work?']
      : [
          'Cheap parking near Sitabuldi Metro',
          'Covered EV parking in MIHAN',
          'Show my demo bookings',
        ],
    bookingAssistanceUsed,
    dataNote:
      'Demo Prototype Mode: Powered locally by deterministic rule-based scoring on Nagpur demo listings in your browser (no Firebase or Gemini API required).',
  };
}
