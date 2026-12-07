import type {DriverQueue, RequestedDriver} from "@/types/book";

/**
 * free: no other deliveries. busy: other deliveries (on another one first).
 * priority: a priority delivery comes first. heading: on the way to this one.
 */
export type WorkloadTone = "free" | "busy" | "priority" | "heading";

export type WorkloadLabel = {
  tone: WorkloadTone;
  title: string;
  detail: string;
};

const otherDeliveries = (count: number) =>
  `${count} other ${count === 1 ? "delivery" : "deliveries"}`;

/** What an offering driver is already handling (ASAP offer list / driver details). */
export function describeOfferWorkload(
  driver: Pick<RequestedDriver, "activeBookingCount" | "hasPriority">,
): WorkloadLabel {
  const count = Math.max(0, driver.activeBookingCount ?? 0);

  if (driver.hasPriority) {
    return {
      tone: "priority",
      title: "Finishing a priority delivery first",
      detail:
        count > 1
          ? `Also handling ${otherDeliveries(count - 1)}. They'll come to you after the priority delivery.`
          : "They'll come to you after their priority delivery.",
    };
  }

  if (count > 0) {
    return {
      tone: "busy",
      title: `Handling ${otherDeliveries(count)}`,
      detail: "They may make other stops, so pickup can take a little longer.",
    };
  }

  return {
    tone: "free",
    title: "Available now",
    detail: "This driver has no other deliveries.",
  };
}

/**
 * The driver is on another regular delivery first. They choose the order, so
 * there is no ETA for this booking until they head here.
 */
export const isOtherBookingFirst = (
  queue: DriverQueue | null | undefined,
): boolean =>
  !!queue &&
  !queue.waitingForPriority &&
  queue.otherActiveCount > 0 &&
  !queue.headingHere;

/** Where an in-progress booking stands in its driver's work, or null when there is nothing to tell. */
export function describeDriverQueue(
  queue: DriverQueue | null | undefined,
  status: string,
): WorkloadLabel | null {
  if (!queue) return null;

  if (queue.waitingForPriority) {
    return {
      tone: "priority",
      title: "Your driver is finishing a priority delivery first",
      detail: "They'll head to you right after. Your ETA includes that stop.",
    };
  }

  if (queue.otherActiveCount <= 0) return null;

  const others = otherDeliveries(queue.otherActiveCount);
  const stop = status === "picked_up" ? "drop-off" : "pickup";

  if (!queue.headingHere) {
    return {
      tone: "busy",
      title: "Driver is on another delivery first",
      detail: `They're handling ${others} too. You'll see the live ETA as soon as they head to your ${stop}.`,
    };
  }

  return {
    tone: "heading",
    title:
      status === "picked_up"
        ? "Driver is heading to your drop-off"
        : "Driver is heading to you",
    detail: `They're also handling ${others}. If they go to one of those first, we'll show it here.`,
  };
}
