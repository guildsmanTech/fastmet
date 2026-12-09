import type {
  PendingSupportMessage,
  SupportAvailability,
  SupportBookingRef,
  SupportCategory,
  SupportDay,
  SupportMessage,
} from "@/types/support";

/** App-generated id that makes a send idempotent across retries. */
export const newSupportMessageId = () =>
  `sup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export type DisplaySupportMessage = SupportMessage & { pending?: boolean };

/**
 * Newest first, one entry per message. Server copies win over our pending
 * copies with the same clientMessageId.
 */
export function mergeSupportMessages(
  server: readonly SupportMessage[],
  pending: readonly PendingSupportMessage[],
): DisplaySupportMessage[] {
  const byId = new Map<string, DisplaySupportMessage>();
  const sentIds = new Set<string>();
  for (const message of server) {
    if (byId.has(message._id)) continue;
    byId.set(message._id, message);
    if (message.clientMessageId) sentIds.add(message.clientMessageId);
  }
  for (const p of pending) {
    if (sentIds.has(p.clientMessageId)) continue;
    byId.set(p.clientMessageId, {
      _id: p.clientMessageId,
      from: "me",
      kind: "text",
      text: p.text,
      image: p.image,
      createdAt: p.createdAt,
      clientMessageId: p.clientMessageId,
      ...(p.booking ? { booking: p.booking } : {}),
      pending: true,
    });
  }
  return [...byId.values()].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Manila wall clock for an instant (fixed UTC+8, no DST). */
function manila(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_OFFSET_MS);
  return {
    day: Math.floor(shifted.getTime() / DAY_MS),
    weekday: shifted.getUTCDay(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

function clock(hours: number, minutes: number) {
  const suffix = hours < 12 ? "AM" : "PM";
  const h = hours % 12 === 0 ? 12 : hours % 12;
  return `${h}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/** Header line under "FastMet Support". */
export function availabilityLabel(
  availability: SupportAvailability | null | undefined,
  now: Date = new Date(),
): string {
  if (!availability) return "Customer support";
  if (availability.alwaysOpen) return "We're available 24/7";
  if (availability.isOpen) return "Online now";
  if (!availability.nextOpenAt) return "Away right now";

  const next = manila(new Date(availability.nextOpenAt));
  const today = manila(now);
  const time = clock(next.hours, next.minutes);
  if (next.day === today.day) return `Away · back at ${time}`;
  if (next.day === today.day + 1) return `Away · back tomorrow ${time}`;
  return `Away · back ${WEEKDAYS[next.weekday]} ${time}`;
}

const FULL_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
// Monday first, as people read a week.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "08:00" → "8:00 AM"; "24:00" → "12:00 AM" (midnight). */
function hhmmLabel(value: string) {
  const [h, m] = value.split(":").map(Number);
  return clock(h % 24, m);
}

export type SupportHoursRow = { days: string; hours: string };

/**
 * Rows for the "Support Hours" card. Consecutive days with the same hours are
 * merged ("Monday - Friday"). Empty when the schedule is missing.
 */
export function supportHoursRows(
  schedule: readonly SupportDay[] | null | undefined,
): SupportHoursRow[] {
  if (!schedule || schedule.length !== 7) return [];

  const hoursOf = (d: SupportDay) =>
    d.enabled ? `${hhmmLabel(d.open)} - ${hhmmLabel(d.close)}` : "Closed";

  const rows: SupportHoursRow[] = [];
  let start = 0;
  for (let i = 1; i <= WEEK_ORDER.length; i++) {
    const prev = hoursOf(schedule[WEEK_ORDER[i - 1]]);
    if (i < WEEK_ORDER.length && hoursOf(schedule[WEEK_ORDER[i]]) === prev) {
      continue;
    }
    const first = FULL_WEEKDAYS[WEEK_ORDER[start]];
    const last = FULL_WEEKDAYS[WEEK_ORDER[i - 1]];
    rows.push({
      days: start === i - 1 ? first : `${first} - ${last}`,
      hours: prev,
    });
    start = i;
  }
  return rows;
}

/** Topic chips shown on an empty or resolved chat (client app topics). */
export const SUPPORT_TOPICS: readonly { category: SupportCategory; label: string }[] = [
  { category: "verification", label: "Account verification" },
  { category: "booking", label: "A booking" },
  { category: "payment", label: "Payment" },
  { category: "account", label: "My account" },
  { category: "other", label: "Something else" },
];

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * The booking passed to the chat screen (route params), or null when it is
 * missing or malformed. The ref is for display only; the server checks the
 * booking is ours and stores the real ref.
 */
export function bookingFromParams(
  bookingId: unknown,
  bookingRef: unknown,
): SupportBookingRef | null {
  const id = Array.isArray(bookingId) ? bookingId[0] : bookingId;
  const ref = Array.isArray(bookingRef) ? bookingRef[0] : bookingRef;
  if (typeof id !== "string" || !OBJECT_ID.test(id)) return null;
  const cleanRef = typeof ref === "string" ? ref.trim().slice(0, 40) : "";
  return { bookingId: id, bookingRef: cleanRef };
}
