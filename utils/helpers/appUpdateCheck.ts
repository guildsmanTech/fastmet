import {openStore} from "./openStore";
import api from "@/lib/axios";
import type {WhatsNewRelease} from "@/store/slices/appUpdateSlice";
import {useAppStore} from "@/store/useAppStore";
import {
  evaluateBuild,
  INSTALLED_BUILD,
  isUpdateCheckEnabled,
  UpdateDecision,
  versionHeaders,
} from "@/utils/appVersion";

type UpdateStatus = {
  decision: UpdateDecision;
  deferred: boolean;
  minBuild: number;
  latestBuild: number;
  storeUrl: string;
  releaseNotes?: WhatsNewRelease | null;
};

const TIMEOUT_MS = 5000;
// Upper bound for the whole check: the axios interceptor can return a promise
// that never settles (e.g. after a forced logout).
const HARD_TIMEOUT_MS = 8000;

let inFlight: {token: string | null; check: Promise<UpdateStatus | undefined>} | null = null;

async function fetchLoggedIn(): Promise<UpdateStatus> {
  const {whatsNewSeenBuild} = useAppStore.getState();
  const includeReleaseNotes = (INSTALLED_BUILD ?? 0) > (whatsNewSeenBuild ?? 0);
  const res = await api.get("/auth/app-version", {
    timeout: TIMEOUT_MS,
    params: includeReleaseNotes ? {includeReleaseNotes: true} : undefined,
  });
  return res.data;
}

async function fetchLoggedOut(): Promise<UpdateStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // x-app-platform picks the Android or iOS builds.
    const res = await fetch(
      `${process.env.EXPO_PUBLIC_BASE_URL}/api/app-config/app-version`,
      {signal: controller.signal, headers: versionHeaders()},
    );
    if (!res.ok) throw new Error(`app-version ${res.status}`);
    const data = await res.json();
    const policy = data.client as {
      latestBuild: number;
      minBuild: number;
      storeUrl: string;
    };
    return {
      decision: evaluateBuild(INSTALLED_BUILD, policy.latestBuild, policy.minBuild),
      deferred: false,
      ...policy,
    };
  } finally {
    clearTimeout(timer);
  }
}

function apply(status: UpdateStatus) {
  const store = useAppStore.getState();
  const {decision, deferred, minBuild, latestBuild, storeUrl, releaseNotes} = status;
  const showNotes =
    decision !== "force" &&
    releaseNotes?.build === INSTALLED_BUILD &&
    releaseNotes.build > (store.whatsNewSeenBuild ?? 0) &&
    releaseNotes.changes.length > 0;

  useAppStore.setState({
    updateRequired: decision === "force"
      ? {minBuild, latestBuild, storeUrl, deferred}
      : null,
    softUpdate: decision === "soft" && latestBuild !== store.dismissedSoftBuild
      ? {latestBuild, storeUrl}
      : null,
    whatsNew: showNotes ? releaseNotes : null,
  });
}

/**
 * Fetches the update policy and updates the store. Fails open: on any error
 * the previous state is kept (nothing on first load, and a known force is
 * never cleared by a network failure). Safe to call from anywhere.
 */
export function runUpdateCheck(): Promise<UpdateStatus | undefined> {
  if (!isUpdateCheckEnabled()) return Promise.resolve(undefined);
  const token = useAppStore.getState().token ?? null;
  if (inFlight?.token === token) return inFlight.check;
  if (!token && useAppStore.getState().whatsNew) {
    useAppStore.setState({whatsNew: null});
  }

  let timer: ReturnType<typeof setTimeout>;
  const hardTimeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, HARD_TIMEOUT_MS);
  });
  const check = Promise.race([
    token ? fetchLoggedIn() : fetchLoggedOut(),
    hardTimeout,
  ])
    .then((status) => {
      if (
        inFlight?.check === check &&
        token === (useAppStore.getState().token ?? null) &&
        status && typeof status.decision === "string"
      ) {
        apply(status);
        return status;
      }
    })
    .catch(() => {
      // Keep the previous decision when a check fails.
      return undefined;
    })
    .finally(() => {
      clearTimeout(timer);
      if (inFlight?.check === check) inFlight = null;
    });
  inFlight = {token, check};
  return check;
}

// Use the current policy so stale notifications and trips remain safe.
export async function openUpdateFromPush() {
  const status = await runUpdateCheck();
  if (status && status.decision !== "allow" && !status.deferred && status.storeUrl) {
    await openStore(status.storeUrl);
  }
}
