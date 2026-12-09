import type {LaunchStatus} from "@/api/launch";

/**
 * Whether booking is still closed, judged on the SERVER's clock (offset
 * measured at fetch time) so a wrong phone clock can neither open nor close
 * it early. The server refuses pre-launch bookings regardless.
 */
export function isLaunchPending(
  status: LaunchStatus,
  now: number = Date.now(),
): boolean {
  if (status.launched || !status.launchAt) return false;
  const offset = Date.parse(status.serverNow) - status.fetchedAt;
  const remainingMs = Date.parse(status.launchAt) - (now + offset);
  return Number.isFinite(remainingMs) && remainingMs > 0;
}

/** e.g. "December 20, 2026 at 8:00 AM", in Philippine time. */
export function formatLaunchDate(launchAt: string): string {
  return new Date(launchAt).toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
