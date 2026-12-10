import {queryClient} from "@/lib/queryClient";
import {useWrongPinPromptStore} from "@/store/useWrongPinPromptStore";
import type {
  Booking,
  WrongPinReport,
  WrongPinStage,
  WrongPinState,
  WrongPinUpdatedPayload,
} from "@/types/book";
import {noteServerNow} from "@/utils/helpers/serverClock";
import {
  mergeStop,
  needsClientAction,
  placeWord,
  promptKey,
} from "@/utils/helpers/wrongPin";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import Toast from "react-native-toast-message";
import {Socket} from "socket.io-client";
import {patchActiveBooking} from "./booking";

/**
 * Applies a wrong pin change (a socket update or a REST answer) to the cached
 * booking: both reports, the moved stop, the re-pin fee, the arrivals and
 * the waiting clocks.
 */
export function applyWrongPinState(state: WrongPinState): void {
  noteServerNow(state.serverNow);
  patchActiveBooking(state.bookingId, (booking) => ({
    ...booking,
    wrongPin: state.wrongPin,
    pickUp: mergeStop(booking.pickUp, state.pickUp),
    dropOff: mergeStop(booking.dropOff, state.dropOff),
    wrongPinFee: state.wrongPinFee,
    arrivedAtPickUp: state.arrivedAtPickUp,
    arrivedAtDropOff: state.arrivedAtDropOff,
    ...(state.waitingFee ? {waitingFee: state.waitingFee} : {}),
  }));
}

/** The cached report before this update; undefined when the booking isn't cached. */
function cachedReport(
  bookingId: string,
  stage: WrongPinStage,
): WrongPinReport | null | undefined {
  const single = queryClient.getQueryData<Booking>(["userBooking", bookingId]);
  if (single) return single.wrongPin?.[stage] ?? null;
  for (const [, data] of queryClient.getQueriesData<{
    pages?: {bookings?: Booking[]}[];
  }>({queryKey: ["userBookings", "active"]})) {
    for (const page of data?.pages ?? []) {
      const booking = page.bookings?.find((b) => b._id === bookingId);
      if (booking) return booking.wrongPin?.[stage] ?? null;
    }
  }
  return undefined;
}

/** Toast for a change the client didn't make, or null. */
function changeToast(
  report: WrongPinReport,
  stage: WrongPinStage,
): {title: string; text: string} | null {
  const place = placeWord(stage);
  switch (report.status) {
    case "in_review":
      return report.reviewReason === "no_reply"
        ? {
            title: `Support is checking the ${place} pin`,
            text: "There was no answer in time, so support will decide. You can still move the pin.",
          }
        : null;
    case "rejected":
      return {
        title: `Your ${place} pin is correct`,
        text: "Support checked it. Your driver will continue to it.",
      };
    case "repinned":
      return report.repin?.by === "admin"
        ? {
            title: `Support moved your ${place} pin`,
            text: report.repin.to?.name
              ? `New ${place}: ${report.repin.to.name}.`
              : `Your driver is going to the new ${place}.`,
          }
        : null;
    case "withdrawn":
      return {
        title: "Driver found the place",
        text: `Your driver withdrew the ${place} pin report.`,
      };
    default:
      return null;
  }
}

/**
 * `wrongPinUpdated`: a report on one of the client's bookings changed. Patches
 * the booking live, asks the client when they must answer, and tells them
 * about changes they didn't make.
 */
export const wrongPinUpdated = (socket: Socket) => {
  const handler = (payload: WrongPinUpdatedPayload) => {
    if (!payload?.bookingId || !payload.wrongPin) return;
    const {bookingId, stage} = payload;
    const report = payload.wrongPin[stage];
    const before = cachedReport(bookingId, stage);
    applyWrongPinState(payload);
    if (!report) return;

    const live = payload.status === "active" || payload.status === "picked_up";
    const prompts = useWrongPinPromptStore.getState();
    if (live && needsClientAction(report)) {
      const open = prompts.prompt;
      const key = promptKey(bookingId, stage, report);
      // Never interrupt another prompt; the booking card offers this one.
      if (!open && !prompts.dismissed.has(key)) {
        prompts.show({bookingId, stage, step: "ask"});
      }
      return;
    }

    if (before === undefined || before?.status === report.status) return;
    const toast = changeToast(report, stage);
    if (!toast) return;
    Toast.show({
      type: "info",
      text1: toast.title,
      text2: toast.text,
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 6000,
    });
  };
  socket.on("wrongPinUpdated", handler);
  return () => socket.off("wrongPinUpdated", handler);
};
