import { apiUrl } from "@/lib/axios";
import { useAppStore } from "@/store/useAppStore";
import { versionHeaders } from "@/utils/appVersion";
import { UPLOAD_TIMEOUT_MS } from "@/utils/helpers/network";
import axios from "axios";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";

export const openGallery = async () => {
  // Android Photo Picker — no READ_MEDIA_* / storage permission needed
  // The picker copies the photo into the cache; this rejects when that copy
  // fails (low storage, unreadable or cloud-only file).
  try {
    return await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 1,
      // iOS only: hand over JPEG rather than the original HEIC, which the
      // server's image processing can't read.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
  } catch (error) {
    console.error("Gallery pick failed:", error);
    Alert.alert(
      "Couldn't load photo",
      "Try another photo, or free up some storage on your phone.",
    );
    return null;
  }
};

export type PickedImage = { uri: string; width: number; height: number };

/** Camera with the permission flow; null when denied or cancelled. */
export const takePhotoAsset = async (): Promise<PickedImage | null> => {
  // Check current status first
  const { status: currentStatus } =
    await ImagePicker.getCameraPermissionsAsync();

  let finalStatus = currentStatus;

  // Request permission if not already granted
  if (currentStatus !== "granted") {
    const { status: requestedStatus } =
      await ImagePicker.requestCameraPermissionsAsync();
    finalStatus = requestedStatus;
  }

  // Only show alert if permission is still denied after request
  if (finalStatus !== "granted") {
    Alert.alert(
      "Camera Permission Required",
      "Please enable camera access in your device settings to take photos.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open Settings", onPress: () => Linking.openSettings() },
      ]
    );
    return null;
  }

  // Take the photo
  try {
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const { uri, width, height } = result.assets[0];
    return { uri, width, height };
  } catch (error) {
    console.error("Camera failed:", error);
    Alert.alert(
      "Couldn't take photo",
      "Try again, or free up some storage on your phone.",
    );
    return null;
  }
};

export const takePhoto = async (): Promise<string | null> =>
  (await takePhotoAsset())?.uri ?? null;

/** One image for a chat message, from the camera or the photo library. */
export const pickChatImage = async (
  source: "camera" | "gallery"
): Promise<PickedImage | null> => {
  if (source === "camera") return takePhotoAsset();

  const result = await openGallery();
  if (!result || result.canceled || !result.assets?.[0]) return null;
  const { uri, width, height } = result.assets[0];
  return { uri, width, height };
};

const CHAT_IMAGE_MAX_SIDE = 1600;

/**
 * JPEG file for a chat upload: longest side capped (never enlarged), so tall
 * screenshots stay small too. Also converts HEIC.
 */
export const prepareChatImage = async ({
  uri,
  width,
  height,
}: PickedImage): Promise<string> => {
  const context = ImageManipulator.ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > CHAT_IMAGE_MAX_SIDE) {
    context.resize(
      width >= height
        ? { width: CHAT_IMAGE_MAX_SIDE }
        : { height: CHAT_IMAGE_MAX_SIDE }
    );
  }
  const imageRef = await context.renderAsync();
  const result = await imageRef.saveAsync({
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
};

/**
 * JPEG for a payment receipt: wide enough that reference numbers stay
 * readable, compressed lightly. Also converts HEIC.
 */
export const prepareReceiptImage = async (uri: string): Promise<string> => {
  const context = ImageManipulator.ImageManipulator.manipulate(uri);
  context.resize({ width: 2000 });
  const imageRef = await context.renderAsync();
  const result = await imageRef.saveAsync({
    compress: 0.88,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
};

const isRemote = (uri: string) => /^https?:\/\//i.test(uri);

/**
 * Uploads the booking's photos and returns their links in the same order.
 * Photos already uploaded (https, e.g. reused by a vehicle upgrade) are kept
 * as they are; only files on the phone are sent.
 */
export const uploadBookingImages = async (
  images: string[],
  bookingRef: string
): Promise<{ success: boolean; images: string[] }> => {
  const local = images.filter((image) => !isRemote(image));
  if (local.length === 0) return { success: true, images: [...images] };
  const uploaded = await uploadLocalBookingImages(local, bookingRef);
  if (!uploaded.success || uploaded.images.length !== local.length) {
    return { success: false, images: [] };
  }
  let next = 0;
  return {
    success: true,
    images: images.map((image) =>
      isRemote(image) ? image : uploaded.images[next++]
    ),
  };
};

const uploadLocalBookingImages = async (
  images: string[],
  bookingRef: string
): Promise<{ success: boolean; images: string[] }> => {
  const form = new FormData();

  form.append("bookingRef", bookingRef);

  images.forEach((image, index) => {
    form.append("images", {
      uri: image,
      type: "image/jpeg",
      name: `${index}.jpg`,
    } as any);
    form.append("types", `${index}`); // maps to same index
  });

  const res = await axios.post(`${apiUrl}/booking/upload-image`, form, {
    headers: {
      "Content-Type": "multipart/form-data",
      Authorization: `Bearer ${useAppStore.getState().token}`,
      ...versionHeaders(),
    },
    timeout: UPLOAD_TIMEOUT_MS,
  });

  return res.data;
};
