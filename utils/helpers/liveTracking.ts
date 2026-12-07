import type {DriverQueue} from "@/types/book";
import {isOtherBookingFirst} from "./driverWorkload";

/**
 * How the live tracking screen follows the driver. Pure, so the rules can be
 * tested without the map.
 */
export type LiveTrackingMode = {
  /** The driver must finish a priority delivery first. */
  waitingForPriority: boolean;
  /** The driver handles other customers' bookings too. */
  sharedDriver: boolean;
  /**
   * The driver is on another regular booking first (their choice of order):
   * no ETA and no route hint until they head here.
   */
  otherBookingFirst: boolean;
  /** A replacement driver still has to collect the cargo from the previous one. */
  handoverPending: boolean;
  /**
   * The driver may not head straight to this booking's next stop: the app
   * shows the server's ETA instead of its own direct route (which would be
   * misleading and keep triggering billed reroutes).
   */
  indirect: boolean;
};

export function liveTrackingMode(input: {
  status: string;
  isPooling: boolean;
  isPriority: boolean;
  handoverPending: boolean;
  driverQueue: DriverQueue | null | undefined;
}): LiveTrackingMode {
  const {status, isPooling, isPriority, driverQueue} = input;
  const regular = !isPooling && !isPriority;
  const waitingForPriority = regular && driverQueue?.waitingForPriority === true;
  const sharedDriver = regular && (driverQueue?.otherActiveCount ?? 0) > 0;
  const otherBookingFirst = regular && isOtherBookingFirst(driverQueue);
  // Only cargo already picked up changes hands.
  const handoverPending = input.handoverPending && status === "picked_up";
  return {
    waitingForPriority,
    sharedDriver,
    otherBookingFirst,
    handoverPending,
    indirect: isPooling || sharedDriver || handoverPending,
  };
}

export function liveTrackingHeadline(
  status: string,
  mode: LiveTrackingMode,
): string {
  if (status === "need_continuance") return "Finding a replacement driver";
  if (mode.waitingForPriority) return "Driver is finishing another delivery";
  if (mode.otherBookingFirst) return "Driver is on another delivery first";
  if (mode.handoverPending) return "Your new driver is collecting your package";
  if (status === "picked_up") return "On the way to drop-off";
  return "Driver is heading to pickup";
}

/** The line under the headline, or null. */
export function liveTrackingSubtext(
  status: string,
  mode: LiveTrackingMode,
): string | null {
  if (status === "need_continuance") return null;
  if (mode.waitingForPriority) {
    return "They'll head to you right after their priority delivery.";
  }
  if (mode.otherBookingFirst) {
    return `You'll see the live ETA as soon as they head to your ${
      status === "picked_up" ? "drop-off" : "pickup"
    }.`;
  }
  if (mode.handoverPending) {
    return "They're meeting the previous driver to collect your package.";
  }
  // A shared driver heading here goes to this booking; pooling may stop first.
  if (mode.indirect && !mode.sharedDriver) {
    return "Your driver may make other stops first.";
  }
  return null;
}

/**
 * When the screen keeps asking the server for a fresh ETA: changes when the
 * driver's other work or the handover changes, empty when the app's own
 * direct route is used or there is no ETA to ask for.
 */
export function liveTrackingEtaRefreshKey(
  mode: LiveTrackingMode,
  driverQueue: DriverQueue | null | undefined,
): string {
  // The server sends no ETA until the driver heads here; the key changes then.
  if (mode.otherBookingFirst) return "";
  if (mode.handoverPending) return "handover";
  if (mode.sharedDriver) {
    return `${driverQueue?.otherActiveCount}:${mode.waitingForPriority}`;
  }
  return "";
}
