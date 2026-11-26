import { useAppStore } from "@/store/useAppStore";
import type { SupportBookingRef } from "@/types/support";
import type { Href } from "expo-router";
import { pushOnce } from "./navigation";

// app/(root_screens)/support-chat.tsx. Cast until the dev server regenerates
// the typed-routes file with the new screen.
const SUPPORT_CHAT_PATH = "/(root_screens)/support-chat";

/**
 * Opens the FastMet Support chat, optionally about one of the client's
 * bookings ("Get help with this booking"). Without a booking it is a no-op
 * when the chat is already open.
 */
export function openSupportChat(booking?: SupportBookingRef) {
  if (!booking) {
    if (useAppStore.getState().activeSupportChat) return;
    pushOnce(SUPPORT_CHAT_PATH as Href);
    return;
  }
  pushOnce({
    pathname: SUPPORT_CHAT_PATH,
    params: { bookingId: booking.bookingId, bookingRef: booking.bookingRef },
  } as unknown as Href);
}
