import {queryClient} from "@/lib/queryClient";
import {useAppStore} from "@/store/useAppStore";
import {useDriverLocationStore} from "@/store/useDriverLocationStore";
import {useRatingPromptStore} from "@/store/useRatingPromptStore";
import {useUpgradePromptStore} from "@/store/useUpgradePromptStore";
import {useWrongPinPromptStore} from "@/store/useWrongPinPromptStore";
import {isUpgradeWindowOpen} from "@/utils/helpers/cargoUpgrade";
import {
  AutoAcceptUpdatedPayload,
  Booking,
  BookingPickedUpPayload,
  BookingQueueUpdatedPayload,
  DriverArrivedPayload,
  PickupDueUpdatedPayload,
  RequestedDriver,
  TipUpdatedPayload,
  WaitingFeeState,
  WaitingFeeUpdatedPayload,
} from "@/types/book";
import {noteServerNow} from "@/utils/helpers/serverClock";
import {
  isValidWaitingFeeTerms,
  maxChargePerStop,
} from "@/utils/helpers/waitingFee";
import {Notification} from "@/types/notification";
import {updateNotificationHelper} from "@/utils/helpers/query";
import {NOTIFICATION_TYPES} from "@/utils/notification";
import Toast from "react-native-toast-message";
import {Socket} from "socket.io-client";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

export const acceptanceRequestedSchedule = (socket: Socket) => {
  const handleAcceptanceRequestedSchedule = ({
    driverOffer,
    notification,
    unreadNotifications,
  }: {
    driverOffer: RequestedDriver;
    notification?: Notification | null;
    unreadNotifications?: number;
  }) => {
    // Update ALL pending bookings to add the driver offer
    queryClient.setQueriesData(
      {queryKey: ["userBookings", "pending"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.map((booking: Booking) => {
              if (booking._id === driverOffer.bookingId) {
                return {
                  ...booking,
                  requestedDrivers: [
                    ...(booking.requestedDrivers || []),
                    driverOffer,
                  ],
                };
              }
              return booking;
            }),
          })),
        };
      },
    );

    updateNotificationHelper(notification, unreadNotifications);

    // Dynamic toast message based on driver count
    const driverCount = notification?.data?.drivers
      ? Object.keys(notification.data.drivers).length
      : 1;

    Toast.show({
      type: "success",
      text1: "New Driver Offer!",
      text2:
        driverCount === 1
          ? `${driverOffer.name} has offered`
          : `${driverCount} drivers have offered for your booking`,
    });
  };

  socket.on("acceptanceRequestedSchedule", handleAcceptanceRequestedSchedule);
  return () =>
    socket.off(
      "acceptanceRequestedSchedule",
      handleAcceptanceRequestedSchedule,
    );
};

export const cancelScheduleDriverOffer = (socket: Socket) => {
  const handleCancelScheduleDriverOffer = ({
    driverId,
    bookingId,
  }: {
    driverId: string;
    bookingId: string;
  }) => {
    queryClient.setQueriesData(
      {queryKey: ["userBookings", "pending"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.map((booking: Booking) => {
              if (booking._id === bookingId) {
                return {
                  ...booking,
                  requestedDrivers: (booking.requestedDrivers || []).filter(
                    (driver) => driver.id !== driverId,
                  ),
                };
              }
              return booking;
            }),
          })),
        };
      },
    );
    // The offer notification itself arrives updated on `notificationCreated`.
  };

  socket.on("offerCancelledSchedule", handleCancelScheduleDriverOffer);
  return () =>
    socket.off("offerCancelledSchedule", handleCancelScheduleDriverOffer);
};

