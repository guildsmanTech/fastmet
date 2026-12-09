import {fetchMyRating} from "@/api/profile";
import {useAppStore} from "@/store/useAppStore";
import {useQuery} from "@tanstack/react-query";

/** Drivers' ratings of this customer. Totals move only in batches. */
export const useMyRating = () => {
  const token = useAppStore((state) => state.token);

  return useQuery({
    queryKey: ["myRating"],
    queryFn: fetchMyRating,
    enabled: !!token,
    staleTime: 1000 * 60 * 5,
  });
};
