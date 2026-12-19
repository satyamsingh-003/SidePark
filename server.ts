import express from 'express';
import fs from 'node:fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { getApps as getAdminApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import {
  calculateBookingHoursAndPrice,
  calculateBookingPriceBreakdown,
  checkBookingTimeConflict,
  getSlotBuckets,
  isBookingAssistanceQuery,
  isBookingVehicleCompatible,
  isListingOpenOnDate,
  isTimeRangeWithinOperatingHours,
  parseNaturalLanguageParkingQuery,
  parseTimeToMinutes,
  pickAvailableBayIndex,
  rankListingsForQuery,
  sanitizeBookingForAI,
} from './src/utils/parkingLogic.ts';
import {
  buildAnonymizedMetricsForGeminiSummary,
  computeAdminAnalyticsBundle,
  generateSanitizedAdminCsv,
} from './src/utils/adminAnalytics.ts';
import {
  buildRunQueryRequest,
  extractRunQueryDocuments,
  formatFirestoreRestError,
} from './src/utils/firestoreRest.ts';
import type {
  AdminCsvReportType,
  AdminLog,
  AssistantChatTurn,
  Booking,
  ExtractedSearchFilters,
  OwnerApplication,
  ParkingListing,
  ParkingReport,
  PaymentRecord,
  PlatformSettings,
  SanitizedBookingSummary,
  SupportedVehicleType,
  UserProfile,
} from './src/types/parking.ts';

dotenv.config();

let firebaseProjectId =
  process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
let firestoreDatabaseId =
  process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '(default)';
try {
  const fbConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(fbConfigPath)) {
    const fbConfigRaw = fs.readFileSync(fbConfigPath, 'utf8');
    const parsedConfig = JSON.parse(fbConfigRaw) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (!firebaseProjectId && parsedConfig.projectId) {
      firebaseProjectId = parsedConfig.projectId;
    }
    if (firestoreDatabaseId === '(default)' && parsedConfig.firestoreDatabaseId) {
      firestoreDatabaseId = parsedConfig.firestoreDatabaseId;
    }
  }
} catch {
  // Optional local config file not present; rely on environment variables
}

let adminApp: ReturnType<typeof initializeAdminApp> | null = null;
if (getAdminApps().length > 0) {
  adminApp = getAdminApps()[0];
} else if (firebaseProjectId) {
  try {
    adminApp = initializeAdminApp({ projectId: firebaseProjectId });
  } catch (err) {
    console.warn(
      'Firebase Admin initialization skipped:',
      err instanceof Error ? err.message : err
    );
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const PORT = 3000;

// Sliding-window rate limiter for AI Assistant endpoint (20 requests / 60s per IP)
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 20;
const aiRateLimitMap = new Map<string, number[]>();

function checkAiRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - AI_RATE_WINDOW_MS;
  const recent = (aiRateLimitMap.get(clientKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= AI_RATE_MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + AI_RATE_WINDOW_MS - now) / 1000));
    aiRateLimitMap.set(clientKey, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  aiRateLimitMap.set(clientKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function getTodayDateStringIST(): string {
  const istMs = Date.now() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'SidePark AI', city: 'Nagpur' });
});

// Phase 5 booking schedule, operating-hours, vehicle compatibility & conflict validation
app.post('/api/bookings/validate', (req, res) => {
  try {
    const {
      listingId,
      date,
      startTime,
      endTime,
      vehicleType,
      availableDays,
      timeSlots,
      supportedVehicleTypes,
      legacyVehicleType,
      pricePerHour,
      pricePerDay,
      totalSpaces,
      existingBookings,
      slotLocks,
    } = req.body ?? {};

    if (
      typeof listingId !== 'string' ||
      typeof date !== 'string' ||
      typeof startTime !== 'string' ||
      typeof endTime !== 'string'
    ) {
      res.status(400).json({ valid: false, error: 'Missing required booking schedule fields.' });
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ valid: false, error: 'Please select a valid booking date.' });
      return;
    }

    if (date < getTodayDateStringIST()) {
      res.status(400).json({ valid: false, error: 'Bookings cannot be placed for past dates.' });
      return;
    }

    const safeDays = Array.isArray(availableDays)
      ? availableDays.map(String)
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayCheck = isListingOpenOnDate({ availableDays: safeDays }, date);
    if (!dayCheck.open) {
      res.status(400).json({ valid: false, error: dayCheck.reason });
      return;
    }

    const breakdown = calculateBookingPriceBreakdown(
      startTime,
      endTime,
      Number(pricePerHour ?? 0),
      Number(pricePerDay ?? 0)
    );
    if (!breakdown.valid) {
      res.status(400).json({ valid: false, error: breakdown.error });
      return;
    }

    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);
    const opCheck = isTimeRangeWithinOperatingHours(
      startMinutes,
      endMinutes,
      typeof timeSlots === 'string' ? timeSlots : '24 Hours'
    );
    if (!opCheck.valid) {
      res.status(400).json({ valid: false, error: opCheck.reason });
      return;
    }

    if (vehicleType === 'car' || vehicleType === 'bike' || vehicleType === 'suv') {
      const safeSupported = Array.isArray(supportedVehicleTypes)
        ? (supportedVehicleTypes.map(String) as SupportedVehicleType[])
        : undefined;
      const vehOk = isBookingVehicleCompatible(
        {
          vehicleType: legacyVehicleType === 'bike' || legacyVehicleType === 'both' ? legacyVehicleType : 'car',
          supportedVehicleTypes: safeSupported,
        },
        vehicleType
      );
      if (!vehOk) {
        res.status(400).json({
          valid: false,
          error: `This parking space does not support ${vehicleType === 'bike' ? 'Two-Wheelers' : vehicleType.toUpperCase()}.`,
        });
        return;
      }
    }

    const capacity = Math.max(1, Number(totalSpaces ?? 1));
    const safeBookings: Booking[] = Array.isArray(existingBookings) ? existingBookings : [];
    const safeLocks: Array<{ date: string; slotIndex: number; bayIndex: number }> = Array.isArray(slotLocks)
      ? slotLocks
      : [];

    const buckets = getSlotBuckets(startMinutes, endMinutes);
    const dateLocks = safeLocks.filter((l) => l.date === date);
    const freeBayFromLocks = pickAvailableBayIndex({
      totalSpaces: capacity,
      slots: buckets,
      occupiedLocks: dateLocks,
    });

    const conflict = checkBookingTimeConflict(safeBookings, {
      listingId,
      date,
      startMinutes,
      endMinutes,
      totalSpaces: capacity,
    });

    if (freeBayFromLocks === null || conflict.hasConflict) {
      res.status(409).json({
        valid: false,
        conflict: true,
        error:
          conflict.message ||
          `All ${capacity} parking bay(s) are already reserved during ${startTime}–${endTime} on ${date}.`,
        hours: breakdown.hours,
        hourlySubtotal: breakdown.hourlySubtotal,
        dailyCapApplied: breakdown.dailyCapApplied,
        savings: breakdown.savings,
        totalPrice: breakdown.totalPrice,
      });
      return;
    }

    res.json({
      valid: true,
      conflict: false,
      suggestedBayIndex: freeBayFromLocks,
      hours: breakdown.hours,
      hourlySubtotal: breakdown.hourlySubtotal,
      dailyCapApplied: breakdown.dailyCapApplied,
      savings: breakdown.savings,
      totalPrice: breakdown.totalPrice,
      startMinutes,
      endMinutes,
    });
  } catch (err) {
    res.status(500).json({
      valid: false,
      error: err instanceof Error ? err.message : 'Unable to validate booking schedule.',
    });
  }
});

