import {Platform} from "react-native";
import {initialWindowMetrics} from "react-native-safe-area-context";

/**
 * iOS default for toasts that don't pass a topOffset: just below the status
 * bar. The library default (40) sits under the Dynamic Island, whose safe
 * area is 59pt or more. The app is portrait-only, so the launch inset holds.
 */
export const iosToastTopOffset = Math.max(
  50,
  initialWindowMetrics?.insets.top ?? 0,
);

/** topOffset for Toast.show: 50 on Android, clear of the Dynamic Island on iOS. */
export const TOAST_TOP_OFFSET =
  Platform.OS === "ios" ? iosToastTopOffset : 50;