export const driverUnavailable = (socket: Socket) => {
  const handleDriverUnavailable = ({
    bookingId,
    driverId,
    notification,
    unreadNotifications,
  }: {
    bookingId: string;
    driverId: string;
    notification?: Notification | null;
    unreadNotifications?: number;
  }) => {
    // Remove from scheduled and capture the booking in a single pass
    let bookingToRestore: Booking | null = null;

    queryClient.setQueriesData(
      {queryKey: ["userBookings", "scheduled"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.filter((booking: Booking) => {
              if (booking._id === bookingId) {
                bookingToRestore = booking;
                return false;
              }
              return true;
            }),
          })),
        };
      },
    );

    // Add back to pending bookings with updated status (remove unavailable driver)
    if (bookingToRestore) {
      const {driver: _, ...rest} = bookingToRestore as Booking;
      const updatedBooking: Booking = {
        ...rest,
        status: "pending",
        requestedDrivers: (
          (bookingToRestore as Booking).requestedDrivers || []
        ).filter((d) => d.id !== driverId),
      };

      queryClient.setQueriesData(
        {queryKey: ["userBookings", "pending"]},
        (oldData: any) => {
          if (!oldData?.pages) return oldData;
          const newPages = [...oldData.pages];
          newPages[0] = {
            ...newPages[0],
            bookings: [updatedBooking, ...(newPages[0]?.bookings || [])],
          };
          return {...oldData, pages: newPages};
        },
      );

      Toast.show({
        type: "info",
        text1: "Driver Unavailable",
        // The server says why (delay, or the driver can no longer drive).
        text2:
          notification?.message ||
          "Your driver was removed due to a delay that may impact your pickup time. Please confirm if you would like to reschedule the pickup or wait for a new driver assignment.",
        position: "top",
        visibilityTime: 4000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    }

    updateNotificationHelper(notification, unreadNotifications);
  };

  socket.on("driverUnavailable", handleDriverUnavailable);

  return () => {
    socket.off("driverUnavailable", handleDriverUnavailable);
  };
};

export const rescheduleDriverResponse = (socket: Socket) => {
  const onDeclined = ({
    bookingId,
    notification,
    unreadNotifications,
  }: {
    bookingId: string;
    driverId?: string;
    reason?: string;
    notification?: Notification;
    unreadNotifications?: number;
  }) => {
    queryClient.invalidateQueries({
      queryKey: ["userBookings", "scheduled"],
      exact: false,
    });
    queryClient.invalidateQueries({
      queryKey: ["userBookings", "pending"],
      exact: false,
    });
    queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});

    updateNotificationHelper(notification, unreadNotifications);

    Toast.show({
      type: "info",
      text1: "Driver declined new time",
      text2:
        "Booking is open again for other drivers. You can wait or cancel.",
      position: "top",
      visibilityTime: 5500,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
    void bookingId;
  };

  const onConfirmed = ({bookingId}: {bookingId: string}) => {
    queryClient.invalidateQueries({
      queryKey: ["userBookings", "scheduled"],
      exact: false,
    });

    Toast.show({
      type: "success",
      text1: "Driver confirmed new time",
      text2: "Your assigned driver will keep this booking.",
      position: "top",
      visibilityTime: 4000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
    void bookingId;
  };

  socket.on("rescheduleDeclinedByDriver", onDeclined);
  socket.on("rescheduleConfirmedByDriver", onConfirmed);
  return () => {
    socket.off("rescheduleDeclinedByDriver", onDeclined);
    socket.off("rescheduleConfirmedByDriver", onConfirmed);
  };
};

export const scheduledReminder = (socket: Socket) => {
  const handleScheduledReminder = ({
    notification,
    unreadNotifications,
    title,
    message,
    type,
  }: {
    checkpoint: string;
    notification?: Notification | null;
    unreadNotifications?: number;
    bookingId?: string;
    title: string;
    message: string;
    type: string;
  }) => {
    updateNotificationHelper(notification, unreadNotifications);

    if (type === NOTIFICATION_TYPES.scheduled_auto_assigned) {
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "scheduled"],
        exact: false,
      });
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "pending"],
        exact: false,
      });
      queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
    }

    if (type === NOTIFICATION_TYPES.driver_started_scheduled_trip) {
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "scheduled"],
        exact: false,
      });
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "active"],
        exact: false,
      });
      queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
    }

    if (type === NOTIFICATION_TYPES.scheduled_auto_cancelled) {
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "pending"],
        exact: false,
      });
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "cancelled"],
        exact: false,
      });
      queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
      // Falls through to the toast: the `bookingCancelled` that follows only
      // refreshes caches, it doesn't say why.
    }

    Toast.show({
      type:
        type === NOTIFICATION_TYPES.scheduled_auto_assigned
          ? "success"
          : "info",
      text1: notification?.title || title,
      text2: notification?.message || message,
      position: "top",
      visibilityTime: 8000,
      swipeable: true,
      topOffset: TOAST_TOP_OFFSET,
    });
  };

  socket.on("scheduledReminder", handleScheduledReminder);
  return () => {
    socket.off("scheduledReminder", handleScheduledReminder);
  };
};