// Server-side booking validation & overlap conflict check (backwards compatible)
app.post('/api/bookings/check-conflict', (req, res) => {
  try {
    const {
      listingId,
      date,
      startTime,
      endTime,
      pricePerHour,
      pricePerDay,
      totalSpaces,
      existingBookings,
    } = req.body ?? {};

    if (
      typeof listingId !== 'string' ||
      typeof date !== 'string' ||
      typeof startTime !== 'string' ||
      typeof endTime !== 'string'
    ) {
      res.status(400).json({ error: 'Missing required booking schedule fields.' });
      return;
    }

    const pricing = calculateBookingHoursAndPrice(
      startTime,
      endTime,
      Number(pricePerHour ?? 0),
      Number(pricePerDay ?? 0)
    );
    if (!pricing.valid) {
      res.status(400).json({ error: pricing.error });
      return;
    }

    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);
    const safeBookings: Booking[] = Array.isArray(existingBookings) ? existingBookings : [];

    const conflict = checkBookingTimeConflict(safeBookings, {
      listingId,
      date,
      startMinutes,
      endMinutes,
      totalSpaces: Math.max(1, Number(totalSpaces ?? 1)),
    });

    if (conflict.hasConflict) {
      res.status(409).json({
        conflict: true,
        error: conflict.message,
        hours: pricing.hours,
        totalPrice: pricing.totalPrice,
      });
      return;
    }

    res.json({
      conflict: false,
      hours: pricing.hours,
      totalPrice: pricing.totalPrice,
      startMinutes,
      endMinutes,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to validate booking schedule.',
    });
  }
});

