import {useSocket} from "@/sockets/context/SocketProvider";
import type {
  AutoAcceptUpdateFailedPayload,
  AutoAcceptUpdatedPayload,
} from "@/types/book";
import {useCallback, useEffect, useRef, useState} from "react";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {ensureSocketConnected} from "@/utils/helpers/socketConnection";

const RESPONSE_TIMEOUT_MS = 10_000;

/**
 * Turns auto accept on or off for one booking and tracks the reply. `onValue`
 * gets every confirmed value (from this device or another) and the current
 * value when a change is refused, so the switch never shows a state the server
 * doesn't have. List caches are patched by the global `autoAcceptUpdated`
 * handler.
 */
export function useAutoAccept(
  bookingId: string | undefined,
  onValue?: (autoAccept: boolean) => void,
) {
  const socket = useSocket();
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onValueRef = useRef(onValue);
  onValueRef.current = onValue;

  const settle = useCallback(() => {
    pendingRef.current = false;
    setPending(false);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  useEffect(() => {
    if (!bookingId) return;

    const onUpdated = (payload: AutoAcceptUpdatedPayload) => {
      if (payload.bookingId !== bookingId) return;
      settle();
      onValueRef.current?.(payload.autoAccept);
    };

    const onFailed = (payload: AutoAcceptUpdateFailedPayload) => {
      if (payload.bookingId && payload.bookingId !== bookingId) return;
      if (!pendingRef.current) return;
      settle();
      if (typeof payload.autoAccept === "boolean") {
        onValueRef.current?.(payload.autoAccept);
      }
      Toast.show({
        type: "error",
        text1:
          payload.code === "has_offers"
            ? "Offers waiting"
            : "Couldn't change auto accept",
        text2: payload.message,
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    socket.on("autoAcceptUpdated", onUpdated);
    socket.on("autoAcceptUpdateFailed", onFailed);
    return () => {
      socket.off("autoAcceptUpdated", onUpdated);
      socket.off("autoAcceptUpdateFailed", onFailed);
    };
  }, [bookingId, socket, settle]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const submit = useCallback(
    (enabled: boolean) => {
      if (!bookingId || pendingRef.current) return;
      if (!ensureSocketConnected(socket)) return;
      pendingRef.current = true;
      setPending(true);
      socket.emit("setAutoAccept", {bookingId, enabled});
      timeoutRef.current = setTimeout(() => {
        if (!pendingRef.current) return;
        settle();
        Toast.show({
          type: "error",
          text1: "No response",
          text2: "Check your connection and try again.",
          position: "top",
          visibilityTime: 4_000,
          topOffset: TOAST_TOP_OFFSET,
        });
      }, RESPONSE_TIMEOUT_MS);
    },
    [bookingId, socket, settle],
  );

  return {submit, pending};
}
