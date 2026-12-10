import {getBookingById, getBookingOffers} from "@/api/book";
import {queryClient} from "@/lib/queryClient";
import {invalidateFees} from "@/queries/feeQueries";
import {PENDING_REPORTS_AGAINST_ME_KEY} from "@/queries/reportQueries";
import {useAppStore} from "@/store/useAppStore";
import {useWrongPinPromptStore} from "@/store/useWrongPinPromptStore";
import {actionableStage} from "@/utils/helpers/wrongPin";
import {pushOnce} from "@/utils/helpers/navigation";
import {openFeeScreen} from "@/utils/helpers/fees";
import {openChat} from "@/utils/helpers/openChat";
import {openSupportChat} from "@/utils/helpers/openSupportChat";
import {PUSH_ANNOUNCEMENT_TYPE} from "@/utils/helpers/pushAnnouncement";
import {isAxiosError} from "axios";
import {router, type Href} from "expo-router";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

type NotificationData = Record<string, unknown> | undefined | null;

const ENDED_BOOKING_TAB: Record<string, Href> = {
  completed: "/(drawer)/(tabs)/request?tab=completed",
  cancelled: "/(drawer)/(tabs)/request?tab=cancelled",
};

/**
 * A driver offer push can be tapped long after the search ended, so open what
 * fits the booking now: the search, its live map, or the request list.
 */