// Secure server-side Gemini API AI Parking Assistant (Phase 6)
app.post('/api/ai-assistant', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rateCheck = checkAiRateLimit(clientIp);
  if (!rateCheck.allowed) {
    res.status(429).json({
      error: `Too many AI Assistant requests. Please wait ${rateCheck.retryAfterSec}s before trying again.`,
    });
    return;
  }

  try {
    const { query, listings, destinationQuery, history, userBookings } = req.body ?? {};
    if (typeof query !== 'string' || query.trim().length < 2 || query.trim().length > 500) {
      res.status(400).json({ error: 'Please enter a parking question between 2 and 500 characters.' });
      return;
    }

    const cleanQuery = query.trim();

    // Enforce Firebase ID token verification whenever private booking context or Authorization is supplied
    const authHeader = req.headers.authorization;
    const hasBookingPayload = Array.isArray(userBookings) && userBookings.length > 0;
    let verifiedUid: string | null = null;

    if (authHeader || hasBookingPayload) {
      const token =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '';
      if (!token) {
        res.status(401).json({
          error:
            'Unauthorized: Sign in with a valid Firebase authentication token to access booking assistance.',
        });
        return;
      }
      if (!adminApp) {
        res.status(503).json({
          error:
            'Firebase Admin is not configured on the server. Set FIREBASE_PROJECT_ID (or VITE_FIREBASE_PROJECT_ID) to enable authenticated booking assistance.',
        });
        return;
      }
      try {
        const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
        verifiedUid = decoded.uid;
      } catch {
        res.status(401).json({
          error: 'Unauthorized: Invalid or expired Firebase authentication token.',
        });
        return;
      }
    }

    let sanitizedBookings: SanitizedBookingSummary[] = [];
    if (hasBookingPayload && verifiedUid) {
      const rawBookings = (userBookings as Booking[]).slice(0, 12);
      const unauthorizedBooking = rawBookings.some(
        (b) => b && typeof b.driverId === 'string' && b.driverId !== verifiedUid
      );
      if (unauthorizedBooking) {
        res.status(403).json({
          error: 'Forbidden: Booking assistance can only access your own authenticated bookings.',
        });
        return;
      }
      sanitizedBookings = rawBookings
        .filter((b) => b && b.driverId === verifiedUid)
        .map((b) => sanitizeBookingForAI(b));
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Parking Assistant responses.',
      });
      return;
    }

    const safeHistory: AssistantChatTurn[] = Array.isArray(history)
      ? history
          .filter(
            (h): h is AssistantChatTurn =>
              Boolean(h) &&
              (h.role === 'user' || h.role === 'assistant') &&
              typeof h.text === 'string' &&
              h.text.trim().length > 0
          )
          .slice(-8)
          .map((h) => ({
            role: h.role,
            text: h.text.trim().slice(0, 400),
          }))
      : [];

    const extracted = parseNaturalLanguageParkingQuery(cleanQuery);
    const rawListings: ParkingListing[] = Array.isArray(listings) ? listings.slice(0, 40) : [];
    const safeDestinationFallback =
      typeof destinationQuery === 'string' ? destinationQuery.trim().slice(0, 80) : '';

    const rankedResult = rankListingsForQuery(rawListings, {
      destinationQuery: safeDestinationFallback,
      extracted,
      maxResults: 6,
    });

    const combinedPool =
      rankedResult.exactMatches.length > 0
        ? rankedResult.exactMatches
        : rankedResult.alternatives;

    const bookingQuestion = isBookingAssistanceQuery(cleanQuery);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = `You are SidePark AI's intelligent Nagpur Parking Assistant.
STRICT RULES:
1. Ground every parking recommendation, price, schedule, distance, and booking detail STRICTLY in the provided JSON context.
2. NEVER invent parking listings, street addresses, private gate codes, prices, ratings, availability, or bookings not present in the context.
3. Explicitly distinguish "demo_showcase" demonstration listings from "live_verified" SidePark Share listings. Never present demo data as live IoT sensor telemetry.
4. Support English, Hindi, and Hinglish naturally — match the user's language and tone concisely.
5. Scoring transparency: recommendations use a deterministic rule-based scoring engine (distance, availability/schedule, hourly & daily price caps, vehicle fit, covered preference, verification, freshness) — NEVER claim it is a trained ML model.
6. When exactMatches is empty (hasNoExactMatches: true), clearly state that no listing matched all strict criteria and suggest the closest grounded options from "alternatives" while explaining which constraint differed.
7. SidePark Share explainer: explain how owners verify properties, Admin approves listings, drivers request slots, owners confirm, and exact gate instructions unlock only after booking confirmation.
8. Booking Assistance (READ-ONLY): If booking context is provided for an authenticated driver, clearly explain booking status (pending, accepted, payment_pending, confirmed, rejected, cancelled, expired) and simulated payment status ("demo_pending" vs "simulated_paid"). If the user asks about their bookings while unauthenticated (isAuthenticated: false), instruct them to sign in first. NEVER claim to create, confirm, cancel, or edit bookings directly.`;

    const compactCandidate = (c: (typeof rankedResult.exactMatches)[number]) => ({
      id: c.id,
      title: c.title,
      approxArea: c.approxArea,
      pricePerHour: c.pricePerHour,
      pricePerDay: c.pricePerDay,
      parkingType: c.parkingType,
      vehicles: c.supportedVehicleTypes,
      timeSlots: c.timeSlots,
      days: c.availableDays.join(','),
      status: c.availabilityStatus,
      spaces: c.availableSpaces,
      isBookable: c.isBookable,
      sourceType: c.sourceType,
      distanceKm: c.distanceKm,
      score: c.score,
      ruleExplanation: c.ruleExplanation,
    });

    const promptPayload = {
      userQuestion: cleanQuery,
      conversationHistory: safeHistory,
      resolvedNagpurArea: rankedResult.destination.name,
      parsedCriteria: extracted,
      hasNoExactMatches: rankedResult.hasNoExactMatches,
      exactMatches: rankedResult.exactMatches.slice(0, 4).map(compactCandidate),
      alternatives: rankedResult.hasNoExactMatches
        ? rankedResult.alternatives.slice(0, 3).map(compactCandidate)
        : [],
      bookingAssistance: {
        isAuthenticated: Boolean(verifiedUid),
        isBookingQuery: bookingQuestion,
        sanitizedDriverBookings: sanitizedBookings,
      },
    };

    const interactionArgs = {
      input: `Respond using ONLY this grounded SidePark AI Nagpur context:\n${JSON.stringify(promptPayload)}`,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text' as const,
        mime_type: 'application/json' as const,
        schema: {
          type: 'object' as const,
          properties: {
            answer: {
              type: 'string',
              description:
                'Helpful, concise parking or booking guidance in the user language (English or Hindi/Hinglish), strictly grounded in the JSON context.',
            },
            languageDetected: {
              type: 'string',
              enum: ['en', 'hi', 'hinglish'],
            },
            recommendedIds: {
              type: 'array',
              items: { type: 'string' },
              description:
                'Up to 4 listing IDs from exactMatches or alternatives that best answer the query.',
            },
            shouldApplyFilters: {
              type: 'boolean',
              description:
                'True when the user is searching/filtering for parking spots so map/listing filters can sync.',
            },
            suggestedFollowUps: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 3 short natural follow-up questions the driver might ask next.',
            },
            dataNote: {
              type: 'string',
              description:
                'Transparent note distinguishing demo showcase vs live verified listings and rule-based scoring.',
            },
          },
          required: ['answer', 'languageDetected', 'recommendedIds', 'shouldApplyFilters', 'dataNote'],
        },
      },
    };

    const callWithTimeout = <T,>(promise: Promise<T>, ms = 18000): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Gemini API request timed out. Please retry.')), ms)
        ),
      ]);

    let interaction;
    try {
      interaction = await callWithTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          generation_config: { thinking_level: 'low' },
          ...interactionArgs,
        }),
        18000
      );
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      if (
        msg.includes('503') ||
        msg.toLowerCase().includes('high demand') ||
        msg.toLowerCase().includes('timed out')
      ) {
        interaction = await callWithTimeout(
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            ...interactionArgs,
          }),
          25000
        );
      } else {
        throw primaryErr;
      }
    }

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: {
      answer: string;
      languageDetected?: 'en' | 'hi' | 'hinglish';
      recommendedIds?: string[];
      shouldApplyFilters?: boolean;
      suggestedFollowUps?: string[];
      dataNote?: string;
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {
        answer: rawText,
        languageDetected: 'en',
        recommendedIds: combinedPool.slice(0, 3).map((r) => r.id),
        shouldApplyFilters: !bookingQuestion,
        dataNote:
          'Grounded in SidePark AI Nagpur listings using transparent rule-based scoring (Demo Showcase & Live Verified listings distinguished).',
      };
    }

    const validCandidateMap = new Map(
      [...rankedResult.exactMatches, ...rankedResult.alternatives].map((c) => [c.id, c])
    );
    let safeIds = (Array.isArray(parsed.recommendedIds) ? parsed.recommendedIds : [])
      .filter((id) => validCandidateMap.has(id))
      .slice(0, 4);

    if (safeIds.length === 0 && !bookingQuestion && combinedPool.length > 0) {
      safeIds = combinedPool.slice(0, 3).map((r) => r.id);
    }

    const recommendedDetails = safeIds
      .map((id) => validCandidateMap.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const safeFollowUps = Array.isArray(parsed.suggestedFollowUps)
      ? parsed.suggestedFollowUps
          .map((s) => String(s).trim().slice(0, 90))
          .filter(Boolean)
          .slice(0, 3)
      : [];

    const sanitizedExtracted: ExtractedSearchFilters = {
      ...(extracted.destination ? { destination: extracted.destination } : {}),
      ...(extracted.date ? { date: extracted.date } : {}),
      ...(extracted.startTime ? { startTime: extracted.startTime } : {}),
      ...(extracted.endTime ? { endTime: extracted.endTime } : {}),
      ...(extracted.vehicleType ? { vehicleType: extracted.vehicleType } : {}),
      ...(extracted.maxPricePerHour !== undefined
        ? { maxPricePerHour: extracted.maxPricePerHour }
        : {}),
      ...(extracted.maxPricePerDay !== undefined
        ? { maxPricePerDay: extracted.maxPricePerDay }
        : {}),
      ...(extracted.coveredOnly !== undefined ? { coveredOnly: extracted.coveredOnly } : {}),
      ...(extracted.categoryPreference
        ? { categoryPreference: extracted.categoryPreference }
        : {}),
    };

    res.json({
      answer: parsed.answer,
      languageDetected:
        parsed.languageDetected === 'hi' || parsed.languageDetected === 'hinglish'
          ? parsed.languageDetected
          : 'en',
      recommendedIds: safeIds,
      recommendedDetails,
      extractedFilters: sanitizedExtracted,
      shouldApplyFilters:
        typeof parsed.shouldApplyFilters === 'boolean'
          ? parsed.shouldApplyFilters
          : Object.keys(sanitizedExtracted).length > 0 && !bookingQuestion,
      hasNoExactMatches: rankedResult.hasNoExactMatches,
      suggestedFollowUps: safeFollowUps,
      bookingAssistanceUsed: Boolean(verifiedUid && bookingQuestion),
      dataNote:
        parsed.dataNote ||
        'Results combine transparent rule-based scoring with live verified SidePark Share listings and clearly labelled demo showcase spaces.',
    });
  } catch (error) {
    console.error('AI Assistant error:', error);
    res.status(502).json({
      error:
        error instanceof Error
          ? `AI Assistant request failed: ${error.message}`
          : 'AI Assistant could not reach Gemini API.',
    });
  }
});

