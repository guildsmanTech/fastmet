import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {ApprovalStatus} from "@/store/slices/authSlice";
import {useAppStore} from "@/store/useAppStore";
import {UserAddress} from "@/types/user";
import {confirmChallengeParams, readConfirmChallenge} from "@/utils/helpers/confirmContact";
import {Href, router} from "expo-router";
import Toast from "react-native-toast-message";

export type LoginResponse = {
  success: boolean;
  accessToken: string;
  refreshToken: string;
  client: {
    id: string;
    phoneNumber: string;
    phoneVerified: boolean;
    emailVerified: boolean;
    registrationStep: number;
    approvalStatus: ApprovalStatus;
    fullName: string;
    profilePictureUrl: string;
    address: UserAddress | null;
    gender?: "male" | "female";
    preRegistered: boolean;
    email: string | null;
    deletionStatus?: "active" | "pending_deletion" | "deleted";
    deletionScheduledAt?: string | null;
  };
  status: "new" | "existing" | "pre-registered";
};

/**
 * Opens the confirm step when sign-in answered 409 CONFIRM_CONTACT.
 * `proven` is the number or email the person just proved, shown before
 * "This isn't my account".
 */
export function openConfirmContact(error: unknown, proven: string): boolean {
  const challenge = readConfirmChallenge(error);
  if (!challenge) return false;
  router.replace({
    pathname: "/(auth)/confirm-contact",
    params: {...confirmChallengeParams(challenge), proven},
  });
  return true;
}

export function completeClientSignIn(data: LoginResponse) {
  useAppStore.getState().setAuthData({
    token: data.accessToken,
    refreshToken: data.refreshToken,
    id: data.client.id,
    phoneNumber: data.client.phoneNumber,
    phoneVerified: data.client.phoneVerified,
    emailVerified: data.client.emailVerified,
    registrationStep: data.client.registrationStep ?? 1,
    approvalStatus: data.client.approvalStatus ?? "pending",
    name: data.client.fullName,
    profilePictureUrl: data.client.profilePictureUrl,
    address: data.client.address,
    gender: data.client.gender,
    preRegistered: data.client.preRegistered,
    email: data.client.email,
  });

  if (data.client.deletionStatus === "pending_deletion") {
    Toast.show({
      type: "info",
      text1: "Account pending deletion",
      text2: "Cancel deletion to keep using Fastmet.",
      position: "top",
      visibilityTime: 5_000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
    router.replace({
      pathname: "/(auth)/account-pending-deletion",
      params: {
        scheduledAt: data.client.deletionScheduledAt
          ? String(data.client.deletionScheduledAt)
          : "",
      },
    });
    return;
  }

  const message =
    data.status === "existing"
      ? "Welcome to FastMet"
      : "Thank you for pre-registering with Fastmet";

  const step = data.client.registrationStep ?? 1;
  const status = data.client.approvalStatus ?? "pending";

  if (step === 2 && status === "pending" && !data.client.emailVerified) {
    router.replace({pathname: "/(auth)/verify-contact", params: {kind: "email", next: "face"}});
    return;
  }
  if (status === "approved") {
    Toast.show({
      type: "success",
      text1: "Verified!",
      text2: message,
      position: "top",
      visibilityTime: 5_000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
  } else if (step < 2) {
    Toast.show({
      type: "info",
      text1: "Complete your profile to book",
      text2: "You can skip this step for now.",
      position: "top",
      visibilityTime: 5_000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
    router.replace("/(auth)/profile-register");
    return;
  } else if (step < 3) {
    Toast.show({
      type: "info",
      text1: "Face verification required to book",
      text2: "Verify your face when you are ready.",
      position: "top",
      visibilityTime: 5_000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
    router.replace("/(auth)/face-verification" as Href);
    return;
  } else if (status === "rejected") {
    router.replace("/(auth)/verification-rejected" as Href);
    return;
  } else {
    Toast.show({
      type: "info",
      text1: "Verification in progress",
      text2: "You can browse while we review your account.",
      position: "top",
      visibilityTime: 5_000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
  }

  router.replace("/(drawer)/book");
}
