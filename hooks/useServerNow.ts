import {serverNow} from "@/utils/helpers/serverClock";
import {useEffect, useState} from "react";
import {AppState} from "react-native";

/**
 * Server-corrected "now" that ticks every second while `active`. Recomputed
 * the moment the app returns to the foreground, since timers pause in the
 * background (iOS); every value is derived from absolute timestamps, so a
 * paused timer never drifts.
 */
export function useServerNow(active: boolean, tickMs = 1000): number {
  const [now, setNow] = useState(() => serverNow());

  useEffect(() => {
    if (!active) return;
    setNow(serverNow());
    const interval = setInterval(() => setNow(serverNow()), tickMs);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(serverNow());
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [active, tickMs]);

  return now;
}
