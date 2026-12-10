import type {
  Booking,
  LocationDetails,
  WrongPinOpenStatus,
  WrongPinReport,
  WrongPinStage,
  WrongPinStop,
} from "@/types/book";

// Pure wrong pin helpers (no React Native imports, unit tested).

export const WRONG_PIN_STAGES: readonly WrongPinStage[] = ["pickup", "dropoff"];

const OPEN_STATUSES: ReadonlySet<string> = new Set<WrongPinOpenStatus>([
  "awaiting_client",
  "in_review",
  "awaiting_repin",
]);

/** Statuses where the client is asked to act. */
const ACTION_STATUSES: ReadonlySet<string> = new Set<WrongPinOpenStatus>([
  "awaiting_client",
  "awaiting_repin",
]);

/** Bookings whose stops can still be re-pinned. */
const LIVE_BOOKING_STATUSES: ReadonlySet<string> = new Set([
  "active",
  "picked_up",
]);

export const placeWord = (stage: WrongPinStage) =>
  stage === "pickup" ? "pickup" : "drop-off";

export function isOpenWrongPin(
  report: WrongPinReport | null | undefined,
): boolean {
  return !!report && OPEN_STATUSES.has(report.status);
}

/** The client can move the pin (or answer) for this report. */
export function needsClientAction(
  report: WrongPinReport | null | undefined,
): boolean {
  return !!report && ACTION_STATUSES.has(report.status);
}

type WrongPinBooking = Pick<Booking, "status" | "wrongPin">;

/** The first stop of a live booking that waits for the client, or null. */
export function actionableStage(
  booking: WrongPinBooking | null | undefined,
): WrongPinStage | null {
  if (!booking || !LIVE_BOOKING_STATUSES.has(booking.status)) return null;
  return (
    WRONG_PIN_STAGES.find((stage) =>
      needsClientAction(booking.wrongPin?.[stage]),
    ) ?? null
  );
}

/** The first stop with an open report, or null. */
export function openStage(
  booking: WrongPinBooking | null | undefined,
): WrongPinStage | null {
  if (!booking || !LIVE_BOOKING_STATUSES.has(booking.status)) return null;
  return (
    WRONG_PIN_STAGES.find((stage) =>
      isOpenWrongPin(booking.wrongPin?.[stage]),
    ) ?? null
  );
}

/**
 * One prompt per report state: closing the prompt hides it until the report
 * changes (for example support approves after the client's reply window).
 */
export function promptKey(
  bookingId: string,
  stage: WrongPinStage,
  report: Pick<WrongPinReport, "reportedAt" | "status">,
): string {
  return `${bookingId}:${stage}:${report.reportedAt}:${report.status}`;
}

/**
 * A stop from a wrong pin update, merged into the booking's stop: takes the
 * new place, keeps what the update doesn't carry (contacts, city check).
 */
export function mergeStop(
  current: LocationDetails,
  next: WrongPinStop | undefined,
): LocationDetails {
  if (!current || !next?.coords) return current;
  return {
    ...current,
    name: next.name ?? current.name,
    address: next.address ?? current.address,
    coords: next.coords,
    additionalDetails: next.additionalDetails ?? undefined,
  };
}

/** Straight-line distance in meters (haversine). */
export function metersBetween(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number},
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Same limits as the server (wrongPinRules.ts); the server still decides. */
export const REPIN_MIN_MOVE_METERS = 20;
export const REPIN_MIN_STOP_GAP_METERS = 5;
export const WRONG_PIN_NOTE_MAX = 500;
export const REPIN_DETAILS_MAX = 300;

/**
 * Local check before asking the server for a price: a message for a pin that
 * the server would refuse anyway, or null. The distance cap is left to the
 * server: the app's copy of the setting can be out of date.
 */
export function localRepinProblem(params: {
  pin: {lat: number; lng: number};
  current: {lat: number; lng: number};
  other: {lat: number; lng: number} | null;
  stage: WrongPinStage;
}): string | null {
  const {pin, current, other, stage} = params;
  if (metersBetween(pin, current) < REPIN_MIN_MOVE_METERS) {
    return "Move the map to the right spot first.";
  }
  if (other && metersBetween(pin, other) <= REPIN_MIN_STOP_GAP_METERS) {
    return stage === "pickup"
      ? "The pickup can't be the same place as the drop-off."
      : "The drop-off can't be the same place as the pickup.";
  }
  return null;
}
