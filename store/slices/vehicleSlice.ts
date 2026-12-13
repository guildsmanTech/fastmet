import { IVehicleType } from "@/types/vehicle";
import { fetchWithTimeout } from "@/utils/helpers/network";
import { StateCreator } from "zustand";
import type { BookSlice } from "./bookSlice";

export interface VehicleSlice {
  vehicles: IVehicleType[];
  vehicleLoading: boolean;
  vehicleError: string | null;

  fetchVehicles: () => Promise<void>;
}

export const createVehicleSlice: StateCreator<
  VehicleSlice & Pick<BookSlice, "selectedVehicle" | "addedServices">,
  [],
  [],
  VehicleSlice
> = (set, get) => ({
  vehicles: [],
  vehicleLoading: false,
  vehicleError: null,

  fetchVehicles: async () => {
    if (get().vehicleLoading) return;
    set({ vehicleLoading: true, vehicleError: null });
    try {
      const res = await fetchWithTimeout(
        `${process.env.EXPO_PUBLIC_BASE_URL}/api/vehicles?forBooking=true`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        },
      );

      if (!res.ok) {
        throw new Error(`Failed to fetch vehicles: ${res.status}`);
      }

      const vehicles: IVehicleType[] = await res.json();
      set(({selectedVehicle}) => {
        if (!selectedVehicle) return { vehicles };
        const vehicle = vehicles.find((v) => v._id === selectedVehicle._id);
        const variantId = selectedVehicle.variant?._id;
        if (!vehicle || (variantId && !vehicle.variants.some((v) => v._id === variantId))) {
          return { vehicles, selectedVehicle: null, addedServices: [] };
        }
        return { vehicles };
      });
    } catch (err: any) {
      console.error("Failed to fetch vehicles:", err);
      set({
        vehicleError: err.message || "Failed to fetch vehicles",
      });
    } finally {
      set({ vehicleLoading: false });
    }
  },
});
