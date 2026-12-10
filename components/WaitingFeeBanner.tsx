import {useServerNow} from "@/hooks/useServerNow";
import type {Booking} from "@/types/book";
import {
  formatCountdown,
  getLiveWaitingState,
  maxChargePerStop,
  runningWaitingStage,
  waitingFeeTotal,
} from "@/utils/helpers/waitingFee";
import {isOpenWrongPin} from "@/utils/helpers/wrongPin";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Text, View} from "react-native";

type Props = {
  booking: Pick<
    Booking,
    "status" | "waitingFeeTerms" | "waitingFee" | "paidBy" | "wrongPin"
  >;
  /** Smaller layout for list cards. */
  compact?: boolean;
};

/**
 * Live waiting fee for a booking whose driver is waiting at a stop: free time
 * left, then the fee so far and the time to the next charge. Shows when the
 * driver paused or waived it. After a stop is done it shows the fee already
 * added. Renders nothing without a waiting fee.
 */
export default function WaitingFeeBanner({booking, compact = false}: Props) {
  const running = runningWaitingStage(booking);
  const ticking =
    !!running && !running.clock.pausedAt && !running.clock.waivedAt;
  const now = useServerNow(ticking);
  const finalTotal = waitingFeeTotal(booking.waitingFee);

  const shape = compact
    ? "flex-row gap-2 items-start px-3 py-2 mt-2 rounded-lg border"
    : "flex-row gap-2 items-start px-3 py-2.5 rounded-xl border";
  const amber = `${shape} border-amber-200 bg-amber-50`;
  const gray = `${shape} border-gray-200 bg-gray-50`;

  if (!running || !booking.waitingFeeTerms) {
    if (
      finalTotal <= 0 ||
      (booking.status !== "active" && booking.status !== "picked_up")
    ) {
      return null;
    }
    return (
      <View className={amber}>
        <Ionicons name="receipt-outline" size={16} color="#B45309" />
        <Text className="flex-1 text-xs text-amber-800">
          Waiting fee so far:{" "}
          <Text className="font-bold">₱{finalTotal}</Text> (added to your fare)
        </Text>
      </View>
    );
  }

  const terms = booking.waitingFeeTerms;
  // Paused: `now` stopped ticking, maybe just before the pause; read the
  // clock at the pause itself.
  const pausedAt = running.clock.pausedAt
    ? Date.parse(running.clock.pausedAt)
    : NaN;
  const at = Number.isFinite(pausedAt) ? Math.max(now, pausedAt) : now;
  const state = getLiveWaitingState(terms, running.clock, at);
  const place = running.stage === "pickup" ? "pickup" : "drop-off";
  const earlier = running.stage === "dropoff" ? finalTotal : 0;
  const receiverPays =
    running.stage === "dropoff" && booking.paidBy !== "receiver";

  const earlierLine =
    earlier > 0 ? (
      <Text
        className={`text-xs ${state.phase === "waived" || state.paused ? "text-gray-700" : "text-amber-800"}`}
      >
        Pickup waiting fee: ₱{earlier}.
      </Text>
    ) : null;

  if (state.phase === "waived") {
    return (
      <View className={gray}>
        <Ionicons name="checkmark-circle-outline" size={16} color="#15803D" />
        <View className="flex-1">
          <Text className="text-xs font-bold text-gray-800">
            Waiting fee waived
          </Text>
          <Text className="text-xs text-gray-700">
            Your driver won&apos;t charge for waiting at the {place}.
          </Text>
          {earlierLine}
        </View>
      </View>
    );
  }

  let title: string;
  let detail: string;
  if (state.paused && isOpenWrongPin(booking.wrongPin?.[running.stage])) {
    title = `Waiting fee paused at the ${place}`;
    detail = "Paused while the pin is checked. Nothing is added meanwhile.";
  } else if (state.paused) {
    title = `Waiting fee paused at the ${place}`;
    detail =
      state.phase === "free"
        ? `Your driver paused it. Free waiting left: ${formatCountdown(state.freeMsLeft)}.`
        : `Your driver paused it at ₱${state.amount}. Nothing is added while paused.`;
  } else if (state.phase === "free") {
    title = `Driver is waiting at the ${place}`;
    detail = `Free waiting: ${formatCountdown(state.freeMsLeft)} left, then ₱${terms.amount} every ${terms.intervalMinutes} min.`;
  } else if (state.phase === "charging") {
    title = `Waiting fee: ₱${state.amount}`;
    detail = `+₱${terms.amount} in ${formatCountdown(state.msToNextCharge ?? 0)} · max ₱${maxChargePerStop(terms)} at this stop.`;
  } else {
    title = `Waiting fee: ₱${state.amount}`;
    detail = "Maximum reached for this stop.";
  }

  const tone = state.paused ? "text-gray-800" : "text-amber-800";
  return (
    <View className={state.paused ? gray : amber}>
      <Ionicons
        name={state.paused ? "pause-circle-outline" : "time-outline"}
        size={16}
        color={state.paused ? "#4B5563" : "#B45309"}
      />
      <View className="flex-1">
        <Text className={`text-xs font-bold ${tone}`}>{title}</Text>
        <Text className={`text-xs ${tone}`}>{detail}</Text>
        {earlierLine}
        {receiverPays && (
          <Text className={`text-xs font-semibold ${tone}`}>
            The receiver pays the drop-off waiting fee.
          </Text>
        )}
      </View>
    </View>
  );
}
