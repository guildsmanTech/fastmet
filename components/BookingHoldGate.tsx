import {useAuth} from "@/hooks/useAuth";
import {accountHoldKey, applyAccountHold} from "@/lib/accountHold";
import api from "@/lib/axios";
import {useAppStore} from "@/store/useAppStore";
import {Ionicons} from "@expo/vector-icons";
import {useQuery} from "@tanstack/react-query";
import {useEffect} from "react";
import {Alert, AppState, Linking, Pressable, Text, View} from "react-native";
import OverlayModal from "./modals/OverlayModal";
import {supportMailto} from "@/utils/helpers/supportEmail";

export function useBookingHoldVisible() {
  const {isLoggedIn} = useAuth();
  const accountOnHold = useAppStore((state) => state.accountOnHold);
  return isLoggedIn && accountOnHold;
}

export default function BookingHoldGate({visible}: {visible: boolean}) {
  const {id, isLoggedIn} = useAuth();
  const accountOnHold = useAppStore((state) => state.accountOnHold);
  const {refetch, isFetching, isError} = useQuery({
    queryKey: accountHoldKey(id),
    enabled: isLoggedIn,
    refetchOnMount: "always",
    refetchInterval: accountOnHold ? 15_000 : false,
    retry: false,
    queryFn: async ({signal}) => {
      const {data} = await api.get<{accountOnHold: boolean}>("/auth/account-hold", {signal});
      if (typeof data.accountOnHold !== "boolean") throw new Error("Invalid account hold status");
      if (!signal.aborted && id === useAppStore.getState().id) {
        applyAccountHold(data.accountOnHold);
      }
      return data.accountOnHold;
    },
  });

  useEffect(() => {
    if (!isLoggedIn) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => subscription.remove();
  }, [isLoggedIn, refetch]);

  return (
    <OverlayModal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <View className="flex-1 items-center justify-center bg-black/70 px-6">
        <View accessibilityViewIsModal className="w-full max-w-sm items-center rounded-3xl bg-white p-6">
          <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-amber-100">
            <Ionicons name="pause-circle-outline" size={34} color="#D97706" />
          </View>
          <Text accessibilityRole="header" className="mb-2 text-center text-xl font-bold text-secondary">
            Account on hold
          </Text>
          <Text className="mb-5 text-center text-sm leading-6 text-gray-600">
            FastMet is reviewing a report involving your account. Pending requests are cancelled. Active deliveries can continue.
          </Text>
          <View className="mt-2 flex-row flex-wrap justify-center">
            <Pressable
              accessibilityRole="button"
              onPress={() => void refetch()}
              disabled={isFetching}
              className="items-center px-4 py-3"
            >
              <Text className="text-sm font-semibold text-secondary">
                {isFetching ? "Checking…" : "Check again"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openURL(supportMailto("Account on hold")).catch(() =>
                Alert.alert("Unable to open email", "Try again from your email app."),
              )}
              className="items-center px-4 py-3"
            >
              <Text className="text-sm font-semibold text-secondary">Email support</Text>
            </Pressable>
          </View>
          {isError && (
            <Text accessibilityLiveRegion="polite" className="text-center text-xs text-gray-600">
              Couldn’t check your status. Try again when you’re connected.
            </Text>
          )}
        </View>
      </View>
    </OverlayModal>
  );
}
