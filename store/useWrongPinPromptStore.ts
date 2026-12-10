import type {WrongPinStage} from "@/types/book";
import {create} from "zustand";

export type WrongPinPrompt = {
  bookingId: string;
  stage: WrongPinStage;
  /** `ask`: the driver's report and the choices; `map`: move the pin. */
  step: "ask" | "map";
};

interface WrongPinPromptStore {
  prompt: WrongPinPrompt | null;
  /** promptKey values the client closed: not shown again by a live update. */
  dismissed: ReadonlySet<string>;
  show: (prompt: WrongPinPrompt) => void;
  setStep: (step: WrongPinPrompt["step"]) => void;
  /** Closes; with a key, a live update for the same report state won't reopen it. */
  close: (dismissKey?: string) => void;
  /** Closes the prompt if it is about this booking. */
  closeForBooking: (bookingId: string) => void;
}

/**
 * The wrong pin prompt shown by `WrongPinGate` over any screen: opened by
 * the `wrongPinUpdated` socket event when the client must answer, and by the
 * booking card's buttons. Not persisted: the card keeps offering it.
 */
export const useWrongPinPromptStore = create<WrongPinPromptStore>()((set) => ({
  prompt: null,
  dismissed: new Set(),
  show: (prompt) => set({prompt}),
  setStep: (step) =>
    set((state) => (state.prompt ? {prompt: {...state.prompt, step}} : state)),
  close: (dismissKey) =>
    set((state) => ({
      prompt: null,
      dismissed: dismissKey
        ? new Set([...state.dismissed, dismissKey])
        : state.dismissed,
    })),
  closeForBooking: (bookingId) =>
    set((state) =>
      state.prompt?.bookingId === bookingId ? {prompt: null} : state,
    ),
}));
