import * as Application from "expo-application";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const DEVICE_ID_KEY = "deviceId";

export async function getDeviceId(): Promise<string> {
  if (Platform.OS === "android") {
    const androidId = Application.getAndroidId();
    if (androidId) return `android_${androidId}`;
  }

  if (Platform.OS === "ios") {
    // The vendor ID changes when the app is deleted and reinstalled (unless
    // another app from this developer stays installed). The Keychain survives
    // that, so the first ID is kept, the way the Android ID survives a reinstall.
    const saved = await SecureStore.getItemAsync(DEVICE_ID_KEY).catch(
      () => null,
    );
    if (saved) return saved;

    const iosId = await Application.getIosIdForVendorAsync();
    if (iosId) {
      const id = `ios_${iosId}`;
      await SecureStore.setItemAsync(DEVICE_ID_KEY, id).catch(() => {});
      return id;
    }
  }

  let id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!id) {
    id = `fallback_${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
  }
  return id;
}