/** Patch one booking in the detail cache and the active list. */
/** Patches one booking in its detail cache and the active lists. */
export const patchActiveBooking = (
  bookingId: string,
  patch: (booking: Booking) => Booking,
) => {
  queryClient.setQueryData<Booking>(["userBooking", bookingId], (old) =>
    old ? patch(old) : old,
  );
  queryClient.setQueriesData(
    {queryKey: ["userBookings", "active"]},
    (oldData: any) => {
      if (!oldData?.pages) return oldData;
      return {
        ...oldData,
        pages: oldData.pages.map((page: any) => ({
          ...page,
          bookings: page.bookings.map((booking: Booking) =>
            booking._id === bookingId ? patch(booking) : booking,
          ),
        })),
      };
    },
  );
};

const isWaitingFeeState = (value: unknown): value is WaitingFeeState =>
  !!value && typeof value === "object" && "pickupAmount" in value;

/** Toast line about the waiting fee that just started at this stop, or "". */
const waitingFeeToastLine = (
  payload: DriverArrivedPayload,
  stage: "pickup" | "dropoff",
) => {
  const terms = payload.waitingFeeTerms;
  const startedAt =
    stage === "pickup"
      ? payload.waitingFee?.pickupStartedAt
      : payload.waitingFee?.dropoffStartedAt;
  if (!startedAt || !isValidWaitingFeeTerms(terms)) return "";
  const free =
    terms.graceMinutes > 0 ? ` Free waiting: ${terms.graceMinutes} min.` : "";
  return `${free} Then ₱${terms.amount} every ${terms.intervalMinutes} min (max ₱${maxChargePerStop(terms)}).`;
};

/** Store the arrival (and the waiting fee clock) the server just recorded. */
const applyArrival = (
  payload: DriverArrivedPayload,
  stage: "pickup" | "dropoff",
) => {
  if (!payload?.bookingId) return;
  noteServerNow(payload.serverNow);
  patchActiveBooking(payload.bookingId, (booking) => ({
    ...booking,
    ...(payload.arrivedAt
      ? stage === "pickup"
        ? {arrivedAtPickUp: booking.arrivedAtPickUp ?? payload.arrivedAt}
        : {arrivedAtDropOff: booking.arrivedAtDropOff ?? payload.arrivedAt}
      : {}),
    // GPS-checked arrival: ends the driver no-show timer (keeps the first).
    ...(stage === "pickup" && payload.pickupArrivalVerifiedAt
      ? {
          pickupArrivalVerifiedAt:
            booking.pickupArrivalVerifiedAt ?? payload.pickupArrivalVerifiedAt,
        }
      : {}),
    ...(isWaitingFeeState(payload.waitingFee)
      ? {waitingFee: payload.waitingFee}
      : {}),
    ...(payload.waitingFeeTerms !== undefined
      ? {waitingFeeTerms: payload.waitingFeeTerms}
      : {}),
  }));
};

export const driverArrivedAtPickup = (socket: Socket) => {
  const handleArrivedAtPickup = (payload: DriverArrivedPayload) => {
    applyArrival(payload, "pickup");
    Toast.show({
      type: "success",
      text1: "Driver Arrived at Pickup",
      text2: `The driver has arrived at the pickup location. Please assist them with the delivery.${payload ? waitingFeeToastLine(payload, "pickup") : ""}`,
      position: "top",
      visibilityTime: 5000,
    });
  };

  socket.on("driverArrivedAtPickup", handleArrivedAtPickup);
  return () => {
    socket.off("driverArrivedAtPickup", handleArrivedAtPickup);
  };
};

