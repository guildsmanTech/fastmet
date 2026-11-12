import {afterEach, describe, expect, it} from "vitest";
import {
  chargeForWaitedMs,
  computeWaitingCharge,
  describeWaitingFeeTerms,
  formatCountdown,
  getLiveWaitingState,
  isValidWaitingFeeTerms,
  receiverPaysDropoffNote,
  runningWaitingStage,
  sameWaitingFeeTerms,
  stageCharge,
  StageClock,
  waitedMs,
  waitingFeeParts,
  waitingFeeTotal,
  waivedStops,
  withoutRetiredServices,
} from "../waitingFee";
import {
  noteServerDateHeader,
  noteServerNow,
  resetServerClock,
  serverNow,
} from "../serverClock";

const MIN = 60_000;

// ── Shared formula vectors ──────────────────────────────────────────────────
// Same vectors as fastmet_backend services/booking/waitingFee.test.ts and
// fastmet_driver: the live display must match what the server charges.
const TERMS = {
  graceMinutes: 10,
  intervalMinutes: 15,
  amount: 20,
  maxCharges: 3,
  atPickup: true,
  atDropoff: true,
};
const NO_GRACE = {
  graceMinutes: 0,
  intervalMinutes: 5,
  amount: 10,
  maxCharges: 100,
  atPickup: true,
  atDropoff: false,
};
const VECTORS: [string, typeof TERMS, number, number][] = [
  ["at arrival", TERMS, 0, 0],
  ["inside the free minutes", TERMS, 9 * MIN + 59_000, 0],
  ["when the free minutes end", TERMS, 10 * MIN, 0],
  ["1 ms before the first charge", TERMS, 25 * MIN - 1, 0],
  ["at the first charge", TERMS, 25 * MIN, 20],
  ["1 ms before the second charge", TERMS, 40 * MIN - 1, 20],
  ["at the second charge", TERMS, 40 * MIN, 40],
  ["at the third charge", TERMS, 55 * MIN, 60],
  ["past the cap", TERMS, 70 * MIN, 60],
  ["hours later (capped)", TERMS, 600 * MIN, 60],
  ["end before start", TERMS, -5 * MIN, 0],
  ["no grace, before the first charge", NO_GRACE, 5 * MIN - 1, 0],
  ["no grace, first charge", NO_GRACE, 5 * MIN, 10],
  ["no grace, partway to the third", NO_GRACE, 12 * MIN, 20],
];

// Pause / waive vectors, same as the backend's: closed pauses total, the
// open pause (null = running), waived; then the time read and the pesos.
type PauseClock = {pausedMs: number; pausedAtMs: number | null; waived: boolean};
const RUNNING: PauseClock = {pausedMs: 0, pausedAtMs: null, waived: false};
const PAUSE_VECTORS: [string, typeof TERMS, PauseClock, number, number][] = [
  ["running, no pauses", TERMS, RUNNING, 25 * MIN, 20],
  ["5 min paused, resumed, 1 ms short", TERMS, {...RUNNING, pausedMs: 5 * MIN}, 30 * MIN - 1, 0],
  ["5 min paused, resumed, first charge", TERMS, {...RUNNING, pausedMs: 5 * MIN}, 30 * MIN, 20],
  ["paused at 20 min, an hour later", TERMS, {...RUNNING, pausedAtMs: 20 * MIN}, 80 * MIN, 0],
  ["paused at 40 min, hours later", TERMS, {...RUNNING, pausedAtMs: 40 * MIN}, 600 * MIN, 40],
  ["read before the open pause began", TERMS, {...RUNNING, pausedAtMs: 40 * MIN}, 25 * MIN, 20],
  ["10 min of closed pauses, paused again at 50", TERMS, {pausedMs: 10 * MIN, pausedAtMs: 50 * MIN, waived: false}, 90 * MIN, 40],
  ["pause in the free minutes keeps the free time", TERMS, {...RUNNING, pausedMs: 30 * MIN}, 39 * MIN, 0],
  ["free time used up after the pause", TERMS, {...RUNNING, pausedMs: 30 * MIN}, 55 * MIN, 20],
  ["waived", TERMS, {...RUNNING, waived: true}, 600 * MIN, 0],
  ["waived while paused", TERMS, {pausedMs: 0, pausedAtMs: 40 * MIN, waived: true}, 600 * MIN, 0],
  ["no grace, paused 5 of 12 min", NO_GRACE, {...RUNNING, pausedMs: 5 * MIN}, 12 * MIN, 10],
];

