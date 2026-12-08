import {create} from "zustand";

export type PushAnnouncement = {
  title: string;
  body: string;
  /** When the device received the push (ms epoch). */
  receivedAt: number;
};

interface PushAnnouncementStore {
  announcement: PushAnnouncement | null;
  show: (announcement: PushAnnouncement) => void;
  close: () => void;
}

/**
 * The admin push announcement the user tapped, shown by
 * `PushAnnouncementViewer`. Tap only: nothing is saved, so it is not persisted.
 */
export const usePushAnnouncementStore = create<PushAnnouncementStore>()(
  (set) => ({
    announcement: null,
    show: (announcement) => set({announcement}),
    close: () => set({announcement: null}),
  }),
);
