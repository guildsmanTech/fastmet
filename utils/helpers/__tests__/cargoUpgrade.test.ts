import {describe, expect, it} from "vitest";
import type {Service} from "@/types/vehicle";
import {
  allowedVariantIds,
  formatUpgradeCountdown,
  isUpgradeVehicleAllowed,
  isUpgradeWindowOpen,
  servicesForUpgrade,
} from "../cargoUpgrade";

const allowed = [
  {vehicleTypeId: "l300", variantIds: ["l300-3000"]},
  {vehicleTypeId: "truck", variantIds: ["truck-4000", "truck-6000"]},
];

const service = (overrides: Partial<Service>): Service => ({
  key: "extra_helper",
  name: "Extra Helper",
  desc: "",
  price: 100,
  unit: "per person",
  isQuantifiable: true,
  maxQuantity: 3,
  isActive: true,
  ...overrides,
});

describe("isUpgradeWindowOpen", () => {
  it("is open only before the end time", () => {
    const now = Date.parse("2026-12-10T10:00:00Z");
    expect(isUpgradeWindowOpen("2026-12-10T10:00:01Z", now)).toBe(true);
    expect(isUpgradeWindowOpen("2026-12-10T10:00:00Z", now)).toBe(false);
    expect(isUpgradeWindowOpen(null, now)).toBe(false);
  });
});

describe("formatUpgradeCountdown", () => {
  it("shows minutes and seconds, never negative", () => {
    expect(formatUpgradeCountdown(29 * 60_000 + 5_000)).toBe("29:05");
    expect(formatUpgradeCountdown(500)).toBe("0:01");
    expect(formatUpgradeCountdown(-10)).toBe("0:00");
  });
});

describe("allowed vehicles", () => {
  it("allows only the heavier variant of the same vehicle", () => {
    expect(allowedVariantIds(allowed, "l300")).toEqual(["l300-3000"]);
  });

  it("refuses a vehicle the server didn't offer", () => {
    expect(isUpgradeVehicleAllowed(allowed, "motorcycle")).toBe(false);
    expect(allowedVariantIds(allowed, "motorcycle")).toEqual([]);
    expect(isUpgradeVehicleAllowed(allowed, "truck")).toBe(true);
  });
});

describe("servicesForUpgrade", () => {
  it("uses the new vehicle's price and keeps the quantity within its limit", () => {
    const result = servicesForUpgrade([{key: "extra_helper", quantity: 5}], {
      key: "truck",
      paidServices: [service({price: 150})],
    });
    expect(result).toEqual([
      expect.objectContaining({key: "extra_helper", quantity: 3, price: 450}),
    ]);
  });

  it("drops services the vehicle doesn't offer or has switched off", () => {
    const result = servicesForUpgrade(
      [
        {key: "extra_helper", quantity: 1},
        {key: "special_help", quantity: 1},
      ],
      {key: "truck", paidServices: [service({isActive: false})]},
    );
    expect(result).toEqual([]);
  });

  it("never adds tolls to a motorcycle", () => {
    const result = servicesForUpgrade([{key: "toll_fee", quantity: 1}], {
      key: "motorcycle",
      paidServices: [service({key: "toll_fee", isQuantifiable: false})],
    });
    expect(result).toEqual([]);
  });

  it("charges a one-time service once", () => {
    const result = servicesForUpgrade([{key: "toll_fee", quantity: 2}], {
      key: "l300",
      paidServices: [service({key: "toll_fee", isQuantifiable: false, price: 80})],
    });
    expect(result).toEqual([expect.objectContaining({quantity: 1, price: 80})]);
  });
});
