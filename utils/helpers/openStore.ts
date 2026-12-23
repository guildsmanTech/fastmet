import * as Application from "expo-application";
import {Alert, Linking, Platform} from "react-native";

export async function openStore(storeUrl: string) {
  if (Platform.OS === "android" && Application.applicationId) {
    try {
      await Linking.openURL(`market://details?id=${Application.applicationId}`);
      return;
    } catch {
      // Fall back to the web listing.
    }
  }
  try {
    await Linking.openURL(storeUrl);
  } catch {
    Alert.alert("Couldn’t open the store", "Search for FastMet in your app store to update.");
  }
}
