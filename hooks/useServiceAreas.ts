import {
  fetchServiceAreas,
  SERVICE_AREAS_QUERY_KEY,
  ServiceAreas,
} from "@/api/serviceAreas";
import {invalidateServiceAreas} from "@/utils/helpers/pickupArea";
import {useQuery} from "@tanstack/react-query";
import {useEffect} from "react";
import {AppState} from "react-native";
import {useSelectedPickupGuard} from "./useSelectedPickupGuard";

export function useServiceAreas() {
  return useQuery<ServiceAreas>({
    queryKey: SERVICE_AREAS_QUERY_KEY,
    queryFn: fetchServiceAreas,
    // Refreshed on purpose: socket event, app focus, or a pickup-area error.
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/**
 * Mount once under QueryClientProvider (root layout): prefetches the list,
 * refreshes it whenever the app returns to the foreground (covers guests,
 * who have no socket, and events missed while offline), and re-checks the
 * selected pickup when the list changes.
 */
export function ServiceAreasBootstrap() {
  const {data} = useServiceAreas();
  useSelectedPickupGuard(data?.version);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") invalidateServiceAreas();
    });
    return () => sub.remove();
  }, []);

  return null;
}
