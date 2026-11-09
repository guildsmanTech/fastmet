import {QueryClient} from "@tanstack/react-query";
// Wires React Query's online state to NetInfo (refetch on reconnect).
import "./connectivity";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 2, // 2 minutes
      // Always run, even when NetInfo says offline: a request fails fast and
      // the screen shows its error, as before NetInfo was added. ("online"
      // would pause it and leave callers waiting with no error.)
      networkMode: "always",
    },
    mutations: {
      networkMode: "always",
    },
  },
});
