import {openGallery, takePhoto} from "@/utils/helpers/imagePicker";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import {Alert, Pressable, Text, useWindowDimensions, View} from "react-native";

/** Reports and replies both need 1 to 5 photos (backend REPORT_PHOTOS). */
export const MIN_REPORT_PHOTOS = 1;
export const MAX_REPORT_PHOTOS = 5;

const GAP = 10;
const COLS = 3;

type Props = {
  photos: string[];
  onChange: (photos: string[]) => void;
  /** Horizontal space around the grid (screen padding, card padding). */
  inset: number;
};

/** The photo slots on File a Report and on the reply form. */
export default function ReportPhotoSlots({photos, onChange, inset}: Props) {
  const {width} = useWindowDimensions();
  const slotSize = (width - inset - GAP * (COLS - 1)) / COLS;
  const slots = Array.from({length: MAX_REPORT_PHOTOS}, (_, i) => photos[i]);

  const add = (uri: string) =>
    onChange([...photos, uri].slice(0, MAX_REPORT_PHOTOS));

  const pick = () => {
    Alert.alert("Add Photo", "Choose an option", [
      {text: "Cancel", style: "cancel"},
      {
        text: "Take Photo",
        onPress: async () => {
          const uri = await takePhoto();
          if (uri) add(uri);
        },
      },
      {
        text: "Choose from Gallery",
        onPress: async () => {
          const result = await openGallery();
          if (result && !result.canceled && result.assets?.length) {
            add(result.assets[0].uri);
          }
        },
      },
    ]);
  };

  return (
    <View>
      <View className="flex-row justify-between items-center mb-2">
        <Text className="text-sm font-semibold text-gray-800">
          Photos <Text className="text-red-500">*</Text>
        </Text>
        <Text className="text-xs text-gray-400">
          {photos.length}/{MAX_REPORT_PHOTOS}
        </Text>
      </View>

      <View className="flex-row flex-wrap" style={{gap: GAP}}>
        {slots.map((uri, index) => (
          <Pressable
            key={index}
            onPress={uri ? undefined : pick}
            className={`relative overflow-hidden justify-center items-center rounded-xl border ${
              uri
                ? "border-gray-200"
                : "bg-white border-gray-300 border-dashed active:bg-gray-50"
            }`}
            style={{width: slotSize, height: slotSize}}
          >
            {uri ? (
              <>
                <Image
                  source={{uri}}
                  style={{width: "100%", height: "100%"}}
                  contentFit="cover"
                />
                <Pressable
                  onPress={() => onChange(photos.filter((_, i) => i !== index))}
                  hitSlop={8}
                  className="absolute top-1.5 right-1.5 justify-center items-center w-6 h-6 bg-red-500 rounded-full"
                >
                  <Ionicons name="close" size={14} color="white" />
                </Pressable>
              </>
            ) : (
              <View className="gap-1 items-center">
                <View className="justify-center items-center w-9 h-9 bg-orange-50 rounded-full">
                  <Ionicons name="camera-outline" size={18} color="#FFA840" />
                </View>
                <Text className="text-[10px] text-gray-400">Add</Text>
              </View>
            )}
          </Pressable>
        ))}
      </View>

      <Text className="mt-2 text-xs text-gray-400">
        Add at least {MIN_REPORT_PHOTOS} photo, up to {MAX_REPORT_PHOTOS}. Camera
        or gallery.
      </Text>
    </View>
  );
}
