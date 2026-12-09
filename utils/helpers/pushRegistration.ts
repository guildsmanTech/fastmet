import * as Notifications from "expo-notifications";
import {deleteItemAsync, getItemAsync} from "expo-secure-store";

export const PUSH_REGISTRATION_KEY = "push_registration";

export type PushRegistration = {
  token: string;
  userId: string;
};

export async function getPushRegistration() {
  const raw = await getItemAsync(PUSH_REGISTRATION_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as PushRegistration;
  } catch {
    return null;
  }
}

export async function clearPushRegistrationCache() {
  await deleteItemAsync(PUSH_REGISTRATION_KEY);
}

/**
 * On logout: reset the badge, and (when `dismissTray`) remove this account's
 * notifications from the tray. Forced logouts keep the tray, since the server
 * may have just pushed the reason (ban, unlink).
 */
export async function clearDeliveredNotifications(dismissTray: boolean) {
  await Notifications.setBadgeCountAsync(0).catch(() => {});
  if (dismissTray) {
    await Notifications.dismissAllNotificationsAsync().catch(() => {});
  }
}
