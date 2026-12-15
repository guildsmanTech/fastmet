import {
  ACCOUNT_DEACTIVATED_ROUTE,
  accountBannedRoute,
  DEVICE_BANNED_ROUTE,
} from "@/constants/routes";
import {router} from "expo-router";

interface AuthGuardContext {
  deviceId?: string;
  phoneNumber?: string;
}

export function routeAuthGuardError(
  error: {response?: {status?: number; data?: Record<string, unknown>}},
  context: AuthGuardContext = {},
): boolean {
  const status = error.response?.status;
  const data = error.response?.data;

  if (status !== 403) return false;

  // Account ban outranks every other restriction (same order as the server).
  if (data?.accountBanned) {
    router.replace(accountBannedRoute(data, context.phoneNumber));
    return true;
  }

  if (data?.deviceBanned) {
    router.replace(DEVICE_BANNED_ROUTE);
    return true;
  }

  if (data?.deviceBlocked) {
    router.push({
      pathname: "/(auth)/device-blocked",
      params: {
        deviceId: context.deviceId ?? "",
        phoneNumber: context.phoneNumber ?? "",
        requestStatus: (data.requestStatus as string) ?? "none",
        adminNote: (data.adminNote as string) ?? "",
        registeredPhoneMasked: (data.registeredPhoneMasked as string) ?? "",
      },
    });
    return true;
  }

  if (data?.accountDeactivated) {
    router.replace(ACCOUNT_DEACTIVATED_ROUTE);
    return true;
  }

  if (data?.accountSuspended) {
    router.replace({
      pathname: "/(auth)/account-suspended",
      params: {
        suspendedUntil: (data.suspendedUntil as string) ?? "",
        suspensionReason: (data.suspensionReason as string) ?? "",
      },
    });
    return true;
  }

  return false;
}