const START = new Date("2026-11-12T08:00:00.000Z");
const iso = (ms: number) => new Date(START.getTime() + ms).toISOString();
const clockOf = (c: PauseClock): StageClock => ({
  startedAt: START.toISOString(),
  pausedAt: c.pausedAtMs === null ? null : iso(c.pausedAtMs),
  pausedMs: c.pausedMs,
  waivedAt: c.waived ? iso(1) : null,
});
const RUN_CLOCK = clockOf(RUNNING);

describe("computeWaitingCharge (shared vectors)", () => {
  it.each(VECTORS)("%s", (_label, terms, elapsedMs, expected) => {
    const end = new Date(START.getTime() + elapsedMs);
    expect(computeWaitingCharge(terms, START, end)).toBe(expected);
  });

  it("is 0 for missing or malformed input", () => {
    const end = START.getTime() + 60 * MIN;
    expect(computeWaitingCharge(null, START, end)).toBe(0);
    expect(computeWaitingCharge(TERMS, null, end)).toBe(0);
    expect(computeWaitingCharge({...TERMS, intervalMinutes: 0}, START, end)).toBe(0);
    expect(computeWaitingCharge({...TERMS, amount: 1.5}, START, end)).toBe(0);
  });
});

describe("stageCharge (shared pause vectors)", () => {
  it.each(PAUSE_VECTORS)("%s", (_label, terms, clock, readMs, expected) => {
    expect(stageCharge(terms, clockOf(clock), START.getTime() + readMs)).toBe(expected);
  });

  it("is 0 before the clock starts and never negative", () => {
    const end = START.getTime() + 600 * MIN;
    expect(stageCharge(TERMS, {...RUN_CLOCK, startedAt: null}, end)).toBe(0);
    expect(waitedMs({...RUN_CLOCK, pausedMs: 90 * MIN}, START.getTime() + 30 * MIN)).toBe(0);
    expect(chargeForWaitedMs(TERMS, Number.NaN)).toBe(0);
  });
});

