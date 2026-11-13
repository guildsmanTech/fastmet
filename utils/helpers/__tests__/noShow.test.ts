import {describe, expect, it} from "vitest";
import {
  arriveByMs,
  formatClockTime,
  NoShowBooking,
  noShowBarState,
  parseTime,
} from "../noShow";

const NOW = Date.UTC(2026, 10, 13, 10, 30);
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000;

const booking = (overrides: Partial<NoShowBooking> = {}): NoShowBooking => ({
  status: "active",
  bookingType: {type: "asap"},
  isPriority: false,
  pickedUpAt: null,
  pickupDueAt: iso(NOW - 10 * MIN),
  noShowCancelAt: iso(NOW + 20 * MIN),
  pickupArrivalVerifiedAt: null,
  driverQueue: null,
  ...overrides,
});

describe("noShowBarState", () => {
  it("counts down to the server's cancel time", () => {
    expect(noShowBarState(booking(), NOW)).toEqual({
      kind: "countdown",
      cancelAtMs: NOW + 20 * MIN,
      remainingMs: 20 * MIN,
    });
  });

  it("lets the customer cancel from the cancel time", () => {
    expect(noShowBarState(booking({noShowCancelAt: iso(NOW)}), NOW)).toEqual({
      kind: "canCancel",
      cancelAtMs: NOW,
    });
  });

  it("is hidden once the driver's arrival was GPS-checked or the item picked up", () => {
    expect(noShowBarState(booking({pickupArrivalVerifiedAt: iso(NOW)}), NOW).kind).toBe("hidden");
    expect(noShowBarState(booking({pickedUpAt: iso(NOW)}), NOW).kind).toBe("hidden");
    expect(noShowBarState(booking({status: "picked_up"}), NOW).kind).toBe("hidden");
  });

  it("waits for the driver's priority delivery", () => {
    const locked = booking({
      noShowCancelAt: null,
      driverQueue: {waitingForPriority: true},
    });
    expect(noShowBarState(locked, NOW).kind).toBe("locked");
    // The priority booking itself never waits.
    expect(noShowBarState({...locked, isPriority: true}, NOW).kind).toBe("calculating");
  });

  it("waits for earlier pooling stops, or a moment for the server", () => {
    expect(
      noShowBarState(booking({bookingType: {type: "pooling"}, noShowCancelAt: null}), NOW).kind,
    ).toBe("poolingWait");
    expect(noShowBarState(booking({noShowCancelAt: null}), NOW).kind).toBe("calculating");
  });
});

describe("arriveByMs", () => {
  it("is the due time while the timer applies", () => {
    expect(arriveByMs(booking())).toBe(NOW - 10 * MIN);
    expect(arriveByMs(booking({pickupArrivalVerifiedAt: iso(NOW)}))).toBeNull();
    expect(arriveByMs(booking({pickupDueAt: null}))).toBeNull();
  });
});

describe("parseTime / formatClockTime", () => {
  it("parses ISO times and rejects junk", () => {
    expect(parseTime(iso(NOW))).toBe(NOW);
    expect(parseTime("nope")).toBeNull();
    expect(parseTime(null)).toBeNull();
  });

  it("formats local clock times with AM / PM", () => {
    expect(formatClockTime(new Date(2026, 10, 13, 10, 47).getTime())).toBe("10:47 AM");
    expect(formatClockTime(new Date(2026, 10, 13, 0, 5).getTime())).toBe("12:05 AM");
    expect(formatClockTime(new Date(2026, 10, 13, 12, 0).getTime())).toBe("12:00 PM");
    expect(formatClockTime(new Date(2026, 10, 13, 23, 59).getTime())).toBe("11:59 PM");
  });
});
