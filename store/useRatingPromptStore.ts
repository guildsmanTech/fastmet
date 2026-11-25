import {create} from "zustand";

/**
 * A booking that just completed and should ask for a rating. Set by the
 * `bookingCompleted` socket handler; the Completed tab opens the rating sheet
 * once the booking is in its list, then clears it. Not persisted: a missed
 * prompt still leaves the "Rate driver" button on the card.
 */
interface RatingPromptStore {
  bookingId: string | null;
  promptRating: (bookingId: string) => void;
  clearRatingPrompt: () => void;
}

export const useRatingPromptStore = create<RatingPromptStore>((set) => ({
  bookingId: null,
  promptRating: (bookingId) => set({bookingId}),
  clearRatingPrompt: () => set({bookingId: null}),
}));
