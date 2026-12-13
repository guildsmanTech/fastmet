import api from "@/lib/axios";
import type {LoginResponse} from "@/utils/helpers/clientSignIn";
import {REQUEST_TIMEOUT_MS, SEND_OTP_TIMEOUT_MS} from "@/utils/helpers/network";
import {create} from "axios";

const guest = create({
  baseURL: `${process.env.EXPO_PUBLIC_BASE_URL}/api/client/auth`,
  timeout: REQUEST_TIMEOUT_MS,
});

export async function sendLoginEmailCode(email: string, deviceId: string) {
  await guest.post("/email/send", {email, deviceId}, {timeout: SEND_OTP_TIMEOUT_MS});
}

export async function verifyLoginEmailCode(email: string, deviceId: string, otpCode: string) {
  const {data} = await guest.post<{verifyToken: string}>("/email/verify", {email, deviceId, otpCode});
  return data.verifyToken;
}

export async function loginWithOtpProof(verifyToken: string, deviceId: string) {
  const {data} = await guest.post<LoginResponse>("/login/verify", {verifyToken, deviceId});
  return data;
}

export async function sendVerifyEmailCode(email: string) {
  await api.post("/profile/verification/email/send", {email}, {timeout: SEND_OTP_TIMEOUT_MS});
}

export async function confirmClientEmail(email: string, otpCode: string) {
  const {data} = await api.post<{email: string}>("/profile/verification/email/verify", {email, otpCode});
  return data;
}

export async function attachClientPhone(verifyToken: string, method: "sms" | "text-in") {
  const {data} = await api.post<{phoneNumber: string; phoneVerified: boolean; preRegistered: boolean}>(
    "/profile/verification/phone/verify",
    {verifyToken, method},
  );
  return {phoneNumber: data.phoneNumber, phoneVerified: data.phoneVerified, preRegistered: data.preRegistered};
}

export type TextInAttempt = {
  attemptId: string;
  smsTo: string;
  toNumber: string;
  message: string;
  expiresInSeconds: number;
  expiresAt: string;
};

export type TextInStatus = {
  status: "pending" | "verified" | "failed" | "expired";
  verifyToken?: string;
  reason: string | null;
  wrongSender: string | null;
  wrongWord: string | null;
};

export async function startClientTextIn(phoneNumber: string, deviceId: string, attach: boolean) {
  const res = attach
    ? await api.post<TextInAttempt>("/profile/verification/phone/text-in", {phoneNumber})
    : await guest.post<TextInAttempt>("/text-in", {phoneNumber, deviceId});
  return res.data;
}

export async function pollClientTextIn(attemptId: string, deviceId: string, attach: boolean) {
  const res = attach
    ? await api.get<TextInStatus>(`/profile/verification/phone/text-in/${attemptId}`)
    : await guest.get<TextInStatus>(`/text-in/${attemptId}`, {params: {deviceId}});
  return res.data;
}