export const driverArrivedAtDropoff = (socket: Socket) => {
  const handleArrivedAtDropoff = (payload: DriverArrivedPayload) => {
    applyArrival(payload, "dropoff");
    Toast.show({
      type: "success",
      text1: "Driver Arrived at Drop-off",
      text2: `The driver has arrived at the drop-off location.${payload ? waitingFeeToastLine(payload, "dropoff") : ""}`,
      position: "top",
      visibilityTime: 5000,
    });
  };

  socket.on("driverArrivedAtDropoff", handleArrivedAtDropoff);
  return () => {
    socket.off("driverArrivedAtDropoff", handleArrivedAtDropoff);
  };
};

const WAITING_FEE_UPDATE_TOAST: Record<
  WaitingFeeUpdatedPayload["action"],
  {title: string; text: (place: string) => string}
> = {
  pause: {
    title: "Waiting fee paused",
    text: (place) => `Your driver paused the waiting fee at the ${place}.`,
  },
  resume: {
    title: "Waiting fee resumed",
    text: (place) => `The waiting fee at the ${place} is counting again.`,
  },
  waive: {
    title: "Waiting fee waived",
    text: (place) => `Your driver waived the waiting fee at the ${place}.`,
  },
};

/**
 * The driver paused, resumed or waived the waiting fee at a stop. Patched
 * live so the counter freezes, restarts or clears without a refetch.
 */
export const waitingFeeUpdated = (socket: Socket) => {
  const handler = (payload: WaitingFeeUpdatedPayload) => {
    if (!payload?.bookingId || !isWaitingFeeState(payload.waitingFee)) return;
    noteServerNow(payload.serverNow);
    patchActiveBooking(payload.bookingId, (booking) => ({
      ...booking,
      waitingFee: payload.waitingFee,
    }));
    const toast = WAITING_FEE_UPDATE_TOAST[payload.action];
    if (!toast) return;
    Toast.show({
      type: "info",
      text1: toast.title,
      text2: toast.text(payload.stage === "pickup" ? "pickup" : "drop-off"),
      position: "top",
      visibilityTime: 4000,
    });
  };
  socket.on("waitingFeeUpdated", handler);
  return () => socket.off("waitingFeeUpdated", handler);
};

/**
 * The driver finished the pickup photos: the trip is on its way to the
 * drop-off and the pickup waiting fee is final. Patched live so the map and
 * the waiting counter update without a refetch.
 */
export const bookingPickedUp = (socket: Socket) => {
  const handler = (payload: BookingPickedUpPayload) => {
    if (!payload?.bookingId) return;
    noteServerNow(payload.serverNow);
    patchActiveBooking(payload.bookingId, (booking) => ({
      ...booking,
      // Never move a finished booking back.
      ...(booking.status === "active"
        ? {status: "picked_up", pickedUpAt: payload.pickedUpAt}
        : {}),
      ...(isWaitingFeeState(payload.waitingFee)
        ? {waitingFee: payload.waitingFee}
        : {}),
    }));
  };
  socket.on("bookingPickedUp", handler);
  return () => socket.off("bookingPickedUp", handler);
};

