import {checkPickupArea} from "@/api/serviceAreas";
import {useAppStore} from "@/store/useAppStore";
import {handlePickupNoLongerServiced} from "@/utils/helpers/pickupArea";
import {usePathname} from "expo-router";
import {useEffect, useRef} from "react";

/**
 * When the service-area list changes (admin edit → socket event or app
 * focus), re-checks the pickup the client already selected. Asks the server,
 * not a local list: near a border the 200 m edge allowance can move a pin to
 * a neighbouring city, which only the server check gets right.
 */
export function useSelectedPickupGuard(version: number | undefined) {
  const pickUp = useAppStore((s) => s.pickUp);
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const checkingRef = useRef<string | null>(null);

  useEffect(() => {
    if (version === undefined || !pickUp) return;
    if (pickUp.checkedVersion === version) return;

    const coords = pickUp.coords;
    const key = `${version}:${coords.lat},${coords.lng}`;
    if (checkingRef.current === key) return;
    checkingRef.current = key;

    let cancelled = false;
    checkPickupArea(coords)
      .then((result) => {
        if (cancelled) return;
        const current = useAppStore.getState().pickUp;
        // The client changed the pickup meanwhile; its own check covers it.
        if (
          !current ||
          current.coords.lat !== coords.lat ||
          current.coords.lng !== coords.lng
        ) {
          return;
        }
        if (result.ok) {
          useAppStore.getState().setPickUp({
            ...current,
            cityCode: result.cityCode,
            cityName: result.city,
            checkedVersion: result.version,
          });
        } else {
          handlePickupNoLongerServiced({
            message: result.message,
            leaveBookingFlow: pathnameRef.current.startsWith("/booking/"),
          });
        }
      })
      .catch(() => {
        // Offline: try again on the next list change / focus. The quote and
        // booking checks still stop an out-of-area pickup.
        checkingRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [version, pickUp]);
}
