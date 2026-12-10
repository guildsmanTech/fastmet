import {saveRemoteImageToGallery} from "@/utils/helpers/saveImageToGallery";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import {useState} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

type SaveState = "idle" | "saving" | "saved";

/**
 * Full-screen image. For a payment QR, `hint` explains how to get it into a
 * bank app and `allowSave` adds "Save to gallery".
 */
export default function ImageViewerModal({
  uri,
  title,
  hint,
  allowSave = false,
  onClose,
}: {
  uri: string | null;
  title?: string;
  hint?: string;
  allowSave?: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const close = () => {
    setSaveState("idle");
    onClose();
  };

  const save = async () => {
    if (!uri || saveState === "saving") return;
    setSaveState("saving");
    try {
      const result = await saveRemoteImageToGallery(uri);
      if (result === "denied") {
        setSaveState("idle");
        Alert.alert(
          "Photos access needed",
          "Allow FastMet to add photos in your settings, or take a screenshot instead.",
          [
            {text: "Cancel", style: "cancel"},
            {text: "Open Settings", onPress: () => Linking.openSettings()},
          ],
        );
        return;
      }
      setSaveState("saved");
    } catch (error) {
      console.error("[fees] QR save failed", error);
      setSaveState("idle");
      Alert.alert(
        "Couldn't save the QR",
        "Check your connection and try again, or take a screenshot instead.",
      );
    }
  };

  return (
    <Modal
      visible={uri !== null}
      onRequestClose={close}
      animationType="fade"
      presentationStyle="fullScreen"
      // Edge to edge on Android too, so the root insets below fit.
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* The root provider's insets: a Modal is outside its view tree on iOS. */}
      <View
        className="flex-1 bg-black"
        style={{paddingTop: insets.top, paddingBottom: insets.bottom}}
      >
        <View className="flex-row items-center justify-between px-5 py-3">
          <Text className="flex-1 mr-4 text-base font-bold text-white">
            {title ?? ""}
          </Text>
          <Pressable onPress={close} hitSlop={20}>
            <Ionicons
              name="close"
              size={Platform.OS === "ios" ? 32 : 28}
              color="#fff"
            />
          </Pressable>
        </View>

        <View className="flex-1 px-4">
          {!!uri && (
            <Image
              source={{uri}}
              style={{flex: 1, backgroundColor: "#fff"}}
              contentFit="contain"
            />
          )}
        </View>

        {(!!hint || allowSave) && (
          <View className="gap-3 px-5 pt-4 pb-4">
            {!!hint && (
              <View className="flex-row items-start gap-2">
                <Ionicons name="phone-portrait-outline" size={16} color="#D1D5DB" />
                <Text className="flex-1 text-xs leading-5 text-gray-300">
                  {hint}
                </Text>
              </View>
            )}
            {allowSave && (
              <Pressable
                onPress={save}
                disabled={saveState !== "idle"}
                className={`flex-row items-center justify-center gap-2 py-3.5 rounded-2xl ${
                  saveState === "saved" ? "bg-green-600" : "bg-[#FFA840]"
                }`}
              >
                {saveState === "saving" ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons
                    name={saveState === "saved" ? "checkmark" : "download-outline"}
                    size={18}
                    color="#fff"
                  />
                )}
                <Text className="text-base font-bold text-white">
                  {saveState === "saved"
                    ? "Saved to your photos"
                    : saveState === "saving"
                      ? "Saving..."
                      : "Save to gallery"}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}
