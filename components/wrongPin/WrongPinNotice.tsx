import {useServerNow} from "@/hooks/useServerNow";
import {useWrongPinPromptStore} from "@/store/useWrongPinPromptStore";
import type {Booking, WrongPinReport, WrongPinStage} from "@/types/book";
import {formatPhp} from "@/utils/helpers/feeProof";
import {formatCountdown} from "@/utils/helpers/waitingFee";
import {
  isOpenWrongPin,
  placeWord,
  WRONG_PIN_STAGES,
} from "@/utils/helpers/wrongPin";
import {Ionicons} from "@expo/vector-icons";
import {Pressable, Text, View} from "react-native";

type Props = {booking: Pick<Booking, "_id" | "status" | "wrongPin">};

/**
 * Wrong pin state on the booking card: an open report with its action (the
 * same prompt as WrongPinGate), or the stop that was moved and its fee.
 */
export default function WrongPinNotice({booking}: Props) {
  if (booking.status !== "active" && booking.status !== "picked_up")
    return null;
  const rows = WRONG_PIN_STAGES.flatMap((stage) => {
    const report = booking.wrongPin?.[stage];
    if (!report) return [];
    if (isOpenWrongPin(report) || report.status === "repinned") {
      return [{stage, report}];
    }
    return [];
  });
  if (rows.length === 0) return null;

  return (
    <View className="gap-2 mt-2">
      {rows.map(({stage, report}) =>
        isOpenWrongPin(report) ? (
          <OpenRow
            key={stage}
            bookingId={booking._id}
            stage={stage}
            report={report}
          />
        ) : (
          <RepinnedRow key={stage} stage={stage} report={report} />
        ),
      )}
    </View>
  );
}

function OpenRow({
  bookingId,
  stage,
  report,
}: {
  bookingId: string;
  stage: WrongPinStage;
  report: WrongPinReport;
}) {
  const show = useWrongPinPromptStore((state) => state.show);
  const place = placeWord(stage);
  const awaitingClient = report.status === "awaiting_client";
  const now = useServerNow(awaitingClient);
  const msLeft = Date.parse(report.clientReplyBy) - now;

  let title: string;
  let detail: string;
  let action: {label: string; step: "ask" | "map"};
  if (awaitingClient) {
    title = `Your driver can't find the ${place}`;
    detail =
      msLeft > 0
        ? `Move the pin or tell us it's correct within ${formatCountdown(msLeft)}.`
        : "Support will decide now. You can still move the pin.";
    action = {label: "Answer now", step: "ask"};
  } else if (report.status === "awaiting_repin") {
    title = `Move your ${place} pin`;
    detail =
      "Support found the pin in the wrong place. Your driver waits for the new pin.";
    action = {label: "Move the pin", step: "map"};
  } else {
    title = `Support is checking the ${place} pin`;
    detail = "Your driver waits for support. You can still move the pin.";
    action = {label: "Move the pin", step: "map"};
  }

  return (
    <View className="gap-2 px-3 py-2.5 bg-amber-50 rounded-lg border border-amber-200">
      <View className="flex-row gap-2 items-start">
        <Ionicons name="location-outline" size={16} color="#B45309" />
        <View className="flex-1">
          <Text className="text-xs font-bold text-amber-900">{title}</Text>
          <Text className="text-xs text-amber-800">{detail}</Text>
        </View>
      </View>
      <Pressable
        onPress={() => show({bookingId, stage, step: action.step})}
        className="items-center py-2 rounded-lg bg-lightPrimary active:bg-darkPrimary"
        hitSlop={4}
      >
        <Text className="text-sm font-bold text-white">{action.label}</Text>
      </Pressable>
    </View>
  );
}

function RepinnedRow({
  stage,
  report,
}: {
  stage: WrongPinStage;
  report: WrongPinReport;
}) {
  const repin = report.repin;
  if (!repin) return null;
  const place = placeWord(stage);
  const feeText =
    repin.fee <= 0
      ? null
      : repin.collect === "client_fee"
        ? `Re-pin fee ${formatPhp(repin.fee)}: pay it to FastMet in the app.`
        : `Re-pin fee ${formatPhp(repin.fee)}: added to the amount for your driver.`;

  return (
    <View className="flex-row gap-2 items-start px-3 py-2 bg-sky-50 rounded-lg border border-sky-200">
      <Ionicons name="navigate-outline" size={16} color="#0369A1" />
      <View className="flex-1">
        <Text className="text-xs font-bold text-sky-900">
          {repin.by === "admin" ? "Support moved" : "You moved"} the {place} pin
        </Text>
        {!!repin.to?.name && (
          <Text className="text-xs text-sky-800" numberOfLines={1}>
            New {place}: {repin.to.name}
          </Text>
        )}
        {!!feeText && <Text className="text-xs text-sky-800">{feeText}</Text>}
      </View>
    </View>
  );
}
