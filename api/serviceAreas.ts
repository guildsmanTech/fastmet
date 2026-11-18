import {fetchWithTimeout} from "@/utils/helpers/network";

/**
 * Admin-managed pickup service areas, and the drop-off area (road-reachable,
 * no ferry). The backend decides every pickup and drop-off with the same
 * checks it uses for quotes and bookings, so the app never keeps its own
 * city list or rules.
 */
export type ServiceAreaCity = {
  /** PSGC code — the key; names repeat across provinces. */
  code: string;
  label: string;
  province: string;
  enabled: boolean;
};

export type ServiceAreaRegion = {
  id: string;
  name: string;
  wholeRegionSelectable: boolean;
  cities: ServiceAreaCity[];
};

export type ServiceAreas = {version: number; regions: ServiceAreaRegion[]};

export type PickupCheck =
  | {ok: true; cityCode: string; city: string; version: number}
  | {ok: false; message: string; version: number};

export type DropoffCheck = {ok: true} | {ok: false; message: string};

const DROPOFF_AREA_ERROR =
  "Drop-off location must be reachable by road (no ferry required).";

export const SERVICE_AREAS_QUERY_KEY = ["serviceAreas"] as const;

/** Server error code for "pickup outside the service area" (quotes, bookings). */
export const PICKUP_AREA_CODE = "PICKUP_AREA";

const baseUrl = () => process.env.EXPO_PUBLIC_BASE_URL;

export async function fetchServiceAreas(): Promise<ServiceAreas> {
  const res = await fetchWithTimeout(`${baseUrl()}/api/app-config/service-areas`);
  if (!res.ok) throw new Error("Failed to fetch service areas");
  const data = await res.json();
  return {
    version: typeof data?.version === "number" ? data.version : 0,
    regions: Array.isArray(data?.regions) ? data.regions : [],
  };
}

/**
 * Asks the backend whether pickups are allowed at this pin. Throws on network
 * failure (callers show a "check your connection" message).
 */
export async function checkPickupArea(
  coords: {lat: number; lng: number},
  signal?: AbortSignal,
): Promise<PickupCheck> {
  const res = await fetchWithTimeout(
    `${baseUrl()}/api/app-config/service-areas/check-pickup`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({lat: coords.lat, lng: coords.lng}),
      signal,
    },
  );
  if (!res.ok) throw new Error(`Pickup check failed: HTTP ${res.status}`);
  const data = await res.json();
  if (data?.ok === true && typeof data.cityCode === "string") {
    return {
      ok: true,
      cityCode: data.cityCode,
      city: String(data.city ?? ""),
      version: Number(data.version ?? 0),
    };
  }
  return {
    ok: false,
    message: String(
      data?.message ??
        "We don't service this location yet. Check our list of covered cities.",
    ),
    version: Number(data?.version ?? 0),
  };
}

/**
 * Asks the backend whether a drop-off is allowed at this pin (reachable by
 * road, no ferry). Throws on network failure, like checkPickupArea.
 */
export async function checkDropoffArea(
  coords: {lat: number; lng: number},
  signal?: AbortSignal,
): Promise<DropoffCheck> {
  const res = await fetchWithTimeout(
    `${baseUrl()}/api/app-config/service-areas/check-dropoff`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({lat: coords.lat, lng: coords.lng}),
      signal,
    },
  );
  if (!res.ok) throw new Error(`Drop-off check failed: HTTP ${res.status}`);
  const data = await res.json();
  if (data?.ok === true) return {ok: true};
  return {ok: false, message: String(data?.message ?? DROPOFF_AREA_ERROR)};
}
