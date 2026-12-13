import {isAxiosError} from "axios";
import {router} from "expo-router";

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
