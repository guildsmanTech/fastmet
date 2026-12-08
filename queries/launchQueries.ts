import {fetchLaunchStatus, LAUNCH_STATUS_QUERY_KEY} from "@/api/launch";
import {useQuery} from "@tanstack/react-query";

/** Short, so an admin moving the launch date is picked up quickly. */
export const LAUNCH_STATUS_STALE_MS = 60_000;

export const launchStatusQueryOptions = {
  queryKey: [LAUNCH_STATUS_QUERY_KEY],
  queryFn: fetchLaunchStatus,
  staleTime: LAUNCH_STATUS_STALE_MS,
};

/** Warms the status on the book screen so the "Next" tap rarely waits. */
export const useLaunchStatus = (enabled: boolean) =>
  useQuery({...launchStatusQueryOptions, enabled});