async function openOfferedBooking(
  bookingId: string,
  type: "asap" | "pooling",
): Promise<void> {
  let status: string | undefined;
  try {
    ({status} = await getBookingOffers(bookingId));
  } catch (err) {
    if (isAxiosError(err) && err.response?.status === 404) {
      Toast.show({
        type: "error",
        text1: "Booking unavailable",
        text2: "This booking no longer exists.",
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
      return;
    }
    // Offline: the search screen re-checks the booking on its own.
  }

  try {
    if (
      status === "active" ||
      status === "picked_up" ||
      status === "need_continuance"
    ) {
      pushOnce({
        pathname: "/(root_screens)/booking/viewOnMap",
        params: {bookingId},
      });
      return;
    }

    const endedTab = status ? ENDED_BOOKING_TAB[status] : undefined;
    if (endedTab) {
      Toast.show({
        type: "info",
        text1:
          status === "completed" ? "Booking completed" : "Booking cancelled",
        text2: "This driver offer is no longer available.",
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
      router.dismissTo(endedTab);
      return;
    }

    // Still searching, being verified (on hold), or waiting for the
    // pooling trip to start.
    pushOnce({
      pathname: "/(root_screens)/booking/searchingDriver",
      params: {bookingId, type, ...(status === "on_hold" ? {onHold: "1"} : {})},
    });
  } catch {
    // navigation not ready — ignore
  }
}

/**
 * CLIENT APP - Push Notification Routing Handler
 *
 * This function handles all push notification taps and routes to the appropriate screen.
 * See NOTIFICATION_ROUTING_GUIDE.md in backend for how to add new routes.
 *
 * Current supported targets:
 * - "searchingDriver": Driver offer (or auto accept took one); opens the
 *   search while it's running, otherwise the booking's live map or the
 *   request list
 * - "chat": Navigate to the conversation
 * - "supportChat": Open the FastMet Support chat
 * - "reportDetail": Navigate to a filed or received report
 * - "clientFee": The fee payment screen (cargo misdeclaration or re-pin fee)
 * - default: Navigate to generic notification viewer
 */
function reportIdFrom(data: NotificationData): string | undefined {
  if (!data) return;
  if (typeof data.reportId === "string" && data.reportId) return data.reportId;
  const nested = data.data as Record<string, unknown> | undefined;
  return typeof nested?.reportId === "string" ? nested.reportId : undefined;
}

export function navigateToReportDetail(reportId: string): void {
  if (!reportId) return;

  void queryClient.invalidateQueries({queryKey: ["reports"]});
  void queryClient.invalidateQueries({queryKey: ["report", reportId]});
  void queryClient.invalidateQueries({queryKey: PENDING_REPORTS_AGAINST_ME_KEY});

  setTimeout(() => {
    try {
      pushOnce({
        pathname: "/(root_screens)/reportDetail",
        params: {reportId},
      });
    } catch {
      // navigation not ready — ignore
    }
  }, 0);
}

/**
 * A wrong pin push: asks the client right away if the report still waits for
 * them. The live map behind it shows the report either way.
 */
async function promptWrongPin(bookingId: string): Promise<void> {
  try {
    const booking = await queryClient.fetchQuery({
      queryKey: ["userBooking", bookingId],
      queryFn: () => getBookingById(bookingId),
    });
    const stage = actionableStage(booking);
    const prompts = useWrongPinPromptStore.getState();
    if (stage && !prompts.prompt) {
      prompts.show({bookingId, stage, step: "ask"});
    }
  } catch (err) {
    console.warn("[wrongPin] could not load the booking for the prompt", {
      bookingId,
      err,
    });
  }
}

export function handleNotificationEntry(
  data: NotificationData,
  options: {navigate?: boolean} = {navigate: true},
): void {
  if (!data || !options.navigate) return;

  const target = data.target as string | undefined;

  const type = data.type as string | undefined;

  // Admin push announcement: PushAnnouncementViewer shows it (pushAnnouncement.ts).
  if (type === PUSH_ANNOUNCEMENT_TYPE) return;

  // Driver offer notification → the search, or wherever the booking is now
  if (target === "searchingDriver") {
    const bookingId = data.bookingId as string | undefined;
    if (bookingId) {
      // pooling_released: the pooling driver couldn't take it; still searching.
      void openOfferedBooking(
        bookingId,
        type === "driver_offer_pooling" ||
          type === "pooling_released" ||
          type === "driver_auto_accepted_pooling"
          ? "pooling"
          : "asap",
      );
    }
    return;
  }
  // Waiting fee, continuance and wrong pin updates → the booking's live map
  // (it leaves on its own if the booking has ended since).
  const mapBookingTypes = new Set([
    "waiting_fee_started",
    "waiting_fee_waived",
    "booking_needs_continuance",
    "driver_reassigned",
    "continuance_handover_completed",
    "wrong_pin_reported",
    "wrong_pin_approved",
    "wrong_pin_rejected",
    "wrong_pin_repinned",
  ]);
  if (type && mapBookingTypes.has(type)) {
    const bookingId = data.bookingId as string | undefined;
    if (bookingId && (type === "wrong_pin_reported" || type === "wrong_pin_approved")) {
      void promptWrongPin(bookingId);
    }
    if (bookingId) {
      setTimeout(() => {
        try {
          pushOnce({
            pathname: "/(root_screens)/booking/viewOnMap",
            params: {bookingId},
          });
        } catch {
          // navigation not ready — ignore
        }
      }, 0);
    }
    return;
  }
  if (target === "reportDetail" || type === "report" || type === "report_reply" || type === "report_resolution") {
    const reportId = reportIdFrom(data);
    if (reportId) navigateToReportDetail(reportId);
    return;
  }

  // Fee due / proof rejected / paid / waived → the fee screen, which shows
  // whatever state the fee is in now.
  if (target === "clientFee") {
    const feeId = data.feeId as string | undefined;
    if (feeId) {
      invalidateFees();
      setTimeout(() => {
        try {
          openFeeScreen(feeId);
        } catch {
          // navigation not ready — ignore
        }
      }, 0);
    }
    return;
  }

  if (target === "supportChat") {
    setTimeout(() => {
      try {
        openSupportChat();
      } catch {
        // navigation not ready — ignore
      }
    }, 0);
    return;
  }

  if (target === "chat") {
    const conversationId = data.conversationId as string | undefined;
    if (conversationId) {
      setTimeout(() => {
        try {
          openChat(conversationId);
        } catch {
          // navigation not ready — ignore
        }
      }, 0);
    }
    return;
  }

  // Ban decisions go to a signed-out phone and aren't stored notifications.
  // Sign-in shows the ban screen (with the appeal result) or lets them in.
  if (type === "ban_appeal_denied" || type === "account_ban_lifted") {
    if (useAppStore.getState().token) return;
    setTimeout(() => {
      try {
        router.replace("/(auth)/auth");
      } catch {
        // navigation not ready — ignore
      }
    }, 0);
    return;
  }

  // Default notification viewer for other types
  const notificationId =
    (data.notificationId as string | undefined) ??
    (data._id as string | undefined);

  if (!notificationId) return;

  // Defer so the router/layout is mounted on cold start.
  setTimeout(() => {
    try {
      pushOnce({
        pathname: "/(root_screens)/notifViewer",
        params: {notificationId},
      });
    } catch {
      // navigation not ready — ignore
    }
  }, 0);
}
