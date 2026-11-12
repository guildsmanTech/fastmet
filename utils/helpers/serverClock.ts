/**
 * Server clock offset for live countdowns that compare server timestamps with
 * "now" (the waiting fee). Phones with a wrong clock would otherwise show the
 * wrong time left. Pure: no React Native imports.
 *
 * - Socket payloads with `serverNow` (ms) set the offset precisely.
 * - The HTTP `Date` header (1 s resolution) only corrects a clearly wrong
 *   device clock, so normal phones aren't jittered by rounding.
 */

let offsetMs = 0;

/** Larger gaps than this between header time and device time are corrected. */
const HEADER_CORRECTION_THRESHOLD_MS = 3_000;
/** Ignore absurd values (bad header or payload). */
const MAX_OFFSET_MS = 7 * 24 * 60 * 60 * 1000;

export function noteServerNow(serverNow: unknown, deviceNow = Date.now()): void {
  if (typeof serverNow !== "number" || !Number.isFinite(serverNow)) return;
  const offset = serverNow - deviceNow;
  if (Math.abs(offset) > MAX_OFFSET_MS) return;
  offsetMs = offset;
}

export function noteServerDateHeader(
  header: unknown,
  deviceNow = Date.now(),
): void {
  if (typeof header !== "string" || header.length === 0) return;
  const serverMs = Date.parse(header);
  if (!Number.isFinite(serverMs)) return;
  const offset = serverMs - deviceNow;
  if (Math.abs(offset) > MAX_OFFSET_MS) return;
  if (Math.abs(offset) < HEADER_CORRECTION_THRESHOLD_MS) return;
  offsetMs = offset;
}

/** Device time corrected to the server clock (ms epoch). */
export function serverNow(): number {
  return Date.now() + offsetMs;
}

/** Test hook. */
export function resetServerClock(): void {
  offsetMs = 0;
}
