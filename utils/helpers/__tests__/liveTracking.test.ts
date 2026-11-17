import {describe, expect, it} from "vitest";
import type {DriverQueue} from "@/types/book";
import {
  liveTrackingEtaRefreshKey,
  liveTrackingHeadline,
  liveTrackingMode,
  liveTrackingSubtext,
} from "../liveTracking";

const base: {
  status: string;
  isPooling: boolean;
  isPriority: boolean;
  handoverPending: boolean;
  driverQueue: DriverQueue | null;
} = {
  status: "picked_up",
  isPooling: false,
  isPriority: false,
  handoverPending: false,
  driverQueue: null,
};

describe("liveTrackingMode", () => {
  it("follows a direct route for a regular booking with nothing else", () => {
    expect(liveTrackingMode(base)).toEqual({
      waitingForPriority: false,
      sharedDriver: false,
      handoverPending: false,
      indirect: false,
    });
  });

  it("uses the server ETA while the cargo is with the previous driver", () => {
    const mode = liveTrackingMode({...base, handoverPending: true});
    expect(mode.handoverPending).toBe(true);
    expect(mode.indirect).toBe(true);
  });

  it("ignores a handover flag on a booking that isn't picked up", () => {
    const mode = liveTrackingMode({
      ...base,
      status: "need_continuance",
      handoverPending: true,
    });
    expect(mode.handoverPending).toBe(false);
    expect(mode.indirect).toBe(false);
  });

  it("is indirect for pooling and for a driver with other work", () => {
    expect(liveTrackingMode({...base, isPooling: true}).indirect).toBe(true);
    const shared = liveTrackingMode({
      ...base,
      driverQueue: {otherActiveCount: 2, waitingForPriority: false},
    });
    expect(shared.sharedDriver).toBe(true);
    expect(shared.indirect).toBe(true);
  });

  it("never treats a priority or pooling booking as waiting or shared", () => {
    const queue = {otherActiveCount: 1, waitingForPriority: true};
    for (const flags of [{isPriority: true}, {isPooling: true}]) {
      const mode = liveTrackingMode({...base, ...flags, driverQueue: queue});
      expect(mode.waitingForPriority).toBe(false);
      expect(mode.sharedDriver).toBe(false);
    }
  });
});

describe("liveTrackingHeadline / liveTrackingSubtext", () => {
  const headline = (input: Partial<typeof base>) => {
    const full = {...base, ...input};
    const mode = liveTrackingMode(full);
    return {
      headline: liveTrackingHeadline(full.status, mode),
      subtext: liveTrackingSubtext(full.status, mode),
    };
  };

  it("says the new driver is collecting the package", () => {
    expect(headline({handoverPending: true})).toEqual({
      headline: "Your new driver is collecting your package",
      subtext: "They're meeting the previous driver to collect your package.",
    });
  });

  it("goes back to the drop-off copy once the cargo is collected", () => {
    expect(headline({})).toEqual({
      headline: "On the way to drop-off",
      subtext: null,
    });
    expect(headline({status: "active"}).headline).toBe(
      "Driver is heading to pickup",
    );
  });

  it("keeps the replacement search first", () => {
    expect(headline({status: "need_continuance", handoverPending: true})).toEqual({
      headline: "Finding a replacement driver",
      subtext: null,
    });
  });

  it("puts a priority delivery first in both lines", () => {
    const result = headline({
      handoverPending: true,
      driverQueue: {otherActiveCount: 1, waitingForPriority: true},
    });
    expect(result.headline).toBe("Driver is finishing another delivery");
    expect(result.subtext).toBe(
      "They'll head to you right after their priority delivery.",
    );
  });

  it("warns about other stops for pooling and shared drivers", () => {
    expect(headline({isPooling: true}).subtext).toBe(
      "Your driver may make other stops first.",
    );
  });
});

describe("liveTrackingEtaRefreshKey", () => {
  it("refreshes the server ETA during a handover and for shared drivers only", () => {
    const queue = {otherActiveCount: 2, waitingForPriority: false};
    expect(
      liveTrackingEtaRefreshKey(liveTrackingMode({...base, handoverPending: true}), null),
    ).toBe("handover");
    expect(
      liveTrackingEtaRefreshKey(liveTrackingMode({...base, driverQueue: queue}), queue),
    ).toBe("2:false");
    expect(liveTrackingEtaRefreshKey(liveTrackingMode(base), null)).toBe("");
  });
});
