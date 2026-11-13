/**
 * Driver no-show, customer side: what the cancel bar shows for an in-progress
 * booking. The server sets `pickupDueAt` (when the driver should reach the
 * pickup: their route ETA, including their earlier bookings, or the scheduled
 * time) and `noShowCancelAt` (from when the customer may cancel). The app
 * only counts down to them with the server-corrected clock (serverNow()).
 * A GPS-checked arrival (`pickupArrivalVerifiedAt`) ends the timer.
 *
 * Pure: no React Native imports.
 */

export type NoShowBooking = {
  status: string;
  bookingType: {type: string};
  isPriority?: boolean;
  pickedUpAt?: string | null;
  pickupDueAt?: string | null;
  noShowCancelAt?: string | null;
  pickupArrivalVerifiedAt?: string | null;
  driverQueue?: {waitingForPriority?: boolean} | null;
};

export type NoShowBarState =
  | {kind: "hidden"}
  /** The driver is finishing a priority delivery first. */
  | {kind: "locked"}
  /** Pooling: the driver is finishing the stops before this pickup. */
  | {kind: "poolingWait"}
  /** The server hasn't set the due time yet (a moment after assignment). */
  | {kind: "calculating"}
  | {kind: "countdown"; cancelAtMs: number; remainingMs: number}
  | {kind: "canCancel"; cancelAtMs: number};

/** Epoch ms of an ISO time, or null. */
export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** Whether the no-show timer applies: active, not picked up, driver not arrived. */
export function noShowApplies(booking: NoShowBooking): boolean {
  return (
    booking.status === "active" &&
    !booking.pickedUpAt &&
    !booking.pickupArrivalVerifiedAt
  );
}

export function noShowBarState(
  booking: NoShowBooking,
  nowMs: number,
): NoShowBarState {
  if (!noShowApplies(booking)) return {kind: "hidden"};

  const isPooling = booking.bookingType.type === "pooling";
  if (
    !isPooling &&
    booking.isPriority !== true &&
    booking.driverQueue?.waitingForPriority === true
  ) {
    return {kind: "locked"};
  }

  const cancelAtMs = parseTime(booking.noShowCancelAt);
  if (cancelAtMs === null) {
    return {kind: isPooling ? "poolingWait" : "calculating"};
  }
  const remainingMs = cancelAtMs - nowMs;
  return remainingMs > 0
    ? {kind: "countdown", cancelAtMs, remainingMs}
    : {kind: "canCancel", cancelAtMs};
}

/** When the driver should reach the pickup (epoch ms), while that applies. */
export function arriveByMs(booking: NoShowBooking): number | null {
  if (!noShowApplies(booking)) return null;
  return parseTime(booking.pickupDueAt);
}

/**
 * "10:47 AM" in the phone's time zone. Built by hand: toLocaleTimeString
 * output differs between Hermes on Android / iOS and Node (spacing, ICU).
 */
export function formatClockTime(ms: number): string {
  const date = new Date(ms);
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}
