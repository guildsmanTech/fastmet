import type {UpgradeOption} from "@/api/cargoUpgrade";
import type {Service} from "@/types/vehicle";

// Pure rules for the cargo misdeclaration upgrade. The server decides what is
// allowed (GET /booking/:id/upgrade); these only apply its answer in the UI.

/** True while the upgrade window is still running on the phone's clock. */
export const isUpgradeWindowOpen = (until: string | null | undefined, now = Date.now()) =>
  !!until && new Date(until).getTime() > now;

/** "12:05" style countdown, never negative. */
export const formatUpgradeCountdown = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

/** The variant ids the client may pick for this vehicle; empty when the vehicle is too small. */
export const allowedVariantIds = (allowed: UpgradeOption[], vehicleTypeId: string): string[] =>
  allowed.find((option) => option.vehicleTypeId === vehicleTypeId)?.variantIds ?? [];

export const isUpgradeVehicleAllowed = (allowed: UpgradeOption[], vehicleTypeId: string) =>
  allowedVariantIds(allowed, vehicleTypeId).length > 0;

/**
 * The cancelled booking's services, as the chosen vehicle offers them: same
 * keys, the vehicle's own price, quantity kept within its limit. Services
 * the vehicle doesn't offer are dropped (the client sees the list next).
 */
export const servicesForUpgrade = (
  serviceKeys: {key: string; quantity: number}[],
  vehicle: {key: string; paidServices: Service[]},
): Service[] => {
  const result: Service[] = [];
  for (const {key, quantity} of serviceKeys) {
    // Tolls don't apply to motorcycles (same rule as the vehicle picker).
    if (key === "toll_fee" && vehicle.key === "motorcycle") continue;
    const service = vehicle.paidServices.find((s) => s.key === key && s.isActive);
    if (!service) continue;
    const max = service.isQuantifiable ? (service.maxQuantity ?? quantity) : 1;
    const qty = Math.max(1, Math.min(Math.floor(quantity) || 1, max));
    result.push({...service, quantity: qty, price: service.price * qty});
  }
  return result;
};
