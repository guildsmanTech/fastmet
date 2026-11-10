import ImageViewer from "@/components/ImageViewer";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import React, {useState} from "react";
import {Pressable, Text, View} from "react-native";

type Photo = "profile" | "plate";

type Props = {
  profilePictureUrl?: string | null;
  plateImage?: string | null;
  /** Driver rating, shown as a badge over the bottom of the photos. 0 shows "New". */
  rating?: number | null;
  /** Diameter of each circle. */
  size?: number;
  /** Handle taps yourself (e.g. a bigger gallery); otherwise opens its own viewer. */
  onPressPhoto?: (photo: Photo) => void;
};

/** Driver photo with the plate photo stacked on it and the rating below. Tap a photo to view full screen. */
export default function DriverPhotoPair({
  profilePictureUrl,
  plateImage,
  rating,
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

  const large = size >= 80;
  const badgeFont = large ? 14 : 11;
  const badgeHeight = badgeFont + (large ? 10 : 6);
  const ratingValue = rating == null ? null : Number(rating);

  const open = (photo: Photo) => {
    if (onPressPhoto) {
      onPressPhoto(photo);
      return;
    }
    setViewerIndex(photo === "plate" && profilePictureUrl ? 1 : 0);
  };

  return (
    <View className="items-center">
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
      </View>

      {/* Overlaps the bottom of the photos; later sibling so it draws on top. */}
      {ratingValue !== null && !Number.isNaN(ratingValue) && (
        <View
          className="flex-row items-center bg-gray-900 rounded-md"
          style={{
            height: badgeHeight,
            marginTop: -badgeHeight * 0.6,
            paddingHorizontal: large ? 8 : 5,
            gap: large ? 4 : 2,
          }}
          accessibilityLabel={
            ratingValue > 0 ? `Rated ${ratingValue.toFixed(2)}` : "New driver"
          }
        >
          <Ionicons name="star" size={badgeFont} color="#FBBF24" />
          <Text
            className="font-semibold text-white"
            style={{fontSize: badgeFont, lineHeight: badgeFont + 2}}
          >
            {ratingValue > 0 ? ratingValue.toFixed(2) : "New"}
          </Text>
        </View>
      )}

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
