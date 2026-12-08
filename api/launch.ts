import api from "@/lib/axios";

export const LAUNCH_STATUS_QUERY_KEY = "launchStatus";
/** Code on `bookingRequestFailed` when a booking is sent before launch. */
export const LAUNCH_PENDING_CODE = "LAUNCH_PENDING";

export type LaunchStatus = {
  launched: boolean;
  /** ISO, or null when no launch date is set. */
  launchAt: string | null;
  /** Server clock (ISO) when the status was read. */
  serverNow: string;
  /** Local epoch ms when it was fetched, to measure the clock offset. */
  fetchedAt: number;
};

type LaunchStatusResponse = {
  success: boolean;
  launched: boolean;
  launchAt: string | null;
  serverNow: string;
};

export const fetchLaunchStatus = async (): Promise<LaunchStatus> => {
  const res = await api.get<LaunchStatusResponse>("/booking/launch-status");
  return {
    launched: res.data.launched,
    launchAt: res.data.launchAt,
    serverNow: res.data.serverNow,
    fetchedAt: Date.now(),
  };
};