export const bookingCompleted = (socket: Socket) => {
  const handleBookingCompleted = ({
    bookingId,
    waitingFee,
  }: {
    bookingId: string;
    waitingFee?: WaitingFeeState;
  }) => {
    if (!bookingId) return;

    let completedBooking: Booking | null = null;

    // Remove from active (includes status active | picked_up) and capture for completed list
    queryClient.setQueriesData(
      {queryKey: ["userBookings", "active"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.filter((booking: Booking) => {
              if (booking._id === bookingId) {
                completedBooking = booking;
                return false;
              }
              return true;
            }),
          })),
        };
      },
    );

    if (completedBooking) {
      const source = completedBooking as Booking;
      const bookingForCompleted = {
        ...source,
        status: "completed",
        completedAt: new Date().toISOString(),
        ...(isWaitingFeeState(waitingFee) ? {waitingFee} : {}),
      };

      queryClient.setQueriesData(
        {queryKey: ["userBookings", "completed"]},
        (oldData: any) => {
          if (!oldData?.pages) return oldData;
          const newPages = [...oldData.pages];
          newPages[0] = {
            ...newPages[0],
            bookings: [bookingForCompleted, ...(newPages[0]?.bookings || [])],
          };
          return {...oldData, pages: newPages};
        },
      );
    }

    // Clear local tracking caches for this booking only
    useAppStore.getState().clearLiveEtaCache(bookingId);
    useDriverLocationStore.getState().clearDriverLocationCache(bookingId);
    useWrongPinPromptStore.getState().closeForBooking(bookingId);

    // The Completed tab asks for a rating once this booking is in its list.
    useRatingPromptStore.getState().promptRating(bookingId);

    // Fallback sync + counts (and voucher may have been fulfilled)
    queryClient.invalidateQueries({
      queryKey: ["userBookings", "active"],
      exact: false,
    });
    queryClient.invalidateQueries({
      queryKey: ["userBookings", "completed"],
      exact: false,
    });
    queryClient.invalidateQueries({queryKey: ["userBooking", bookingId]});
    queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
    queryClient.invalidateQueries({
      queryKey: ["rewards"],
      exact: false,
    });

    Toast.show({
      type: "success",
      text1: "Trip Completed",
      text2: "Your delivery has been completed successfully.",
      position: "top",
      visibilityTime: 5000,
    });
  };

  socket.on("bookingCompleted", handleBookingCompleted);
  return () => {
    socket.off("bookingCompleted", handleBookingCompleted);
  };
};

/**
 * One of this customer's bookings was cancelled, by them, the driver, an admin
 * or the system. Refreshes every booking cache; screens showing the booking
 * (live map, lists) react to the refreshed status. The screen that asked for
 * the cancel shows its own confirmation.
 */
export const bookingCancelled = (socket: Socket) => {
  const syncCancelled = (bookingId?: string) => {
    if (bookingId) {
      useAppStore.getState().clearLiveEtaCache(bookingId);
      useDriverLocationStore.getState().clearDriverLocationCache(bookingId);
      useWrongPinPromptStore.getState().closeForBooking(bookingId);
    }

    queryClient.invalidateQueries({
      queryKey: bookingId ? ["userBooking", bookingId] : ["userBooking"],
    });
    queryClient.invalidateQueries({queryKey: ["userBookings"]});
    queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
    // A voucher on the booking may have been released.
    queryClient.invalidateQueries({queryKey: ["rewards"], exact: false});
  };

  const handleCancelled = (payload?: {bookingId?: string}) => {
    syncCancelled(payload?.bookingId);
  };

  const handleCancelledByDriver = (payload?: {
    bookingId?: string;
    reason?: string;
    message?: string;
    /** Cargo misdeclaration: end of the upgrade window, null when none. */
    upgradeUntil?: string | null;
  }) => {
    syncCancelled(payload?.bookingId);

    // Ask right away; the toast would only repeat it.
    if (
      payload?.reason === "cargo_misdeclaration" &&
      payload.bookingId &&
      isUpgradeWindowOpen(payload.upgradeUntil)
    ) {
      useUpgradePromptStore.getState().show({
        bookingId: payload.bookingId,
        until: payload.upgradeUntil!,
      });
      return;
    }

    Toast.show({
      type: "info",
      text1: "Booking Cancelled",
      text2:
        payload?.reason === "no_show_client"
          ? "Driver reported you as no-show"
          : payload?.reason === "cargo_misdeclaration"
            ? "The driver reported that the item isn't as declared. Support will review it."
            : payload?.reason === "wrong_pin"
              ? "Your driver couldn't find you at the pickup pin and it wasn't fixed in time. You weren't charged."
              : payload?.reason === "driver_unavailable"
                ? "Your driver is no longer available. Please book again."
                : payload?.message || "Driver cancelled the booking",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 5000,
    });
  };

  socket.on("bookingCancelled", handleCancelled);
  socket.on("bookingCancelledByDriver", handleCancelledByDriver);
  return () => {
    socket.off("bookingCancelled", handleCancelled);
    socket.off("bookingCancelledByDriver", handleCancelledByDriver);
  };
};

