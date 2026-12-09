import { ChatSurface } from "@/types/chat";
import { StateCreator } from "zustand";

export type ActiveChat = { conversationId: string; surface: ChatSurface };

export interface ChatSlice {
  unreadConversationsCount: number;
  setUnreadConversationsCount: (count: number) => void;
  /** The chat currently open on screen, if any (set by useChatRoom). */
  activeChat: ActiveChat | null;
  setActiveChat: (chat: ActiveChat | null) => void;
  /** The FastMet Support chat is open and in the foreground (not persisted). */
  activeSupportChat: boolean;
  setActiveSupportChat: (active: boolean) => void;
  /** The floating support button is tucked into the screen edge (persisted). */
  supportFabCollapsed: boolean;
  setSupportFabCollapsed: (collapsed: boolean) => void;
}

export const createChatSlice: StateCreator<ChatSlice> = (set) => ({
  unreadConversationsCount: 0,
  activeChat: null,
  activeSupportChat: false,
  supportFabCollapsed: false,
  setUnreadConversationsCount: (count: number) => {
    set({ unreadConversationsCount: count });
  },
  setActiveChat: (chat: ActiveChat | null) => {
    set({ activeChat: chat });
  },
  setActiveSupportChat: (active: boolean) => {
    set({ activeSupportChat: active });
  },
  setSupportFabCollapsed: (collapsed: boolean) => {
    set({ supportFabCollapsed: collapsed });
  },
});
