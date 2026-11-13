import {useServerNow} from "@/hooks/useServerNow";
import {
  NoShowBarState,
  NoShowBooking,
  noShowApplies,
  noShowBarState,
} from "@/utils/helpers/noShow";

/**
 * The driver no-show cancel bar's state, ticking every second while there is
 * a server cancel time to count down to. Uses the server-corrected clock and
 * re-reads it on return to the foreground (iOS pauses timers in the
 * background), so the button turns on when the server allows the cancel.
 */
export function useCancelBookingTimer(booking: NoShowBooking): NoShowBarState {
  const ticking = noShowApplies(booking) && !!booking.noShowCancelAt;
  const now = useServerNow(ticking);
  return noShowBarState(booking, now);
}
