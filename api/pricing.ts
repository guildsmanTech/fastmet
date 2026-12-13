import api from "@/lib/axios";
import type {RouteData, WaitingFeeTerms} from "@/types/book";
import {REQUEST_TIMEOUT_MS} from "@/utils/helpers/network";
import axios from "axios";

const publicPricingUrl = `${process.env.EXPO_PUBLIC_BASE_URL}/api/pricing`;

export type QuoteRequestBody = {
  pickUp: {coords: {lat: number; lng: number}};
  dropOff: {coords: {lat: number; lng: number}};
  vehicleTypeId: string;
  variantId: string;
  bookingType: {type: "asap" | "pooling" | "schedule"; value: string};
  services: {key: string; quantity: number}[];
};

export type QuoteResponse = {
  /** Present for logged-in users only. Guests get a preview with no lock. */
  quoteId?: string;
  expiresAt?: number;
  routeData: RouteData;
  /** Waiting fee that applies if the driver waits; null = none. */
  waitingFeeTerms?: WaitingFeeTerms | null;
};

export type RoutePreviewResponse = {
  distanceKm: number;
  durationMin: number;
  /** Google encoded polyline. */
  polyline: string;
};

/** Locks a server-computed price for ~10 minutes (auth required). */
export const fetchQuote = async (
  body: QuoteRequestBody,
): Promise<QuoteResponse> => {
  const res = await api.post<QuoteResponse>("/pricing/quote", body);
  return res.data;
};

/** Guest price preview. Same math as the quote, but nothing is locked. */
export const fetchEstimate = async (
  body: QuoteRequestBody,
): Promise<QuoteResponse> => {
  const res = await axios.post<QuoteResponse>(
    `${publicPricingUrl}/estimate`,
    body,
    {timeout: REQUEST_TIMEOUT_MS},
  );
  return res.data;
};

/** Driving route for the map. Server-cached; shared with quotes. */
export const fetchRoutePreview = async (
  pickUp: {lat: number; lng: number},
  dropOff: {lat: number; lng: number},
  allowExpressway: boolean,
): Promise<RoutePreviewResponse> => {
  const res = await axios.post<RoutePreviewResponse>(
    `${publicPricingUrl}/route`,
    {pickUp: {coords: pickUp}, dropOff: {coords: dropOff}, allowExpressway},
    {timeout: REQUEST_TIMEOUT_MS},
  );
  return res.data;
};

/**
 * Nearest drivable road point for a map pin (server-cached). null when the
 * pin is unknown/unreachable or the lookup is unavailable — informational only.
 */
export const fetchRoadPoint = async (
  coords: {lat: number; lng: number},
  signal?: AbortSignal,
): Promise<{lat: number; lng: number} | null> => {
  const res = await axios.post<{roadPoint: {lat: number; lng: number} | null}>(
    `${publicPricingUrl}/road-point`,
    {coords},
    {signal},
  );
  return res.data.roadPoint ?? null;
};

/** User-facing message from a pricing API failure. */
export const getPricingErrorMessage = (err: unknown): string => {
  const data = (err as {response?: {data?: {message?: string}}})?.response
    ?.data;
  return (
    data?.message ??
    "We couldn't calculate your price right now. Please try again."
  );
};

export const VEHICLE_UNAVAILABLE_CODE = "VEHICLE_UNAVAILABLE";

export const isVehicleUnavailableError = (err: unknown): boolean =>
  (err as {response?: {data?: {code?: string}}})?.response?.data?.code ===
  VEHICLE_UNAVAILABLE_CODE;

/** Business-rule failures (4xx) won't succeed on retry. */
export const isClientPricingError = (err: unknown): boolean => {
  const status = (err as {response?: {status?: number}})?.response?.status;
  return typeof status === "number" && status >= 400 && status < 500;
};