describe("getLiveWaitingState", () => {
  const at = (ms: number) => START.getTime() + ms;

  it("counts down the free minutes", () => {
    expect(getLiveWaitingState(TERMS, RUN_CLOCK, at(4 * MIN))).toEqual({
      phase: "free",
      amount: 0,
      freeMsLeft: 6 * MIN,
      msToNextCharge: 21 * MIN,
      paused: false,
    });
  });

  it("shows the fee so far and the next charge", () => {
    expect(getLiveWaitingState(TERMS, RUN_CLOCK, at(30 * MIN))).toEqual({
      phase: "charging",
      amount: 20,
      freeMsLeft: 0,
      msToNextCharge: 10 * MIN,
      paused: false,
    });
    // Right after the free minutes end, nothing is owed yet.
    expect(getLiveWaitingState(TERMS, RUN_CLOCK, at(10 * MIN))).toMatchObject({
      phase: "charging",
      amount: 0,
      msToNextCharge: 15 * MIN,
    });
  });

  it("stops at the cap", () => {
    expect(getLiveWaitingState(TERMS, RUN_CLOCK, at(55 * MIN))).toEqual({
      phase: "capped",
      amount: 60,
      freeMsLeft: 0,
      msToNextCharge: null,
      paused: false,
    });
  });

  it("never goes negative when the phone clock is behind", () => {
    expect(getLiveWaitingState(TERMS, RUN_CLOCK, at(-MIN))).toMatchObject({
      phase: "free",
      freeMsLeft: 10 * MIN,
    });
  });

  it("freezes while paused and keeps the free time left", () => {
    const paused = clockOf({...RUNNING, pausedAtMs: 4 * MIN});
    expect(getLiveWaitingState(TERMS, paused, at(90 * MIN))).toEqual({
      phase: "free",
      amount: 0,
      freeMsLeft: 6 * MIN,
      msToNextCharge: 21 * MIN,
      paused: true,
    });
    const resumed = clockOf({...RUNNING, pausedMs: 86 * MIN});
    expect(getLiveWaitingState(TERMS, resumed, at(90 * MIN)).freeMsLeft).toBe(6 * MIN);
  });

  it("shows a waived stop as free", () => {
    expect(
      getLiveWaitingState(TERMS, clockOf({...RUNNING, waived: true}), at(90 * MIN)),
    ).toEqual({phase: "waived", amount: 0, freeMsLeft: 0, msToNextCharge: null, paused: false});
  });

  it("agrees with the charge formulas at every vector", () => {
    for (const [, terms, elapsed, expected] of VECTORS) {
      if (elapsed < 0) continue;
      expect(getLiveWaitingState(terms, RUN_CLOCK, at(elapsed)).amount).toBe(expected);
    }
    for (const [, terms, clock, readMs, expected] of PAUSE_VECTORS) {
      expect(getLiveWaitingState(terms, clockOf(clock), at(readMs)).amount).toBe(expected);
    }
  });
});

describe("running stage", () => {
  const w = {
    pickupStartedAt: "2026-11-12T08:00:00.000Z",
    pickupAmount: 0,
    dropoffStartedAt: null,
    dropoffAmount: 0,
  };

  const clock = (startedAt: string, more: Partial<StageClock> = {}) => ({
    startedAt,
    pausedAt: null,
    pausedMs: 0,
    waivedAt: null,
    ...more,
  });

  it("runs the pickup clock before pickup only", () => {
    expect(
      runningWaitingStage({status: "active", waitingFeeTerms: TERMS, waitingFee: w}),
    ).toEqual({stage: "pickup", clock: clock(w.pickupStartedAt)});
    expect(
      runningWaitingStage({status: "picked_up", waitingFeeTerms: TERMS, waitingFee: w}),
    ).toBeNull();
  });

  it("runs the drop-off clock after pickup", () => {
    const dropoff = {...w, dropoffStartedAt: "2026-11-12T09:00:00.000Z"};
    expect(
      runningWaitingStage({status: "picked_up", waitingFeeTerms: TERMS, waitingFee: dropoff}),
    ).toEqual({stage: "dropoff", clock: clock(dropoff.dropoffStartedAt)});
    expect(
      runningWaitingStage({status: "completed", waitingFeeTerms: TERMS, waitingFee: dropoff}),
    ).toBeNull();
  });

  it("needs valid terms that charge the stop", () => {
    expect(runningWaitingStage({status: "active", waitingFeeTerms: null, waitingFee: w})).toBeNull();
    expect(
      runningWaitingStage({
        status: "active",
        waitingFeeTerms: {...TERMS, atPickup: false},
        waitingFee: w,
      }),
    ).toBeNull();
    expect(runningWaitingStage(undefined)).toBeNull();
  });

  it("keeps a paused or waived clock (the banner shows it)", () => {
    const paused = {
      ...w,
      pickupPausedAt: "2026-11-12T08:05:00.000Z",
      pickupPausedMs: 60_000,
      pickupWaivedAt: "2026-11-12T08:06:00.000Z",
    };
    expect(
      runningWaitingStage({status: "active", waitingFeeTerms: TERMS, waitingFee: paused}),
    ).toEqual({
      stage: "pickup",
      clock: clock(w.pickupStartedAt, {
        pausedAt: paused.pickupPausedAt,
        pausedMs: 60_000,
        waivedAt: paused.pickupWaivedAt,
      }),
    });
    expect(waivedStops(paused)).toEqual({pickup: true, dropoff: false});
    expect(waivedStops(null)).toEqual({pickup: false, dropoff: false});
  });
});

