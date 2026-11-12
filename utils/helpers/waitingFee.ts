import type {WaitingFeeState, WaitingFeeTerms} from "@/types/book";

/**
 * Waiting fee. The server is the source of truth: it starts each stop's clock
 * and fixes the final amounts. This copy of its formula only drives the live
 * display. Keep it identical to fastmet_backend
 * `services/booking/waitingFee.ts` (the tests share the same vectors).
 *
 * Pure: no React Native imports, so it runs under the unit tests.
 */

export type WaitingStage = "pickup" | "dropoff";

/**
 * Paid services replaced by the automatic waiting fee. Hidden even if a
 * vehicle still lists them (the server refuses them too).
 */
const RETIRED_SERVICE_KEYS: readonly string[] = ["extra_waiting_time"];

export function withoutRetiredServices<T extends {key: string}>(
  services: T[] | null | undefined,
): T[] {
  return (services ?? []).filter((s) => !RETIRED_SERVICE_KEYS.includes(s.key));
}

const MINUTE_MS = 60_000;

function toMs(value: string | number | Date | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

const isPositiveInt = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0;

export function isValidWaitingFeeTerms(
  terms: unknown,
): terms is WaitingFeeTerms {
  if (!terms || typeof terms !== "object") return false;
  const t = terms as Record<string, unknown>;
  return (
    typeof t.graceMinutes === "number" &&
    Number.isInteger(t.graceMinutes) &&
    t.graceMinutes >= 0 &&
    isPositiveInt(t.intervalMinutes) &&
    isPositiveInt(t.amount) &&
    isPositiveInt(t.maxCharges) &&
    typeof t.atPickup === "boolean" &&
    typeof t.atDropoff === "boolean" &&
    (t.atPickup || t.atDropoff)
  );
}

export function chargesStage(
  terms: WaitingFeeTerms | null | undefined,
  stage: WaitingStage,
): boolean {
  if (!isValidWaitingFeeTerms(terms)) return false;
  return stage === "pickup" ? terms.atPickup : terms.atDropoff;
}

/** One stop's clock (server times). */
export type StageClock = {
  startedAt: string | null;
  /** Set while paused. */
  pausedAt: string | null;
  /** Total of the finished pauses. */
  pausedMs: number;
  waivedAt: string | null;
};

/**
 * Pesos for `waited` ms of waiting at one stop:
 * `min(floor(max(0, waited - grace) / interval), maxCharges) * amount`.
 */
export function chargeForWaitedMs(
  terms: WaitingFeeTerms | null | undefined,
  waited: number,
): number {
  if (!isValidWaitingFeeTerms(terms)) return 0;
  if (!Number.isFinite(waited)) return 0;

  const billableMs = waited - terms.graceMinutes * MINUTE_MS;
  if (billableMs <= 0) return 0;

  const charges = Math.min(
    Math.floor(billableMs / (terms.intervalMinutes * MINUTE_MS)),
    terms.maxCharges,
  );
  return charges * terms.amount;
}

/** Pesos for waiting without pauses from `startedAt` to `endedAt`. */
export function computeWaitingCharge(
  terms: WaitingFeeTerms | null | undefined,
  startedAt: string | number | Date | null | undefined,
  endedAt: string | number | Date | null | undefined,
): number {
  const start = toMs(startedAt);
  const end = toMs(endedAt);
  if (start === null || end === null) return 0;
  return chargeForWaitedMs(terms, end - start);
}

/**
 * Waited time of a stop clock at `at`: from the start to `at` (or to the
 * current pause), minus the finished pauses. 0 before the clock starts.
 */
export function waitedMs(clock: StageClock, at: string | number | Date): number {
  const start = toMs(clock.startedAt);
  const atMs = toMs(at);
  if (start === null || atMs === null) return 0;
  const pausedAt = toMs(clock.pausedAt);
  const end = pausedAt !== null ? Math.min(pausedAt, atMs) : atMs;
  const paused =
    Number.isFinite(clock.pausedMs) && clock.pausedMs > 0 ? clock.pausedMs : 0;
  return Math.max(0, end - start - paused);
}

/** Pesos at one stop at `at` (0 when waived or never started). */
export function stageCharge(
  terms: WaitingFeeTerms | null | undefined,
  clock: StageClock,
  at: string | number | Date,
): number {
  if (clock.waivedAt) return 0;
  return chargeForWaitedMs(terms, waitedMs(clock, at));
}

export function maxChargePerStop(terms: WaitingFeeTerms): number {
  return terms.amount * terms.maxCharges;
}

export type WaitingPhase = "free" | "charging" | "capped" | "waived";

export type LiveWaitingState = {
  phase: WaitingPhase;
  /** Pesos so far at this stop. */
  amount: number;
  /** Free time left (phase "free"), else 0. */
  freeMsLeft: number;
  /** Time to the next charge, null once capped or waived. */
  msToNextCharge: number | null;
  /** The driver paused the clock: nothing counts until resumed. */
  paused: boolean;
};

/** Live state of a started stop clock at `nowMs` (server-corrected). */
export function getLiveWaitingState(
  terms: WaitingFeeTerms,
  clock: StageClock,
  nowMs: number,
): LiveWaitingState {
  const paused = !!clock.pausedAt;
  if (clock.waivedAt) {
    return {
      phase: "waived",
      amount: 0,
      freeMsLeft: 0,
      msToNextCharge: null,
      paused: false,
    };
  }

  const waited = waitedMs(clock, nowMs);
  const graceMs = terms.graceMinutes * MINUTE_MS;
  const intervalMs = terms.intervalMinutes * MINUTE_MS;
  const amount = chargeForWaitedMs(terms, waited);

  if (waited < graceMs) {
    return {
      phase: "free",
      amount: 0,
      freeMsLeft: graceMs - waited,
      msToNextCharge: graceMs - waited + intervalMs,
      paused,
    };
  }

  const charges = Math.floor((waited - graceMs) / intervalMs);
  if (charges >= terms.maxCharges) {
    return {phase: "capped", amount, freeMsLeft: 0, msToNextCharge: null, paused};
  }
  return {
    phase: "charging",
    amount,
    freeMsLeft: 0,
    msToNextCharge: intervalMs - ((waited - graceMs) % intervalMs),
    paused,
  };
}

type WaitingFeeLike = Partial<WaitingFeeState> | null | undefined;

const amountOf = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

/** Final waiting fee pesos stored on a booking (pickup + drop-off). */
export function waitingFeeTotal(waitingFee: WaitingFeeLike): number {
  return amountOf(waitingFee?.pickupAmount) + amountOf(waitingFee?.dropoffAmount);
}

export function waitingFeeParts(waitingFee: WaitingFeeLike) {
  return {
    pickup: amountOf(waitingFee?.pickupAmount),
    dropoff: amountOf(waitingFee?.dropoffAmount),
  };
}

/** Stops whose waiting fee the driver waived (they cost 0). */
export function waivedStops(waitingFee: WaitingFeeLike) {
  return {
    pickup: !!waitingFee?.pickupWaivedAt,
    dropoff: !!waitingFee?.dropoffWaivedAt,
  };
}

/** One stop's clock from a waiting fee state. */
export function stageClockFrom(
  waitingFee: WaitingFeeLike,
  stage: WaitingStage,
): StageClock {
  const date = (d: unknown) => (typeof d === "string" && d ? d : null);
  return stage === "pickup"
    ? {
        startedAt: date(waitingFee?.pickupStartedAt),
        pausedAt: date(waitingFee?.pickupPausedAt),
        pausedMs: amountOf(waitingFee?.pickupPausedMs),
        waivedAt: date(waitingFee?.pickupWaivedAt),
      }
    : {
        startedAt: date(waitingFee?.dropoffStartedAt),
        pausedAt: date(waitingFee?.dropoffPausedAt),
        pausedMs: amountOf(waitingFee?.dropoffPausedMs),
        waivedAt: date(waitingFee?.dropoffWaivedAt),
      };
}

type BookingLike = {
  status?: string;
  waitingFeeTerms?: WaitingFeeTerms | null;
  waitingFee?: WaitingFeeLike;
};

/**
 * The stop the driver is waiting at right now, with its clock (which may be
 * paused or waived), if any: the pickup before the pickup photos are done,
 * the drop-off after pickup.
 */
export function runningWaitingStage(
  booking: BookingLike | null | undefined,
): {stage: WaitingStage; clock: StageClock} | null {
  if (!booking || !isValidWaitingFeeTerms(booking.waitingFeeTerms)) return null;
  const stage: WaitingStage | null =
    booking.status === "active" && booking.waitingFeeTerms.atPickup
      ? "pickup"
      : booking.status === "picked_up" && booking.waitingFeeTerms.atDropoff
        ? "dropoff"
        : null;
  if (!stage) return null;
  const clock = stageClockFrom(booking.waitingFee, stage);
  return clock.startedAt ? {stage, clock} : null;
}

/** "12:05" / "1:02:05". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function waitingStopsLabel(terms: WaitingFeeTerms): string {
  if (terms.atPickup && terms.atDropoff) return "pickup or drop-off";
  return terms.atPickup ? "pickup" : "drop-off";
}

/** Plain-language terms for the booking confirmation notice. */
export function describeWaitingFeeTerms(terms: WaitingFeeTerms): string {
  const stops = waitingStopsLabel(terms);
  const lead =
    terms.graceMinutes > 0
      ? `Free waiting: ${terms.graceMinutes} min after the driver arrives at the ${stops}.`
      : `There is no free waiting time at the ${stops}.`;
  return `${lead} After that, ₱${terms.amount} is added every ${terms.intervalMinutes} min the driver waits (max ₱${maxChargePerStop(terms)} per stop). It's added to your fare and goes to the driver.`;
}

/** Extra line when the sender pays at pickup but drop-off waiting is charged. */
export function receiverPaysDropoffNote(
  terms: WaitingFeeTerms,
  paidBy: "sender" | "receiver" | undefined,
): string | null {
  if (!terms.atDropoff || paidBy === "receiver") return null;
  return "You pay at pickup, so the receiver pays any drop-off waiting fee.";
}

/** Same terms (detects a change between two quotes). */
export function sameWaitingFeeTerms(
  a: WaitingFeeTerms | null | undefined,
  b: WaitingFeeTerms | null | undefined,
): boolean {
  const x = isValidWaitingFeeTerms(a) ? a : null;
  const y = isValidWaitingFeeTerms(b) ? b : null;
  if (!x || !y) return x === y;
  return (
    x.graceMinutes === y.graceMinutes &&
    x.intervalMinutes === y.intervalMinutes &&
    x.amount === y.amount &&
    x.maxCharges === y.maxCharges &&
    x.atPickup === y.atPickup &&
    x.atDropoff === y.atDropoff
  );
}
