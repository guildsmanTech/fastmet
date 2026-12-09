import { formatLaunchDate } from "@/utils/helpers/launch";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";

const LaunchPendingModal = ({
  visible,
  launchAt,
  onClose,
}: {
  visible: boolean;
  /** ISO launch moment from the server. */
  launchAt: string | null;
  onClose: () => void;
}) => {
  return (
    <Modal
      visible={visible}
      statusBarTranslucent
      transparent
      onRequestClose={onClose}
      animationType="fade"
    >
      <View className="items-center justify-center flex-1 bg-black/50">
        <View className="relative items-center w-4/5 gap-5 p-6 bg-white rounded-xl">
          <Pressable
            className="absolute top-4 right-4"
            onPress={onClose}
            hitSlop={20}
          >
            <Ionicons
              name="close"
              size={Platform.OS === "ios" ? 34 : 28}
              color="#FFA840"
            />
          </Pressable>

          <View className="items-center justify-center w-20 h-20 rounded-full bg-lightPrimary/15">
            <Ionicons name="rocket-outline" size={40} color="#FFA840" />
          </View>

          <Text className="text-lg font-bold text-secondary text-center">
            Wait for our official launch
          </Text>

          <Text className="text-sm text-center text-gray-600">
            Your account is ready, but booking isn&apos;t open yet. You can book
            once FastMet officially launches.
          </Text>

          {launchAt && (
            <View className="items-center w-full gap-1 px-4 py-3 rounded-lg bg-gray-100">
              <Text className="text-xs text-gray-500">Launch date</Text>
              <Text className="font-semibold text-center text-secondary">
                {formatLaunchDate(launchAt)}
              </Text>
            </View>
          )}

          <Pressable
            onPress={onClose}
            className="w-full mt-2 rounded-lg bg-lightPrimary"
            style={{ paddingBlock: Platform.OS === "ios" ? 14 : 12 }}
          >
            <Text className="font-semibold text-center text-white">
              Got it
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

export default LaunchPendingModal;
