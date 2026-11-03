import ImageViewer from "@/components/ImageViewer";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import React, {useState} from "react";
import {Pressable, View} from "react-native";

type Photo = "profile" | "plate";

type Props = {
  profilePictureUrl?: string | null;
  plateImage?: string | null;
  /** Diameter of each circle. */
  size?: number;
  /** Handle taps yourself (e.g. a bigger gallery); otherwise opens its own viewer. */
  onPressPhoto?: (photo: Photo) => void;
};

/** Driver photo with the plate photo stacked on it. Tap either to view full screen. */
export default function DriverPhotoPair({
  profilePictureUrl,
  plateImage,
  size = 44,
  onPressPhoto,
}: Props) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const sources = [profilePictureUrl, plateImage]
    .filter((uri): uri is string => !!uri)
    .map((uri) => ({uri}));

  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: size >= 80 ? 3 : 2,
    borderColor: "white",
  };

  const open = (photo: Photo) => {
    if (onPressPhoto) {
      onPressPhoto(photo);
      return;
    }
    setViewerIndex(photo === "plate" && profilePictureUrl ? 1 : 0);
  };

  return (
    <View className="flex-row items-center">
      {profilePictureUrl ? (
        <Pressable
          className="overflow-hidden bg-white active:opacity-80"
          style={circle}
          onPress={() => open("profile")}
          accessibilityRole="imagebutton"
          accessibilityLabel="View driver photo"
        >
          <Image
            source={{uri: profilePictureUrl}}
            style={{width: "100%", height: "100%"}}
            contentFit="cover"
          />
        </Pressable>
      ) : (
        <Ionicons name="person-circle" size={size} color="#F7931E" />
      )}

      {plateImage ? (
        <Pressable
          className="overflow-hidden bg-white active:opacity-80"
          style={[circle, {marginLeft: -size * 0.3}]}
          onPress={() => open("plate")}
          accessibilityRole="imagebutton"
          accessibilityLabel="View plate photo"
        >
          <Image
            source={{uri: plateImage}}
            style={{width: "100%", height: "100%"}}
            contentFit="cover"
          />
        </Pressable>
      ) : null}

      {/* Mount only while open so imageIndex is initial-only (no swipe flicker). */}
      {viewerIndex !== null && sources.length > 0 && (
        <ImageViewer
          images={sources}
          imageIndex={viewerIndex}
          visible
          onRequestClose={() => setViewerIndex(null)}
          showCounter={sources.length > 1}
        />
      )}
    </View>
  );
}
