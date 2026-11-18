import {isPointInPolygon} from "geolib";
import {Platform} from "react-native";

export const STATIC_IMAGES = {
  pickup: require("@/assets/images/pickup.png"),
  dropoff: require("@/assets/images/dropoff.png"),
  driver: require("@/assets/images/driverIcon.png"),
  gcash: require("@/assets/images/gcash_logo.png"),
  cashPayment: require("@/assets/images/cash_payment.png"),
  fastmetLogo: require("@/assets/fastmet/logo.png"),
  announcement: require("@/assets/images/announcement.png"),
  phone: require("@/assets/images/phone.png"),
  map_bg: require("@/assets/images/map_bg.png"),
  pin: require("@/assets/images/pin.png"),

  // Top view icons
  motor: require("@/assets/top-view/motor.png"),
  car: require("@/assets/top-view/car.png"),
  truck: require("@/assets/top-view/truck.png"),
};

export const SUPPORT_EMAIL =
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? "No Email";

export const GOOGLE_MAPS_API_KEY =
  Platform.OS === "ios"
    ? process.env.EXPO_PUBLIC_IOS_MAP_KEY
    : process.env.EXPO_PUBLIC_ANDROID_MAP_KEY;

// Pickup service areas are admin-managed and checked by the backend
// (api/serviceAreas.ts). Only the drop-off rule below stays in the app.

/**
 * Coarse outline of contiguous Mainland Luzon (road-reachable from NCR).
 * Excludes Mindoro / Visayas / Mindanao / Palawan / Polillo / Catanduanes /
 * Batanes / Babuyan by geometry — unknown islands default to blocked.
 * Clockwise from NW (Ilocos Norte).
 */
export const MAINLAND_LUZON_POLYGON = [
  // NW coast — Pagudpud / Ilocos Norte
  {latitude: 18.55, longitude: 120.55},
  // Northern mainland tip (south of Babuyan)
  {latitude: 18.6, longitude: 121.1},
  {latitude: 18.55, longitude: 122.15},
  // NE coast down through Cagayan / Isabela
  {latitude: 17.8, longitude: 122.3},
  {latitude: 16.8, longitude: 122.4},
  // Aurora — hug coast west of Polillo (~121.9+)
  {latitude: 16.0, longitude: 121.8},
  {latitude: 15.2, longitude: 121.65},
  {latitude: 14.8, longitude: 121.6},
  // Laguna / Quezon mainland (west of Polillo)
  {latitude: 14.2, longitude: 121.55},
  // Lucena area — stay north of Marinduque
  {latitude: 13.9, longitude: 121.6},
  // Bondoc Peninsula
  {latitude: 13.7, longitude: 122.3},
  {latitude: 13.3, longitude: 122.7},
  {latitude: 13.15, longitude: 122.9},
  // Wider Bicol mainland lobe (Naga / Legazpi; west of Catanduanes)
  {latitude: 13.4, longitude: 123.05},
  {latitude: 13.7, longitude: 123.0},
  {latitude: 13.85, longitude: 123.25},
  {latitude: 13.95, longitude: 123.55},
  {latitude: 13.85, longitude: 123.9},
  {latitude: 13.4, longitude: 124.05},
  // Sorsogon tip (Matnog)
  {latitude: 12.55, longitude: 124.15},
  {latitude: 12.45, longitude: 123.85},
  // West along south Bicol (north of Masbate)
  {latitude: 12.7, longitude: 123.15},
  {latitude: 13.1, longitude: 122.85},
  // Across Quezon/Batangas north of Mindoro channel
  {latitude: 13.35, longitude: 122.4},
  {latitude: 13.55, longitude: 121.5},
  {latitude: 13.7, longitude: 120.9},
  // Batangas / Cavite west coast (Fortune Island via exclusion)
  {latitude: 14.05, longitude: 120.55},
  {latitude: 14.35, longitude: 120.48},
  // Bataan / Zambales west coast
  {latitude: 14.7, longitude: 120.35},
  {latitude: 15.5, longitude: 119.9},
  {latitude: 16.5, longitude: 120.2},
  {latitude: 17.5, longitude: 120.4},
  {latitude: 18.2, longitude: 120.5},
  {latitude: 18.55, longitude: 120.55},
];

/**
 * Islands that sit inside MAINLAND_LUZON_POLYGON but still need a ferry.
 */
const LUZON_BAY_ISLAND_EXCLUSIONS = [
  // Corregidor — Manila Bay
  [
    {latitude: 14.4, longitude: 120.54},
    {latitude: 14.4, longitude: 120.62},
    {latitude: 14.35, longitude: 120.62},
    {latitude: 14.35, longitude: 120.54},
  ],
  // Talim Island — Laguna de Bay
  [
    {latitude: 14.4, longitude: 121.2},
    {latitude: 14.4, longitude: 121.28},
    {latitude: 14.32, longitude: 121.28},
    {latitude: 14.32, longitude: 121.2},
  ],
  // Fortune Island — Batangas coast
  [
    {latitude: 14.08, longitude: 120.46},
    {latitude: 14.08, longitude: 120.54},
    {latitude: 14.0, longitude: 120.54},
    {latitude: 14.0, longitude: 120.46},
  ],
  // Marinduque — NE quarter leaks inside Bondoc/Lucena polygon diagonal
  [
    {latitude: 13.6, longitude: 121.77},
    {latitude: 13.6, longitude: 122.1},
    {latitude: 13.27, longitude: 122.1},
    {latitude: 13.27, longitude: 121.77},
  ],
];

/**
 * Drop-off must be on contiguous Mainland Luzon (road-reachable, no ferry).
 */
export function isDropOffAllowed(lat: number, lng: number): boolean {
  const point = {latitude: lat, longitude: lng};
  if (!isPointInPolygon(point, MAINLAND_LUZON_POLYGON)) return false;
  return !LUZON_BAY_ISLAND_EXCLUSIONS.some((poly) =>
    isPointInPolygon(point, poly),
  );
}
