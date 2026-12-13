import type {VerifiedClientPhone} from "@/api/clientVerification";
import {performLogout} from "@/lib/axios";
import {useAppStore} from "@/store/useAppStore";
import {isAxiosError} from "axios";
import {router} from "expo-router";
import {Alert} from "react-native";

export function verificationErrorCode(error: unknown): string | undefined {
  return isAxiosError(error) ? error.response?.data?.code : undefined;
}

export function verificationError(error: unknown, fallback: string): string {
  if (!isAxiosError(error)) return fallback;
  const data = error.response?.data;
  return data?.errors?.[0]?.message ?? data?.message ?? data?.error ?? fallback;
}

export function finishContactVerification(next?: "face") {
  if (next === "face") {
    router.replace("/(auth)/face-verification");
  } else if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/(drawer)/book");
  }
}

export function finishPhoneVerification(phone: VerifiedClientPhone, next?: "face") {
  const store = useAppStore.getState();
  store.setAuthData({
    phoneNumber: phone.phoneNumber,
    phoneVerified: phone.phoneVerified,
    preRegistered: phone.preRegistered,
    registrationStep: phone.registrationStep,
    name: phone.fullName ?? "",
    gender: phone.gender,
  });
  finishContactVerification(
    phone.preRegistered && phone.registrationStep === 2 && store.emailVerified
      ? "face"
      : next,
  );
}

export function offerExistingPhoneSignIn(error: unknown): boolean {
  if (verificationErrorCode(error) !== "PHONE_IN_USE") return false;
  Alert.alert(
    "Mobile number already registered",
    "Sign in with this mobile number, then verify your email on that account.",
    [
      {text: "Cancel", style: "cancel"},
      {text: "Sign in by phone", onPress: () => void performLogout()},
    ],
  );
  return true;
}
