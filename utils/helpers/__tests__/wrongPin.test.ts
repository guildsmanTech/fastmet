import {describe, expect, it} from "vitest";
import type {WrongPinReport, WrongPinStatus} from "@/types/book";
import {
  actionableStage,
  isOpenWrongPin,
  localRepinProblem,
  mergeStop,
  metersBetween,
  needsClientAction,
  openStage,
  promptKey,
} from "../wrongPin";

const report = (
  status: WrongPinStatus,
  overrides: Partial<WrongPinReport> = {},
) =>
  ({
    status,
    reportedAt: "2026-12-10T05:00:00.000Z",
    note: null,
    photos: [],
    clientReplyBy: "2026-12-10T05:05:00.000Z",
    driverCancelAt: null,
    reviewReason: null,
    clientRepliedAt: null,
    disputeNote: null,
    decision: null,
    repin: null,
    closedAt: null,
    ...overrides,
  }) as WrongPinReport;

const PIN = {lat: 14.5995, lng: 120.9842};
/** About 100 m north of PIN. */
const NEAR = {lat: 14.6004, lng: 120.9842};

describe("report statuses", () => {
  it("open covers the three statuses that still need someone", () => {
    for (const status of [
      "awaiting_client",
      "in_review",
      "awaiting_repin",
    ] as const) {
      expect(isOpenWrongPin(report(status))).toBe(true);
    }
    for (const status of [
      "repinned",
      "rejected",
      "withdrawn",
      "closed",
    ] as const) {
      expect(isOpenWrongPin(report(status))).toBe(false);
    }
    expect(isOpenWrongPin(null)).toBe(false);
  });

  it("asks the client only while they must answer or move the pin", () => {
    expect(needsClientAction(report("awaiting_client"))).toBe(true);
    expect(needsClientAction(report("awaiting_repin"))).toBe(true);
    expect(needsClientAction(report("in_review"))).toBe(false);
    expect(needsClientAction(undefined)).toBe(false);
  });
});

describe("actionableStage / openStage", () => {
  it("finds the stop waiting for the client on a live booking", () => {
    const booking = {
      status: "picked_up",
      wrongPin: {
        pickup: report("repinned"),
        dropoff: report("awaiting_client"),
      },
    };
    expect(actionableStage(booking)).toBe("dropoff");
    expect(openStage(booking)).toBe("dropoff");
  });

  it("in review is open but needs no answer", () => {
    const booking = {
      status: "active",
      wrongPin: {pickup: report("in_review"), dropoff: null},
    };
    expect(actionableStage(booking)).toBeNull();
    expect(openStage(booking)).toBe("pickup");
  });

  it("ignores ended bookings and bookings without reports", () => {
    expect(
      actionableStage({
        status: "cancelled",
        wrongPin: {pickup: report("awaiting_client"), dropoff: null},
      }),
    ).toBeNull();
    expect(actionableStage({status: "active"})).toBeNull();
    expect(openStage(null)).toBeNull();
  });
});

describe("promptKey", () => {
  it("changes when the report's status changes, so a new state prompts again", () => {
    const a = promptKey("b1", "pickup", report("awaiting_client"));
    const b = promptKey("b1", "pickup", report("awaiting_repin"));
    expect(a).not.toBe(b);
    expect(promptKey("b1", "pickup", report("awaiting_client"))).toBe(a);
  });
});

describe("mergeStop", () => {
  const current = {
    name: "Old",
    address: "Old address",
    coords: PIN,
    cityCode: "137404000",
    additionalDetails: "old gate",
    contactName: "Ana",
    contactPhone: "9171234567",
  };

  it("takes the new place and keeps contacts and the city check", () => {
    const merged = mergeStop(current, {
      name: "New",
      address: "New address",
      coords: NEAR,
      additionalDetails: null,
    });
    expect(merged).toEqual({
      ...current,
      name: "New",
      address: "New address",
      coords: NEAR,
      additionalDetails: undefined,
    });
  });

  it("keeps the stop when the update has no coordinates", () => {
    expect(mergeStop(current, {name: "X", address: null, coords: null})).toBe(
      current,
    );
    expect(mergeStop(current, undefined)).toBe(current);
    expect(mergeStop(null, {name: "X", address: "Y", coords: NEAR})).toBeNull();
  });
});

describe("localRepinProblem", () => {
  it("measures straight-line meters", () => {
    expect(Math.round(metersBetween(PIN, NEAR))).toBeGreaterThan(95);
    expect(Math.round(metersBetween(PIN, NEAR))).toBeLessThan(105);
    expect(metersBetween(PIN, PIN)).toBe(0);
  });

  it("refuses a pin that didn't move", () => {
    expect(
      localRepinProblem({pin: PIN, current: PIN, other: null, stage: "pickup"}),
    ).toMatch(/Move the map/);
  });

  it("refuses the other stop's spot", () => {
    expect(
      localRepinProblem({
        pin: NEAR,
        current: PIN,
        other: NEAR,
        stage: "dropoff",
      }),
    ).toBe("The drop-off can't be the same place as the pickup.");
  });

  it("leaves the distance cap to the server", () => {
    const far = {lat: 15.5, lng: 120.9842};
    expect(
      localRepinProblem({pin: far, current: PIN, other: null, stage: "pickup"}),
    ).toBeNull();
    expect(
      localRepinProblem({
        pin: NEAR,
        current: PIN,
        other: null,
        stage: "pickup",
      }),
    ).toBeNull();
  });
});
