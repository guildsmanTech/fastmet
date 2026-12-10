import {File, Paths} from "expo-file-system";
import * as MediaLibrary from "expo-media-library";

export type SaveImageResult = "saved" | "denied";

/**
 * Downloads an image and saves it to the phone's photos. Asks for add-only
 * access (iOS "Add photos only"; nothing to ask on Android 13+). Throws when
 * the download or the save fails.
 */
export const saveRemoteImageToGallery = async (
  url: string,
): Promise<SaveImageResult> => {
  const {granted} = await MediaLibrary.requestPermissionsAsync(true);
  if (!granted) return "denied";

  // The photos app needs a real image extension to accept the file.
  const ext =
    url.match(/\.(png|jpe?g|webp)(?:\?|$)/i)?.[1]?.toLowerCase() ?? "png";
  const file = new File(Paths.cache, `fastmet-qr-${Date.now()}.${ext}`);
  try {
    await File.downloadFileAsync(url, file);
    await MediaLibrary.saveToLibraryAsync(file.uri);
    return "saved";
  } finally {
    // The gallery keeps its own copy; a leftover cache file is harmless.
    if (file.exists) {
      try {
        file.delete();
      } catch {
        // Cache cleanup only.
      }
    }
  }
};
