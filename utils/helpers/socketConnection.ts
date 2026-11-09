import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {canDetectConnectivity, isDeviceOffline} from "@/lib/connectivity";
import {Alert} from "react-native";
import Toast from "react-native-toast-message";
import type {Socket} from "socket.io-client";

/** What to tell the user when the socket isn't connected. */
function notConnectedText(): {title: string; message: string} {
  // The phone is online, so the socket is only (re)connecting, e.g. right
  // after the app returns from the background.
  if (canDetectConnectivity && !isDeviceOffline()) {
    return {title: "Connecting…", message: "Please try again in a moment."};
  }
  return {
    title: "You're offline",
    message: "Check your connection and try again.",
  };
}

export const showNotConnectedToast = () => {
  const {title, message} = notConnectedText();
  Toast.show({
    type: "error",
    text1: title,
    text2: message,
    position: "top",
    visibilityTime: 5_000,
    topOffset: TOAST_TOP_OFFSET,
  });
};

/**
 * socket.io queues an emit made while disconnected and sends it on the next
 * reconnect, long after the screen has given up on it (a booking or a cancel
 * would then go through after the user was told it failed). Check this right
 * before a user action: it goes out now or not at all.
 *
 * `inModal`: the action is tapped inside an RN Modal, which covers the app's
 * toasts, so tell the user with a native alert instead.
 */
export function ensureSocketConnected(
  socket: Socket,
  {inModal = false}: {inModal?: boolean} = {},
): boolean {
  if (socket.connected) return true;
  if (inModal) {
    const {title, message} = notConnectedText();
    Alert.alert(title, message);
  } else {
    showNotConnectedToast();
  }
  return false;
}

/**
 * Resolves true once the socket is connected, or false after `timeoutMs`.
 * Covers a short reconnect (token refresh, network switch) without queueing.
 */
export function waitForSocketConnection(
  socket: Socket,
  timeoutMs: number,
): Promise<boolean> {
  if (socket.connected) return Promise.resolve(true);

  return new Promise((resolve) => {
    const onConnect = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      socket.off("connect", onConnect);
      resolve(socket.connected);
    }, timeoutMs);
    socket.once("connect", onConnect);
  });
}
