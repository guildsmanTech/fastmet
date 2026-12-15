import axios from "axios";
import type { TextInAttempt, TextInStatus } from "@/api/clientVerification";
import { REQUEST_TIMEOUT_MS } from "@/utils/helpers/network";

// Public routes: the banned client is signed out. Raw axios (not `api`) so
// the session interceptors never run here, like device/unlink-request.
const BASE = `${process.env.EXPO_PUBLIC_BASE_URL}/api/client/auth/ban-appeal`;

export const APPEAL_MESSAGE_MIN = 10;
export const APPEAL_MESSAGE_MAX = 1000;

/** What the ban screen shows (never the message or other accounts). */
export interface AppealSummary {
  status: "none" | "pending" | "denied";
  submittedAt: string | null;
  decidedAt: string | null;
  canAppealAt: string | null;
  clientNote: string | null;
}

/**
 * The banned number proves itself by text-in. Made only when the number has
 * a ban that can be appealed now.
 */
export const startBanAppealTextIn = async (
  phoneNumber: string,
  deviceId: string,
): Promise<TextInAttempt> => {
  const res = await axios.post(
    `${BASE}/text-in`,
    { phoneNumber, deviceId },
    { timeout: REQUEST_TIMEOUT_MS },
  );
  return res.data;
};

export const pollBanAppealTextIn = async (
  attemptId: string,
  deviceId: string,
): Promise<TextInStatus> => {
  const res = await axios.get(`${BASE}/text-in/${attemptId}`, {
    params: { deviceId },
    timeout: REQUEST_TIMEOUT_MS,
  });
  return res.data;
};

/** For someone without the SIM: a code to the banned account's verified email. */
export const sendBanAppealEmailCode = async (email: string) => {
  await axios.post(
    `${BASE}/send-code`,
    { email },
    { timeout: REQUEST_TIMEOUT_MS },
  );
};

export const submitBanAppeal = async (
  body:
    | { verifyToken: string; deviceId: string; message: string }
    | { email: string; code: string; message: string },
): Promise<AppealSummary> => {
  const res = await axios.post(BASE, body, { timeout: REQUEST_TIMEOUT_MS });
  return res.data.appeal;
};
