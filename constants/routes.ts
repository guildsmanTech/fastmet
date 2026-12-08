import type { Href } from "expo-router";

export const DEVICE_BANNED_ROUTE = "/(auth)/device-banned" as Href;
export const DEVICE_BLOCKED_ROUTE = "/(auth)/device-blocked" as Href;
export const ACCOUNT_DEACTIVATED_ROUTE = "/(auth)/account-deactivated" as Href;

const str = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Banned screen. `data` is a 403 `accountBanned` body (fields optional; the
 * socket ones carry no `appeal`). `phoneNumber` prefills the appeal form:
 * read it before logout clears the store.
 */
export const accountBannedRoute = (
  data?: { banReason?: unknown; appeal?: unknown },
  phoneNumber?: string,
): Href => {
  const appeal =
    data?.appeal && typeof data.appeal === "object"
      ? (data.appeal as Record<string, unknown>)
      : {};
  return {
    pathname: "/(auth)/account-banned",
    params: {
      banReason: str(data?.banReason),
      appealStatus: str(appeal.status),
      appealSubmittedAt: str(appeal.submittedAt),
      appealCanAppealAt: str(appeal.canAppealAt),
      appealClientNote: str(appeal.clientNote),
      phoneNumber: phoneNumber ?? "",
    },
  } as Href;
};

/** Ban appeal form, from the banned screen. */
export const banAppealRoute = (phoneNumber: string, banReason: string): Href =>
  ({
    // Widened so a fresh checkout type-checks before expo-router regenerates
    // its typed routes.
    pathname: "/(auth)/ban-appeal" as string,
    params: { phoneNumber, banReason },
  }) as Href;

/** Suspended screen. `data` is a 403 `accountSuspended` body (fields optional). */
export const accountSuspendedRoute = (data?: {
  suspendedUntil?: unknown;
  suspensionReason?: unknown;
}): Href =>
  ({
    pathname: "/(auth)/account-suspended",
    params: {
      suspendedUntil:
        typeof data?.suspendedUntil === "string" ? data.suspendedUntil : "",
      suspensionReason:
        typeof data?.suspensionReason === "string" ? data.suspensionReason : "",
    },
  }) as Href;
