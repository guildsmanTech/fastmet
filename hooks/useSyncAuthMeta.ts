import {fetchAuthMeta} from "@/api/auth";
import {useAuth} from "@/hooks/useAuth";
import {useAppStore} from "@/store/useAppStore";
import {profilePatch} from "@/utils/helpers/profileSync";
import {useEffect} from "react";
import {AppState} from "react-native";

async function syncAuthMeta(isCancelled: () => boolean = () => false) {
  try {
    const meta = await fetchAuthMeta();
    if (isCancelled()) return;

    useAppStore.getState().setAuthData({
      registrationStep: meta.registrationStep,
      approvalStatus: meta.approvalStatus,
      email: meta.email,
      emailVerified: meta.emailVerified,
      phoneNumber: meta.phoneNumber,
      phoneVerified: meta.phoneVerified,
      // Picks up a name/gender/photo change made by an admin.
      ...profilePatch(meta),
    });
  } catch {
    // Keep persisted values until a later successful sync / login.
  }
}

/**
 * Sync persisted auth meta (approvalStatus, registrationStep) from the server
 * on launch, and on every return to the foreground until the client is
 * approved: an admin's decision usually lands while the app is in the
 * background, which does not relaunch it.
 */
export function useSyncAuthMeta() {
  const {isLoggedIn, hasHydrated} = useAuth();
  const approvalStatus = useAppStore((state) => state.approvalStatus);
  const isApproved = approvalStatus === "approved";

  useEffect(() => {
    if (!hasHydrated || !isLoggedIn) return;

    let cancelled = false;
    void syncAuthMeta(() => cancelled);

    return () => {
      cancelled = true;
    };
  }, [hasHydrated, isLoggedIn]);

  // Approved accounts never go back to pending/rejected, so stop listening.
  useEffect(() => {
    if (!hasHydrated || !isLoggedIn || isApproved) return;

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncAuthMeta();
    });
    return () => sub.remove();
  }, [hasHydrated, isLoggedIn, isApproved]);
}
