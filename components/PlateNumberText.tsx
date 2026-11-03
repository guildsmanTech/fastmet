import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Text, View} from "react-native";

type Props = {
  plateNumber?: string | null;
  size?: "sm" | "md";
};

/** Driver's plate number with a car icon. Renders nothing when missing. */
export default function PlateNumberText({plateNumber, size = "sm"}: Props) {
  if (!plateNumber) return null;

  const isMd = size === "md";

  return (
    <View
      className="flex-row gap-1 items-center"
      accessibilityLabel={`Plate number ${plateNumber}`}
    >
      <Ionicons name="car-outline" size={isMd ? 16 : 14} color="#6B7280" />
      <Text
        className={`font-semibold tracking-wider text-gray-600 ${
          isMd ? "text-sm" : "text-xs"
        }`}
        numberOfLines={1}
      >
        {plateNumber}
      </Text>
    </View>
  );
}
