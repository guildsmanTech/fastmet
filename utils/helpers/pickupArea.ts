import {PICKUP_AREA_CODE, SERVICE_AREAS_QUERY_KEY} from "@/api/serviceAreas";
import {queryClient} from "@/lib/queryClient";
import {useAppStore} from "@/store/useAppStore";
import {router} from "expo-router";
import {Alert} from "react-native";

/** Refetch the service-area list (socket event, app focus, pickup-area error). */
export function invalidateServiceAreas() {
  void queryClient.invalidateQueries({queryKey: SERVICE_AREAS_QUERY_KEY});
}

/** True for a quote/booking error the server tagged as outside the service area. */
export function isPickupAreaError(err: unknown): boolean {
  const code = (err as {response?: {data?: {code?: unknown}}})?.response?.data
    ?.code;
  return code === PICKUP_AREA_CODE;
}

let alertOpen = false;

/**
 * The selected pickup is no longer serviced (admin switched its city off, or
 * the server rejected it). Clears the pickup and its quote, tells the client,
 * and leaves the booking flow so they can pick another location.
 */
export function handlePickupNoLongerServiced(options: {
  message?: string;
  /** True when the client is on a (root_screens)/booking/* screen. */
  leaveBookingFlow: boolean;
}) {
  invalidateServiceAreas();
  const {pickUp} = useAppStore.getState();
  if (!pickUp) return;

  const message = pickUp.cityName
    ? `We no longer pick up in ${pickUp.cityName}. Please choose another pickup location.`
    : (options.message ??
      "We no longer pick up at this location. Please choose another pickup location.");

  // Leave the flow first so no booking screen renders without a pickup.
  if (options.leaveBookingFlow) router.dismissTo("/(drawer)/book");
  setTimeout(() => {
    const state = useAppStore.getState();
    state.setPickUp(null);
    state.resetQuote();
  }, 0);

  if (alertOpen) return;
  alertOpen = true;
  Alert.alert("Pickup not available", message, [
    {text: "OK", onPress: () => (alertOpen = false)},
  ], {cancelable: true, onDismiss: () => (alertOpen = false)});
}
