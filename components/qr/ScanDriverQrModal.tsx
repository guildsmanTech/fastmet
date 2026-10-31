import {previewDriverQr} from "@/api/book";
import {DriverQrPreview, DriverQrPreviewInput} from "@/types/book";
import {isDriverQr} from "@/utils/helpers/driverQr";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {
  BarcodeScanningResult,
  CameraView,
  useCameraPermissions,
} from "expo-camera";
import {Image} from "expo-image";
import React, {useEffect, useRef, useState} from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

type Stage =
  | {name: "intro"}
  | {name: "scan"}
  | {name: "checking"}
  | {name: "result"; qr: string; preview: DriverQrPreview}
  | {name: "error"; message: string};

const SCAN_PROMPT = "Point your camera at the driver's QR code";
const NOT_DRIVER_QR_HINT = "That isn't a FastMet driver QR code.";
const HINT_MS = 2_000;

function previewErrorMessage(error: unknown): string {
  if (isAxiosError<{message?: string}>(error)) {
    if (!error.response) return "Check your internet connection and try again.";
    if (error.response.data?.message) return error.response.data.message;
  }
  return "We couldn't check this QR code. Please try again.";
}

interface ScanDriverQrModalProps {
  visible: boolean;
  /** What to check the driver against: the booking (searching) or the draft (payment). */
  previewInput: DriverQrPreviewInput | null;
  onClose: () => void;
  /** The client confirmed the previewed driver. */
  onConfirm: (qr: string) => void;
  /** The parent is assigning the driver; keeps the card up with a spinner. */
  confirming?: boolean;
}

/**
 * Book the driver the client is with: confirm, scan their QR, check who they
 * are, then confirm that driver. Shared by the payment and searching screens.
 */
