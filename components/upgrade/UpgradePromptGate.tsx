import OverlayModal from "@/components/modals/OverlayModal";
import UpgradeCard, {useUpgradeCountdown} from "@/components/upgrade/UpgradeCard";
import {useAppStore} from "@/store/useAppStore";
import {useUpgradePromptStore} from "@/store/useUpgradePromptStore";
import {Ionicons} from "@expo/vector-icons";
import {useEffect} from "react";
import {Keyboard, Platform, Pressable, Text, View} from "react-native";

/**
 * Asks right away, when the driver cancels for a cargo misdeclaration,
 * whether to book again with a bigger vehicle. Rendered in the root layout
 * outside the Stack (like PushAnnouncementViewer) so it shows over any
 * screen; an OverlayModal so it also works while an iOS modal is open.
 */
export default function UpgradePromptGate() {
  const prompt = useUpgradePromptStore((state) => state.prompt);
  const close = useUpgradePromptStore((state) => state.close);
  const isLoggedIn = useAppStore((state) => !!state.token);
  // A forced update always wins.
  const forcedUpdate = useAppStore(
    (state) => !!state.updateRequired && !state.updateRequired.deferred,
  );
  const {open} = useUpgradeCountdown(prompt?.until);

  const visible = !!prompt && open && isLoggedIn && !forcedUpdate;

  // The window ended while it was up: nothing left to choose.
  useEffect(() => {
    if (prompt && !open) close();
  }, [prompt, open, close]);

  useEffect(() => {
    if (Platform.OS === "ios" && visible) Keyboard.dismiss();
  }, [visible]);

  return (
    <OverlayModal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      {prompt && (
        <View className="flex-1 justify-center items-center px-5 bg-black/50">
          <View className="gap-4 p-5 w-full bg-white rounded-2xl">
            <View className="flex-row gap-3 items-start">
              <View className="justify-center items-center w-10 h-10 bg-red-50 rounded-full">
                <Ionicons name="cube-outline" size={22} color="#DC2626" />
              </View>
              <View className="flex-1">
                <Text className="text-base font-bold text-gray-900">
                  Your driver cancelled
                </Text>
                <Text className="mt-1 text-sm leading-5 text-gray-600">
                  They reported that the item isn&apos;t what was declared in the
                  booking. You can reply to their report in My Reports.
                </Text>
              </View>
              <Pressable
                onPress={close}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Decide later"
              >
                <Ionicons name="close" size={24} color="#6B7280" />
              </Pressable>
            </View>

            <UpgradeCard
              bookingId={prompt.bookingId}
              until={prompt.until}
              onDone={close}
            />

            <Pressable onPress={close} className="items-center py-1" hitSlop={8}>
              <Text className="text-sm font-semibold text-gray-500">
                Decide later (Request, Cancelled tab)
              </Text>
            </Pressable>
          </View>
        </View>
      )}
    </OverlayModal>
  );
}
