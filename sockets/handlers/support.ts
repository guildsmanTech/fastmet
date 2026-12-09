import { markSupportRead } from "@/api/support";
import { TOAST_TOP_OFFSET } from "@/config/toastOffset";
import {
  addSupportMessageToCache,
  refreshSupport,
  setSupportUnreadInCache,
} from "@/queries/supportQueries";
import { useAppStore } from "@/store/useAppStore";
import type { SupportMessage } from "@/types/support";
import Toast from "react-native-toast-message";
import { Socket } from "socket.io-client";

const PREVIEW_MAX = 120;

function preview(message: SupportMessage) {
  const text = message.text.trim().replace(/\s+/g, " ");
  if (text) return text.length > PREVIEW_MAX ? `${text.slice(0, PREVIEW_MAX - 3)}...` : text;
  return message.image ? "Sent a photo" : "New message";
}

/**
 * Always-on support chat events. Messages from support (CSR replies and
 * automatic replies) update the open chat, the badge, and show a toast when
 * the chat isn't open. On (re)connect, the summary and history are refetched
 * so nothing sent while offline is missed.
 */
export const supportEvents = (socket: Socket) => {
  const onMessage = (data: { message: SupportMessage; unread: number }) => {
    if (!data?.message) return;
    addSupportMessageToCache(data.message);

    if (useAppStore.getState().activeSupportChat) {
      setSupportUnreadInCache(0);
      markSupportRead().catch(() => {});
      return;
    }

    setSupportUnreadInCache(data.unread);
    Toast.show({
      type: "supportMessage",
      text1: "FastMet Support",
      text2: preview(data.message),
      position: "top",
      visibilityTime: 5000,
      topOffset: TOAST_TOP_OFFSET,
    });
  };

  const onConnect = () => refreshSupport();

  socket.on("support:message", onMessage);
  socket.on("connect", onConnect);

  return () => {
    socket.off("support:message", onMessage);
    socket.off("connect", onConnect);
  };
};