export default function ScanDriverQrModal({
  visible,
  previewInput,
  onClose,
  onConfirm,
  confirming = false,
}: ScanDriverQrModalProps) {
  const inset = useSafeAreaInsets();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [stage, setStage] = useState<Stage>({name: "intro"});
  const [hint, setHint] = useState<string | null>(null);
  // The camera reports the same code many times a second: handle one at a time.
  const handlingRef = useRef(false);
  // Drops a preview that comes back after the modal closed or rescanned.
  const requestIdRef = useRef(0);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHintTimer = () => {
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = null;
  };

  // Every open starts at the confirmation step.
  useEffect(() => {
    if (visible) return;
    requestIdRef.current += 1;
    handlingRef.current = false;
    clearHintTimer();
    setHint(null);
    setStage({name: "intro"});
  }, [visible]);

  useEffect(() => clearHintTimer, []);

  // Back from Settings with camera access granted.
  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission();
    });
    return () => sub.remove();
  }, [visible, getPermission]);

  const startScanning = () => {
    requestIdRef.current += 1;
    handlingRef.current = false;
    clearHintTimer();
    setHint(null);
    setStage({name: "scan"});
  };

  const handleContinue = async () => {
    if (!permission?.granted && permission?.canAskAgain !== false) {
      await requestPermission();
    }
    startScanning();
  };

  const handleScanned = async ({data}: BarcodeScanningResult) => {
    if (handlingRef.current) return;
    handlingRef.current = true;

    if (!isDriverQr(data)) {
      setHint(NOT_DRIVER_QR_HINT);
      clearHintTimer();
      hintTimerRef.current = setTimeout(() => {
        setHint(null);
        handlingRef.current = false;
      }, HINT_MS);
      return;
    }

    if (!previewInput) {
      setStage({
        name: "error",
        message: "Your booking details are missing. Please go back and try again.",
      });
      return;
    }

    const qr = data.trim();
    const requestId = ++requestIdRef.current;
    setStage({name: "checking"});
    try {
      const preview = await previewDriverQr(qr, previewInput);
      if (requestId !== requestIdRef.current) return;
      setStage({name: "result", qr, preview});
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setStage({name: "error", message: previewErrorMessage(error)});
    }
  };

  const closeButton = (
    <Pressable
      onPress={onClose}
      hitSlop={12}
      className="absolute left-4 justify-center items-center rounded-full size-10 bg-black/50"
      style={{top: inset.top + 12}}
    >
      <Ionicons name="close" size={24} color="white" />
    </Pressable>
  );

  const renderStage = () => {
    switch (stage.name) {
      case "intro":
        return (
          <View className="flex-1 justify-end bg-black/50">
            <View
              className="p-6 bg-white rounded-t-3xl"
              style={{paddingBottom: inset.bottom + 20}}
            >
              <View className="items-center mb-4">
                <View className="justify-center items-center w-14 h-14 bg-orange-100 rounded-full">
                  <Ionicons name="qr-code-outline" size={28} color="#ED8718" />
                </View>
              </View>
              <Text className="text-xl font-bold text-center text-neutral-900">
                Book a driver who&apos;s with you?
              </Text>
              <Text className="mt-3 text-base text-center text-neutral-600">
                Scan the QR code in your driver&apos;s FastMet app. Your booking
                goes straight to that driver, with no waiting for offers.
              </Text>
              <View className="flex-row gap-3 mt-6">
                <Pressable
                  onPress={onClose}
                  className="flex-1 py-3 rounded-xl bg-neutral-200 active:opacity-80"
                >
                  <Text className="font-semibold text-center text-neutral-800">
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleContinue}
                  className="flex-1 py-3 rounded-xl bg-lightPrimary active:bg-darkPrimary"
                >
                  <Text className="font-semibold text-center text-white">
                    Continue
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        );

      case "scan":
        return (
          <View className="flex-1 bg-black">
            {permission?.granted ? (
              <>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{barcodeTypes: ["qr"]}}
                  onBarcodeScanned={handleScanned}
                />
                <View
                  pointerEvents="none"
                  className="absolute inset-0 justify-center items-center"
                >
                  <View className="rounded-3xl border-4 size-64 border-white/90" />
                  <Text className="px-8 mt-6 text-base font-semibold text-center text-white">
                    {hint ?? SCAN_PROMPT}
                  </Text>
                </View>
              </>
            ) : (
              <View className="flex-1 justify-center items-center px-8">
                {permission == null ? (
                  <ActivityIndicator color="#FFA840" />
                ) : (
                  <>
                    <Ionicons name="camera-outline" size={48} color="white" />
                    <Text className="mt-4 text-lg font-bold text-center text-white">
                      Camera access needed
                    </Text>
                    <Text className="mt-2 text-center text-gray-300">
                      Allow camera access to scan your driver&apos;s QR code.
                    </Text>
                    <Pressable
                      onPress={() =>
                        permission.canAskAgain
                          ? void requestPermission()
                          : void Linking.openSettings()
                      }
                      className="px-6 py-3 mt-6 rounded-xl bg-lightPrimary active:bg-darkPrimary"
                    >
                      <Text className="font-bold text-white">
                        {permission.canAskAgain ? "Allow camera" : "Open settings"}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
            {closeButton}
          </View>
        );

      case "checking":
        return (
          <View className="flex-1 justify-center items-center bg-black">
            <ActivityIndicator size="large" color="#FFA840" />
            <Text className="mt-4 text-base text-white">Checking driver...</Text>
            {closeButton}
          </View>
        );

      case "result": {
        const {driver, eligible, message} = stage.preview;
        const firstName = driver.name.split(" ")[0] || "driver";
        const vehicle = [
          driver.vehicleName,
          driver.maxLoadKg ? `${driver.maxLoadKg} kg` : null,
        ]
          .filter(Boolean)
          .join(" · ");

        return (
          <View className="flex-1 justify-end bg-black/80">
            <View
              className="p-6 bg-white rounded-t-3xl"
              style={{paddingBottom: inset.bottom + 20}}
            >
              <View className="flex-row gap-4 items-center">
                {driver.profilePictureUrl ? (
                  <Image
                    source={{uri: driver.profilePictureUrl}}
                    style={{width: 64, height: 64, borderRadius: 32}}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="person-circle" size={64} color="#9CA3AF" />
                )}
                <View className="flex-1">
                  <Text className="text-lg font-bold text-neutral-900">
                    {driver.name || "FastMet driver"}
                  </Text>
                  <View className="flex-row gap-1 items-center mt-0.5">
                    <Ionicons name="star" size={14} color="#FFA840" />
                    <Text className="text-sm text-neutral-600">
                      {driver.rating > 0 ? driver.rating.toFixed(1) : "New"}
                    </Text>
                  </View>
                </View>
              </View>

              <View className="gap-2 p-4 mt-4 rounded-2xl bg-neutral-100">
                <View className="flex-row justify-between">
                  <Text className="text-sm text-neutral-500">Plate number</Text>
                  <Text className="text-sm font-bold text-neutral-900">
                    {driver.plateNumber || "-"}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-sm text-neutral-500">Vehicle</Text>
                  <Text className="text-sm font-bold text-neutral-900">
                    {vehicle || "-"}
                  </Text>
                </View>
              </View>

              {eligible ? (
                <Text className="mt-4 text-sm text-center text-neutral-600">
                  Check that the plate number matches the vehicle before you
                  book.
                </Text>
              ) : (
                <View className="flex-row gap-2 items-start p-3 mt-4 bg-red-50 rounded-xl">
                  <Ionicons name="alert-circle" size={20} color="#DC2626" />
                  <Text className="flex-1 text-sm text-red-700">
                    {message || "This driver can't take your booking."}
                  </Text>
                </View>
              )}

              <View className="flex-row gap-3 mt-6">
                <Pressable
                  disabled={confirming}
                  onPress={eligible ? startScanning : onClose}
                  className={`flex-1 py-3 rounded-xl bg-neutral-200 ${confirming ? "opacity-50" : "active:opacity-80"}`}
                >
                  <Text className="font-semibold text-center text-neutral-800">
                    {eligible ? "Scan again" : "Close"}
                  </Text>
                </Pressable>
                {eligible ? (
                  <Pressable
                    disabled={confirming}
                    onPress={() => onConfirm(stage.qr)}
                    className={`flex-1 py-3 rounded-xl bg-lightPrimary ${confirming ? "opacity-70" : "active:bg-darkPrimary"}`}
                  >
                    {confirming ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text className="font-semibold text-center text-white">
                        Book {firstName}
                      </Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={startScanning}
                    className="flex-1 py-3 rounded-xl bg-lightPrimary active:bg-darkPrimary"
                  >
                    <Text className="font-semibold text-center text-white">
                      Scan again
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        );
      }

      case "error":
        return (
          <View className="flex-1 justify-center items-center px-8 bg-black">
            <Ionicons name="alert-circle-outline" size={52} color="#FFA840" />
            <Text className="mt-4 text-lg font-bold text-center text-white">
              Can&apos;t use this QR code
            </Text>
            <Text className="mt-2 text-center text-gray-300">{stage.message}</Text>
            <View className="flex-row gap-3 mt-8 w-full">
              <Pressable
                onPress={onClose}
                className="flex-1 py-3 rounded-xl bg-white/20 active:opacity-80"
              >
                <Text className="font-semibold text-center text-white">Close</Text>
              </Pressable>
              <Pressable
                onPress={startScanning}
                className="flex-1 py-3 rounded-xl bg-lightPrimary active:bg-darkPrimary"
              >
                <Text className="font-semibold text-center text-white">
                  Scan again
                </Text>
              </Pressable>
            </View>
          </View>
        );
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={confirming ? () => {} : onClose}
    >
      {renderStage()}
    </Modal>
  );
}
