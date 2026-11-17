import {Platform} from "react-native";
import type {LatLng} from "react-native-maps";

/**
 * iOS only. With the New Architecture, react-native-maps 1.20 runs the iOS
 * Google map (AIRGoogleMap) through Fabric's legacy interop layer. A Marker /
 * Polyline mounted in the middle of the children of a map that is already on
 * screen is queued until the map's own props next change. If it is removed
 * before then, the queue later hands AIRGoogleMap a nil child and the app
 * aborts (`-[AIRGoogleMap insertReactSubview:atIndex:]`, "object cannot be nil").
 *
 * So on iOS, map children stay mounted for the map's whole life and are hidden
 * instead (HIDDEN_LINE, markerVisibility). Android keeps its normal
 * conditional rendering and props.
 */
export const KEEP_MAP_CHILDREN_MOUNTED = Platform.OS === "ios";

/** Where hidden markers wait: far from every service area, so never tapped. */
export const HIDDEN_MARKER_COORD: LatLng = {latitude: 0, longitude: 0};

/**
 * Coordinates for a hidden, still-mounted polyline: a ~1 m line at 0,0.
 * Not `[]`: on iOS an empty array is ignored and the old line stays drawn.
 */
export const HIDDEN_LINE: LatLng[] = [
  HIDDEN_MARKER_COORD,
  {latitude: 0, longitude: 0.00001},
];

/** iOS: opacity for a kept-mounted marker. Android: no prop, as before. */
export function markerVisibility(visible: boolean): {opacity?: number} {
  return KEEP_MAP_CHILDREN_MOUNTED ? {opacity: visible ? 1 : 0} : {};
}
