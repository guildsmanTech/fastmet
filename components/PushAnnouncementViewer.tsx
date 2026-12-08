import OverlayModal from "@/components/modals/OverlayModal";
import {useAppStore} from "@/store/useAppStore";
import {usePushAnnouncementStore} from "@/store/usePushAnnouncementStore";
import {formatDate} from "@/utils/helpers/date";
// Registers the tap listener when the root layout loads.
import "@/utils/helpers/pushAnnouncement";
import {Ionicons} from "@expo/vector-icons";
import {useEffect} from "react";
import {Keyboard, Platform, Pressable, ScrollView, Text, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

/**
 * Full message of a tapped admin push announcement. Rendered in the root
 * layout outside the router Stack (like UpdateGate), so the app boots and
 * routes normally underneath: closing it leaves the user where the app
 * already is, whatever their login or account status.
 */
export default function PushAnnouncementViewer() {
  const insets = useSafeAreaInsets();
  const announcement = usePushAnnouncementStore((state) => state.announcement);
  const close = usePushAnnouncementStore((state) => state.close);
  // A forced update always wins.
  const forcedUpdate = useAppStore(
    (state) => !!state.updateRequired && !state.updateRequired.deferred,
  );

  const visible = !!announcement && !forcedUpdate;

  // iOS overlays are plain views: a focused input underneath would keep the
  // keyboard up over the page.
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
      {announcement && (
        <View className="flex-1 bg-white">
          <View
            className="flex-row items-center justify-between px-4 pb-3 bg-secondary"
            style={{paddingTop: insets.top + 12}}
          >
            <Text className="text-lg text-white font-montserrat-bold">
              Announcement
            </Text>
            <Pressable
              onPress={close}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView className="flex-1" contentContainerStyle={{padding: 24}}>
            <View className="items-center mb-6">
              <View className="items-center justify-center mb-4 rounded-full size-16 bg-lightPrimary/20">
                <Ionicons name="megaphone-outline" size={32} color="#ED8718" />
              </View>
              <Text
                selectable
                className="mb-2 text-xl text-center text-secondary font-montserrat-bold"
              >
                {announcement.title}
              </Text>
              {announcement.receivedAt > 0 && (
                <Text className="text-sm text-neutral-500 font-montserrat">
                  {formatDate(new Date(announcement.receivedAt).toISOString())}
                </Text>
              )}
            </View>

            <Text
              selectable
              className="text-base leading-6 text-neutral-700 font-montserrat"
            >
              {announcement.body}
            </Text>
          </ScrollView>

          <View className="px-6 pt-3" style={{paddingBottom: insets.bottom + 16}}>
            <Pressable
              onPress={close}
              className="items-center py-3 rounded-full bg-lightPrimary active:bg-darkPrimary"
            >
              <Text className="text-white font-montserrat-bold">Close</Text>
            </Pressable>
          </View>
        </View>
      )}
    </OverlayModal>
  );
}