export const bookingNeedsContinuance = (socket: Socket) => {
  const handler = ({bookingId}: {bookingId: string}) => {
    queryClient.invalidateQueries({queryKey: ["userBookings", "active"]});
    queryClient.invalidateQueries({queryKey: ["userBooking", bookingId]});
    Toast.show({
      type: "info",
      text1: "Finding a replacement driver",
      text2: "No action needed. Your price stays the same.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 8000,
    });
  };
  socket.on("bookingNeedsContinuance", handler);
  return () => socket.off("bookingNeedsContinuance", handler);
};

export const bookingDriverReassigned = (socket: Socket) => {
  const handler = ({bookingId}: {bookingId: string}) => {
    useDriverLocationStore.getState().clearDriverLocationCache(bookingId);
    queryClient.invalidateQueries({queryKey: ["userBookings", "active"]});
    queryClient.invalidateQueries({queryKey: ["userBooking", bookingId]});
    Toast.show({
      type: "success",
      text1: "New driver assigned",
      text2: "A replacement driver is continuing your delivery.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
    });
  };
  socket.on("bookingDriverReassigned", handler);
  return () => socket.off("bookingDriverReassigned", handler);
};

export const bookingHandoverCompleted = (socket: Socket) => {
  const handler = ({bookingId}: {bookingId: string}) => {
    useDriverLocationStore.getState().clearDriverLocationCache(bookingId);
    queryClient.invalidateQueries({queryKey: ["userBookings", "active"]});
    queryClient.invalidateQueries({queryKey: ["userBooking", bookingId]});
    Toast.show({
      type: "success",
      text1: "Your new driver has your package",
      text2: "They're heading to the drop-off.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 8000,
    });
  };
  socket.on("bookingHandoverCompleted", handler);
  return () => socket.off("bookingHandoverCompleted", handler);
};

/**
 * `pickupDueUpdated`: the server set (or cleared) when the driver should
 * reach the pickup and from when the customer may cancel as a driver no-show.
 * Patched in right away, then refetched: a refetch already in flight would
 * otherwise bring back the old values over the patch.
 */
export const pickupDueUpdated = (socket: Socket) => {
  const handler = (payload: PickupDueUpdatedPayload) => {
    if (!payload?.bookingId) return;
    noteServerNow(payload.serverNow);
    patchActiveBooking(payload.bookingId, (booking) => ({
      ...booking,
      pickupDueAt: payload.pickupDueAt ?? null,
      noShowCancelAt: payload.noShowCancelAt ?? null,
    }));
    void queryClient.invalidateQueries({
      queryKey: ["userBooking", payload.bookingId],
    });
    void queryClient.invalidateQueries({queryKey: ["userBookings", "active"]});
  };

  socket.on("pickupDueUpdated", handler);
  return () => socket.off("pickupDueUpdated", handler);
};

/**
 * The driver's other work changed (they took, finished or dropped a booking):
 * patch this booking's queue info in the detail and active-list caches.
 */
export const bookingQueueUpdated = (socket: Socket) => {
  const handler = ({bookingId, driverQueue}: BookingQueueUpdatedPayload) => {
    if (!bookingId || !driverQueue) return;

    queryClient.setQueryData<Booking>(["userBooking", bookingId], (old) =>
      old ? {...old, driverQueue} : old,
    );

    queryClient.setQueriesData(
      {queryKey: ["userBookings", "active"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.map((booking: Booking) =>
              booking._id === bookingId ? {...booking, driverQueue} : booking,
            ),
          })),
        };
      },
    );

    // An open chat lists the bookings shared with this driver; refresh it.
    const {activeChat} = useAppStore.getState();
    if (activeChat) {
      void queryClient.invalidateQueries({
        queryKey: ["conversation", activeChat.conversationId],
      });
    }
  };
  socket.on("bookingQueueUpdated", handler);
  return () => socket.off("bookingQueueUpdated", handler);
};