// ============================================================================
// PHASE 7: PROTECTED ADMIN ANALYTICS, USER MODERATION, CSV & GEMINI INSIGHTS
// ============================================================================

const FIRESTORE_DOC_ROOT = `projects/${firebaseProjectId}/databases/${firestoreDatabaseId}/documents`;
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/${FIRESTORE_DOC_ROOT}`;

interface VerifiedAdminContext {
  uid: string;
  email: string;
  idToken: string;
}

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const values = (val.arrayValue as { values?: Record<string, unknown>[] } | undefined)?.values;
    return Array.isArray(values) ? values.map((v) => decodeFirestoreValue(v)) : [];
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> } | undefined)
      ?.fields;
    return decodeFirestoreFields(fields);
  }
  return undefined;
}

function decodeFirestoreFields(
  fields?: Record<string, Record<string, unknown>>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreFields(
  obj: Record<string, unknown>
): Record<string, Record<string, unknown>> {
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

async function firestoreRestGetDoc(
  docPath: string,
  idToken: string
): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const resp = await fetch(`${FIRESTORE_REST_BASE}/${docPath}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore read failed ${formatFirestoreRestError(resp.status, txt)}`);
  }
  const json = (await resp.json()) as {
    name?: string;
    fields?: Record<string, Record<string, unknown>>;
  };
  return {
    id: docIdFromName(json.name ?? docPath),
    data: decodeFirestoreFields(json.fields),
  };
}

async function firestoreRestListCollection(
  collectionPath: string,
  idToken: string,
  maxDocs = 1200
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const collected: Array<{ id: string; data: Record<string, unknown> }> = [];
  let startAfterDocName = '';
  const maxPages = Math.max(1, Math.ceil(maxDocs / 300));

  for (let page = 0; page < maxPages; page += 1) {
    const pageLimit = Math.min(300, maxDocs - collected.length);
    if (pageLimit <= 0) break;

    const { url, body } = buildRunQueryRequest(FIRESTORE_REST_BASE, collectionPath, {
      limit: pageLimit,
      startAfterDocName: startAfterDocName || undefined,
    });

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(
        `Firestore list "${collectionPath}" failed ${formatFirestoreRestError(resp.status, txt)}`
      );
    }

    const rows = (await resp.json()) as unknown;
    const docs = extractRunQueryDocuments(rows);
    for (const docItem of docs) {
      collected.push({
        id: docIdFromName(docItem.name),
        data: decodeFirestoreFields(docItem.fields),
      });
    }

    if (docs.length < pageLimit || collected.length >= maxDocs) break;
    startAfterDocName = docs[docs.length - 1].name;
  }
  return collected;
}

async function firestoreRestCommit(
  writes: Array<Record<string, unknown>>,
  idToken: string
): Promise<void> {
  const resp = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ writes }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore commit failed ${formatFirestoreRestError(resp.status, txt)}`);
  }
}

async function requireVerifiedAdmin(
  req: express.Request,
  res: express.Response
): Promise<VerifiedAdminContext | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing Firebase Bearer token.' });
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Unauthorized: Empty Firebase Bearer token.' });
    return null;
  }

  if (!adminApp || !firebaseProjectId) {
    res.status(503).json({
      error:
        'Firebase Admin is not configured on the server. Set FIREBASE_PROJECT_ID (or VITE_FIREBASE_PROJECT_ID) to enable Admin endpoints.',
    });
    return null;
  }

  let decoded: { uid: string; email?: string; admin?: unknown };
  try {
    decoded = await getAdminAuth(adminApp).verifyIdToken(idToken);
  } catch {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired Firebase authentication token.' });
    return null;
  }

  try {
    const hasAdminClaim = decoded.admin === true;
    const adminDoc = hasAdminClaim
      ? null
      : await firestoreRestGetDoc(`admins/${decoded.uid}`, idToken).catch(() => null);
    if (!hasAdminClaim && !adminDoc) {
      res.status(403).json({ error: 'Forbidden: Active Admin privileges are required.' });
      return null;
    }

    const userDoc = await firestoreRestGetDoc(`users/${decoded.uid}`, idToken).catch(() => null);
    if (userDoc && userDoc.data.accountStatus === 'suspended') {
      res.status(403).json({ error: 'Forbidden: Suspended accounts cannot perform Admin actions.' });
      return null;
    }

    return {
      uid: decoded.uid,
      email: decoded.email || String(userDoc?.data.email ?? `${decoded.uid}@sidepark.ai`),
      idToken,
    };
  } catch (err) {
    res.status(403).json({
      error:
        err instanceof Error
          ? `Forbidden: Unable to verify Admin authorization (${err.message}).`
          : 'Forbidden: Admin verification failed.',
    });
    return null;
  }
}

