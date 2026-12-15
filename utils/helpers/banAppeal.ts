import { isAxiosError } from "axios";

/** "Dec 8, 2026" */
export const formatAppealDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export type AppealErrorKind =
  | "not_banned"
  | "pending"
  | "cooldown"
  | "invalid_code"
  | "rate_limited"
  | "other";

export interface AppealError {
  kind: AppealErrorKind;
  message: string;
  /** cooldown: the server's appeal state (denial note, next date). */
  appeal?: {
    canAppealAt?: string | null;
    clientNote?: string | null;
    submittedAt?: string | null;
  };
}

/** Maps a ban-appeal API error to what the screen shows. */
export function describeAppealError(error: unknown): AppealError {
  if (!isAxiosError(error) || !error.response) {
    return {
      kind: "other",
      message:
        "We couldn't reach Fastmet. Check your connection and try again.",
    };
  }

  const { status, data } = error.response;
  // Service errors use `message`; the network rate limiter uses `error`.
  const serverMessage: string | undefined =
    data?.errors?.[0]?.message ?? data?.message ?? data?.error;

  if (status === 409 && data?.code === "NOT_BANNED") {
    return {
      kind: "not_banned",
      message:
        "We couldn't find a banned account for this. Check it and try again. An email must be the verified email on the account.",
    };
  }
  if (status === 409 && data?.code === "APPEAL_PENDING") {
    return {
      kind: "pending",
      message: "Your appeal is already under review.",
      appeal: data.appeal,
    };
  }
  if (status === 409 && data?.code === "APPEAL_COOLDOWN") {
    const next = data.appeal?.canAppealAt as string | undefined;
    return {
      kind: "cooldown",
      message: next
        ? `Your last appeal was not approved. You can appeal again on ${formatAppealDate(next)}.`
        : "Your last appeal was not approved. You can appeal again later.",
      appeal: data.appeal,
    };
  }
  if (status === 400 && data?.code === "INVALID_CODE") {
    return {
      kind: "invalid_code",
      message: serverMessage ?? "That code is not correct. Please try again.",
    };
  }
  if (status === 429) {
    const retryAfter = Number(data?.retryAfter);
    return {
      kind: "rate_limited",
      message:
        serverMessage ??
        (retryAfter > 0
          ? `Too many tries. Please wait ${Math.ceil(retryAfter / 60)} minute(s) and try again.`
          : "Too many tries. Please wait a while and try again."),
    };
  }
  return {
    kind: "other",
    message: serverMessage ?? "Something went wrong. Please try again.",
  };
}
