import {create} from "zustand";

export type UpgradePrompt = {
  bookingId: string;
  /** ISO end of the upgrade window. */
  until: string;
};

interface UpgradePromptStore {
  prompt: UpgradePrompt | null;
  show: (prompt: UpgradePrompt) => void;
  close: () => void;
}

/**
 * The upgrade choice shown by `UpgradePromptGate` right after a driver
 * cancels for a cargo misdeclaration. Not persisted: the Cancelled tab and
 * the report keep offering it until the window ends.
 */
export const useUpgradePromptStore = create<UpgradePromptStore>()((set) => ({
  prompt: null,
  show: (prompt) => set({prompt}),
  close: () => set({prompt: null}),
}));