/**
 * The tip on one of this customer's bookings changed (from this device or
 * another): patch it into the detail and pending-list caches.
 */
export const tipUpdated = (socket: Socket) => {
  const handler = ({bookingId, tipAmount, tipUpdatedAt}: TipUpdatedPayload) => {
    if (!bookingId || typeof tipAmount !== "number") return;
    const patch = (booking: Booking) =>
      booking._id === bookingId ? {...booking, tipAmount, tipUpdatedAt} : booking;

    queryClient.setQueryData<Booking>(["userBooking", bookingId], (old) =>
      old ? patch(old) : old,
    );
    queryClient.setQueriesData(
      {queryKey: ["userBookings", "pending"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.map(patch),
          })),
        };
      },
    );
  };
  socket.on("tipUpdated", handler);
  return () => socket.off("tipUpdated", handler);
};

/**
 * Auto accept on one of this customer's bookings changed (from this device or
 * another): patch it into the detail and pending-list caches.
 */
export const autoAcceptUpdated = (socket: Socket) => {
  const handler = ({bookingId, autoAccept}: AutoAcceptUpdatedPayload) => {
    if (!bookingId || typeof autoAccept !== "boolean") return;
    const patch = (booking: Booking) =>
      booking._id === bookingId ? {...booking, autoAccept} : booking;

    queryClient.setQueryData<Booking>(["userBooking", bookingId], (old) =>
      old ? patch(old) : old,
    );
    queryClient.setQueriesData(
      {queryKey: ["userBookings", "pending"]},
      (oldData: any) => {
        if (!oldData?.pages) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page: any) => ({
            ...page,
            bookings: page.bookings.map(patch),
          })),
        };
      },
    );
  };
  socket.on("autoAcceptUpdated", handler);
  return () => socket.off("autoAcceptUpdated", handler);
};

/**
 * A driver got one of this customer's bookings. With auto accept that can
 * happen while they're anywhere in the app, not only on the screen where they
 * accept, so the Request tab lists are refreshed here.
 */
const DRIVER_ASSIGNED_EVENTS = [
  "driverAccepted",
  "poolingOfferResult",
  "driverAcceptedSchedule",
] as const;

export const driverAssignedRefresh = (socket: Socket) => {
  const handler = () => {
    queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
    for (const status of ["pending", "scheduled", "active"]) {
      queryClient.invalidateQueries({
        queryKey: ["userBookings", status],
        exact: false,
      });
    }
  };
  for (const event of DRIVER_ASSIGNED_EVENTS) socket.on(event, handler);
  return () => {
    for (const event of DRIVER_ASSIGNED_EVENTS) socket.off(event, handler);
  };
};

/**
 * Support held a booking to verify it, or cleared it: the Request tab card
 * switches between "Verifying your booking" and the normal search.
 */
const BOOKING_HOLD_EVENTS = ["bookingOnHold", "bookingHoldCleared"] as const;

export const bookingHoldRefresh = (socket: Socket) => {
  const handler = () => {
    queryClient.invalidateQueries({queryKey: ["userBookings", "pending"], exact: false});
  };
  for (const event of BOOKING_HOLD_EVENTS) socket.on(event, handler);
  return () => {
    for (const event of BOOKING_HOLD_EVENTS) socket.off(event, handler);
  };
};

export const continuanceCancelledClient = (socket: Socket) => {
  const handler = (payload: {bookingId: string; reason: "driver" | "timeout"}) => {
    queryClient.invalidateQueries({queryKey: ["userBookings", "active"]});
    queryClient.invalidateQueries({queryKey: ["userBooking", payload.bookingId]});
    Toast.show({
      type: "info",
      text1: "Driver continuing",
      text2:
        payload.reason === "driver"
          ? "Your original driver will continue the delivery."
          : "No replacement found. Your original driver will continue.",
      position: "top",
      topOffset: TOAST_TOP_OFFSET,
      visibilityTime: 4000,
    });
  };
  socket.on("continuance_cancelled", handler);
  return () => socket.off("continuance_cancelled", handler);
};
