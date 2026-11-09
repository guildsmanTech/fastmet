import {useIsFocused} from "@react-navigation/native";
import {Platform, StatusBar} from "react-native";

/**
 * iOS: dark status bar text while this screen is focused. The root layout
 * sets light text for the navy headers, which hides the clock and battery on
 * white screens. Unmounting on blur hands the bar back to the root's style.
 * Renders nothing on Android, which keeps its current status bar.
 */
export default function DarkStatusBar() {
  const isFocused = useIsFocused();
  if (Platform.OS !== "ios" || !isFocused) return null;
  return <StatusBar barStyle="dark-content" animated />;
}
