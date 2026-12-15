/**
 * Sign-in confirm step. The server answers 409 CONFIRM_CONTACT when the
 * contact just proven (a text-in or an email code) is only typed on an
 * account that has another verified contact. The app then asks for that
 * contact, or a proof of it, before signing in. Pure: no React Native.
 */

export type ConfirmNeeds = "phone" | "email";

export interface ConfirmChallenge {
  challengeId: string;
  needs: ConfirmNeeds;
  /** Masked contact on the account ("0917 *** **42"); null when several match. */
  hint: string | null;
  /** How to prove it instead of typing it; null when several accounts match. */
  alternate: "text-in" | "email" | null;
  attemptsLeft: number;
  /** Seconds until typing works again; 0 when it isn't locked. */
  lockedForSeconds: number;
}

type ErrorLike = {response?: {status?: number; data?: unknown}};

function responseOf(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const response = (error as ErrorLike).response;
  const data =
    response?.data && typeof response.data === "object"
      ? (response.data as Record<string, unknown>)
      : undefined;
  return response ? {status: response.status, data} : undefined;
}

const numberOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** The challenge in a sign-in error, or null for any other error. */
export function readConfirmChallenge(error: unknown): ConfirmChallenge | null {
  const response = responseOf(error);
  const data = response?.data;
  if (response?.status !== 409 || data?.code !== "CONFIRM_CONTACT") return null;
  if (typeof data.challengeId !== "string") return null;
  if (data.needs !== "phone" && data.needs !== "email") return null;
  return {
    challengeId: data.challengeId,
    needs: data.needs,
    hint: typeof data.hint === "string" && data.hint ? data.hint : null,
    alternate:
      data.alternate === "text-in" || data.alternate === "email"
        ? data.alternate
        : null,
    attemptsLeft: numberOr(data.attemptsLeft, 0),
    lockedForSeconds: numberOr(data.lockedForSeconds, 0),
  };
}

/** Route params are strings. */
export function confirmChallengeParams(
  challenge: ConfirmChallenge,
): Record<string, string> {
  return {
    challengeId: challenge.challengeId,
    needs: challenge.needs,
    hint: challenge.hint ?? "",
    alternate: challenge.alternate ?? "",
    attemptsLeft: String(challenge.attemptsLeft),
    lockedForSeconds: String(challenge.lockedForSeconds),
  };
}

export function parseConfirmChallengeParams(
  params: Record<string, string | string[] | undefined>,
): ConfirmChallenge | null {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : "";
  };
  const needs = one("needs");
  const alternate = one("alternate");
  if (!one("challengeId") || (needs !== "phone" && needs !== "email")) {
    return null;
  }
  return {
    challengeId: one("challengeId"),
    needs,
    hint: one("hint") || null,
    alternate:
      alternate === "text-in" || alternate === "email" ? alternate : null,
    attemptsLeft: numberOr(Number(one("attemptsLeft")), 0),
    lockedForSeconds: numberOr(Number(one("lockedForSeconds")), 0),
  };
}

export type ConfirmFailure =
  | {kind: "mismatch"; attemptsLeft: number; message: string}
  | {kind: "locked"; lockedForSeconds: number; message: string}
  | {kind: "expired"; message: string};

/** A wrong answer, a lock or an expired sign-in; null for anything else. */
export function readConfirmFailure(error: unknown): ConfirmFailure | null {
  const response = responseOf(error);
  const data = response?.data;
  const serverMessage =
    typeof data?.message === "string" ? data.message : undefined;
  if (data?.code === "CONFIRM_MISMATCH") {
    return {
      kind: "mismatch",
      attemptsLeft: numberOr(data.attemptsLeft, 0),
      message: serverMessage ?? "That doesn't match this account.",
    };
  }
  if (data?.code === "CONFIRM_LOCKED") {
    return {
      kind: "locked",
      lockedForSeconds: numberOr(data.lockedForSeconds, 3600),
      message: serverMessage ?? "Too many wrong tries.",
    };
  }
  if (data?.code === "CHALLENGE_EXPIRED") {
    return {
      kind: "expired",
      message: serverMessage ?? "This sign-in expired. Please start again.",
    };
  }
  return null;
}

/** "about 45 minutes", "about 1 hour" (the lock is at most an hour). */
export function lockWaitText(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes >= 60) return "about 1 hour";
  return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * A typed Philippine mobile number as the server stores it (`639XXXXXXXXX`),
 * or null. Accepts 09…, 639…, +63 9… and 9… with spaces or dashes.
 */
export function normalizeConfirmPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^(?:63|0)/, "");
  return /^9\d{9}$/.test(digits) ? `63${digits}` : null;
}
