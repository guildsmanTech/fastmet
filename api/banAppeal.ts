import axios from "axios";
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

/** Sent only when the number has a ban that can be appealed now. */
export const sendBanAppealCode = async (phoneNumber: string) => {
  await axios.post(
    `${BASE}/send-code`,
    { phoneNumber },
    { timeout: REQUEST_TIMEOUT_MS },
  );
};

export const submitBanAppeal = async (body: {
  phoneNumber: string;
  code: string;
  message: string;
}): Promise<AppealSummary> => {
  const res = await axios.post(BASE, body, { timeout: REQUEST_TIMEOUT_MS });
  return res.data.appeal;
};
