import { fetchSupportMessages, fetchSupportSummary } from "@/api/support";
import { queryClient } from "@/lib/queryClient";
import type {
  SupportMessage,
  SupportMessagesPage,
  SupportSummary,
} from "@/types/support";
import {
  InfiniteData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";

export const supportKeys = {
  all: ["support"] as const,
  summary: ["support", "summary"] as const,
  messages: ["support", "messages"] as const,
};

/**
 * Button visibility, badge and hours. Refreshed by the support socket
 * events, a support push, app focus, and after the profile / face scan steps.
 */
export function useSupportSummary(enabled: boolean) {
  return useQuery({
    queryKey: supportKeys.summary,
    queryFn: fetchSupportSummary,
    enabled,
    staleTime: 60_000,
  });
}

/**
 * Chat history, newest first, older pages by cursor. `pollMs` refetches while
 * the socket can't deliver live messages.
 */
export function useSupportMessages(options: {
  enabled: boolean;
  pollMs: number | false;
}) {
  return useInfiniteQuery({
    queryKey: supportKeys.messages,
    queryFn: ({ pageParam }) => fetchSupportMessages(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.hasMore ? last.messages[last.messages.length - 1]?._id : undefined,
    enabled: options.enabled,
    refetchInterval: options.pollMs,
    staleTime: 0,
  });
}

// ─── Cache helpers (socket handlers and the chat screen) ─────────────────────

type MessagesData = InfiniteData<SupportMessagesPage, string | undefined>;

/**
 * Adds a server message to the loaded history. Returns false when no history
 * is loaded yet (the next fetch brings it).
 */
export function addSupportMessageToCache(message: SupportMessage): boolean {
  let applied = false;
  queryClient.setQueryData<MessagesData>(supportKeys.messages, (old) => {
    if (!old?.pages?.length) return old;
    applied = true;
    const exists = old.pages.some((page) =>
      page.messages.some((m) => m._id === message._id),
    );
    if (exists) return old;
    const [first, ...rest] = old.pages;
    return {
      ...old,
      pages: [
        {
          ...first,
          messages: [message, ...first.messages],
          thread: first.thread ?? { status: "open", unread: 0 },
        },
        ...rest,
      ],
    };
  });
  return applied;
}

export function setSupportUnreadInCache(unread: number) {
  queryClient.setQueryData<SupportSummary>(supportKeys.summary, (old) =>
    old ? { ...old, unread } : old,
  );
}

export function refreshSupport() {
  void queryClient.invalidateQueries({ queryKey: supportKeys.all });
}

/** After a step that can make the client eligible (profile, face scan). */
export function refreshSupportSummary() {
  void queryClient.invalidateQueries({ queryKey: supportKeys.summary });
}
