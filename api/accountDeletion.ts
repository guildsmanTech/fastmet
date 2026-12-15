import type {TextInAttempt, TextInStatus} from "@/api/clientVerification";
import api from "@/lib/axios";

export type DeletionEligibility = {
  success: boolean;
  canDelete: boolean;
  reason?: string;
  message?: string;
  bondBalance?: number;
  deletionStatus?: "active" | "pending_deletion" | "deleted";
  deletionScheduledAt?: string | null;
};

export type DeletionRequestResponse = {
  success: boolean;
  scheduledAt: string;
  message: string;
};

export const fetchDeletionEligibility =
  async (): Promise<DeletionEligibility> => {
    const res = await api.get<DeletionEligibility>(
      "/profile/deletion-eligibility",
    );
    return res.data;
  };

export const requestAccountDeletion = async (
  verifyToken: string,
): Promise<DeletionRequestResponse> => {
  const res = await api.post<DeletionRequestResponse>(
    "/profile/request-deletion",
    {verifyToken},
  );
  return res.data;
};

export const cancelAccountDeletion = async (): Promise<{
  success: boolean;
  message: string;
}> => {
  const res = await api.post<{success: boolean; message: string}>(
    "/profile/cancel-deletion",
  );
  return res.data;
};

/** Accounts with a verified number prove it by texting from it. */
export const startDeletionTextIn = async (): Promise<TextInAttempt> => {
  const {data} = await api.post<TextInAttempt>("/profile/deletion/text-in", {});
  return data;
};

export const pollDeletionTextIn = async (attemptId: string): Promise<TextInStatus> => {
  const {data} = await api.get<TextInStatus>(`/profile/deletion/text-in/${attemptId}`);
  return data;
};

/** Accounts without a verified number get a code at their verified email. */
export const sendDeletionEmailCode = async () => {
  await api.post("/profile/deletion/email/send", {});
};

export const verifyEmailDeletion = async (otpCode: string): Promise<string> => {
  const {data} = await api.post<{verifyToken: string}>("/profile/deletion/email/verify", {otpCode});
  return data.verifyToken;
};
