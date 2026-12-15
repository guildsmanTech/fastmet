import api from "@/lib/axios";
import {ApprovalStatus} from "@/store/slices/authSlice";

export type AuthMetaResponse = {
  success: boolean;
  registrationStep: number;
  approvalStatus: ApprovalStatus;
  phoneNumber: string;
  phoneVerified: boolean;
  email: string | null;
  emailVerified: boolean;
  /** Email sign-ups: the number they typed and will verify by text-in. */
  pendingPhoneNumber?: string | null;
  // Admins can change these (support request). Missing on older servers.
  fullName?: string | null;
  gender?: "male" | "female" | null;
  profilePictureUrl?: string | null;
};

export const fetchAuthMeta = async (): Promise<AuthMetaResponse> => {
  const res = await api.get<AuthMetaResponse>("/auth/me");
  return res.data;
};
