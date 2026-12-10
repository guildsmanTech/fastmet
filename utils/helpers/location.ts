import {LocationDetails} from "@/types/book";
import {GOOGLE_MAPS_API_KEY} from "@/utils/constants";
import {fetchWithTimeout} from "@/utils/helpers/network";
import * as Location from "expo-location";

/** Place name and address of a map point (Google Geocoding), or null. */
export async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<{name: string; address: string} | null> {
  try {
    const response = await fetchWithTimeout(
      `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_MAPS_API_KEY}`,
    );
    const data = await response.json();
    if (data.results && data.results.length > 0) {
      const result = data.results[0];
      return {
        name: result.address_components?.[0]?.long_name || "Dropped pin",
        address: result.formatted_address || "Unknown address",
      };
    }
    return null;
  } catch (error) {
    console.error("Reverse geocode error:", error);
    return null;
  }
}

/**
 * Current device position, fast: uses the OS's cached fix when it's recent and
 * precise enough, and only waits for a fresh fix (which can take 5–30s) otherwise.
 */
export const getFastCurrentPosition = async () =>
  (await Location.getLastKnownPositionAsync({
    maxAge: 60_000,
    requiredAccuracy: 100,
  })) ??
  (await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  }));

export const isSameLocation = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): boolean => {
  // Compare coordinates with a small tolerance (about 10 meters)
  const tolerance = 0.0001; // approximately 10 meters
  return Math.abs(lat1 - lat2) < tolerance && Math.abs(lng1 - lng2) < tolerance;
};

/** Rough walking distance for UI copy: "120 m", "1.2 km". */
export const formatMeters = (meters: number) => {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`;
  return `${Math.max(10, Math.round(meters / 10) * 10)}m`;
};

export const formatLocation = (loc: LocationDetails) => {
  return (
    loc?.address.includes(loc.name)
      ? loc.address
      : loc?.name + ", " + loc?.address
  ).replace(", Philippines", "");
};
