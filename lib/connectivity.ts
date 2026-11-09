import type {NetInfoState} from "@react-native-community/netinfo";
import {onlineManager} from "@tanstack/react-query";
import {useSyncExternalStore} from "react";
import {NativeModules} from "react-native";

type NetInfoModule = typeof import("@react-native-community/netinfo").default;

/**
 * NetInfo is a native module. An installed build made before it was added
 * (an OTA update reaches it: runtimeVersion is "appVersion") lacks it, and the
 * package throws on import there. Without it the app runs as before: always
 * treated as online, no offline banner.
 *
 * Must run at module load: Metro reports a require that throws outside module
 * loading as a fatal error, before this catch could see it.
 */
function loadNetInfo(): NetInfoModule | null {
  if (!NativeModules.RNCNetInfo) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@react-native-community/netinfo").default as NetInfoModule;
  } catch {
    return null;
  }
}

const NetInfo = loadNetInfo();

// `null` means not known yet (or still checking): treat as online, so a
// slow reachability check never shows the banner or holds anything back.
const isOfflineState = (state: NetInfoState) =>
  state.isConnected === false || state.isInternetReachable === false;

let offline = false;
const listeners = new Set<() => void>();

if (NetInfo) {
  NetInfo.addEventListener((state) => {
    const next = isOfflineState(state);
    if (next === offline) return;
    offline = next;
    listeners.forEach((listener) => listener());
  });

  // Lets React Query refetch stale and failed queries when the connection
  // comes back (`refetchOnReconnect`). Queries and mutations use networkMode
  // "always" (lib/queryClient.ts), so being offline never pauses them.
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(!isOfflineState(state))),
  );
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getOffline = () => offline;

/** False on a build without NetInfo: `isDeviceOffline` is then always false. */
export const canDetectConnectivity = NetInfo != null;

/** Non-hook read of the same state as `useIsOffline`. */
export const isDeviceOffline = getOffline;

/** True while the device has no connection, or one without internet access. */
export const useIsOffline = (): boolean =>
  useSyncExternalStore(subscribe, getOffline);
