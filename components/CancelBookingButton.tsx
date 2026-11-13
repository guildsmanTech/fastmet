import {useCancelBookingTimer} from "@/hooks/useCancelBookingTimer";
import {useSocket} from "@/sockets/context/SocketProvider";
import {Ionicons} from "@expo/vector-icons";
import React, {useEffect, useRef, useState} from "react";
import {ActivityIndicator, Alert, Pressable, Text, View} from "react-native";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {ensureSocketConnected} from "@/utils/helpers/socketConnection";
import {formatClockTime, NoShowBooking} from "@/utils/helpers/noShow";
import {formatCountdown} from "@/utils/helpers/waitingFee";

interface CancelBookingButtonProps {
  bookingId: string;
  /** The booking's no-show fields; the server sets the cancel time. */
  booking: NoShowBooking;
  onCancelled?: () => void;
}

/** Amber info row shown while the customer can't cancel yet. */
function WaitRow({children}: {children: React.ReactNode}) {
  return (
    <View className="px-5 py-3 bg-amber-50 border-t border-amber-100">
      <View className="flex-row gap-2 items-center">
        <Ionicons name="time-outline" size={20} color="#F59E0B" />
        <Text className="flex-1 text-sm text-amber-700">{children}</Text>
      </View>
    </View>
  );
}

export default function CancelBookingButton({
  bookingId,
  booking,
  onCancelled,
}: CancelBookingButtonProps) {
  const [isCancelling, setIsCancelling] = useState(false);
  const socket = useSocket();
  // Tears down the in-flight request's listeners and timeout.
  const stopRequestRef = useRef<(() => void) | null>(null);

  const state = useCancelBookingTimer(booking);

  // Unmounted mid-request (list refreshed, screen left): drop the listeners.
  useEffect(() => () => stopRequestRef.current?.(), []);

  const requestCancel = () => {
    if (stopRequestRef.current) return;
    // Alert, like this button's other errors.
    if (!ensureSocketConnected(socket, {inModal: true})) return;
    setIsCancelling(true);

    const handleSuccess = (payload?: {bookingId?: string}) => {
      // The customer's room gets every booking's cancellation.
      if (String(payload?.bookingId) !== String(bookingId)) return;
      stopRequest();

      Toast.show({
        type: "success",
        text1: "Booking Cancelled",
        text2:
          "You can report the driver as a no-show through the Customer Support page.",
        position: "top",
        topOffset: TOAST_TOP_OFFSET,
      });

      onCancelled?.();
    };

    // The server's `error` carries no booking id; while this request is in
    // flight it is the answer to it.
    const handleError = (error?: {text1?: string; text2?: string}) => {
      stopRequest();
      setIsCancelling(false);
      Alert.alert(
        error?.text1 || "Cannot cancel",
        error?.text2 || "Please try again",
      );
    };

    const timeout = setTimeout(() => {
      stopRequest();
      setIsCancelling(false);
      Alert.alert("Request timeout", "Please check your connection");
    }, 10000);

    const stopRequest = () => {
      clearTimeout(timeout);
      socket.off("bookingCancelled", handleSuccess);
      socket.off("error", handleError);
      stopRequestRef.current = null;
    };
    stopRequestRef.current = stopRequest;

    socket.on("bookingCancelled", handleSuccess);
    socket.on("error", handleError);
    socket.emit("cancelBookingRequest", {bookingId});
  };

  const handleCancel = () => {
    Alert.alert(
      "Cancel Booking - Driver No-Show",
      "Are you sure the driver is not showing up? This action cannot be undone.",
      [
        {text: "No, Wait Longer", style: "cancel"},
        {
          text: "Yes, Cancel",
          style: "destructive",
          onPress: requestCancel,
        },
      ],
    );
  };

  switch (state.kind) {
    case "hidden":
      return null;
    case "locked":
      return (
        <WaitRow>
          Your driver is finishing a priority delivery first. The no-show
          timer starts once they head to you.
        </WaitRow>
      );
    case "poolingWait":
      return (
        <WaitRow>
          Your driver is finishing earlier stops first. The no-show timer
          starts once they head to you.
        </WaitRow>
      );
    case "calculating":
      return <WaitRow>Working out when your driver should arrive…</WaitRow>;
    case "countdown":
      return (
        <WaitRow>
          You can cancel from{" "}
          <Text className="font-bold">{formatClockTime(state.cancelAtMs)}</Text>{" "}
          if your driver hasn&apos;t arrived ·{" "}
          <Text className="font-bold">{formatCountdown(state.remainingMs)}</Text>
        </WaitRow>
      );
    case "canCancel":
      break;
  }

  return (
    <View className="px-5 py-3 bg-red-50 border-t border-red-100">
      <Pressable
        onPress={handleCancel}
        disabled={isCancelling}
        className="flex-row gap-2 justify-center items-center py-3 bg-red-500 rounded-xl active:opacity-80"
      >
        {isCancelling ? (
          <ActivityIndicator color="white" />
        ) : (
          <>
            <Ionicons name="close-circle" size={20} color="white" />
            <Text className="font-bold text-white">
              Cancel - Driver No-Show
            </Text>
          </>
        )}
      </Pressable>
      <Text className="mt-2 text-xs text-center text-red-600">
        Your driver hasn&apos;t arrived in time. You can cancel as a no-show.
      </Text>
    </View>
  );
}
