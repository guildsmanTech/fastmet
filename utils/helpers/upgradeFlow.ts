import {
  declineUpgrade,
  getUpgradeOffer,
  UPGRADE_UNAVAILABLE_CODE,
} from "@/api/cargoUpgrade";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {clearCachedQuotes} from "@/hooks/useBookingQuote";
import {queryClient} from "@/lib/queryClient";
import {useAppStore} from "@/store/useAppStore";
import {isAxiosError} from "axios";
import {router} from "expo-router";
import {Alert} from "react-native";
import Toast from "react-native-toast-message";

/** Query key of a booking's upgrade offer (report detail). */
export const upgradeOfferKey = (bookingId: string) => ["upgradeOffer", bookingId];

/** Lists and screens that show the upgrade state of a booking. */
export const refreshUpgradeState = (bookingId: string) => {
  void queryClient.invalidateQueries({queryKey: ["userBookings"]});
  void queryClient.invalidateQueries({queryKey: ["userBooking", bookingId]});
  void queryClient.invalidateQueries({queryKey: upgradeOfferKey(bookingId)});
  void queryClient.invalidateQueries({queryKey: ["report"]});
};

const serverMessage = (error: unknown): string | null =>
  isAxiosError(error) && typeof error.response?.data?.message === "string"
    ? error.response.data.message
    : null;

/**
 * Loads the offer, fills the booking with the cancelled booking's details and
 * opens the vehicle picker. False when the server said no (window closed,
 * report already decided, no bigger vehicle) or the request failed.
 */
export async function startUpgradeFlow(bookingId: string): Promise<boolean> {
  try {
    const offer = await getUpgradeOffer(bookingId);
    clearCachedQuotes();
    useAppStore.getState().startUpgrade(offer);
    if (router.canDismiss()) router.dismissAll();
    router.navigate("/(drawer)/book");
    return true;
  } catch (error) {
    if (
      isAxiosError(error) &&
      error.response?.data?.code === UPGRADE_UNAVAILABLE_CODE
    ) {
      refreshUpgradeState(bookingId);
      Alert.alert(
        "Can't upgrade this booking",
        serverMessage(error) ?? "You can still make a new booking.",
      );
      return false;
    }
    Toast.show({
      type: "error",
      text1: "Couldn't start the upgrade",
      text2: serverMessage(error) ?? "Check your connection and try again.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 5000,
    });
    return false;
  }
}

/** "Keep cancelled": closes the window so support can review the report. */
export async function keepCancelled(bookingId: string): Promise<boolean> {
  try {
    await declineUpgrade(bookingId);
    const {upgrade, cancelUpgrade} = useAppStore.getState();
    if (upgrade?.fromBookingId === bookingId) cancelUpgrade();
    refreshUpgradeState(bookingId);
    Toast.show({
      type: "info",
      text1: "Booking stays cancelled",
      text2: "Support will review the driver's report. You can reply to it in My Reports.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 5000,
    });
    return true;
  } catch (error) {
    if (
      isAxiosError(error) &&
      error.response?.data?.code === UPGRADE_UNAVAILABLE_CODE
    ) {
      refreshUpgradeState(bookingId);
      return true;
    }
    Toast.show({
      type: "error",
      text1: "Couldn't save your choice",
      text2: serverMessage(error) ?? "Check your connection and try again.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 5000,
    });
    return false;
  }
}