function mapRestUser(id: string, d: Record<string, unknown>): UserProfile {
  const roleVal = d.role === 'admin' ? 'admin' : 'user';
  const isDriver = d.isDriver !== undefined ? Boolean(d.isDriver) : true;
  const isOwner = Boolean(d.isOwner);
  const rawRoles = Array.isArray(d.roles) ? d.roles.map(String) : [];
  const roles = (
    rawRoles.length > 0
      ? rawRoles
      : [
          ...(isDriver ? ['driver'] : []),
          ...(isOwner ? ['owner'] : []),
          ...(roleVal === 'admin' ? ['admin'] : []),
        ]
  ) as UserProfile['roles'];

  return {
    uid: String(d.uid ?? id),
    fullName: String(d.fullName ?? 'SidePark User'),
    email: String(d.email ?? ''),
    phone: d.phone ? String(d.phone) : undefined,
    photoUrl: d.photoUrl ? String(d.photoUrl) : undefined,
    isDriver,
    isOwner,
    role: roleVal,
    roles,
    accountStatus: (d.accountStatus as UserProfile['accountStatus']) ?? 'active',
    suspensionReason: d.suspensionReason ? String(d.suspensionReason) : undefined,
    ownerStatus: (d.ownerStatus as UserProfile['ownerStatus']) ?? (isOwner ? 'verified' : 'none'),
    preferredVehicle: (d.preferredVehicle as 'car' | 'bike') ?? 'car',
    city: String(d.city ?? 'Nagpur'),
    notificationsEnabled: d.notificationsEnabled !== undefined ? Boolean(d.notificationsEnabled) : true,
    createdAt: String(d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

function mapRestListing(id: string, d: Record<string, unknown>): ParkingListing {
  return {
    id,
    ownerId: String(d.ownerId ?? ''),
    ownerName: String(d.ownerName ?? 'Owner'),
    title: String(d.title ?? 'Parking Space'),
    description: String(d.description ?? ''),
    category: (d.category as ParkingListing['category']) ?? 'private',
    propertyType: (d.propertyType as ParkingListing['propertyType']) ?? 'residential',
    parkingType: (d.parkingType as ParkingListing['parkingType']) ?? 'covered',
    vehicleType: (d.vehicleType as ParkingListing['vehicleType']) ?? 'both',
    supportedVehicleTypes: Array.isArray(d.supportedVehicleTypes)
      ? (d.supportedVehicleTypes.map(String) as SupportedVehicleType[])
      : undefined,
    totalSpaces: Number(d.totalSpaces ?? 1),
    availableSpaces: Number(d.availableSpaces ?? 0),
    availabilityStatus: (d.availabilityStatus as ParkingListing['availabilityStatus']) ?? 'available',
    listingStatus: (d.listingStatus as ParkingListing['listingStatus']) ?? undefined,
    pricePerHour: Number(d.pricePerHour ?? 0),
    pricePerDay: Number(d.pricePerDay ?? 0),
    approxArea: String(d.approxArea ?? 'Nagpur'),
    city: String(d.city ?? 'Nagpur'),
    latitude: Number(d.latitude ?? 21.1458),
    longitude: Number(d.longitude ?? 79.0882),
    imageUrl: String(d.imageUrl ?? ''),
    photos: Array.isArray(d.photos) ? d.photos.map(String) : undefined,
    securityFeatures: Array.isArray(d.securityFeatures) ? d.securityFeatures.map(String) : undefined,
    availableDays: Array.isArray(d.availableDays) ? d.availableDays.map(String) : [],
    timeSlots: String(d.timeSlots ?? '24 Hours'),
    verificationStatus: (d.verificationStatus as ParkingListing['verificationStatus']) ?? 'pending',
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    suspendedByAdmin: Boolean(d.suspendedByAdmin),
    ownerConfirmedRights: Boolean(d.ownerConfirmedRights),
    isBookable: Boolean(d.isBookable),
    isDemo: Boolean(d.isDemo),
    rating: typeof d.rating === 'number' ? d.rating : undefined,
    reviewCount: typeof d.reviewCount === 'number' ? d.reviewCount : undefined,
    lastReportedAt: d.lastReportedAt ? String(d.lastReportedAt) : undefined,
    createdAt: String(d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

function mapRestBooking(id: string, d: Record<string, unknown>): Booking {
  const status = (d.status as Booking['status']) ?? 'pending';
  return {
    id,
    bookingId: d.bookingId ? String(d.bookingId) : id,
    listingId: String(d.listingId ?? ''),
    listingTitle: String(d.listingTitle ?? ''),
    listingArea: d.listingArea ? String(d.listingArea) : undefined,
    listingPhoto: d.listingPhoto ? String(d.listingPhoto) : undefined,
    driverId: String(d.driverId ?? ''),
    driverName: String(d.driverName ?? ''),
    ownerId: String(d.ownerId ?? ''),
    listingOwnerId: d.listingOwnerId ? String(d.listingOwnerId) : String(d.ownerId ?? ''),
    date: String(d.date ?? ''),
    bookingDate: d.bookingDate ? String(d.bookingDate) : String(d.date ?? ''),
    startTime: String(d.startTime ?? ''),
    endTime: String(d.endTime ?? ''),
    startMinutes: Number(d.startMinutes ?? 0),
    endMinutes: Number(d.endMinutes ?? 0),
    hours: Number(d.hours ?? 0),
    hourlyRate: typeof d.hourlyRate === 'number' ? d.hourlyRate : undefined,
    dailyRate: typeof d.dailyRate === 'number' ? d.dailyRate : undefined,
    dailyCapApplied: typeof d.dailyCapApplied === 'boolean' ? d.dailyCapApplied : undefined,
    totalPrice: Number(d.totalPrice ?? 0),
    totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : Number(d.totalPrice ?? 0),
    vehicleType: (d.vehicleType as Booking['vehicleType']) ?? 'car',
    bayIndex: typeof d.bayIndex === 'number' ? d.bayIndex : undefined,
    status,
    bookingStatus: (d.bookingStatus as Booking['status']) ?? status,
    paymentMode: 'DEMO_SIMULATED',
    paymentStatus: (d.paymentStatus as Booking['paymentStatus']) ?? 'unpaid',
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    cancellationReason: d.cancellationReason ? String(d.cancellationReason) : undefined,
    confirmedAt: d.confirmedAt ? String(d.confirmedAt) : undefined,
    completedAt: d.completedAt ? String(d.completedAt) : undefined,
    cancelledAt: d.cancelledAt ? String(d.cancelledAt) : undefined,
    createdAt: String(d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

function mapRestPayment(id: string, d: Record<string, unknown>): PaymentRecord {
  return {
    id,
    bookingId: String(d.bookingId ?? ''),
    listingId: String(d.listingId ?? ''),
    driverId: String(d.driverId ?? ''),
    ownerId: String(d.ownerId ?? ''),
    amount: Number(d.amount ?? 0),
    currency: 'INR',
    method: (d.method as PaymentRecord['method']) ?? 'simulated_upi',
    mode: 'SIMULATED',
    status: 'simulated_success',
    referenceCode: String(d.referenceCode ?? ''),
    createdAt: String(d.createdAt ?? new Date().toISOString()),
  };
}

function mapRestOwnerApplication(id: string, d: Record<string, unknown>): OwnerApplication {
  return {
    id,
    userId: String(d.userId ?? id),
    applicantName: String(d.applicantName ?? ''),
    applicantEmail: String(d.applicantEmail ?? ''),
    contactPhone: String(d.contactPhone ?? ''),
    propertyType: (d.propertyType as OwnerApplication['propertyType']) ?? 'residential',
    parkingCapacity: Number(d.parkingCapacity ?? 1),
    propertyAddress: String(d.propertyAddress ?? ''),
    city: String(d.city ?? 'Nagpur'),
    ownershipConfirmed: Boolean(d.ownershipConfirmed),
    notes: d.notes ? String(d.notes) : undefined,
    status: (d.status as OwnerApplication['status']) ?? 'pending',
    reviewedBy: d.reviewedBy ? String(d.reviewedBy) : undefined,
    reviewedAt: d.reviewedAt ? String(d.reviewedAt) : undefined,
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    createdAt: String(d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

function mapRestReport(id: string, d: Record<string, unknown>): ParkingReport {
  return {
    id,
    listingId: String(d.listingId ?? ''),
    listingTitle: String(d.listingTitle ?? ''),
    userId: String(d.userId ?? ''),
    userName: String(d.userName ?? ''),
    reportType: (d.reportType as ParkingReport['reportType']) ?? 'other',
    details: d.details ? String(d.details) : undefined,
    approxArea: String(d.approxArea ?? 'Nagpur'),
    latitude: Number(d.latitude ?? 21.1458),
    longitude: Number(d.longitude ?? 79.0882),
    moderationStatus: (d.moderationStatus as ParkingReport['moderationStatus']) ?? 'pending',
    createdAt: String(d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

function mapRestAdminLog(id: string, d: Record<string, unknown>): AdminLog {
  return {
    id,
    adminId: String(d.adminId ?? ''),
    adminEmail: String(d.adminEmail ?? ''),
    action: String(d.action ?? ''),
    targetType: (d.targetType as AdminLog['targetType']) ?? 'listing',
    targetId: String(d.targetId ?? ''),
    details: d.details ? String(d.details) : undefined,
    createdAt: String(d.createdAt ?? new Date().toISOString()),
  };
}

async function loadAdminDatasetFromNamedDb(idToken: string) {
  const [
    usersRaw,
    listingsRaw,
    bookingsRaw,
    paymentsRaw,
    ownerAppsRaw,
    reportsRaw,
    logsRaw,
    settingsDoc,
  ] = await Promise.all([
    firestoreRestListCollection('users', idToken, 1000),
    firestoreRestListCollection('parkingListings', idToken, 1000),
    firestoreRestListCollection('bookings', idToken, 1500),
    firestoreRestListCollection('payments', idToken, 1500),
    firestoreRestListCollection('ownerApplications', idToken, 500),
    firestoreRestListCollection('parkingReports', idToken, 500),
    firestoreRestListCollection('adminLogs', idToken, 500),
    firestoreRestGetDoc('platformSettings/finance', idToken).catch(() => null),
  ]);

  const users = usersRaw.map((docItem) => mapRestUser(docItem.id, docItem.data));
  const listings = listingsRaw.map((docItem) => mapRestListing(docItem.id, docItem.data));
  const bookings = bookingsRaw
    .map((docItem) => mapRestBooking(docItem.id, docItem.data))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const payments = paymentsRaw
    .map((docItem) => mapRestPayment(docItem.id, docItem.data))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ownerApplications = ownerAppsRaw
    .map((docItem) => mapRestOwnerApplication(docItem.id, docItem.data))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reports = reportsRaw
    .map((docItem) => mapRestReport(docItem.id, docItem.data))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const adminLogs = logsRaw
    .map((docItem) => mapRestAdminLog(docItem.id, docItem.data))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const platformSettings: PlatformSettings | null = settingsDoc
    ? {
        id: settingsDoc.id,
        commissionRatePercent:
          typeof settingsDoc.data.commissionRatePercent === 'number'
            ? settingsDoc.data.commissionRatePercent
            : null,
        updatedBy: String(settingsDoc.data.updatedBy ?? ''),
        updatedAt: String(settingsDoc.data.updatedAt ?? ''),
      }
    : null;

  return {
    users,
    listings,
    bookings,
    payments,
    ownerApplications,
    reports,
    adminLogs,
    platformSettings,
  };
}

app.get('/api/admin/analytics', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  try {
    const startDate =
      typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
        ? req.query.startDate
        : '';
    const endDate =
      typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
        ? req.query.endDate
        : '';

    const dataset = await loadAdminDatasetFromNamedDb(admin.idToken);
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const analytics = computeAdminAnalyticsBundle({
      users: dataset.users,
      listings: dataset.listings,
      bookings: dataset.bookings,
      payments: dataset.payments,
      ownerApplications: dataset.ownerApplications,
      reports: dataset.reports,
      platformSettings: dataset.platformSettings,
      dateRange: { startDate, endDate },
      geminiConfigured,
    });

    res.json({
      analytics,
      records: {
        users: dataset.users,
        payments: dataset.payments,
        adminLogs: dataset.adminLogs,
        platformSettings: dataset.platformSettings,
      },
      geminiConfigured,
      databaseId: firestoreDatabaseId,
    });
  } catch (err) {
    console.error('Admin analytics fetch error:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'Unable to compute platform analytics from Firestore.',
    });
  }
});

app.post('/api/admin/users/:uid/status', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const targetUid = String(req.params.uid ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
    res.status(400).json({ error: 'Invalid user UID.' });
    return;
  }

  const nextStatus = req.body?.nextStatus;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (nextStatus !== 'active' && nextStatus !== 'suspended') {
    res.status(400).json({ error: 'nextStatus must be "active" or "suspended".' });
    return;
  }
  if (reason.length < 5) {
    res.status(400).json({
      error: 'A clear administrative reason (at least 5 characters) is required.',
    });
    return;
  }

  try {
    const targetDoc = await firestoreRestGetDoc(`users/${targetUid}`, admin.idToken);
    if (!targetDoc) {
      res.status(404).json({ error: 'Target user profile does not exist.' });
      return;
    }

    const targetUser = mapRestUser(targetDoc.id, targetDoc.data);
    const isTargetAdmin = targetUser.role === 'admin' || targetUser.roles.includes('admin');
    if (nextStatus === 'suspended' && (targetUid === admin.uid || isTargetAdmin)) {
      res.status(403).json({
        error: 'Safety policy blocks suspending your own account or another Administrator.',
      });
      return;
    }

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const userFields: Record<string, unknown> = {
      accountStatus: nextStatus,
    };
    if (nextStatus === 'suspended') {
      userFields.suspensionReason = reason;
    }

    await firestoreRestCommit(
      [
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/users/${targetUid}`,
            fields: encodeFirestoreFields(userFields),
          },
          updateMask: {
            fieldPaths: ['accountStatus', 'suspensionReason', 'updatedAt'],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/adminLogs/${logId}`,
            fields: encodeFirestoreFields({
              adminId: admin.uid,
              adminEmail: admin.email.slice(0, 160),
              action: nextStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
              targetType: 'user',
              targetId: targetUid,
              details: `${targetUser.fullName} marked ${nextStatus}. Reason: ${reason}`.slice(0, 400),
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/notifications/${notifId}`,
            fields: encodeFirestoreFields({
              userId: targetUid,
              actorId: admin.uid,
              type: 'account_status_update',
              title:
                nextStatus === 'suspended'
                  ? 'Account Suspended by Administrator'
                  : 'Account Reactivated',
              message:
                nextStatus === 'suspended'
                  ? `Your SidePark AI account has been suspended. Reason: ${reason}`
                  : `Your SidePark AI account is active again. Note: ${reason}`,
              relatedId: targetUid,
              read: false,
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      admin.idToken
    );

    res.json({
      ok: true,
      uid: targetUid,
      accountStatus: nextStatus,
      suspensionReason: nextStatus === 'suspended' ? reason : undefined,
    });
  } catch (err) {
    console.error('Admin user moderation error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to update user status.',
    });
  }
});

app.post('/api/admin/bookings/:bookingId/moderate', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const bookingId = String(req.params.bookingId ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) {
    res.status(400).json({ error: 'Invalid booking ID.' });
    return;
  }

  const action = req.body?.action;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (action !== 'cancelled' && action !== 'completed' && action !== 'expired') {
    res.status(400).json({ error: 'action must be "cancelled", "completed", or "expired".' });
    return;
  }
  if (reason.length < 3) {
    res.status(400).json({ error: 'Please provide an Admin moderation reason (at least 3 chars).' });
    return;
  }

  try {
    const bookingDoc = await firestoreRestGetDoc(`bookings/${bookingId}`, admin.idToken);
    if (!bookingDoc) {
      res.status(404).json({ error: 'Booking record not found.' });
      return;
    }
    const booking = mapRestBooking(bookingDoc.id, bookingDoc.data);

    // Query slotLocks on this listing matching bookingId so slots are cleanly freed
    const queryResp = await fetch(
      `${FIRESTORE_REST_BASE}/parkingListings/${booking.listingId}:runQuery`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.idToken}`,
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'slotLocks' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'bookingId' },
                op: 'EQUAL',
                value: { stringValue: bookingId },
              },
            },
            limit: 100,
          },
        }),
      }
    );

    const slotLockDocNames: string[] = [];
    if (queryResp.ok) {
      const qJson = (await queryResp.json()) as Array<{ document?: { name?: string } }>;
      for (const row of qJson) {
        if (row.document?.name) slotLockDocNames.push(row.document.name);
      }
    }

    const bookingFields: Record<string, unknown> = {
      status: action,
      bookingStatus: action,
    };
    const updatePaths = ['status', 'bookingStatus', 'updatedAt'];
    const transforms: Array<Record<string, unknown>> = [
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ];

    if (action === 'cancelled') {
      bookingFields.cancellationReason = `Admin moderation: ${reason}`.slice(0, 300);
      updatePaths.push('cancellationReason', 'cancelledAt');
      transforms.push({ fieldPath: 'cancelledAt', setToServerValue: 'REQUEST_TIME' });
    } else if (action === 'completed') {
      updatePaths.push('completedAt');
      transforms.push({ fieldPath: 'completedAt', setToServerValue: 'REQUEST_TIME' });
    } else {
      bookingFields.cancellationReason = `Admin expired: ${reason}`.slice(0, 300);
      updatePaths.push('cancellationReason');
    }

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: `${FIRESTORE_DOC_ROOT}/bookings/${bookingId}`,
          fields: encodeFirestoreFields(bookingFields),
        },
        updateMask: { fieldPaths: updatePaths },
        updateTransforms: transforms,
      },
      ...slotLockDocNames.map((lockName) => ({ delete: lockName })),
      {
        update: {
          name: `${FIRESTORE_DOC_ROOT}/adminLogs/${logId}`,
          fields: encodeFirestoreFields({
            adminId: admin.uid,
            adminEmail: admin.email.slice(0, 160),
            action: `MODERATE_BOOKING_${action.toUpperCase()}`,
            targetType: 'booking',
            targetId: bookingId,
            details: `Booking #${bookingId.slice(-8)} on "${booking.listingTitle}" marked ${action}. Reason: ${reason}`.slice(
              0,
              400
            ),
          }),
        },
        currentDocument: { exists: false },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      },
      {
        update: {
          name: `${FIRESTORE_DOC_ROOT}/notifications/${notifId}`,
          fields: encodeFirestoreFields({
            userId: booking.driverId,
            actorId: admin.uid,
            type:
              action === 'completed'
                ? 'booking_completed'
                : action === 'expired'
                ? 'booking_expired'
                : 'booking_cancelled',
            title: `Booking Updated by Admin (${action})`,
            message: `Your booking for "${booking.listingTitle}" (${booking.date}) was marked ${action} by Admin. Note: ${reason}`.slice(
              0,
              400
            ),
            relatedId: bookingId,
            read: false,
          }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];

    if (action === 'cancelled' || action === 'expired') {
      const grantDoc = await firestoreRestGetDoc(
        `parkingListings/${booking.listingId}/accessGrants/${booking.driverId}`,
        admin.idToken
      ).catch(() => null);
      if (grantDoc && grantDoc.data.bookingId === bookingId) {
        writes.push({
          delete: `${FIRESTORE_DOC_ROOT}/parkingListings/${booking.listingId}/accessGrants/${booking.driverId}`,
        });
      }
    }

    await firestoreRestCommit(writes, admin.idToken);
    res.json({ ok: true, bookingId, status: action });
  } catch (err) {
    console.error('Admin booking moderation error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to moderate booking.',
    });
  }
});

app.post('/api/admin/settings/commission', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const rawRate = req.body?.commissionRatePercent;
  let normalizedRate: number | null = null;
  if (rawRate !== null && rawRate !== undefined && rawRate !== '') {
    const parsed = Number(rawRate);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
      res.status(400).json({
        error: 'Commission rate must be between 0% and 50%, or null to clear configuration.',
      });
      return;
    }
    normalizedRate = Math.round(parsed * 100) / 100;
  }

  try {
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await firestoreRestCommit(
      [
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/platformSettings/finance`,
            fields: encodeFirestoreFields({
              commissionRatePercent: normalizedRate,
              updatedBy: admin.uid,
            }),
          },
          updateMask: {
            fieldPaths: ['commissionRatePercent', 'updatedBy', 'updatedAt'],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/adminLogs/${logId}`,
            fields: encodeFirestoreFields({
              adminId: admin.uid,
              adminEmail: admin.email.slice(0, 160),
              action: 'UPDATE_COMMISSION_SETTINGS',
              targetType: 'platform_settings',
              targetId: 'finance',
              details:
                normalizedRate === null
                  ? 'Cleared platform commission rate configuration (now Not Configured).'
                  : `Updated simulated platform commission rate to ${normalizedRate}%.`,
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      admin.idToken
    );

    res.json({
      ok: true,
      commissionRatePercent: normalizedRate,
    });
  } catch (err) {
    console.error('Admin commission settings error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to save platform settings.',
    });
  }
});

app.get('/api/admin/export-csv', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const rawType = String(req.query.type ?? '');
  const allowedTypes: AdminCsvReportType[] = [
    'bookings',
    'listings',
    'users',
    'owners',
    'payments',
  ];
  if (!allowedTypes.includes(rawType as AdminCsvReportType)) {
    res.status(400).json({ error: 'Invalid CSV report type requested.' });
    return;
  }
  const reportType = rawType as AdminCsvReportType;
  const startDate =
    typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
      ? req.query.startDate
      : '';
  const endDate =
    typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
      ? req.query.endDate
      : '';

  try {
    const dataset = await loadAdminDatasetFromNamedDb(admin.idToken);
    const analytics = computeAdminAnalyticsBundle({
      users: dataset.users,
      listings: dataset.listings,
      bookings: dataset.bookings,
      payments: dataset.payments,
      ownerApplications: dataset.ownerApplications,
      reports: dataset.reports,
      platformSettings: dataset.platformSettings,
      dateRange: { startDate, endDate },
    });

    const { filename, csvContent, rowCount } = generateSanitizedAdminCsv({
      type: reportType,
      users: dataset.users,
      listings: dataset.listings,
      bookings: dataset.bookings,
      payments: dataset.payments,
      ownerPerformance: analytics.ownerPerformance,
      dateRange: { startDate, endDate },
    });

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await firestoreRestCommit(
      [
        {
          update: {
            name: `${FIRESTORE_DOC_ROOT}/adminLogs/${logId}`,
            fields: encodeFirestoreFields({
              adminId: admin.uid,
              adminEmail: admin.email.slice(0, 160),
              action: `EXPORT_CSV_${reportType.toUpperCase()}`,
              targetType: 'export',
              targetId: reportType,
              details: `Exported ${rowCount} sanitized ${reportType} row(s)${
                startDate || endDate ? ` (${startDate || 'start'} to ${endDate || 'now'})` : ''
              }.`,
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      admin.idToken
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Export-Row-Count', String(rowCount));
    res.send(csvContent);
  } catch (err) {
    console.error('Admin CSV export error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to generate sanitized CSV report.',
    });
  }
});

app.post('/api/admin/insights-summary', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const rateStatus = checkAiRateLimit(`admin:${admin.uid}`);
  if (!rateStatus.allowed) {
    res.status(429).json({
      error: `Rate limit reached. Please retry in ${rateStatus.retryAfterSec}s.`,
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Rule-based insights remain active without Gemini summary generation.',
    });
    return;
  }

  try {
    const startDate =
      typeof req.body?.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.startDate)
        ? req.body.startDate
        : '';
    const endDate =
      typeof req.body?.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.endDate)
        ? req.body.endDate
        : '';

    const dataset = await loadAdminDatasetFromNamedDb(admin.idToken);
    const analytics = computeAdminAnalyticsBundle({
      users: dataset.users,
      listings: dataset.listings,
      bookings: dataset.bookings,
      payments: dataset.payments,
      ownerApplications: dataset.ownerApplications,
      reports: dataset.reports,
      platformSettings: dataset.platformSettings,
      dateRange: { startDate, endDate },
      geminiConfigured: true,
    });

    const anonymizedMetrics = buildAnonymizedMetricsForGeminiSummary(analytics);
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interactionArgs = {
      input: `Produce a concise executive operational summary using ONLY these anonymized SidePark AI platform metrics:\n${JSON.stringify(
        anonymizedMetrics
      )}`,
      system_instruction: `You are an operational intelligence analyst for SidePark AI (Nagpur parking platform).
STRICT RULES:
1. Base EVERY number and claim STRICTLY on the supplied anonymized JSON metrics. Never invent metrics, users, bookings, or revenue.
2. Explicitly state that payment figures are DEMO/SIMULATED ONLY and not real revenue.
3. If commissionConfigured is false, mention commission is Not Configured.
4. Keep highlights concise (3–4 bullet strings) and actionable for an Admin.`,
      store: false,
      response_format: {
        type: 'text' as const,
        mime_type: 'application/json' as const,
        schema: {
          type: 'object' as const,
          properties: {
            summary: { type: 'string' },
            highlights: { type: 'array', items: { type: 'string' } },
            cautionaryNote: { type: 'string' },
          },
          required: ['summary', 'highlights', 'cautionaryNote'],
        },
      },
    };

    let interaction;
    try {
      interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          generation_config: { thinking_level: 'low' },
          ...interactionArgs,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Gemini insights request timed out.')), 18000)
        ),
      ]);
    } catch {
      interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          ...interactionArgs,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Gemini insights fallback timed out.')), 25000)
        ),
      ]);
    }

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      summary?: string;
      highlights?: string[];
      cautionaryNote?: string;
    };

    res.json({
      summary: parsed.summary || 'Platform analytics loaded from verified Firestore records.',
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 5) : [],
      cautionaryNote:
        parsed.cautionaryNote ||
        'All simulated payment amounts reflect demo records only, and no user PII was transmitted.',
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Admin Gemini insights error:', err);
    res.status(502).json({
      error:
        err instanceof Error ? err.message : 'Unable to generate AI executive summary right now.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SidePark AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
