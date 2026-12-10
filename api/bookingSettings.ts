import {fetchWithTimeout} from "@/utils/helpers/network";

export type BookingSettingsSnapshot = {
  enterRadiusMeters: number;
  exitRadiusMeters: number;
  driverNoShowMinutes: number;
  clientNoShowMinutes: number;
  reportWindowDays: number;
  /** Highest tip (whole pesos) the customer can add to one booking. */
  maxTip: number;
  /** Warn when a map pin is farther than this (meters) from the nearest road. */
  offRoadThresholdMeters: number;
  /** Farthest a re-pinned stop may move from its pin (road km, server-checked). */
  wrongPinMaxKm: number;
};

export const BOOKING_SETTINGS_FALLBACK: BookingSettingsSnapshot = {
  enterRadiusMeters: 50,
  exitRadiusMeters: 65,
  driverNoShowMinutes: 50,
  clientNoShowMinutes: 20,
  reportWindowDays: 5,
  maxTip: 500,
  offRoadThresholdMeters: 30,
  wrongPinMaxKm: 3,
};

export async function fetchBookingSettings(): Promise<BookingSettingsSnapshot> {
  const baseUrl = process.env.EXPO_PUBLIC_BASE_URL;
  const res = await fetchWithTimeout(`${baseUrl}/api/app-config/booking-settings`);
  if (!res.ok) throw new Error("Failed to fetch booking settings");
  const data = await res.json();
  const settings = data?.settings;
  if (!settings) return BOOKING_SETTINGS_FALLBACK;
  return {
    enterRadiusMeters:
      settings.enterRadiusMeters ?? BOOKING_SETTINGS_FALLBACK.enterRadiusMeters,
    exitRadiusMeters:
      settings.exitRadiusMeters ?? BOOKING_SETTINGS_FALLBACK.exitRadiusMeters,
    driverNoShowMinutes:
      settings.driverNoShowMinutes ??
      BOOKING_SETTINGS_FALLBACK.driverNoShowMinutes,
    clientNoShowMinutes:
      settings.clientNoShowMinutes ??
      BOOKING_SETTINGS_FALLBACK.clientNoShowMinutes,
    reportWindowDays:
      settings.reportWindowDays ?? BOOKING_SETTINGS_FALLBACK.reportWindowDays,
    maxTip: settings.maxTip ?? BOOKING_SETTINGS_FALLBACK.maxTip,
    offRoadThresholdMeters:
      settings.offRoadThresholdMeters ??
      BOOKING_SETTINGS_FALLBACK.offRoadThresholdMeters,
    wrongPinMaxKm:
      settings.wrongPinMaxKm ?? BOOKING_SETTINGS_FALLBACK.wrongPinMaxKm,
  };
}
