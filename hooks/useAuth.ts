import { useAppStore } from "@/store/useAppStore";

export const useAuth = () => {
  const id = useAppStore((state) => state.id);
  const token = useAppStore((state) => state.token);
  const hasHydrated = useAppStore.persist.hasHydrated();

  // Email signups have a session before they verify a mobile number.
  const isLoggedIn = !!id && !!token;

  return {
    isLoggedIn,
    hasHydrated,
    id,
    token,
  };
};
