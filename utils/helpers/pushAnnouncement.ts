import {usePushAnnouncementStore} from "@/store/usePushAnnouncementStore";
import * as Notifications from "expo-notifications";

/** `data.type` of an admin push announcement (backend pushAnnouncementWorker). */
export const PUSH_ANNOUNCEMENT_TYPE = "push_announcement";

let lastShownId: string | null = null;

/**
 * Opens a tapped push announcement in `PushAnnouncementViewer`. The title and
 * body come from the push itself, so it works logged out and for any account
 * status, before the router has settled.
 */
function showPushAnnouncement(
  response: Notifications.NotificationResponse,
): void {
  const {notification} = response;
  const {content, identifier} = notification.request;
  if (content.data?.type !== PUSH_ANNOUNCEMENT_TYPE) return;

  // The listener and getLastNotificationResponse both report a cold-start tap.
  if (identifier === lastShownId) return;
  lastShownId = identifier;

  usePushAnnouncementStore.getState().show({
    title: content.title ?? "",
    body: content.body ?? "",
    receivedAt: notification.date,
  });

  // A JS or OTA reload would otherwise get this tap again and reopen it.
  Notifications.clearLastNotificationResponse();
}

// Module level, so taps are caught whether or not the user is logged in
// (usePushNotifications only listens while logged in).
Notifications.addNotificationResponseReceivedListener(showPushAnnouncement);

Promise.resolve(Notifications.getLastNotificationResponse()).then(
  (response) => {
    if (response) showPushAnnouncement(response);
  },
);
