import DriverDetailsModal from "@/components/modals/driverDetailsModal";
import DriverPhotoPair from "@/components/DriverPhotoPair";
import ScanDriverQrModal from "@/components/qr/ScanDriverQrModal";
import DriverWorkloadNotice from "@/components/DriverWorkloadNotice";
import AutoAcceptToggle from "@/components/AutoAcceptToggle";
import TipSheet from "@/components/tip/TipSheet";
import {useBookingSettings} from "@/hooks/useBookingSettings";
import {useTipUpdate} from "@/hooks/useTipUpdate";
import {useAutoAccept} from "@/hooks/useAutoAccept";
import {getBookingById, getBookingOffers} from "@/api/book";
import {describeOfferWorkload} from "@/utils/helpers/driverWorkload";
import {ensureSocketConnected} from "@/utils/helpers/socketConnection";
import {queryClient} from "@/lib/queryClient";
import {useSocket} from "@/sockets/context/SocketProvider";
import {useAppStore} from "@/store/useAppStore";
import {useDriverLocationStore} from "@/store/useDriverLocationStore";
import {RequestedDriver} from "@/types/book";
import type {Notification, NotificationsResponse} from "@/types/notification";
import {STATIC_IMAGES} from "@/utils/constants";
import {Ionicons} from "@expo/vector-icons";
import {usePreventRemove} from "@react-navigation/native";
import type {InfiniteData} from "@tanstack/react-query";
import {Image, ImageBackground} from "expo-image";
import {LinearGradient} from "expo-linear-gradient";
import {router, useLocalSearchParams, type Href} from "expo-router";
import {cssInterop} from "nativewind";
import React, {memo, useCallback, useEffect, useRef, useState} from "react";
import {
  Alert,
  Animated,
  AppState,
  BackHandler,
  Easing,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

const AnimatedView = cssInterop(Animated.View, {className: "style"});

// Backend `error` titles for a failed accept/reject of one offer
// (fastmet_backend/src/sockets/handlers/client/booking.ts)
const OFFER_ERROR_TITLES = new Set([
  "Offer unavailable",
  "Driver unavailable",
  "Driver busy",
  "Could not join trip",
]);

/** The booking moved from the search (Request tab) to the active list. */
const invalidateBookingLists = () => {
  queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
  for (const status of ["active", "pending"]) {
    queryClient.invalidateQueries({
      queryKey: ["userBookings", status],
      exact: false,
    });
  }
};

// Radar disc (size-72). It scales down to fit the space left by the offer
// list, and hides once it would be smaller than RADAR_MIN_SCALE.
const RADAR_SIZE = 288;
const RADAR_MIN_SCALE = 0.35;
const RADAR_HIDDEN_SCALE = 0.01; // not 0: a zero scale can't be inverted

const formatRadius = (km: number) => {
  if (km < 1) {
    return `${Math.round(km * 1000)}m`;
  }
  return `${km.toFixed(1)}km`;
};

export default function SearchingDriver() {
  //get params
  const {bookingId, type, onHold} = useLocalSearchParams<{
    bookingId: string;
    type: "asap" | "pooling";
    /** "1": the booking was saved on hold for verification. */
    onHold?: string;
  }>();

  const isPooling = type === "pooling";
  const [waitingForTripStart, setWaitingForTripStart] = useState(false);
  // Held for verification: no search or offers until support clears it.
  const [verifying, setVerifying] = useState(onHold === "1");

  const sweepAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const inset = useSafeAreaInsets();
  const [drivers, setDrivers] = useState<RequestedDriver[]>([]);
  const socket = useSocket();
  // Leaving runs in an effect, after the render that turns off usePreventRemove.
  // The first exit wins; later socket events or resyncs are ignored.
  const [isExiting, setIsExiting] = useState(false);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const leave = useCallback((navigate: () => void) => {
    if (pendingExitRef.current) return;
    pendingExitRef.current = navigate;
    setIsExiting(true);
  }, []);
  useEffect(() => {
    if (!isExiting || !pendingExitRef.current) return;
    pendingExitRef.current();
  }, [isExiting]);

  // Pops the whole booking flow off the root stack, so back never returns to it
  const exitToDrawer = useCallback(
    (href: Href) => leave(() => router.dismissTo(href)),
    [leave],
  );
  // Swaps this screen for the map (paymentMethod already dropped the setup
  // screens). Back from the map goes to Request.
  const exitToActiveMap = useCallback(
    (id: string) =>
      leave(() =>
        router.replace({
          pathname: "/(root_screens)/booking/viewOnMap",
          params: {bookingId: id},
        }),
      ),
    [leave],
  );
  // Single modal state managed at parent level
  const [selectedDriver, setSelectedDriver] = useState<RequestedDriver | null>(
    null,
  );
  // The customer tapped Cancel Request here, so a cancel is their own.
  const cancelRequestedRef = useRef(false);
  // Read by the socket error handler without re-subscribing on every select
  const selectedDriverRef = useRef(selectedDriver);
  useEffect(() => {
    selectedDriverRef.current = selectedDriver;
  }, [selectedDriver]);

  // Tip: editable until a driver is chosen. While any offer is live the
  // server only accepts raises, so the sheet does the same.
  const {maxTip} = useBookingSettings();
  const [tipAmount, setTipAmount] = useState(0);
  const [tipSheetOpen, setTipSheetOpen] = useState(false);
  const {submit: submitTip, pending: tipPending} = useTipUpdate(
    bookingId,
    (amount, source) => {
      setTipAmount(amount);
      if (source === "mine") setTipSheetOpen(false);
    },
  );
  const tipLocked = drivers.length > 0;
  const canEditTip = !waitingForTripStart && !verifying && !isExiting;
  useEffect(() => {
    if (!canEditTip) setTipSheetOpen(false);
  }, [canEditTip]);

  // Auto accept: the first driver to offer gets the booking. Can be turned
  // off anytime before a driver is chosen, but only turned on while no offer
  // is waiting (the server enforces both).
  const [autoAccept, setAutoAccept] = useState(false);
  const {submit: submitAutoAccept, pending: autoAcceptPending} = useAutoAccept(
    bookingId,
    setAutoAccept,
  );
  const canChangeAutoAccept = !waitingForTripStart && !verifying && !isExiting;

  // Scan the QR of a driver the client is with: assigns them directly (ASAP).
  const canScanQr =
    !isPooling && !waitingForTripStart && !verifying && !isExiting;
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrAssigning, setQrAssigning] = useState(false);
  const qrTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearQrTimeout = useCallback(() => {
    if (qrTimeoutRef.current) clearTimeout(qrTimeoutRef.current);
    qrTimeoutRef.current = null;
  }, []);

  useEffect(() => {
    if (canScanQr) return;
    clearQrTimeout();
    setQrScannerOpen(false);
    setQrAssigning(false);
  }, [canScanQr, clearQrTimeout]);

  useEffect(() => clearQrTimeout, [clearQrTimeout]);

  const resyncBookingState = useCallback(async () => {
    if (!bookingId) return;
    try {
      const [booking, offersRes] = await Promise.all([
        getBookingById(bookingId),
        getBookingOffers(bookingId),
      ]);

      if (
        booking.status === "active" ||
        booking.status === "picked_up" ||
        booking.status === "need_continuance"
      ) {
        exitToActiveMap(bookingId);
        return;
      }

      // No clearStates() on exit: paymentMethod cleared the draft at submit,
      // and a screen opened from a push must not wipe a newer draft.
      if (booking.status === "cancelled" || booking.status === "completed") {
        exitToDrawer("/(drawer)/book");
        return;
      }

      // Pooling: accepted, waiting for the driver to start the trip.
      setWaitingForTripStart(isPooling && booking.status === "pending");
      setVerifying(booking.status === "on_hold");

      setTipAmount(booking.tipAmount ?? 0);
      setAutoAccept(booking.autoAccept === true);

      setDrivers(
        (offersRes.offers ?? []).map((offer) => ({
          ...offer,
          bookingId,
        })),
      );
    } catch {
      // 404 = expired / deleted searching booking
      Toast.show({
        type: "error",
        text1: "Request Expired",
        text2: "This booking is no longer available. Please try again.",
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
      exitToDrawer("/(drawer)/book");
    }
  }, [bookingId, isPooling, exitToActiveMap, exitToDrawer]);

  useEffect(() => {
    void resyncBookingState();
  }, [resyncBookingState]);

  useEffect(() => {
    const onAppState = (state: string) => {
      if (state === "active") void resyncBookingState();
    };
    const sub = AppState.addEventListener("change", onAppState);
    return () => sub.remove();
  }, [resyncBookingState]);

  useEffect(() => {
    const onConnect = () => {
      void resyncBookingState();
    };
    socket.on("connect", onConnect);
    return () => {
      socket.off("connect", onConnect);
    };
  }, [socket, resyncBookingState]);

  // 1. Prevent screen removal (for both platforms)
  usePreventRemove(!isExiting, () => null);
  // 2. Android hardware back override
  useEffect(() => {
    if (Platform.OS !== "android") return;

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      () => !isExiting, // Block until the screen leaves on its own
    );

    return () => backHandler.remove();
  }, [isExiting]);

  useEffect(() => {
    // Faster, smoother rotation for 2026 UI standards
    Animated.loop(
      Animated.timing(sweepAnim, {
        toValue: 1,
        duration: 2500,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ).start();

    // Subtle breathing pulse
    Animated.loop(
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 2000,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    ).start();

    return () => {
      sweepAnim.setValue(0);
      pulseAnim.setValue(0);
    };
  }, [pulseAnim, sweepAnim]);

  const sweepRotate = sweepAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 1.9],
  });

  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 0],
  });

  // Fit the radar into whatever height its area gets. Transforms don't change
  // layout, so this can't loop.
  const radarScale = useRef(new Animated.Value(1)).current;
  const radarLaidOutRef = useRef(false);
  const handleRadarLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const fit = Math.min(1, (e.nativeEvent.layout.height - 16) / RADAR_SIZE);
      const target = fit >= RADAR_MIN_SCALE ? fit : RADAR_HIDDEN_SCALE;
      if (!radarLaidOutRef.current) {
        radarLaidOutRef.current = true;
        radarScale.setValue(target);
        return;
      }
      Animated.timing(radarScale, {
        toValue: target,
        duration: 250,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    },
    [radarScale],
  );
  const radarOpacity = radarScale.interpolate({
    inputRange: [RADAR_HIDDEN_SCALE, RADAR_MIN_SCALE],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  // With offers on screen the cards get the space: compact header and toggle.
  const showOffers = drivers.length > 0 && !waitingForTripStart;

  //SOCKETS LISTENER
  useEffect(() => {
    // These events go to the customer's room, so they can be about another of
    // their bookings (e.g. a scheduled one auto-cancelled). Without an id,
    // ask the server where this booking stands.
    const isThisBooking = (eventBookingId?: string) => {
      if (!eventBookingId) {
        void resyncBookingState();
        return false;
      }
      return String(eventBookingId) === String(bookingId);
    };

    const handleBookingCancelled = ({
      bookingId: cancelledId,
      notification,
    }: {
      bookingId?: string;
      notification?: Notification | null;
    } = {}) => {
      if (!isThisBooking(cancelledId)) return;

      // Clear driver location cache for this booking
      useDriverLocationStore.getState().clearDriverLocationCache(bookingId);

      exitToDrawer("/(drawer)/(tabs)/request?tab=cancelled");
      // Rewards list: a returned voucher is usable again.
      if (!cancelRequestedRef.current) {
        void queryClient.invalidateQueries({queryKey: ["rewards"], exact: false});
      }
      Toast.show({
        type: cancelRequestedRef.current ? "success" : "info",
        text1: cancelRequestedRef.current
          ? "Booking Cancelled"
          : notification?.title || "Booking Cancelled",
        text2: cancelRequestedRef.current
          ? "Successfully cancelled booking"
          : notification?.message || "This booking was cancelled.",
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    // ASAP only (client accepts)
    const handleDriverAccepted = ({bookingId}: {bookingId: string}) => {
      if (isPooling) return;
      // Auto accept can assign another of the customer's searching bookings.
      if (!isThisBooking(bookingId)) return;
      Toast.show({
        type: "driverAccepted",
        text1: "Driver Found! 🎉",
        text2: "Your driver is on the way",
        position: "top",
        visibilityTime: 10_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      setSelectedDriver(null);
      invalidateBookingLists();
      exitToActiveMap(bookingId);
    };

    // Pooling only — driver started the trip (pre-trip) or mid-trip join
    const handlePoolingTripStarted = ({
      bookingId: startedId,
      tripId,
      bookingCount,
      totalDistance,
      totalDuration,
    }: {
      bookingId?: string;
      tripId: string;
      bookingCount: number;
      totalDistance: number;
      totalDuration: number;
    }) => {
      if (!isPooling || !tripId) return;
      if (!isThisBooking(startedId)) return;
      setWaitingForTripStart(false);

      // Server sends km and minutes.
      const distanceKm = Number(totalDistance).toFixed(1);
      const durationMin = Math.round(Number(totalDuration));
      const otherBookings = bookingCount - 1;

      Toast.show({
        type: "success",
        text1: "Trip Started! 🎉",
        text2:
          otherBookings > 0
            ? `Driver has ${otherBookings} other booking${
                otherBookings > 1 ? "s" : ""
              } to complete alongside yours. Total route: ${distanceKm} km, ${durationMin} min.`
            : `Total route: ${distanceKm} km, ${durationMin} min.`,
        position: "top",
        visibilityTime: 10_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });

      invalidateBookingLists();
      exitToActiveMap(bookingId);
    };

    const handlePoolingOfferResult = ({
      bookingId: resultBookingId,
      joinedActiveTrip,
    }: {
      bookingId: string;
      joinedActiveTrip: boolean;
    }) => {
      if (!isPooling || resultBookingId !== bookingId) return;
      // Pre-trip: show wait banner. Mid-trip: poolingTripStarted navigates.
      if (!joinedActiveTrip) {
        setWaitingForTripStart(true);
      }
    };

    const errorHandler = ({
      text1,
      text2,
      message,
    }: {
      text1?: string;
      text2?: string;
      message?: string;
    }) => {
      // A failed accept only affects that offer; the search keeps going
      if (text1 && OFFER_ERROR_TITLES.has(text1)) {
        Toast.show({
          type: "error",
          text1,
          text2: text2 || message,
          position: "top",
          visibilityTime: 5_000,
          swipeable: true,
          topOffset: TOAST_TOP_OFFSET,
        });
        const failedId = selectedDriverRef.current?.id;
        setSelectedDriver(null);
        if (failedId && text1 !== "Driver busy") {
          setDrivers((prev) => prev.filter((d) => d.id !== failedId));
        }
        return;
      }

      Toast.show({
        type: "error",
        text1: text1 || "Error",
        text2: text2 || message,
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      exitToDrawer("/(drawer)/book");
    };

    const handleBookingExpired = ({
      bookingId: expiredId,
      message,
      notification,
      unreadNotifications,
    }: {
      bookingId?: string;
      message: string;
      notification: Notification;
      unreadNotifications: number;
    }) => {
      if (!isThisBooking(expiredId)) return;

      // Invalidate voucher queries (voucher may have been released)
      queryClient.invalidateQueries({
        queryKey: ["rewards"],
        exact: false,
      });

      Toast.show({
        type: "error",
        text1: "Request Expired",
        text2: message,
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      useAppStore.getState().setUnreadNotificationCount(unreadNotifications);

      // If notifications have been fetched before, prepend this notif in the cache
      const notificationsQueries = queryClient.getQueriesData<
        InfiniteData<NotificationsResponse>
      >({queryKey: ["notifications"]});

      const hasNotificationsCache = notificationsQueries.some(
        ([, data]) => !!data?.pages?.length,
      );

      if (hasNotificationsCache) {
        queryClient.setQueriesData<InfiniteData<NotificationsResponse>>(
          {queryKey: ["notifications"]},
          (old) => {
            if (!old?.pages?.length) return old;

            const alreadyExists = old.pages.some((p) =>
              p.notifications.some((n) => n._id === notification._id),
            );
            if (alreadyExists) return old;

            return {
              ...old,
              pages: old.pages.map((page, idx) =>
                idx === 0
                  ? {
                      ...page,
                      notifications: [notification, ...page.notifications],
                    }
                  : page,
              ),
            };
          },
        );
      }

      // Keep unread count query cache in sync with backend-provided count
      queryClient.setQueryData(["notificationUnreadCount"], {
        unreadCount: unreadNotifications,
      });

      exitToDrawer("/(drawer)/book");
    };

    // Support held the booking to verify it: offers were withdrawn.
    const handleBookingOnHold = ({
      bookingId: heldId,
      message,
    }: {
      bookingId?: string;
      message?: string;
    }) => {
      if (!isThisBooking(heldId)) return;
      setVerifying(true);
      setDrivers([]);
      setSelectedDriver(null);
      Toast.show({
        type: "info",
        text1: "Verifying your booking",
        text2: message || "This usually takes a few minutes.",
        position: "top",
        visibilityTime: 6_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    const handleBookingHoldCleared = ({bookingId: clearedId}: {bookingId?: string}) => {
      if (!isThisBooking(clearedId)) return;
      setVerifying(false);
      Toast.show({
        type: "success",
        text1: "Booking confirmed",
        text2: "We're finding you a driver now.",
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    socket.on("bookingCancelled", handleBookingCancelled);
    socket.on("driverAccepted", handleDriverAccepted);
    socket.on("poolingTripStarted", handlePoolingTripStarted);
    socket.on("poolingOfferResult", handlePoolingOfferResult);
    socket.on("error", errorHandler);
    socket.on("bookingExpired", handleBookingExpired);
    socket.on("bookingOnHold", handleBookingOnHold);
    socket.on("bookingHoldCleared", handleBookingHoldCleared);

    return () => {
      socket.off("bookingCancelled", handleBookingCancelled);
      socket.off("driverAccepted", handleDriverAccepted);
      socket.off("poolingTripStarted", handlePoolingTripStarted);
      socket.off("poolingOfferResult", handlePoolingOfferResult);
      socket.off("error", errorHandler);
      socket.off("bookingExpired", handleBookingExpired);
      socket.off("bookingOnHold", handleBookingOnHold);
      socket.off("bookingHoldCleared", handleBookingHoldCleared);
    };
  }, [
    socket,
    isPooling,
    bookingId,
    exitToActiveMap,
    exitToDrawer,
    resyncBookingState,
  ]);

  // Driver offers listener — ASAP vs pooling use different events but same data shape
  useEffect(() => {
    const handleAcceptanceRequest = (data: RequestedDriver) => {
      // Check against the latest list: two events can arrive before a re-render.
      // A repeat offer from the same driver replaces the old card.
      setDrivers((prev) => [
        data,
        ...prev.filter((driver) => driver.id !== data.id),
      ]);
    };

    const event = isPooling
      ? "acceptanceRequestedPooling"
      : "acceptanceRequestedASAP";
    socket.on(event, handleAcceptanceRequest);
    return () => {
      socket.off(event, handleAcceptanceRequest);
    };
  }, [socket, isPooling]);

  //SOCKETS LISTENER
  useEffect(() => {
    const handleCancelOffer = ({
      driverId,
      bookingId: cancelledBookingId,
      reason,
    }: {
      driverId: string;
      bookingId?: string;
      /** Pooling: the driver couldn't take the booking (declined, timed out...). */
      reason?: string;
    }) => {
      if (cancelledBookingId && cancelledBookingId !== bookingId) return;
      setDrivers((prev) => prev.filter((driver) => driver.id !== driverId));
      if (selectedDriver?.id === driverId) setSelectedDriver(null);

      // The search goes on: other drivers can still offer.
      if (isPooling && reason) {
        Toast.show({
          type: "info",
          text1: "Still searching",
          text2:
            "Your driver couldn't take your booking. We're finding you another driver.",
          position: "top",
          visibilityTime: 6_000,
          swipeable: true,
          topOffset: TOAST_TOP_OFFSET,
        });
      }

      // Only the accepted driver backing out ends the wait for the trip, so
      // read the booking's status instead of guessing.
      if (isPooling) void resyncBookingState();
    };

    const event = isPooling ? "offerCancelledPooling" : "offerCancelledAsap";
    socket.on(event, handleCancelOffer);
    return () => {
      socket.off(event, handleCancelOffer);
    };
  }, [selectedDriver?.id, socket, isPooling, bookingId, resyncBookingState]);

  // Success arrives as `driverAccepted` (handled above); a refusal keeps the
  // search going.
  useEffect(() => {
    const handleQrAssignFailed = ({
      bookingId: failedId,
      message,
    }: {
      bookingId?: string;
      code?: string;
      message?: string;
    }) => {
      if (failedId && failedId !== bookingId) return;
      clearQrTimeout();
      setQrAssigning(false);
      setQrScannerOpen(false);
      Toast.show({
        type: "error",
        text1: "Can't book this driver",
        text2: message || "Please try again.",
        position: "top",
        visibilityTime: 6_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    socket.on("driverQrAssignFailed", handleQrAssignFailed);
    return () => {
      socket.off("driverQrAssignFailed", handleQrAssignFailed);
    };
  }, [socket, bookingId, clearQrTimeout]);

  const handleQrConfirmed = (qr: string) => {
    if (qrAssigning) return;
    // socket.io would hold the request and send it at some later reconnect.
    if (!socket.connected) {
      setQrScannerOpen(false);
      Toast.show({
        type: "error",
        text1: "You're offline",
        text2: "Check your connection and try again.",
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
      return;
    }

    setQrAssigning(true);
    socket.emit("assignDriverByQr", {bookingId, qr});

    clearQrTimeout();
    qrTimeoutRef.current = setTimeout(() => {
      setQrAssigning(false);
      setQrScannerOpen(false);
      Toast.show({
        type: "error",
        text1: "No response",
        text2: "We couldn't confirm the driver. Please try again.",
        position: "top",
        visibilityTime: 5_000,
        topOffset: TOAST_TOP_OFFSET,
      });
      // It may have gone through with the reply lost.
      void resyncBookingState();
    }, 15_000);
  };

  const handleRemoveDriver = (id: string) => {
    setDrivers((prev) => prev.filter((driver) => driver.id !== id));
    socket.emit("asapTimerEnd", {driverId: id, bookingId});
  };

  const handleCancelRequest = () => {
    Alert.alert(
      "Cancel Request",
      "Are you sure you want to cancel?",
      [
        {
          text: "No",
          style: "cancel",
        },
        {
          text: "Yes",
          style: "destructive",
          onPress: () => {
            if (!ensureSocketConnected(socket)) return;
            cancelRequestedRef.current = true;
            socket.emit("cancelBookingRequest", {bookingId});
          },
        },
      ],
      {cancelable: true},
    );
  };

  return (
    <ImageBackground
      source={STATIC_IMAGES.map_bg}
      style={{flex: 1}}
      contentFit="cover"
    >
      <View
        className="flex-1 px-6 bg-black/70"
        style={{paddingTop: showOffers ? Math.max(40, inset.top + 12) : 40}}
      >
        {/* Top Section: Status (ASAP and pooling share the radius search) */}
        <SearchRadiusIndicator
          bookingId={bookingId}
          compact={showOffers}
          verifying={verifying}
        />

        {/* Center Section: The Radar (takes the leftover height) */}
        <View
          className="items-center justify-center flex-1"
          onLayout={handleRadarLayout}
          style={{pointerEvents: "none"}}
        >
          <Animated.View
            style={{
              width: RADAR_SIZE,
              height: RADAR_SIZE,
              alignItems: "center",
              justifyContent: "center",
              opacity: radarOpacity,
              transform: [{scale: radarScale}],
            }}
          >
            {/* Ambient Pulse Glow */}
            <AnimatedView
              className="absolute rounded-full size-64 bg-orange-500/50"
              style={{
                transform: [{scale: pulseScale}],
                opacity: pulseOpacity,
              }}
            />
  
            {/* Main Radar Disc */}
            <View className="items-center justify-center overflow-hidden border rounded-full size-72 border-white/10 bg-black/40">
              {/* Background Rings */}
              {[1, 2, 3].map((i) => (
                <View
                  key={i}
                  className="absolute rounded-full border-lightPrimary/20"
                  style={{width: i * 80, height: i * 80, borderWidth: 4 - i}}
                />
              ))}
  
              {/* The Rotating Sweep */}
              <AnimatedView
                style={{
                  ...StyleSheet.absoluteFillObject,
                  transform: [{rotate: sweepRotate}],
                }}
              >
                {/* This View creates the "Pie Slice" sweep */}
                <LinearGradient
                  colors={["rgba(251, 146, 60, 0.5)", "transparent"]}
                  start={{x: 1, y: 0}}
                  end={{x: 0, y: 1}}
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    width: "50%",
                    height: "50%",
                    borderTopRightRadius: 128, // Matches radius (64*2 / 2)
                  }}
                />
                {/* Leading Scanning Line */}
                <View className="absolute top-0 left-1/2 w-[2px] h-1/2 bg-orange-400 shadow-lg shadow-orange-500" />
              </AnimatedView>
  
              {/* Center Logo Hub */}
              <View className="items-center justify-center border-2 border-orange-500 rounded-full shadow-2xl size-28 bg-slate-900 shadow-orange-500/50">
                <Image
                  source={STATIC_IMAGES.fastmetLogo}
                  style={{width: 50, height: 50}}
                  contentFit="fill"
                />
              </View>
            </View>
          </Animated.View>
        </View>

        {/* Bottom Section: Driver Card and Cancel Button. Shrinks (the list
            scrolls) when the screen is too short for everything. */}
        <View style={{marginBottom: inset.bottom + 10, flexShrink: 1}}>
          {showOffers && (
            <DriverListCard
              drivers={drivers}
              handleRemoveDriver={handleRemoveDriver}
              bookingId={bookingId}
              setDrivers={setDrivers}
              selectedDriver={selectedDriver}
              setSelectedDriver={setSelectedDriver}
              isPooling={isPooling}
            />
          )}

          {canChangeAutoAccept && (
            <View className={drivers.length > 0 ? "mt-3" : undefined}>
              <AutoAcceptToggle
                variant="dark"
                value={autoAccept}
                onChange={submitAutoAccept}
                hasOffers={drivers.length > 0}
                pending={autoAcceptPending}
                compact={showOffers}
              />
            </View>
          )}

          {/* Waiting for trip start banner — pooling only */}
          {isPooling && waitingForTripStart ? (
            <>
              <View className="flex-row items-center gap-3 px-4 py-3 border rounded-2xl bg-green-500/20 border-green-500/40">
                <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                <View className="flex-1">
                  <Text className="font-bold text-white">Offer Accepted!</Text>
                  <Text className="text-gray-300 text-xs mt-0.5">
                    Waiting for the driver to start the trip. If they
                    can&apos;t, we&apos;ll keep searching for you.
                  </Text>
                </View>
              </View>
              {/* Cancelling stays possible until the trip starts */}
              <View className="flex-row gap-2 mt-3">
                <ActionChip
                  icon="close"
                  label="Cancel"
                  accessibilityLabel="Cancel request"
                  tone="neutral"
                  onPress={handleCancelRequest}
                />
              </View>
            </>
          ) : (
            // One compact row so the offer list keeps the space
            <View className="flex-row gap-2 mt-3">
              <ActionChip
                icon="close"
                label="Cancel"
                accessibilityLabel="Cancel request"
                tone="neutral"
                onPress={handleCancelRequest}
              />
              {canEditTip && (
                <ActionChip
                  icon="gift"
                  label={
                    tipAmount > 0
                      ? `₱${tipAmount.toLocaleString("en-US")} tip`
                      : "Add tip"
                  }
                  accessibilityLabel={
                    tipAmount > 0
                      ? `Change tip, currently ₱${tipAmount}${
                          tipLocked ? ", raise only" : ""
                        }`
                      : "Add a tip"
                  }
                  tone={tipAmount > 0 ? "success" : "accent"}
                  onPress={() => setTipSheetOpen(true)}
                />
              )}
              {canScanQr && (
                <ActionChip
                  icon="qr-code-outline"
                  label="Scan QR"
                  accessibilityLabel="Scan driver QR"
                  tone="accent"
                  onPress={() => setQrScannerOpen(true)}
                />
              )}
            </View>
          )}
        </View>
      </View>

      <TipSheet
        visible={tipSheetOpen}
        currentTip={tipAmount}
        maxTip={maxTip}
        locked={tipLocked}
        pending={tipPending}
        onClose={() => setTipSheetOpen(false)}
        onSubmit={submitTip}
      />

      <ScanDriverQrModal
        visible={qrScannerOpen}
        previewInput={bookingId ? {bookingId} : null}
        onClose={() => {
          if (!qrAssigning) setQrScannerOpen(false);
        }}
        onConfirm={handleQrConfirmed}
        confirming={qrAssigning}
      />
    </ImageBackground>
  );
}

const ACTION_CHIP_TONES = {
  accent: {box: "border-lightPrimary/70 bg-black/40", color: "#FFA840"},
  success: {box: "border-green-400/60 bg-green-500/20", color: "#4ADE80"},
  neutral: {box: "border-white/25 bg-white/15", color: "#FFFFFF"},
} as const;

const ActionChip = ({
  icon,
  label,
  accessibilityLabel,
  tone,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  accessibilityLabel: string;
  tone: keyof typeof ACTION_CHIP_TONES;
  onPress: () => void;
}) => {
  const {box, color} = ACTION_CHIP_TONES[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={`flex-1 flex-row gap-1.5 justify-center items-center px-2 py-3 rounded-xl border active:opacity-80 ${box}`}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text className="text-sm font-semibold" style={{color}} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
};

// How long an unanswered ASAP accept blocks a second tap.
const ACCEPT_RETRY_AFTER_MS = 10_000;

const DriverListCard = ({
  drivers,
  handleRemoveDriver,
  bookingId,
  setDrivers,
  selectedDriver,
  setSelectedDriver,
  isPooling,
}: {
  drivers: RequestedDriver[];
  setDrivers: React.Dispatch<React.SetStateAction<RequestedDriver[]>>;
  handleRemoveDriver: (id: string) => void;
  bookingId: string;
  selectedDriver: RequestedDriver | null;
  setSelectedDriver: React.Dispatch<
    React.SetStateAction<RequestedDriver | null>
  >;
  isPooling: boolean;
}) => {
  const socket = useSocket();
  const selectedId = selectedDriver?.id;

  // Server pauses this offer's TTL while its details are open
  useEffect(() => {
    if (!selectedId) return;
    socket.emit("holdOffer", {driverId: selectedId, bookingId});
    return () => {
      socket.emit("releaseOffer", {driverId: selectedId, bookingId});
    };
  }, [selectedId, socket, bookingId]);

  // One ASAP accept per open details sheet. A double tap would send a second
  // acceptDriver whose "Driver busy" / "Offer unavailable" reply shows an
  // error while the first one is succeeding. The server already lets only
  // one through; this keeps the screen from showing the losing reply.
  const acceptInFlightRef = useRef(false);
  const acceptResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  // Success and offer errors both close the sheet, which clears the guard.
  useEffect(() => {
    acceptInFlightRef.current = false;
    if (acceptResetTimerRef.current) {
      clearTimeout(acceptResetTimerRef.current);
      acceptResetTimerRef.current = null;
    }
  }, [selectedId]);

  useEffect(
    () => () => {
      if (acceptResetTimerRef.current) clearTimeout(acceptResetTimerRef.current);
    },
    [],
  );

  const acceptDriver = useCallback(() => {
    if (!selectedDriver) return;
    if (!isPooling && acceptInFlightRef.current) return;
    // Tapped in the driver details Modal.
    if (!ensureSocketConnected(socket, {inModal: true})) return;

    if (isPooling) {
      socket.emit("acceptPoolingOffer", {
        driverId: selectedDriver.id,
        bookingId,
      });
      setSelectedDriver(null);
      // Wait UI / navigation come from poolingOfferResult + poolingTripStarted
    } else {
      acceptInFlightRef.current = true;
      // If no reply ever comes (and the sheet stays open), allow a retry.
      acceptResetTimerRef.current = setTimeout(() => {
        acceptInFlightRef.current = false;
        acceptResetTimerRef.current = null;
      }, ACCEPT_RETRY_AFTER_MS);
      socket.emit("acceptDriver", {
        driverId: selectedDriver.id,
        bookingId,
        type: "asap",
      });
    }
  }, [bookingId, selectedDriver, socket, isPooling, setSelectedDriver]);

  const rejectDriver = useCallback(() => {
    if (!selectedDriver) return;
    if (!ensureSocketConnected(socket, {inModal: true})) return;

    socket.emit("rejectOffer", {
      driverId: selectedDriver.id,
      bookingId,
    });
    setSelectedDriver(null);
    setDrivers((prev) => prev.filter((d) => d.id !== selectedDriver.id));
  }, [selectedDriver, socket, bookingId, setSelectedDriver, setDrivers]);

  const handleDriverSelect = useCallback(
    (driver: RequestedDriver) => {
      setSelectedDriver(driver);
    },
    [setSelectedDriver],
  );

  const handleCloseModal = useCallback(() => {
    setSelectedDriver(null);
  }, [setSelectedDriver]);

  return (
    <>
      <View style={{width: "100%", paddingHorizontal: 8, flexShrink: 1}}>
        <View style={{marginBottom: 8, paddingHorizontal: 4}}>
          <Text
            style={{
              color: "rgba(255, 255, 255, 0.9)",
              fontSize: 12,
              fontWeight: "600",
              textTransform: "uppercase",
              letterSpacing: 1,
            }}
          >
            Available Drivers ({drivers.length})
          </Text>
        </View>

        {/* Sized to its cards, shrinking to the room left on screen */}
        <View style={{flexShrink: 1}}>
          <ScrollView
            style={{flexGrow: 0, flexShrink: 1}}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{gap: 4, paddingBottom: 4}}
            nestedScrollEnabled={true}
          >
            {drivers.map((driver) => (
              <DriverRow
                key={driver.id}
                driver={driver}
                onRemove={handleRemoveDriver}
                onSelect={handleDriverSelect}
                // Only the held offer pauses; the others keep the server's clock
                isPaused={driver.id === selectedId}
                showAvailability={!isPooling}
              />
            ))}
          </ScrollView>
        </View>
      </View>

      {/* Single modal instance */}
      {selectedDriver && (
        <DriverDetailsModal
          isModalOpen={true}
          driver={selectedDriver}
          handleCloseModal={handleCloseModal}
          acceptDriver={acceptDriver}
          rejectDriver={rejectDriver}
          showAvailability={!isPooling}
        />
      )}
    </>
  );
};

const DriverRow = memo(
  ({
    driver,
    onRemove,
    onSelect,
    isPaused,
    showAvailability,
  }: {
    driver: RequestedDriver;
    onRemove: (id: string) => void;
    onSelect: (driver: RequestedDriver) => void;
    isPaused: boolean;
    showAvailability: boolean;
  }) => {
    const translateX = useRef(new Animated.Value(-400)).current;
    const opacity = useRef(new Animated.Value(0)).current;
    const progressAnim = useRef(new Animated.Value(100)).current;
    const initialRemainingMs =
      typeof driver.remainingMs === "number" && driver.remainingMs > 0
        ? driver.remainingMs
        : 60_000;
    const remainingTimeRef = useRef(initialRemainingMs);
    const animationRef = useRef<Animated.CompositeAnimation | null>(null);
    // Live values read inside animation callbacks so startTimer stays stable
    const isPausedRef = useRef(isPaused);
    isPausedRef.current = isPaused;
    const onRemoveRef = useRef(onRemove);
    onRemoveRef.current = onRemove;
    const entranceDoneRef = useRef(false);
    const wasPausedRef = useRef(false);

    const startTimer = useCallback(
      (duration: number) => {
        const clamped = Math.max(0, Math.min(duration, 60_000));
        const currentProgress = (clamped / 60_000) * 100;
        progressAnim.setValue(currentProgress);

        animationRef.current = Animated.timing(progressAnim, {
          toValue: 0,
          duration: clamped,
          useNativeDriver: false,
          easing: Easing.linear,
        });

        animationRef.current.start(({finished}) => {
          if (finished && !isPausedRef.current) {
            // Trigger swipe-right removal animation
            Animated.parallel([
              Animated.timing(translateX, {
                toValue: 400,
                duration: 400,
                useNativeDriver: true,
              }),
              Animated.timing(opacity, {
                toValue: 0,
                duration: 400,
                useNativeDriver: true,
              }),
            ]).start(() => {
              onRemoveRef.current(driver.id);
            });
          }
        });
      },
      [progressAnim, translateX, opacity, driver.id],
    );

    useEffect(() => {
      // Entrance animation - slide in from left
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: 0,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Start timer after entrance animation (unless the modal is open;
        // the resume effect starts it on close)
        entranceDoneRef.current = true;
        if (!isPausedRef.current) startTimer(remainingTimeRef.current);
      });

      return () => {
        if (animationRef.current) {
          animationRef.current.stop();
        }
      };
    }, [opacity, startTimer, translateX]);

    // Handle pause/resume based on isPaused prop
    useEffect(() => {
      if (isPaused) {
        wasPausedRef.current = true;
        if (animationRef.current && entranceDoneRef.current) {
          animationRef.current.stop();
          // Calculate remaining time based on current progress
          const currentProgressValue = (progressAnim as any)._value;
          remainingTimeRef.current = (currentProgressValue / 100) * 60_000;
        }
      } else if (wasPausedRef.current && entranceDoneRef.current) {
        wasPausedRef.current = false;
        startTimer(remainingTimeRef.current);
      }
    }, [isPaused, progressAnim, startTimer]);

    const handlePress = () => {
      onSelect(driver);
    };

    // Interpolate progress to percentage string
    const progressWidth = progressAnim.interpolate({
      inputRange: [0, 100],
      outputRange: ["0%", "100%"],
    });

    // Interpolate for color changes
    const progressBackgroundColor = progressAnim.interpolate({
      inputRange: [0, 33, 66, 100],
      outputRange: ["#EF4444", "#F59E0B", "#F59E0B", "#10B981"],
    });

    return (
      <Animated.View
        style={{
          opacity,
          transform: [{translateX}],
        }}
      >
        <Pressable onPress={handlePress}>
          <View className="relative w-full px-4 pt-3 pb-4 bg-gray-100 rounded-md">
            {/* Progress Bar (background) */}
            <View className="absolute bottom-0 left-0 right-0 h-[3px] bg-black/5">
              <Animated.View
                style={{
                  width: progressWidth,
                  backgroundColor: progressBackgroundColor,
                }}
                className="h-full rounded-full"
              />
            </View>

            {/* Top row: Driver Info + Distance */}
            <View className="flex-row items-center gap-3">
              <DriverPhotoPair
                profilePictureUrl={driver.profilePicture}
                plateImage={driver.plateImage}
                rating={driver.rating}
                size={40}
                onPressPhoto={() => handlePress()}
              />

              <View className="flex-1 min-w-0">
                <Text
                  className="text-sm font-semibold text-gray-900 capitalize"
                  numberOfLines={1}
                >
                  {driver.name}
                </Text>

                <Text
                  className="mt-0.5 text-xs text-gray-500"
                  numberOfLines={1}
                >
                  {driver.totalBookings} bookings
                </Text>
              </View>

              {typeof driver.distance === "number" && (
                <View className="items-center justify-center px-3 py-2 bg-orange-500 rounded-xl shrink-0">
                  <Text className="text-[10px] uppercase tracking-wide text-white">
                    Approx. Distance
                  </Text>
                  <Text className="text-sm font-bold text-white">
                    {driver.distance < 1
                      ? `${(driver.distance * 1000).toFixed(0)}m`
                      : `${driver.distance.toFixed(2)}km`}
                  </Text>
                </View>
              )}
            </View>

            {/* Workload notice: own full-width row */}
            {showAvailability && (
              <View className="w-full mt-2">
                <DriverWorkloadNotice
                  variant="pill"
                  label={describeOfferWorkload(driver)}
                />
              </View>
            )}
          </View>
        </Pressable>
      </Animated.View>
    );
  },
);

DriverRow.displayName = "DriverRow";

const SearchRadiusIndicator = ({
  bookingId,
  compact = false,
  verifying = false,
}: {
  bookingId: string;
  /** One pill instead of the full header (offers are on screen). */
  compact?: boolean;
  /** Held for verification: no search is running yet. */
  verifying?: boolean;
}) => {
  const [searchRadius, setSearchRadius] = useState(0.1);
  const [searchAttempt, setSearchAttempt] = useState(1);
  const socket = useSocket();

  useEffect(() => {
    const handleRadiusExpansion = ({
      bookingId: searchedId,
      radiusKm,
      attempt,
    }: {
      bookingId?: string;
      radiusKm: number;
      attempt: number;
    }) => {
      // Sent to the customer's room: it can be another of their searches.
      if (searchedId && String(searchedId) !== String(bookingId)) return;
      setSearchRadius(radiusKm);
      setSearchAttempt(attempt);
    };

    socket.on("radiusExpansion", handleRadiusExpansion);

    return () => {
      socket.off("radiusExpansion", handleRadiusExpansion);
    };
  }, [socket, bookingId]);

  if (verifying) {
    return (
      <View className="items-center mt-10">
        <Text className="text-2xl font-bold tracking-tight text-white">
          Verifying your booking...
        </Text>
        <Text className="mt-2 text-sm text-center text-gray-400">
          This usually takes a few minutes. We&apos;ll start finding a driver
          right after.
        </Text>
      </View>
    );
  }

  // Same component in both modes so radius/attempt state survives the switch.
  if (compact) {
    return (
      <View className="flex-row items-center self-center max-w-full gap-2 px-4 py-2 border rounded-full bg-orange-500/20 border-orange-500/30">
        <Ionicons name="radio-outline" size={16} color="#FB923D" />
        <Text
          className="text-sm font-semibold text-orange-400 shrink"
          numberOfLines={1}
        >
          Searching · {formatRadius(searchRadius)} · Attempt {searchAttempt}
        </Text>
      </View>
    );
  }

  return (
    <View className="items-center mt-10">
      <Text className="text-2xl font-bold tracking-tight text-white">
        Searching...
      </Text>
      <Text className="mt-2 text-sm text-gray-400">
        Connecting you with the best driver nearby
      </Text>

      {/* Search Radius Indicator */}
      <View className="px-4 py-2 mt-4 border rounded-full bg-orange-500/20 border-orange-500/30">
        <View className="flex-row items-center gap-2">
          <Ionicons name="radio-outline" size={16} color="#FB923D" />
          <Text className="text-sm font-semibold text-orange-400">
            Searching within {formatRadius(searchRadius)} radius
          </Text>
        </View>
      </View>

      {/* Attempt counter */}
      <Text className="mt-2 text-xs text-gray-400">
        Attempt {searchAttempt}
      </Text>
    </View>
  );
};

