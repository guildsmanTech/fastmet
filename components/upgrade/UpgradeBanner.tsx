import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {useAppStore} from "@/store/useAppStore";
import {formatUpgradeCountdown} from "@/utils/helpers/cargoUpgrade";
import {Ionicons} from "@expo/vector-icons";
import {useEffect} from "react";
import {Alert, Pressable, Text, View} from "react-native";
import Toast from "react-native-toast-message";
import {useUpgradeCountdown} from "./UpgradeCard";

/**
 * On the book screen while upgrading a cancelled booking: which booking, how
 * long is left, and a way out. When time runs out the upgrade ends and the
 * details stay, so the client can still book normally.
 */
export default function UpgradeBanner() {
  const upgrade = useAppStore((state) => state.upgrade);
  const cancelUpgrade = useAppStore((state) => state.cancelUpgrade);
  const {open, msLeft} = useUpgradeCountdown(upgrade?.until);

  useEffect(() => {
    if (!upgrade || open) return;
    cancelUpgrade();
    Toast.show({
      type: "info",
      text1: "The time to upgrade ended",
      text2: "Your details are still here. You can make a new booking with any vehicle.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 6000,
    });
  }, [upgrade, open, cancelUpgrade]);

  if (!upgrade || !open) return null;

  const confirmCancel = () =>
    Alert.alert(
      "Stop upgrading?",
      "Your details stay, and you can book with any vehicle. You can still upgrade from the Cancelled tab until the time runs out.",
      [
        {text: "Back", style: "cancel"},
        {text: "Stop upgrading", style: "destructive", onPress: cancelUpgrade},
      ],
    );

  return (
    <View className="flex-row gap-2 items-center p-3 bg-orange-50 rounded-lg border border-orange-200">
      <Ionicons name="swap-vertical-outline" size={18} color="#ED8718" />
      <View className="flex-1">
        <Text className="text-xs font-bold text-gray-900">
          Upgrading booking {upgrade.fromRef}
        </Text>
        <Text className="text-xs text-gray-600">
          Pick a bigger vehicle · {formatUpgradeCountdown(msLeft)} left
        </Text>
      </View>
      <Pressable onPress={confirmCancel} hitSlop={8}>
        <Text className="text-xs font-semibold text-gray-500 underline">
          Cancel upgrade
        </Text>
      </Pressable>
    </View>
  );
}
