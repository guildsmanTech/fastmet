import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {useSubmitFeeProof} from "@/queries/feeQueries";
import {PaymentAccount} from "@/types/fee";
import {
  MAX_AMOUNT_SENT,
  formatPhp,
  isValidReference,
  normalizeReference,
  parseMoney,
} from "@/utils/helpers/feeProof";
import {
  openGallery,
  prepareReceiptImage,
  takePhotoAsset,
} from "@/utils/helpers/imagePicker";
import {Ionicons} from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import {Image} from "expo-image";
import {useRef, useState} from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Toast from "react-native-toast-message";
import ImageViewerModal from "./ImageViewerModal";
import {ACCOUNT_KIND_LABEL} from "./PaymentAccountCard";

const MAX_PHOTOS = 2;

type Field = "accountId" | "referenceNumber" | "amountSent" | "images";
type FieldErrors = Partial<Record<Field, string>>;

const FIELDS: Field[] = ["accountId", "referenceNumber", "amountSent", "images"];

/**
 * Receipt details for a fee payment: first proof or a resubmit. The client
 * picks the account on the account cards above; `accountId` is that choice.
 * Same form as the driver app's manual deposit top-up.
 */
export default function FeeProofForm({
  feeId,
  feeAmount,
  accounts,
  accountId,
  submitLabel,
  onStaleRequest,
}: {
  feeId: string;
  feeAmount: number;
  accounts: PaymentAccount[];
  accountId: string | null;
  submitLabel: string;
  /** The fee changed elsewhere (paid, waived, proof already sent). */
  onStaleRequest: () => void;
}) {
  const [reference, setReference] = useState("");
  const [amountSent, setAmountSent] = useState(String(feeAmount));
  const [photos, setPhotos] = useState<string[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [preparing, setPreparing] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const submitMutation = useSubmitFeeProof();
  // Synchronous guard against a double tap before the re-render.
  const inFlightRef = useRef(false);

  const busy = preparing || submitMutation.isPending;
  const sentValue = parseMoney(amountSent);
  const sentShort = sentValue !== null && sentValue > 0 && sentValue < feeAmount;
  const account = accounts.find((a) => a.id === accountId) ?? null;

  const clearError = (field: Field) =>
    setErrors((prev) => (prev[field] ? {...prev, [field]: undefined} : prev));

  const addPhoto = () => {
    if (photos.length >= MAX_PHOTOS) return;
    Alert.alert("Add receipt photo", "Choose an option", [
      {text: "Cancel", style: "cancel"},
      {
        text: "Camera",
        onPress: async () => {
          const photo = await takePhotoAsset();
          if (photo) {
            setPhotos((prev) => [...prev, photo.uri].slice(0, MAX_PHOTOS));
            clearError("images");
          }
        },
      },
      {
        text: "Gallery",
        onPress: async () => {
          const result = await openGallery();
          const uri = result && !result.canceled ? result.assets?.[0]?.uri : null;
          if (uri) {
            setPhotos((prev) => [...prev, uri].slice(0, MAX_PHOTOS));
            clearError("images");
          }
        },
      },
    ]);
  };

  const pasteReference = async () => {
    try {
      const text = (await Clipboard.getStringAsync()).trim();
      if (!text) return;
      setReference(text.slice(0, 60));
      clearError("referenceNumber");
    } catch {
      // Nothing to paste; the client can type it.
    }
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!account) {
      next.accountId = "Tap the account you sent the money to, above.";
    }
    if (!isValidReference(reference)) {
      next.referenceNumber =
        "Enter the reference number from your receipt (letters and numbers only, at least 4).";
    }
    if (sentValue === null || sentValue <= 0) {
      next.amountSent = "Enter the amount shown on your receipt.";
    } else if (sentValue > MAX_AMOUNT_SENT) {
      next.amountSent = `Check the amount. It can't be more than ${formatPhp(MAX_AMOUNT_SENT)}.`;
    }
    if (photos.length === 0) {
      next.images = "Add a photo or screenshot of your receipt.";
    }
    return next;
  };

  const submit = async () => {
    if (inFlightRef.current) return;
    const found = validate();
    setErrors(found);
    if (Object.values(found).some(Boolean) || !account || sentValue === null) {
      return;
    }

    inFlightRef.current = true;
    try {
      setPreparing(true);
      const images = await Promise.all(photos.map(prepareReceiptImage));
      setPreparing(false);
      await submitMutation.mutateAsync({
        id: feeId,
        payload: {
          accountId: account.id,
          referenceNumber: normalizeReference(reference),
          amountSent: sentValue,
          images,
        },
      });
      Toast.show({
        type: "success",
        text1: "Receipt sent",
        text2: "We'll notify you once the FastMet team checks your transfer.",
        position: "top",
        visibilityTime: 5000,
        topOffset: TOAST_TOP_OFFSET,
      });
    } catch (error: any) {
      setPreparing(false);
      const data = error?.response?.data;
      if (data?.code === "PROOF_NOT_ALLOWED") {
        onStaleRequest();
      }
      const fieldErrors: FieldErrors = {};
      if (Array.isArray(data?.errors)) {
        for (const item of data.errors) {
          if (FIELDS.includes(item?.field)) {
            fieldErrors[item.field as Field] = String(item.message);
          }
        }
      }
      setErrors(fieldErrors);
      Toast.show({
        type: "error",
        text1: "Receipt not sent",
        text2:
          data?.message ??
          (error?.response
            ? "Something went wrong. Please try again."
            : "Check your connection and try again."),
        position: "top",
        visibilityTime: 5000,
        topOffset: TOAST_TOP_OFFSET,
      });
    } finally {
      inFlightRef.current = false;
    }
  };

  return (
    <View className="gap-4">
      {/* Account, chosen on the cards above */}
      {account ? (
        <View className="flex-row items-center gap-2 px-3 py-2.5 border rounded-xl border-gray-200 bg-gray-50">
          <Ionicons
            name={account.kind === "bank" ? "business-outline" : "wallet-outline"}
            size={16}
            color="#6B7280"
          />
          <Text className="flex-1 text-xs text-gray-700">
            Receipt for your transfer to{" "}
            <Text className="text-xs font-bold text-gray-900">
              {account.provider} ({ACCOUNT_KIND_LABEL[account.kind]})
            </Text>
          </Text>
        </View>
      ) : (
        <View
          className={`flex-row items-center gap-2 px-3 py-2.5 border rounded-xl ${
            errors.accountId
              ? "border-red-200 bg-red-50"
              : "border-amber-200 bg-amber-50"
          }`}
        >
          <Ionicons
            name="arrow-up-circle-outline"
            size={16}
            color={errors.accountId ? "#DC2626" : "#B45309"}
          />
          <Text
            className={`flex-1 text-xs font-semibold ${
              errors.accountId ? "text-red-700" : "text-amber-800"
            }`}
          >
            {errors.accountId ?? "Tap the account you sent the money to, above."}
          </Text>
        </View>
      )}

      {/* Reference */}
      <View>
        <Text className="mb-2 text-sm font-bold text-gray-800">
          Reference number
        </Text>
        <View
          className={`flex-row items-center pl-4 pr-2 border rounded-xl bg-gray-50 ${
            errors.referenceNumber ? "border-red-400" : "border-gray-300"
          }`}
        >
          <TextInput
            value={reference}
            onChangeText={(text) => {
              setReference(text);
              clearError("referenceNumber");
            }}
            placeholder="e.g. 1234 567 890123"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={60}
            editable={!busy}
            className="flex-1 py-3.5 text-base text-gray-900"
          />
          <Pressable
            onPress={pasteReference}
            disabled={busy}
            hitSlop={8}
            accessibilityLabel="Paste reference number"
            className="flex-row items-center gap-1 px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg active:bg-gray-100"
          >
            <Ionicons name="clipboard-outline" size={14} color="#6B7280" />
            <Text className="text-xs font-semibold text-gray-600">Paste</Text>
          </Pressable>
        </View>
        <Text className="mt-1 text-xs text-gray-500">
          Also called transaction, trace or confirmation number.
        </Text>
        <FieldError message={errors.referenceNumber} />
      </View>

      {/* Amount sent */}
      <View>
        <Text className="mb-2 text-sm font-bold text-gray-800">Amount sent</Text>
        <View
          className={`flex-row items-center px-4 border rounded-xl bg-gray-50 ${
            errors.amountSent ? "border-red-400" : "border-gray-300"
          }`}
        >
          <Text className="mr-2 text-base font-bold text-lightPrimary">₱</Text>
          <TextInput
            value={amountSent}
            onChangeText={(text) => {
              setAmountSent(text);
              clearError("amountSent");
            }}
            keyboardType="decimal-pad"
            editable={!busy}
            className="flex-1 py-3.5 text-base font-semibold text-gray-900"
          />
        </View>
        {sentShort && !errors.amountSent && (
          <Text className="mt-1 text-xs text-amber-700">
            This is less than the {formatPhp(feeAmount)} fee. The fee is only
            paid once the full amount arrives.
          </Text>
        )}
        <FieldError message={errors.amountSent} />
      </View>

      {/* Photos */}
      <View>
        <Text className="mb-2 text-sm font-bold text-gray-800">
          Receipt photo{" "}
          <Text className="text-xs text-gray-500">(1–{MAX_PHOTOS})</Text>
        </Text>
        <View className="flex-row gap-3">
          {photos.map((uri, index) => (
            <View key={`${uri}-${index}`} className="relative">
              <Pressable
                onPress={() => setPreviewUri(uri)}
                accessibilityLabel={`View receipt photo ${index + 1}`}
              >
                <Image
                  source={{uri}}
                  style={{width: 96, height: 128, borderRadius: 12}}
                  contentFit="cover"
                />
              </Pressable>
              <Pressable
                onPress={() =>
                  setPhotos((prev) => prev.filter((_, i) => i !== index))
                }
                disabled={busy}
                hitSlop={10}
                className="absolute items-center justify-center bg-black/60 rounded-full -top-2 -right-2 size-7"
                accessibilityLabel="Remove photo"
              >
                <Ionicons name="close" size={16} color="#fff" />
              </Pressable>
            </View>
          ))}
          {photos.length < MAX_PHOTOS && (
            <Pressable
              onPress={addPhoto}
              disabled={busy}
              className={`items-center justify-center border-2 border-dashed rounded-xl ${
                errors.images ? "border-red-300" : "border-gray-300"
              }`}
              style={{width: 96, height: 128}}
            >
              <Ionicons name="camera-outline" size={24} color="#9CA3AF" />
              <Text className="mt-1 text-xs text-gray-500">Add photo</Text>
            </Pressable>
          )}
        </View>
        <Text className="mt-1 text-xs leading-4 text-gray-500">
          A screenshot from your bank or e-wallet app works best. The reference
          number, amount and date must be readable. Tap a photo to check it.
        </Text>
        <FieldError message={errors.images} />
      </View>

      <Pressable
        onPress={submit}
        disabled={busy}
        className={`items-center justify-center py-4 bg-lightPrimary rounded-2xl ${
          busy ? "opacity-70" : ""
        }`}
      >
        {busy ? (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator size="small" color="#fff" />
            <Text className="text-base font-bold text-white">
              {preparing ? "Preparing photos..." : "Sending..."}
            </Text>
          </View>
        ) : (
          <Text className="text-base font-bold text-white">{submitLabel}</Text>
        )}
      </Pressable>

      <ImageViewerModal
        uri={previewUri}
        title="Your receipt photo"
        onClose={() => setPreviewUri(null)}
      />
    </View>
  );
}

function FieldError({message}: {message?: string}) {
  if (!message) return null;
  return <Text className="mt-1 text-xs text-red-600">{message}</Text>;
}
