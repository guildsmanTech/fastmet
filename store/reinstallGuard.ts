import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {Platform} from "react-native";

const INSTALL_MARKER_KEY = "fastmet_install_marker";

/**
 * SecureStore keys cleared on a fresh iOS install; keep in sync with the
 * keys the app writes. `deviceId` is left out on purpose: it is meant to
 * outlive a reinstall (see utils/helpers/deviceId.ts).
 */
const KEYS_TO_CLEAR = [
  // useAppStore's persist name, split into .auth/.data by secureStorage.ts
  "fastmet-client-storage",
  "fastmet-client-storage.auth",
  "fastmet-client-storage.data",
  "resend_available_at", // RESEND_KEY, app/(auth)/otp.tsx
  "recent_places", // RECENT_PLACE_KEY, components/modals/mapSearchModal.tsx
  "push_registration", // PUSH_REGISTRATION_KEY, utils/helpers/pushRegistration.ts
  "notification_permission_asked", // NOTIFICATION_PERMISSION_KEY, hooks/pushToken.ts
];

let pending: Promise<void> | null = null;

/**
 * iOS keeps Keychain items (SecureStore) after the app is deleted, so a
 * reinstall would come back logged in as the last user, with their recent
 * places. AsyncStorage is wiped on delete, so a missing marker there means a
 * fresh install: clear those items the way Android's uninstall does.
 * Once per launch; resolves right away on Android.
 */
export function clearKeychainOnFreshInstall(): Promise<void> {
  if (Platform.OS !== "ios") return Promise.resolve();
  if (!pending) {
    pending = (async () => {
      try {
        if (await AsyncStorage.getItem(INSTALL_MARKER_KEY)) return;
        // Marker first: if it can't be saved, skip the clear rather than
        // log the user out on every launch.
        await AsyncStorage.setItem(INSTALL_MARKER_KEY, "1");
      } catch {
        return;
      }
      await Promise.all(
        KEYS_TO_CLEAR.map((key) =>
          SecureStore.deleteItemAsync(key).catch(() => {}),
        ),
      );
    })();
  }
  return pending;
}