describe("amounts and text", () => {
  it("totals stored amounts safely", () => {
    expect(waitingFeeTotal({pickupAmount: 40, dropoffAmount: 20})).toBe(60);
    expect(waitingFeeTotal(null)).toBe(0);
    expect(waitingFeeTotal({pickupAmount: -1, dropoffAmount: NaN})).toBe(0);
    expect(waitingFeeParts({pickupAmount: 40})).toEqual({pickup: 40, dropoff: 0});
  });

  it("formats countdowns", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(65_000)).toBe("1:05");
    expect(formatCountdown(64_001)).toBe("1:05"); // rounds up: never shows 0 early
    expect(formatCountdown(3_725_000)).toBe("1:02:05");
    expect(formatCountdown(-5)).toBe("0:00");
  });

  it("describes the terms for the booking notice", () => {
    expect(describeWaitingFeeTerms(TERMS)).toBe(
      "Free waiting: 10 min after the driver arrives at the pickup or drop-off. After that, ₱20 is added every 15 min the driver waits (max ₱60 per stop). It's added to your fare and goes to the driver.",
    );
    expect(describeWaitingFeeTerms(NO_GRACE)).toContain(
      "There is no free waiting time at the pickup.",
    );
  });

  it("tells a paying sender that the receiver pays drop-off waiting", () => {
    expect(receiverPaysDropoffNote(TERMS, "sender")).toMatch(/receiver pays/);
    expect(receiverPaysDropoffNote(TERMS, undefined)).toMatch(/receiver pays/);
    expect(receiverPaysDropoffNote(TERMS, "receiver")).toBeNull();
    expect(receiverPaysDropoffNote(NO_GRACE, "sender")).toBeNull();
  });

  it("validates and compares terms", () => {
    expect(isValidWaitingFeeTerms(TERMS)).toBe(true);
    expect(isValidWaitingFeeTerms({...TERMS, atPickup: false, atDropoff: false})).toBe(false);
    expect(sameWaitingFeeTerms(TERMS, {...TERMS})).toBe(true);
    expect(sameWaitingFeeTerms(TERMS, {...TERMS, graceMinutes: 5})).toBe(false);
    expect(sameWaitingFeeTerms(null, undefined)).toBe(true);
  });

  it("hides the retired extra waiting time service", () => {
    expect(
      withoutRetiredServices([{key: "extra_helper"}, {key: "extra_waiting_time"}]),
    ).toEqual([{key: "extra_helper"}]);
    expect(withoutRetiredServices(undefined)).toEqual([]);
  });
});

describe("server clock", () => {
  afterEach(() => resetServerClock());

  it("follows the server time from socket payloads", () => {
    const device = Date.now();
    noteServerNow(device + 90_000, device);
    expect(serverNow() - Date.now()).toBeGreaterThan(89_000);
  });

  it("only lets the coarse Date header fix a clearly wrong clock", () => {
    const device = Date.parse("2026-11-12T08:00:00.000Z");
    noteServerDateHeader("Thu, 12 Nov 2026 08:00:01 GMT", device);
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(500);

    noteServerDateHeader("Thu, 12 Nov 2026 08:10:00 GMT", device);
    expect(serverNow() - Date.now()).toBeGreaterThan(9 * MIN);
  });

  it("ignores junk", () => {
    noteServerNow("soon");
    noteServerNow(Number.NaN);
    noteServerDateHeader("not a date");
    noteServerNow(Date.now() + 365 * 24 * 60 * MIN);
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(500);
  });
});
