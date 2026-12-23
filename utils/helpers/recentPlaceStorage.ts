import { LocationDetails } from "@/types/book";
import * as SecureStore from "expo-secure-store";

// Google Maps terms allow keeping place coordinates for 30 days at most.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 5;

export const MIN_SEARCH_CHARS = 2;

export function matchRecentPlaces(places: LocationDetails[], text: string) {
  const query = text.trim().toLowerCase();
  if (query.length < MIN_SEARCH_CHARS) return [];
  return places.filter(
    (place): place is NonNullable<LocationDetails> =>
      !!place &&
      (place.name.toLowerCase().includes(query) ||
        place.address.toLowerCase().includes(query)),
  );
}

/** The search modal's recent places (cleared on logout and on iOS reinstall). */
export const RECENT_PLACE_KEY = "recent_places";

type StoredPlace = NonNullable<LocationDetails> & { savedAt?: number };

const isFresh = (item: StoredPlace | null, now: number) =>
  !!item && typeof item.savedAt === "number" && now - item.savedAt < MAX_AGE_MS;

// Save an array
const saveArray = async (key: string, array: StoredPlace[]) => {
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(array));
  } catch (error) {
    console.error(`Failed to save array for key "${key}":`, error);
  }
};

// Stored entries younger than 30 days. Older or unstamped ones are deleted.
const readFresh = async (key: string): Promise<StoredPlace[]> => {
  try {
    const value = await SecureStore.getItemAsync(key);
    const stored: StoredPlace[] = value ? JSON.parse(value) : [];
    const now = Date.now();
    const fresh = stored.filter((item) => isFresh(item, now));
    if (fresh.length !== stored.length) await saveArray(key, fresh);
    return fresh;
  } catch (error) {
    console.error(`Failed to read array for key "${key}":`, error);
    return [];
  }
};

// Read an array. `savedAt` is dropped so it never reaches a booking payload.
const getArray = async (key: string): Promise<LocationDetails[]> =>
  (await readFresh(key)).map((item) => {
    const place = { ...item };
    delete place.savedAt;
    return place;
  });

// Push a new item to the front. Re-adding a place moves it to the top with a
// fresh 30-day stamp.
const pushToArray = async (key: string, newItem: LocationDetails) => {
  if (!newItem) return;
  try {
    const others = (await readFresh(key)).filter(
      (item) => item.name !== newItem.name,
    );
    await saveArray(
      key,
      [{ ...newItem, savedAt: Date.now() }, ...others].slice(0, MAX_ITEMS),
    );
  } catch (error) {
    console.error(`Failed to push item to array for key "${key}":`, error);
  }
};

// The next account on this phone must not see this one's places.
const clearRecentPlaces = () =>
  SecureStore.deleteItemAsync(RECENT_PLACE_KEY).catch(() => {});

export { clearRecentPlaces, getArray, pushToArray, saveArray };
