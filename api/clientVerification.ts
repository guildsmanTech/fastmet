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

export async function sendPhoneChangeEmailCode(phoneNumber: string) {
  await api.post("/profile/verification/phone/change/email/send", {phoneNumber}, {timeout: SEND_OTP_TIMEOUT_MS});
}

/** The email code approves the change once; a new text-in code within ten minutes needs none. */
export async function startPhoneChangeTextIn(phoneNumber: string, emailCode?: string) {
  const {data} = await api.post<TextInAttempt>("/profile/verification/phone/change/text-in", {phoneNumber, emailCode});
  return data;
}

export async function pollPhoneChangeTextIn(attemptId: string) {
  const {data} = await api.get<TextInStatus>(`/profile/verification/phone/change/text-in/${attemptId}`);
  return data;
}

export async function confirmPhoneChange(phoneNumber: string, verifyToken: string) {
  const {data} = await api.post<{phoneNumber: string; phoneVerified: boolean}>(
    "/profile/verification/phone/change/verify",
    {phoneNumber, verifyToken},
  );
  return data;
}

export async function confirmClientEmail(email: string, otpCode: string) {
  const {data} = await api.post<{email: string}>("/profile/verification/email/verify", {email, otpCode});
  return data;
}

export type VerifiedClientPhone = {
  phoneNumber: string;
  phoneVerified: boolean;
  preRegistered: boolean;
  registrationStep: number;
  fullName: string | null;
  gender: "male" | "female" | null;
};

export async function attachClientPhone(verifyToken: string) {
  const {data} = await api.post<VerifiedClientPhone>(
    "/profile/verification/phone/verify",
    {verifyToken},
  );
  return data;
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

// ─── Sign-in confirm step (409 CONFIRM_CONTACT) ──────────────────────────────

export async function answerConfirmContact(challengeId: string, deviceId: string, value: string) {
  const {data} = await guest.post<LoginResponse>("/confirm-contact", {challengeId, deviceId, value});
  return data;
}

/** The number on the account comes back masked: the user never types it. */
export type ConfirmAlternate =
  | ({method: "text-in"; phoneNumber: string} & TextInAttempt)
  | {method: "email"; maskedEmail: string};

export async function startConfirmAlternate(challengeId: string, deviceId: string) {
  const {data} = await guest.post<ConfirmAlternate>(
    "/confirm-contact/alternate",
    {challengeId, deviceId},
    {timeout: SEND_OTP_TIMEOUT_MS},
  );
  return data;
}

export async function pollConfirmAlternate(attemptId: string, deviceId: string) {
  const {data} = await guest.get<TextInStatus>(`/confirm-contact/alternate/${attemptId}`, {params: {deviceId}});
  return data;
}

export async function completeConfirmAlternate(challengeId: string, deviceId: string) {
  const {data} = await guest.post<LoginResponse>("/confirm-contact/alternate/complete", {challengeId, deviceId});
  return data;
}

export async function verifyConfirmAlternateEmail(challengeId: string, deviceId: string, otpCode: string) {
  const {data} = await guest.post<LoginResponse>("/confirm-contact/alternate/verify", {challengeId, deviceId, otpCode});
  return data;
}

/** "This isn't my account": a new account with the contact just proven. */
export async function rejectConfirmContact(challengeId: string, deviceId: string) {
  const {data} = await guest.post<LoginResponse>("/confirm-contact/not-mine", {challengeId, deviceId});
  return data;
}
