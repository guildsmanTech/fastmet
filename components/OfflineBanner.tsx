import { useIsOffline } from "@/lib/connectivity";
import { Ionicons } from "@expo/vector-icons";
import { useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Switching networks (Wi-Fi to mobile data) drops the connection for a
// moment; only show the banner when it stays down.
const SHOW_DELAY_MS = 2_000;

// Default bottom-tabs bar height (react-navigation v7), without the inset.
const TAB_BAR_HEIGHT = 49;
const GAP = 8;

/**
 * Small "You're offline" pill at the bottom of every screen, above the
 * device nav bar and, on tab screens, above the tab bar. It never takes
 * touches, so nothing under it stops working. RN Modals draw above it.
 */
export default function OfflineBanner() {
  const offline = useIsOffline();
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const onTabs = segments.includes("(tabs)");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!offline) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [offline]);

  if (!visible) return null;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        { bottom: insets.bottom + (onTabs ? TAB_BAR_HEIGHT : 0) + GAP },
      ]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View
        className="flex-row items-center gap-2 px-4 py-2 rounded-full bg-secondary"
        style={styles.pill}
      >
        <Ionicons name="cloud-offline-outline" size={16} color="#FFA840" />
        {/* iOS doesn't fake bold on a single-weight custom font. */}
        <Text
          className={`text-xs text-white ${
            Platform.OS === "ios"
              ? "font-montserrat-bold"
              : "font-bold font-montserrat"
          }`}
        >
          You&apos;re offline
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  pill: {
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
