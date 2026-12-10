import api from "@/lib/axios";
import type {BookingUpgrade, LocationDetails} from "@/types/book";

// Cargo misdeclaration upgrade: after the driver cancels because the item
// wasn't as declared, the client may book the same trip once with a bigger
// vehicle, within the window the server set. The server decides everything
// (window, allowed vehicles); the app only offers what it returns.

/** `bookingRequestFailed` / 409 codes for an upgrade the server refused. */
export const UPGRADE_UNAVAILABLE_CODE = "UPGRADE_UNAVAILABLE";
export const UPGRADE_VEHICLE_TOO_SMALL_CODE = "UPGRADE_VEHICLE_TOO_SMALL";

/** A vehicle type the client may pick, with only its allowed variants. */
export type UpgradeOption = {vehicleTypeId: string; variantIds: string[]};

export type UpgradeOffer = {
  bookingId: string;
  bookingRef: string;
  /** ISO end of the window. */
  until: string;
  allowed: UpgradeOption[];
  prefill: {
    pickUp: NonNullable<LocationDetails>;
    dropOff: NonNullable<LocationDetails>;
    note: string;
    itemType: string | null;
    /** Already uploaded (https), reused as they are. */
    photos: string[];
    paidBy: "sender" | "receiver";
    paymentMethod: "cash" | "gcash";
    addedServices: {key: string; quantity: number}[];
  };
};

export const getUpgradeOffer = async (bookingId: string): Promise<UpgradeOffer> => {
  const res = await api.get<{success: boolean; offer: UpgradeOffer}>(
    `/booking/${bookingId}/upgrade`,
  );
  return res.data.offer;
};

/** "Keep cancelled": closes the window. Safe to repeat. */
export const declineUpgrade = async (
  bookingId: string,
): Promise<BookingUpgrade | null> => {
  const res = await api.post<{success: boolean; upgrade: BookingUpgrade | null}>(
    `/booking/${bookingId}/upgrade/decline`,
  );
  return res.data.upgrade;
};
