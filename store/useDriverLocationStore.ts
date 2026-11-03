import AsyncStorage from "@react-native-async-storage/async-storage";
import {create} from "zustand";
import {createJSONStorage, persist} from "zustand/middleware";

export type DriverLocationCacheEntry = {
  lat: number;
  lng: number;
  timestamp: number; // ms epoch, Date.now()
};

interface DriverLocationStore {
  driverLocationByBooking: Record<string, DriverLocationCacheEntry>;
  setDriverLocationCache: (
    bookingId: string,
    entry: DriverLocationCacheEntry,
  ) => void;
  getDriverLocationCache: (
    bookingId: string,
  ) => DriverLocationCacheEntry | undefined;
  clearDriverLocationCache: (bookingId?: string) => void;
}

// Entries are cleared when a booking ends, but not if it ended while the app
// was closed. Drop those on load so the cache doesn't grow forever.
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const useDriverLocationStore = create<DriverLocationStore>()(
  persist(
    (set, get) => ({
      driverLocationByBooking: {},

      setDriverLocationCache: (bookingId, entry) => {
        set((state) => ({
          driverLocationByBooking: {
            ...state.driverLocationByBooking,
            [bookingId]: entry,
          },
        }));
      },

      getDriverLocationCache: (bookingId) =>
        get().driverLocationByBooking[bookingId],

      clearDriverLocationCache: (bookingId) => {
        if (!bookingId) {
          set({driverLocationByBooking: {}});
          return;
        }
        set((state) => {
          const next = {...state.driverLocationByBooking};
          delete next[bookingId];
          return {driverLocationByBooking: next};
        });
      },
    }),
    {
      name: "fastmet-driver-location-storage",
      storage: createJSONStorage(() => AsyncStorage),
      merge: (persisted, current) => {
        const saved =
          (persisted as Partial<DriverLocationStore> | undefined)
            ?.driverLocationByBooking ?? {};
        const cutoff = Date.now() - CACHE_MAX_AGE_MS;
        const fresh = Object.fromEntries(
          Object.entries(saved).filter(
            ([, entry]) =>
              typeof entry?.timestamp === "number" && entry.timestamp >= cutoff,
          ),
        );
        return {
          ...current,
          // Anything written before hydration finished is newer; keep it.
          driverLocationByBooking: {
            ...fresh,
            ...current.driverLocationByBooking,
          },
        };
      },
    },
  ),
);
