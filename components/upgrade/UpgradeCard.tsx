import {formatUpgradeCountdown} from "@/utils/helpers/cargoUpgrade";
import {keepCancelled, startUpgradeFlow} from "@/utils/helpers/upgradeFlow";
import {Ionicons} from "@expo/vector-icons";
import {useEffect, useState} from "react";
import {ActivityIndicator, Alert, Pressable, Text, View} from "react-native";

/** Ticks every second until `until`, then stops. */
export function useUpgradeCountdown(until: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  const end = until ? new Date(until).getTime() : 0;
  const open = end > now;

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);

  return {open, msLeft: Math.max(0, end - now)};
}

/**
 * The client's choice after a cargo misdeclaration cancel: book the same trip
 * with a bigger vehicle, or keep it cancelled. Hidden once the window ends.
 */
export default function UpgradeCard({
  bookingId,
  until,
  onDone,
}: {
  bookingId: string;
  until: string | null;
  /** After a choice was made (e.g. close the screen showing this). */
  onDone?: () => void;
}) {
  const {open, msLeft} = useUpgradeCountdown(until);
  const [busy, setBusy] = useState<"upgrade" | "keep" | null>(null);

  if (!open) return null;

  const upgrade = async () => {
    if (busy) return;
    setBusy("upgrade");
    try {
      if (await startUpgradeFlow(bookingId)) onDone?.();
    } finally {
      setBusy(null);
    }
  };

  const keep = () => {
    if (busy) return;
    Alert.alert(
      "Keep it cancelled?",
      "You won't be able to upgrade this booking after this. Support will review the driver's report.",
      [
        {text: "Back", style: "cancel"},
        {
          text: "Keep cancelled",
          style: "destructive",
          onPress: async () => {
            setBusy("keep");
            try {
              if (await keepCancelled(bookingId)) onDone?.();
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View className="gap-3 p-4 bg-orange-50 rounded-xl border border-orange-200">
      <View className="flex-row gap-2 items-start">
        <Ionicons name="swap-vertical-outline" size={20} color="#ED8718" />
        <View className="flex-1 gap-1">
          <Text className="text-sm font-bold text-gray-900">
            Book again with a bigger vehicle?
          </Text>
          <Text className="text-xs leading-5 text-gray-600">
            Same pickup, drop-off and details. Vehicles too small for your item
            can&apos;t be picked. Your voucher, if you used one, is back in your
            wallet.
          </Text>
        </View>
      </View>

      <View className="flex-row gap-1 items-center self-start px-2.5 py-1 bg-white rounded-full border border-orange-200">
        <Ionicons name="time-outline" size={14} color="#B45309" />
        <Text className="text-xs font-semibold text-amber-800">
          {formatUpgradeCountdown(msLeft)} left to decide
        </Text>
      </View>

      <View className="flex-row gap-2">
        <Pressable
          onPress={keep}
          disabled={!!busy}
          className="flex-1 items-center justify-center py-3 bg-white rounded-lg border border-gray-300 active:bg-gray-50"
        >
          {busy === "keep" ? (
            <ActivityIndicator size="small" color="#6B7280" />
          ) : (
            <Text className="text-sm font-semibold text-gray-700">
              Keep cancelled
            </Text>
          )}
        </Pressable>
        <Pressable
          onPress={upgrade}
          disabled={!!busy}
          className="flex-1 items-center justify-center py-3 rounded-lg bg-lightPrimary active:bg-darkPrimary"
        >
          {busy === "upgrade" ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text className="text-sm font-bold text-white">Upgrade vehicle</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
