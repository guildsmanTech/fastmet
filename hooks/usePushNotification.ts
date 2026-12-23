import {openUpdateFromPush} from "@/utils/helpers/appUpdateCheck";
import {
  registerForPushNotificationsAsync,
  requestNotificationPermission,
  savePushTokenToBackend,
  shouldPromptForNotificationPermission,
} from "@/hooks/pushToken";
import {refreshSupportSummary} from "@/queries/supportQueries";
import {handleNotificationEntry} from "@/utils/helpers/notificationRouting";
import * as Notifications from "expo-notifications";
import {useEffect, useRef, useState} from "react";
import {AppState, Platform} from "react-native";
import {useAuth} from "./useAuth";

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const type = notification.request.content.data?.type as string | undefined;
    const isForeground = AppState.currentState === "active";
    // Socket already shows these while the app is open (offers, and the
    // "still searching" toast when a pooling driver couldn't take it).
    const suppressBanner =
      isForeground &&
      (type === "driver_offer" ||
        type === "driver_offer_pooling" ||
        type === "pooling_released");

    return {
      shouldPlaySound: !suppressBanner,
      // iOS: the app is open, and the icon badge is cleared on open (below).
      shouldSetBadge: Platform.OS !== "ios",
      shouldShowBanner: !suppressBanner,
      shouldShowList: true,
    };
  },
});

function handleTap(data: Record<string, unknown>) {
  if (data.type === "app_update") {
    Notifications.clearLastNotificationResponse();
    void openUpdateFromPush();
    return;
  }
  handleNotificationEntry(data);
}

let coldStartResponse: Notifications.NotificationResponse | null = null;
let hasFetchedColdStart = false;

Notifications.addNotificationResponseReceivedListener((response) => {
  if (!hasFetchedColdStart) {
    coldStartResponse = response;
  }
});

Promise.resolve(Notifications.getLastNotificationResponse()).then(
  (response) => {
    hasFetchedColdStart = true;
    if (response && !coldStartResponse) {
      coldStartResponse = response;
    }
  },
);

export function usePushNotifications() {
  const [expoPushToken, setExpoPushToken] = useState<string | undefined>();
  const [notification, setNotification] = useState<
    Notifications.Notification | undefined
  >();
  const notificationListener = useRef<Notifications.EventSubscription | null>(
    null,
  );
  const responseListener = useRef<Notifications.EventSubscription | null>(null);
  const {isLoggedIn} = useAuth();

  // iOS keeps the icon badge (pushes carry badge: 1) until the app clears it.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const clearBadge = () => {
      Notifications.setBadgeCountAsync(0).catch(() => {});
    };
    clearBadge();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") clearBadge();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;

    void (async () => {
      const token = await registerForPushNotificationsAsync();
      if (token) {
        setExpoPushToken(token);
        await savePushTokenToBackend(token);
        return;
      }

      if (await shouldPromptForNotificationPermission()) {
        const granted = await requestNotificationPermission();
        if (granted) {
          const newToken = await registerForPushNotificationsAsync();
          setExpoPushToken(newToken);
          if (newToken) {
            await savePushTokenToBackend(newToken);
          }
        }
      }
    })();

    if (coldStartResponse) {
      handleTap(coldStartResponse.notification.request.content.data);
      coldStartResponse = null;
    }

    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        setNotification(notification);
        // A FastMet Support reply: refresh the floating button's badge.
        if (notification.request.content.data?.type === "support_message") {
          refreshSupportSummary();
        }
      });

    responseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data;
        handleTap(data);
      });

    return () => {
      notificationListener.current?.remove();
      notificationListener.current = null;
      responseListener.current?.remove();
      responseListener.current = null;
    };
  }, [isLoggedIn]);

  return {
    expoPushToken,
    notification,
  };
}
