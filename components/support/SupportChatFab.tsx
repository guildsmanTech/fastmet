import { useAuth } from "@/hooks/useAuth";
import { useSupportSummary } from "@/queries/supportQueries";
import { useAppStore } from "@/store/useAppStore";
import { openSupportChat } from "@/utils/helpers/openSupportChat";
import {
  shouldShowSupportFab,
  supportBadgeText,
} from "@/utils/support/fabVisibility";
import { Ionicons } from "@expo/vector-icons";
import { useSegments } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ORANGE = "#ED8718"; // darkPrimary: reads better on white than lightPrimary
const NAVY = "#0F2535";

const BUTTON_SIZE = 50;
const EDGE_GAP = 12;
const HIDE_SIZE = 26;
const HIDE_GAP = 6;
const HANDLE_WIDTH = 34;
const HANDLE_HEIGHT = 46;
const GROUP_WIDTH = HIDE_SIZE + HIDE_GAP + BUTTON_SIZE + EDGE_GAP;
// Extra 12 so the shadows leave the screen too.
const GROUP_SLIDE = GROUP_WIDTH + 12;
const HANDLE_SLIDE = HANDLE_WIDTH + 12;
// Default bottom-tabs bar height (react-navigation v7), without the inset.
const TAB_BAR_HEIGHT = 49;
// Off tab screens, sit above the usual full-width bottom button.
const ABOVE_BOTTOM_BUTTON = 96;
const PEEK_MS = 2_500;

/**
 * Floating "FastMet Support" button, bottom right. The small chevron next to
 * it tucks it away (remembered on this phone), leaving an orange handle on
 * the screen edge; tapping the handle brings the button back. The unread
 * badge shows on whichever is out. A new reply makes a tucked button peek
 * out for a moment. Shown only to clients past registration step 1 (server
 * summary) and never on full-screen pages (fabVisibility).
 *
 * Mounted at the root: it reads only the query cache and the store, which
 * the support socket handler keeps up to date.
 */
export default function SupportChatFab() {
  const { isLoggedIn } = useAuth();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const collapsed = useAppStore((s) => s.supportFabCollapsed);
  const setCollapsed = useAppStore((s) => s.setSupportFabCollapsed);
  const { data: summary, refetch } = useSupportSummary(isLoggedIn);

  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const unread = summary?.unread ?? 0;
  const previousUnread = useRef(unread);

  // Badge and hours can change while the app was in the background.
  useEffect(() => {
    if (!isLoggedIn) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => sub.remove();
  }, [isLoggedIn, refetch]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardOpen(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    const grew = unread > previousUnread.current;
    previousUnread.current = unread;
    if (!grew || !collapsed) return;
    setPeeking(true);
    const timer = setTimeout(() => setPeeking(false), PEEK_MS);
    return () => clearTimeout(timer);
  }, [unread, collapsed]);

  const tucked = collapsed && !peeking;
  // 0 = button out, 1 = tucked (only the edge handle shows).
  const progress = useSharedValue(tucked ? 1 : 0);
  useEffect(() => {
    progress.set(
      withTiming(tucked ? 1 : 0, {
        duration: 260,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [tucked, progress]);
  const groupStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.get() * GROUP_SLIDE }],
  }));
  // The handle slides in once the button is mostly gone, and out first.
  const handleStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          progress.get(),
          [0.5, 1],
          [HANDLE_SLIDE, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const visible =
    isLoggedIn &&
    summary?.eligible === true &&
    shouldShowSupportFab(segments) &&
    !keyboardOpen;
  if (!visible) return null;

  const tuck = () => {
    setCollapsed(true);
    setPeeking(false);
  };
  const untuck = () => setCollapsed(false);

  const onTabs = segments.includes("(tabs)");
  const bottom =
    insets.bottom + (onTabs ? TAB_BAR_HEIGHT + 16 : ABOVE_BOTTOM_BUTTON);
  const badge = supportBadgeText(unread);

  return (
    <View pointerEvents="box-none" style={[styles.container, { bottom }]}>
      <Animated.View
        pointerEvents={tucked ? "none" : "box-none"}
        accessibilityElementsHidden={tucked}
        importantForAccessibility={tucked ? "no-hide-descendants" : "auto"}
        style={[styles.group, groupStyle]}
      >
        <TouchableOpacity
          onPress={tuck}
          activeOpacity={0.7}
          hitSlop={10}
          style={styles.hideChip}
          accessibilityRole="button"
          accessibilityLabel="Hide the support chat button"
        >
          <Ionicons name="chevron-forward" size={15} color={NAVY} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => openSupportChat()}
          activeOpacity={0.85}
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel={
            badge
              ? `Chat with FastMet Support, ${badge} unread`
              : "Chat with FastMet Support"
          }
        >
          <Ionicons name="chatbubbles" size={23} color="#FFFFFF" />
          {badge ? (
            <View style={[styles.badge, styles.buttonBadge]}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </Animated.View>

      <Animated.View
        pointerEvents={tucked ? "box-none" : "none"}
        accessibilityElementsHidden={!tucked}
        importantForAccessibility={tucked ? "auto" : "no-hide-descendants"}
        style={[styles.handleWrap, handleStyle]}
      >
        <TouchableOpacity
          onPress={untuck}
          activeOpacity={0.85}
          hitSlop={{ top: 10, bottom: 10, left: 14 }}
          style={styles.handle}
          accessibilityRole="button"
          accessibilityLabel={
            badge
              ? `Show the support chat button, ${badge} unread`
              : "Show the support chat button"
          }
        >
          <Ionicons name="chevron-back" size={11} color="#FFFFFF" />
          <Ionicons name="chatbubbles" size={17} color="#FFFFFF" />
          {badge ? (
            <View style={[styles.badge, styles.handleBadge]}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const shadow = {
  shadowColor: NAVY,
  shadowOpacity: 0.3,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 4 },
  elevation: 8,
};

// Keep Pressable/Touchable styles static. NativeWind drops a
// `style={({ pressed }) => ...}` function.
const styles = StyleSheet.create({
  container: {
    position: "absolute",
    right: 0,
    width: GROUP_WIDTH,
    height: Math.max(BUTTON_SIZE, HANDLE_HEIGHT),
  },
  group: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: EDGE_GAP,
    flexDirection: "row",
    alignItems: "center",
  },
  hideChip: {
    width: HIDE_SIZE,
    height: HIDE_SIZE,
    borderRadius: HIDE_SIZE / 2,
    marginRight: HIDE_GAP,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: ORANGE,
    // White ring separates it from white pages and the orange/navy cards.
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  handleWrap: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  handle: {
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
    borderTopLeftRadius: HANDLE_HEIGHT / 2,
    borderBottomLeftRadius: HANDLE_HEIGHT / 2,
    backgroundColor: ORANGE,
    borderWidth: 2,
    borderRightWidth: 0,
    borderColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
    ...shadow,
    shadowOffset: { width: -2, height: 3 },
  },
  badge: {
    position: "absolute",
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 8.5,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  buttonBadge: { top: -4, right: -4 },
  handleBadge: { top: -6, left: -6 },
});
