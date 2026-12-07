import {describe, expect, it} from "vitest";
import {describeDriverQueue, isOtherBookingFirst} from "../driverWorkload";

const queue = (headingHere: boolean, otherActiveCount = 2) => ({
  otherActiveCount,
  waitingForPriority: false,
  headingHere,
});

describe("describeDriverQueue", () => {
  it("says nothing for a driver with no other deliveries", () => {
    expect(describeDriverQueue(queue(true, 0), "active")).toBeNull();
    expect(describeDriverQueue(null, "active")).toBeNull();
  });

  it("tells the customer the driver is heading to them", () => {
    expect(describeDriverQueue(queue(true), "active")).toMatchObject({
      tone: "heading",
      title: "Driver is heading to you",
    });
    expect(describeDriverQueue(queue(true, 1), "picked_up")).toMatchObject({
      title: "Driver is heading to your drop-off",
      detail:
        "They're also handling 1 other delivery. If they go to one of those first, we'll show it here.",
    });
  });

  it("says when the ETA will show while the driver is on another delivery", () => {
    expect(describeDriverQueue(queue(false), "active")).toEqual({
      tone: "busy",
      title: "Driver is on another delivery first",
      detail:
        "They're handling 2 other deliveries too. You'll see the live ETA as soon as they head to your pickup.",
    });
    expect(describeDriverQueue(queue(false), "picked_up")?.detail).toContain(
      "head to your drop-off",
    );
  });

  it("keeps the priority copy first", () => {
    expect(
      describeDriverQueue(
        {otherActiveCount: 1, waitingForPriority: true, headingHere: false},
        "active",
      )?.tone,
    ).toBe("priority");
  });
});

describe("isOtherBookingFirst", () => {
  it("is true only with other deliveries, no priority, and not heading here", () => {
    expect(isOtherBookingFirst(queue(false))).toBe(true);
    expect(isOtherBookingFirst(queue(true))).toBe(false);
    expect(isOtherBookingFirst(queue(false, 0))).toBe(false);
    expect(
      isOtherBookingFirst({otherActiveCount: 1, waitingForPriority: true, headingHere: false}),
    ).toBe(false);
    expect(isOtherBookingFirst(null)).toBe(false);
  });
});
