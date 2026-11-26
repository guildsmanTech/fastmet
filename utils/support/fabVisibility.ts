/**
 * Where the floating "FastMet Support" button may show. It stays off screens
 * that need the whole screen (the Book map, the booking flow, live tracking,
 * chats, readers, web views) and off gate screens before the app knows who
 * the client is. Eligibility (profile done) is checked separately by the
 * server summary.
 */

// First segment.
const HIDDEN_GROUPS = new Set([
  "(auth)",
  "(pre_registration)",
  "(public_screens)",
]);

// Second segment under (drawer). `index` only redirects to `book`.
const HIDDEN_DRAWER_SCREENS = new Set(["book", "index"]);

// Second segment under (root_screens).
const HIDDEN_ROOT_SCREENS = new Set([
  "booking", // services, additionalInfo, paymentMethod, searchingDriver, viewOnMap
  "message",
  "searchChat",
  "support-chat",
  "notifViewer",
  "announcements",
]);

// Any segment.
const HIDDEN_SCREENS = new Set(["privacyPolicy", "terms&conditions"]);

export function shouldShowSupportFab(segments: readonly string[]): boolean {
  // No route yet (app start / redirect): stay hidden.
  if (segments.length === 0) return false;
  const [group, screen] = segments;
  if (HIDDEN_GROUPS.has(group)) return false;
  // The drawer's initial route is Book: `(drawer)` alone means the map.
  if (group === "(drawer)" && (!screen || HIDDEN_DRAWER_SCREENS.has(screen))) {
    return false;
  }
  if (group === "(root_screens)" && screen && HIDDEN_ROOT_SCREENS.has(screen)) {
    return false;
  }
  if (segments.some((segment) => HIDDEN_SCREENS.has(segment))) return false;
  return true;
}

/** Badge text, capped like the chat tab. */
export function supportBadgeText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? "9+" : String(Math.floor(count));
}
