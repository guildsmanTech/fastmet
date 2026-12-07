import {useAfterModalDismiss} from "@/hooks/useAfterModalDismiss";
import useSeeMoreDetails from "@/hooks/useSeeMoreDetails";
import {queryClient} from "@/lib/queryClient";
import {useRescheduleBookingMutation} from "@/mutations/booking";
import {useUserBookings} from "@/queries/bookingQueries";
import {useSocket} from "@/sockets/context/SocketProvider";
import {useAppStore} from "@/store/useAppStore";
import {Booking, Driver, LocationDetails, RequestedDriver} from "@/types/book";
import {formatDate} from "@/utils/helpers/date";
import {formatLocation} from "@/utils/helpers/location";
import {ensureSocketConnected} from "@/utils/helpers/socketConnection";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import {pushOnce} from "@/utils/helpers/navigation";
import {useCallback, useEffect, useRef, useState} from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Popover, {PopoverPlacement} from "react-native-popover-view";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import ConfirmCancelBookingModal from "../modals/confirmCancelBookingModal";
import DriverDetailsModal from "../modals/driverDetailsModal";
import RescheduleModal from "../modals/rescheduleModal";
import SeeMoreModalDisplay from "../modals/seeMoreModalDisplay";
import DriverPhotoPair from "../DriverPhotoPair";
import TipButton from "../tip/TipButton";
import AutoAcceptToggle from "../AutoAcceptToggle";
import {useAutoAccept} from "@/hooks/useAutoAccept";
import TipSheet from "../tip/TipSheet";
import {useBookingSettings} from "@/hooks/useBookingSettings";
import {useTipUpdate} from "@/hooks/useTipUpdate";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

export default function RequestRoute() {
  const {modalVisible, setModalVisible, selectedRequest, handleSeeMorePress} =
    useSeeMoreDetails<Booking>();
  /** Which booking's drivers list is open. Null = drivers modal closed. */
  const [driversModalBookingId, setDriversModalBookingId] = useState<
    string | null
  >(null);
  const [selectedDriver, setSelectedDriver] = useState<RequestedDriver | null>(
    null,
  );
  // iOS shows one of these sheets at a time (see useAfterModalDismiss): the
  // offers list steps aside while a driver's details open, and comes back
  // once they have closed. The two flags only ever turn on on iOS.
  const seeMoreToOffers = useAfterModalDismiss();
  const offersToDetails = useAfterModalDismiss();
  const detailsToOffers = useAfterModalDismiss();
  const [offersSteppedAside, setOffersSteppedAside] = useState(false);
  const [detailsClosing, setDetailsClosing] = useState(false);
  const [selectedFilters, setSelectedFilters] = useState([
    "PENDING",
    "SCHEDULED",
  ]);
  const setLoading = useAppStore((state) => state.setLoading);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rescheduleBookingId, setRescheduleBookingId] = useState<string | null>(
    null,
  );
  const socket = useSocket();
  const rescheduleMutation = useRescheduleBookingMutation();
  const {maxTip} = useBookingSettings();
  /** Pending scheduled booking whose tip sheet is open. */
  const [tipBookingId, setTipBookingId] = useState<string | null>(null);
  // Caches are patched by the global `tipUpdated` handler.
  const {submit: submitTip, pending: tipPending} = useTipUpdate(
    tipBookingId ?? undefined,
    (_amount, source) => {
      if (source === "mine") setTipBookingId(null);
    },
  );

  // Fetch first page of both statuses on mount
  const pendingQuery = useUserBookings("pending", 5);
  const scheduledQuery = useUserBookings("scheduled", 5);

  const isLoading = pendingQuery.isPending && scheduledQuery.isPending;
  const error = pendingQuery.error || scheduledQuery.error;

  // Flatten cached pages
  const pendingBookings =
    pendingQuery.data?.pages.flatMap((page) => page.bookings) ?? [];
  const scheduledBookings =
    scheduledQuery.data?.pages.flatMap((page) => page.bookings) ?? [];

  // Conditionally show data based on selected filter
  let bookings = selectedFilters.includes("PENDING") ? pendingBookings : [];
  bookings = selectedFilters.includes("SCHEDULED")
    ? [...bookings, ...scheduledBookings]
    : bookings;

  const driversModalBooking = bookings.find(
    (b) => b._id === driversModalBookingId,
  );
  const driversForModal = driversModalBooking?.requestedDrivers ?? [];
  const tipBooking = tipBookingId
    ? pendingBookings.find((b) => b._id === tipBookingId)
    : undefined;

  // Determine active queries for fetching / refreshing
  const activeQueries =
    selectedFilters.includes("PENDING") && selectedFilters.includes("SCHEDULED")
      ? [pendingQuery, scheduledQuery]
      : selectedFilters.includes("PENDING")
        ? [pendingQuery]
        : [scheduledQuery];

  // Combined states
  const isFetchingNextPage = activeQueries.some((q) => q.isFetchingNextPage);
  const refreshing = activeQueries.some((q) => q.isPending);

  // Pull-to-refresh
  const handleRefresh = () => {
    activeQueries.forEach((q) => q.refetch());
  };

  // Infinite scroll
  const handleEndReached = () => {
    activeQueries.forEach((q) => {
      if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
    });
  };

  const handleFilterPress = (filter: string) => {
    if (selectedFilters.includes(filter)) {
      if (selectedFilters.length === 1) return;
      setSelectedFilters(selectedFilters.filter((f) => f !== filter));
    } else {
      setSelectedFilters([...selectedFilters, filter]);
    }
  };

  // A cancel or accept from this tab shows the full-screen loading modal until
  // the server answers. Every outcome must end it, or the app is stuck.
  const awaitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The booking this tab asked to cancel; only that cancel gets its toast.
  const cancelRequestedIdRef = useRef<string | null>(null);
  // Mirrors the loading modal for the driver details sheet: on iOS the
  // loading view can't show over that Modal, so the sheet shows it instead.
  const [awaitingServer, setAwaitingServer] = useState(false);

  const finishAwait = useCallback(() => {
    if (!awaitTimeoutRef.current) return false;
    clearTimeout(awaitTimeoutRef.current);
    awaitTimeoutRef.current = null;
    cancelRequestedIdRef.current = null;
    setLoading(false);
    setAwaitingServer(false);
    return true;
  }, [setLoading]);

  const startAwait = useCallback(() => {
    if (awaitTimeoutRef.current) clearTimeout(awaitTimeoutRef.current);
    setLoading(true);
    setAwaitingServer(true);
    awaitTimeoutRef.current = setTimeout(() => {
      if (!finishAwait()) return;
      Toast.show({
        type: "error",
        text1: "Request Timeout",
        text2: "Server not responding. Please try again.",
        position: "top",
        visibilityTime: 4000,
        topOffset: TOAST_TOP_OFFSET,
      });
    }, 15000);
  }, [finishAwait, setLoading]);

  // Left mid-request: don't leave the loading modal up.
  useEffect(() => () => void finishAwait(), [finishAwait]);

  const openDriversList = useCallback(
    (bookingId: string) => {
      offersToDetails.cancel();
      detailsToOffers.cancel();
      setOffersSteppedAside(false);
      setDetailsClosing(false);
      setSelectedDriver(null);
      setDriversModalBookingId(bookingId);
    },
    [offersToDetails, detailsToOffers],
  );

  const openDriverDetails = useCallback(
    (driver: RequestedDriver) => {
      if (Platform.OS === "ios") setOffersSteppedAside(true);
      offersToDetails.after(() => {
        setOffersSteppedAside(false);
        setSelectedDriver(driver);
      });
    },
    [offersToDetails],
  );

  const closeDriverDetails = useCallback(() => {
    if (Platform.OS === "ios") setDetailsClosing(true);
    detailsToOffers.after(() => {
      setDetailsClosing(false);
      setSelectedDriver(null);
    });
  }, [detailsToOffers]);

  const handleCancelBook = () => {
    if (!selectedId) return;
    // A request is already waiting for the server (set synchronously by
    // startAwait, so a double tap can't slip in before the loading modal).
    if (awaitTimeoutRef.current) return;
    if (!ensureSocketConnected(socket, {inModal: true})) return;
    startAwait();
    cancelRequestedIdRef.current = selectedId;
    socket.emit("cancelBookingRequest", {bookingId: selectedId});
    setSelectedId(null);
  };

  const acceptDriver = useCallback(() => {
    if (!selectedDriver?.id || !selectedDriver?.bookingId) return;
    // Same double-tap guard as handleCancelBook.
    if (awaitTimeoutRef.current) return;
    if (!ensureSocketConnected(socket, {inModal: true})) return;
    startAwait();
    socket.emit("acceptDriver", {
      driverId: selectedDriver.id,
      bookingId: selectedDriver.bookingId,
      type: "schedule",
    });
  }, [selectedDriver?.bookingId, selectedDriver?.id, startAwait, socket]);

  const rejectDriver = useCallback(() => {
    if (!selectedDriver?.id || !selectedDriver?.bookingId) return;

    if (!ensureSocketConnected(socket, {inModal: true})) return;

    const driverId = selectedDriver.id;
    const bookingId = selectedDriver.bookingId;

    socket.emit("rejectOffer", {
      driverId,
      bookingId,
    });

    // Optimistically remove declined driver from pending booking card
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

    closeDriverDetails();
  }, [
    selectedDriver?.bookingId,
    selectedDriver?.id,
    socket,
    closeDriverDetails,
  ]);

  const closeDriversModal = useCallback(() => {
    offersToDetails.cancel();
    detailsToOffers.cancel();
    setOffersSteppedAside(false);
    setDetailsClosing(false);
    setDriversModalBookingId(null);
    setSelectedDriver(null);
  }, [offersToDetails, detailsToOffers]);

  useEffect(() => {
    // Caches are refreshed by the global `bookingCancelled` handler; this only
    // confirms the cancel this tab asked for (not system or admin cancels).
    const bookingCancelled = ({bookingId}: {bookingId?: string} = {}) => {
      if (!bookingId || bookingId !== cancelRequestedIdRef.current) return;
      finishAwait();

      Toast.show({
        type: "success",
        text1: "Booking Cancelled",
        text2: "Successfully cancelled booking",
        position: "top",
        visibilityTime: 3000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };
    const errorHandler = ({
      text1,
      text2,
      message,
    }: {
      text1?: string;
      text2?: string;
      message?: string;
    } = {}) => {
      // The server's `error` carries no booking id; while this tab waits on
      // a cancel or accept, it is the answer to it.
      finishAwait();

      Toast.show({
        type: "error",
        text1: text1 || "Error",
        text2: text2 || message,
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };
    socket.on("bookingCancelled", bookingCancelled);
    socket.on("error", errorHandler);
    return () => {
      socket.off("bookingCancelled", bookingCancelled);
      socket.off("error", errorHandler);
    };
  }, [finishAwait, socket]);

  useEffect(() => {
    const driverAcceptedSchedule = ({
      bookingId,
      success,
    }: {
      bookingId: string;
      success: boolean;
    }) => {
      if (bookingId !== selectedDriver?.bookingId) return;

      finishAwait();
      closeDriversModal();
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "scheduled"],
        exact: false,
      });
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "pending"],
        exact: false,
      });

      Toast.show({
        type: "success",
        text1: "Offer Accepted!",
        text2: `You have accepted ${selectedDriver?.name}'s offer.`,
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });

      setSelectedFilters(["SCHEDULED"]);
    };

    socket.on("driverAcceptedSchedule", driverAcceptedSchedule);
    return () => {
      socket.off("driverAcceptedSchedule", driverAcceptedSchedule);
    };
  }, [
    closeDriversModal,
    finishAwait,
    selectedDriver?.bookingId,
    selectedDriver?.name,
    socket,
  ]);

  if (isLoading)
    return (
      <View className="flex-1 justify-center items-center">
        <ActivityIndicator size="large" color="#FFA840" />
      </View>
    );

  if (error)
    return (
      <View className="flex-1 justify-center items-center">
        <Text className="text-lg font-semibold text-gray-500">
          {error.message}
        </Text>
      </View>
    );

  return (
    <>
      <View className="flex-row justify-between items-center px-4 py-2">
        {/* Display current filter */}
        <Text className="font-bold">
          {selectedFilters.length === 2
            ? selectedFilters.join(" and ")
            : selectedFilters[0]}
        </Text>

        {/* Filter Popover */}
        <Popover
          placement={PopoverPlacement.LEFT}
          from={
            <Pressable className="p-2 bg-gray-200 rounded-full active:scale-95">
              <Ionicons name="options" size={28} color="black" />
            </Pressable>
          }
        >
          <View className="w-40">
            <View className="px-2 py-2 bg-lightPrimary">
              <Text className="text-lg font-bold text-white">Filter</Text>
            </View>
            {["PENDING", "SCHEDULED"].map((option) => (
              <Pressable
                onPress={() => handleFilterPress(option)}
                key={option}
                className="flex-row justify-between items-center p-3 active:scale-105"
              >
                <Text className="font-semibold">{option}</Text>
                {
                  // Check if the option is selected
                  selectedFilters.includes(option) ? (
                    <Ionicons name="checkbox" size={24} color="#FFA840" />
                  ) : (
                    <Ionicons name="square" size={24} color="#999" />
                  )
                }
              </Pressable>
            ))}
          </View>
        </Popover>
      </View>

      {/* Bookings List */}
      <FlatList
        data={bookings}
        keyExtractor={(item) => item._id}
        showsVerticalScrollIndicator={false}
        className="flex-1 p-4"
        contentContainerStyle={{
          paddingBottom: 40,
          gap: 15,
        }}
        renderItem={({item}) => {
          const awaitingDriverConfirm =
            item.rescheduleConfirmation?.status === "pending";
          // ASAP / pooling still searching, or a pooling driver who hasn't
          // started yet: the search screen is where the customer follows it.
          // On hold: support is verifying the booking before any search.
          const liveSearch =
            item.status === "searching"
              ? ("searching" as const)
              : item.status === "on_hold"
                ? ("verifying" as const)
                : item.awaitingTripStart
                  ? ("awaitingTripStart" as const)
                  : undefined;
          // A scheduled booking still waiting for a driver; ASAP / pooling
          // change tip and auto accept on the searching screen.
          const openScheduled =
            item.status === "pending" &&
            item.bookingType.type === "schedule" &&
            !item.driver;
          return (
            <RequestCard
              bookingId={item._id}
              driver={item.driver}
              maxLoadKg={item.selectedVehicle.maxLoadKg ?? 0}
              status={item.status as RequestCardProps["status"]}
              liveSearch={liveSearch}
              onOpenSearch={() =>
                pushOnce({
                  pathname: "/(root_screens)/booking/searchingDriver",
                  params: {
                    bookingId: item._id,
                    type:
                      item.bookingType.type === "pooling" ? "pooling" : "asap",
                    ...(item.status === "on_hold" ? {onHold: "1"} : {}),
                  },
                })
              }
              vehicle={item.selectedVehicle.name}
              bookingType={item.bookingType}
              pickup={item.pickUp}
              dropoff={item.dropOff}
              distance={item.routeData.distance}
              amount={item.routeData.totalPrice}
              tipAmount={item.tipAmount ?? 0}
              // Scheduled bookings without a driver yet; ASAP / pooling tips
              // are set on the searching screen.
              onTip={openScheduled ? () => setTipBookingId(item._id) : undefined}
              autoAccept={item.autoAccept === true}
              showAutoAccept={openScheduled}
              isCash={item.paymentMethod === "cash"}
              awaitingDriverConfirm={awaitingDriverConfirm}
              confirmationExpiresAt={
                item.rescheduleConfirmation?.expiresAt ?? null
              }
              onCancel={() => setSelectedId(item._id)}
              onReschedule={() => {
                if (awaitingDriverConfirm) return;
                setRescheduleBookingId(item._id);
              }}
              onPressSeeMore={() => handleSeeMorePress(item)}
              driverOffers={item.requestedDrivers}
              onOpenDrivers={() => openDriversList(item._id)}
            />
          );
        }}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator size="small" color="#FFA840" />
            </View>
          ) : null
        }
        ListEmptyComponent={() => (
          <View className="justify-center items-center px-8 py-12">
            <Ionicons name="alert-circle-outline" size={80} color="#9CA3AF" />
            <Text className="mt-6 text-2xl font-bold text-center text-gray-800">
              No Requests Yet
            </Text>
            <Text className="mt-2 text-base text-center text-gray-500">
              You currently don&apos;t have any active requests.
            </Text>
          </View>
        )}
      />

      {selectedRequest && (
        <SeeMoreModalDisplay
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
          type="Request Booking"
          // Latest cache copy, so a tip change shows while the modal is open.
          data={
            bookings.find((b) => b._id === selectedRequest._id) ??
            selectedRequest
          }
          onOpenDriverOffers={() => {
            const bookingId = selectedRequest._id;
            setModalVisible(false);
            seeMoreToOffers.after(() => openDriversList(bookingId));
          }}
          onDismiss={seeMoreToOffers.onDismiss}
        />
      )}

      {selectedId && (
        <ConfirmCancelBookingModal
          visible={selectedId !== null}
          onClose={() => setSelectedId(null)}
          onConfirm={handleCancelBook}
        />
      )}

      <RescheduleModal
        visible={rescheduleBookingId !== null}
        isSubmitting={rescheduleMutation.isPending}
        requiresDriverConfirmation={(() => {
          const booking = [...pendingBookings, ...scheduledBookings].find(
            (b) => b._id === rescheduleBookingId,
          );
          return (
            booking?.status === "scheduled" &&
            !!booking.driver &&
            booking.rescheduleConfirmation?.status !== "pending"
          );
        })()}
        onClose={() => setRescheduleBookingId(null)}
        onConfirm={(isoTime) => {
          if (!rescheduleBookingId) return;
          const booking = [...pendingBookings, ...scheduledBookings].find(
            (b) => b._id === rescheduleBookingId,
          );
          if (booking?.rescheduleConfirmation?.status === "pending") {
            setRescheduleBookingId(null);
            Toast.show({
              type: "info",
              text1: "Waiting for driver",
              text2:
                "Your driver still needs to confirm the previous reschedule.",
              position: "top",
              visibilityTime: 4000,
              topOffset: TOAST_TOP_OFFSET,
            });
            return;
          }
          rescheduleMutation.mutate(
            {
              bookingId: rescheduleBookingId,
              newScheduledTime: isoTime,
            },
            {
              onSuccess: () => setRescheduleBookingId(null),
            },
          );
        }}
      />

      <TipSheet
        visible={!!tipBooking}
        currentTip={tipBooking?.tipAmount ?? 0}
        maxTip={maxTip}
        // Scheduled offers stay until the customer answers them.
        locked={(tipBooking?.requestedDrivers?.length ?? 0) > 0}
        pending={tipPending}
        onClose={() => setTipBookingId(null)}
        onSubmit={submitTip}
      />

      <DriversListModal
        visible={
          driversModalBookingId !== null &&
          selectedDriver === null &&
          !offersSteppedAside
        }
        drivers={driversForModal}
        onClose={closeDriversModal}
        onDismiss={offersToDetails.onDismiss}
        onSelectDriver={(driver) =>
          openDriverDetails({
            ...driver,
            bookingId: driver.bookingId ?? driversModalBookingId ?? undefined,
          })
        }
      />

      {selectedDriver && (
        <DriverDetailsModal
          isModalOpen={!detailsClosing}
          driver={selectedDriver}
          handleCloseModal={closeDriverDetails}
          onDismiss={detailsToOffers.onDismiss}
          acceptDriver={acceptDriver}
          rejectDriver={rejectDriver}
          // Android's loading modal already covers this sheet.
          pending={Platform.OS === "ios" && awaitingServer}
        />
      )}
    </>
  );
}

const LIVE_SEARCH_ROW = {
  searching: {
    box: "bg-orange-50 active:bg-orange-100",
    icon: "radio-outline",
    color: "#C2410C",
    chevron: "#9A3412",
    title: "text-orange-900",
    subtitle: "text-orange-700",
    label: "Searching for a driver",
    hint: "Tap to view your search",
  },
  verifying: {
    box: "bg-sky-50 active:bg-sky-100",
    icon: "shield-checkmark-outline",
    color: "#0369A1",
    chevron: "#075985",
    title: "text-sky-900",
    subtitle: "text-sky-700",
    label: "Verifying your booking",
    hint: "This usually takes a few minutes",
  },
  awaitingTripStart: {
    box: "bg-green-50 active:bg-green-100",
    icon: "checkmark-circle",
    color: "#15803D",
    chevron: "#166534",
    title: "text-green-900",
    subtitle: "text-green-700",
    label: "Waiting for your driver to start",
    hint: "Tap to view your search",
  },
} as const;

const LiveSearchRow = ({
  kind,
  onPress,
}: {
  kind: keyof typeof LIVE_SEARCH_ROW;
  onPress?: () => void;
}) => {
  const row = LIVE_SEARCH_ROW[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      className={`flex-row items-center gap-3 p-3 mt-6 rounded-xl ${row.box}`}
    >
      <Ionicons name={row.icon} size={22} color={row.color} />
      <View className="flex-1">
        <Text className={`text-sm font-semibold ${row.title}`}>{row.label}</Text>
        <Text className={`text-xs ${row.subtitle}`}>{row.hint}</Text>
      </View>
      {onPress && <Ionicons name="chevron-forward" size={20} color={row.chevron} />}
    </Pressable>
  );
};

type RequestCardProps = {
  maxLoadKg: number;
  vehicle: string;
  bookingType: {
    type: string;
    value: string;
  };
  pickup: LocationDetails;
  dropoff: LocationDetails;
  distance: number;
  isCash: boolean;
  amount: number;
  tipAmount: number;
  /** Opens the tip sheet; omitted when the tip can't be changed here. */
  onTip?: () => void;
  bookingId: string;
  autoAccept: boolean;
  /** Auto accept can be changed here (scheduled, no driver yet). */
  showAutoAccept: boolean;
  onCancel: () => void;
  onReschedule: () => void;
  onPressSeeMore: () => void;
  driverOffers?: RequestedDriver[];
  onOpenDrivers: () => void;
  driver?: Driver;
  status: "pending" | "scheduled" | "searching" | "on_hold";
  awaitingDriverConfirm?: boolean;
  confirmationExpiresAt?: string | null;
  /**
   * Followed on the search screen: still searching, being verified (on
   * hold), or waiting for the pooling driver to start.
   */
  liveSearch?: "searching" | "verifying" | "awaitingTripStart";
  onOpenSearch: () => void;
};

const RequestCard = ({
  maxLoadKg,
  status,
  driver,
  vehicle,
  bookingType,
  pickup,
  dropoff,
  distance,
  isCash,
  amount,
  tipAmount,
  onTip,
  bookingId,
  autoAccept,
  showAutoAccept,
  onCancel,
  onReschedule,
  onPressSeeMore,
  driverOffers = [],
  onOpenDrivers,
  awaitingDriverConfirm = false,
  confirmationExpiresAt = null,
  liveSearch,
  onOpenSearch,
}: RequestCardProps) => {
  const hasOffers = driverOffers.length > 0;
  const maxStackedAvatars = 4;
  const displayedAvatars = driverOffers.slice(0, maxStackedAvatars);
  const remainingCount = Math.max(0, driverOffers.length - maxStackedAvatars);
  const expiryLabel = confirmationExpiresAt
    ? formatDate(confirmationExpiresAt)
    : null;

  return (
    <>
      <View
        style={{
          shadowColor: "#000",
          shadowOffset: {width: 0, height: 4},
          shadowOpacity: 0.3,
          shadowRadius: 8,
          elevation: 8,
        }}
        className="rounded-2xl"
      >
        <Pressable
          onPress={onPressSeeMore}
          className="overflow-hidden bg-white rounded-2xl active:opacity-90"
        >
          {/* Header */}
          <View className="flex-row justify-between items-center px-5 py-3 bg-lightPrimary">
            <Text
              className={`font-semibold text-white ${maxLoadKg ? "text-base" : "text-lg"}`}
            >
              {vehicle} {maxLoadKg ? `(${maxLoadKg}kg)` : ""}
            </Text>
            <Text className="text-sm text-white">
              {status === "scheduled"
                ? formatDate(bookingType.value)
                : bookingType.type.toUpperCase()}
            </Text>
          </View>

          {/* Body */}
          <View className="px-3 py-5">
            {/* Pickup & Drop */}
            <View className="relative flex-row justify-between items-center pl-7 mr-2 ml-5 border-l border-dashed">
              <View className="gap-4">
                <Text className="font-medium max-w-56" numberOfLines={2}>
                  {formatLocation(pickup)}
                </Text>
                <Text className="font-medium max-w-56" numberOfLines={2}>
                  {formatLocation(dropoff)}
                </Text>
              </View>
              <Text className="font-bold">{distance.toFixed(1)}km</Text>

              <Ionicons
                name="location-sharp"
                size={24}
                className="absolute -left-3.5 -top-1 bg-white"
              />
              <Ionicons
                name="flag-outline"
                size={24}
                className="absolute -left-3.5 -bottom-1 bg-white"
              />
            </View>

            {/* Assigned Driver */}
            {driver && (
              <View className="flex-row items-center p-3 mt-6 bg-green-50 rounded-xl">
                <DriverPhotoPair
                  profilePictureUrl={driver.profilePictureUrl}
                  plateImage={driver.plateImage}
                  rating={driver.rating}
                  onPressPhoto={() => onPressSeeMore()}
                />
                <View className="flex-1 ml-3">
                  <Text className="text-base font-semibold text-green-900 capitalize">
                    {driver.name}
                  </Text>
                </View>
                <View className="px-2 py-1 bg-green-500 rounded-md">
                  <Text className="text-xs font-medium text-white">
                    Assigned
                  </Text>
                </View>
              </View>
            )}

            {liveSearch && (
              <LiveSearchRow
                kind={liveSearch}
                // A scheduled booking has no search screen to open.
                onPress={
                  bookingType.type === "schedule" ? undefined : onOpenSearch
                }
              />
            )}

            {awaitingDriverConfirm && (
              <View className="flex-row items-start gap-3 p-3 mt-4 rounded-xl border border-amber-200 bg-amber-50">
                <View className="items-center justify-center mt-0.5 size-8 rounded-full bg-amber-100">
                  <Ionicons name="time-outline" size={18} color="#B45309" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-amber-900">
                    Waiting for driver confirmation
                  </Text>
                  <Text className="mt-0.5 text-xs leading-4 text-amber-800">
                    Your driver must keep or decline the new pickup time
                    {expiryLabel ? ` before ${expiryLabel}` : " within 1 hour"}.
                    Reschedule is locked until they respond.
                  </Text>
                </View>
              </View>
            )}

            {/* Driver Offers - Stacked Avatars */}
            {hasOffers && (
              <Pressable
                onPress={onOpenDrivers}
                className="flex-row justify-between items-center p-3 mt-6 bg-orange-50 rounded-xl active:bg-orange-100"
              >
                <View className="flex-row items-center">
                  {/* Stacked Avatars */}
                  <View
                    className="flex-row items-center"
                    style={{marginRight: 12}}
                  >
                    {displayedAvatars.map((driver, index) =>
                      driver.profilePicture ? (
                        <Image
                          key={driver.id}
                          source={{uri: driver.profilePicture}}
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 20,
                            borderWidth: 2,
                            borderColor: "white",
                            marginLeft: index === 0 ? 0 : -12,
                          }}
                        />
                      ) : (
                        <View
                          key={driver.id}
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 20,
                            borderWidth: 2,
                            borderColor: "white",
                            marginLeft: index === 0 ? 0 : -12,
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            backgroundColor: "white",
                          }}
                        >
                          <Ionicons
                            name="person-circle"
                            size={40}
                            color="#F7931E"
                          />
                        </View>
                      ),
                    )}
                    {remainingCount > 0 && (
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          backgroundColor: "#FF6B35",
                          borderWidth: 2,
                          borderColor: "white",
                          marginLeft: -12,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text className="text-xs font-bold text-white">
                          +{remainingCount}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View>
                    <Text className="text-sm font-semibold text-orange-900">
                      {driverOffers.length} Driver
                      {driverOffers.length > 1 ? "s" : ""} Offered
                    </Text>
                    <Text className="text-xs text-orange-700">
                      Tap to view details
                    </Text>
                  </View>
                </View>

                <Ionicons name="chevron-forward" size={20} color="#9A3412" />
              </Pressable>
            )}

            {/* Payment */}
            <View className="flex-row justify-between items-center p-4 mt-6 bg-gray-100 rounded-lg">
              <Text className="text-base text-gray-600">
                {isCash ? "Cash Payment" : "Online Payment"}
              </Text>
              <View className="items-end">
                <Text className="text-lg font-semibold text-darkPrimary">
                  Php{" "}
                  {(amount + tipAmount).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
                {tipAmount > 0 && (
                  <Text className="text-xs font-semibold text-green-700">
                    incl. ₱{tipAmount.toLocaleString("en-US")} tip
                  </Text>
                )}
              </View>
            </View>

            {onTip && (
              <View className="mt-4">
                <TipButton
                  tipAmount={tipAmount}
                  locked={hasOffers}
                  onPress={onTip}
                />
              </View>
            )}

            {showAutoAccept && (
              <View className="mt-3">
                <ScheduledAutoAccept
                  bookingId={bookingId}
                  value={autoAccept}
                  hasOffers={hasOffers}
                />
              </View>
            )}

            {/* Buttons */}
            {(status === "pending" ||
              status === "scheduled" ||
              status === "searching" ||
              status === "on_hold") && (
              <View className="flex-row justify-between mt-6">
                <Pressable
                  className="flex-row flex-1 justify-center items-center py-3 mr-2 rounded-xl border border-lightPrimary active:bg-gray-50"
                  onPress={onCancel}
                >
                  <Ionicons name="close" size={18} color="#333" />
                  <Text className="ml-2 font-medium text-gray-700">
                    Cancel Booking
                  </Text>
                </Pressable>

                {bookingType.type === "schedule" && status !== "on_hold" && (
                  <Pressable
                    disabled={awaitingDriverConfirm}
                    className={`flex-row flex-1 justify-center items-center py-3 ml-2 rounded-xl border ${
                      awaitingDriverConfirm
                        ? "border-gray-200 bg-gray-50 opacity-60"
                        : "border-lightPrimary active:bg-gray-50"
                    }`}
                    onPress={onReschedule}
                  >
                    <Ionicons
                      name="time-outline"
                      size={18}
                      color={awaitingDriverConfirm ? "#9CA3AF" : "#333"}
                    />
                    <Text
                      className={`ml-2 font-medium ${
                        awaitingDriverConfirm
                          ? "text-gray-400"
                          : "text-gray-700"
                      }`}
                    >
                      {awaitingDriverConfirm ? "Awaiting driver" : "Reschedule"}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        </Pressable>
      </View>
    </>
  );
};

const DriversListModal = ({
  visible,
  drivers,
  onClose,
  onDismiss,
  onSelectDriver,
}: {
  visible: boolean;
  drivers: RequestedDriver[];
  onClose: () => void;
  /** iOS only: called once the modal has fully closed. */
  onDismiss?: () => void;
  onSelectDriver: (driver: RequestedDriver) => void;
}) => {
  const inset = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View className="flex-1">
        <Pressable
          className="flex-1 bg-black/50"
          onPress={onClose}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Close modal"
        />
        <View
          className="max-h-[75%] rounded-t-3xl bg-white"
          style={{paddingBottom: inset.bottom}}
        >
          {/* Header */}
          <View className="flex-row justify-between items-center px-6 py-4 border-b border-gray-200">
            <Text className="text-xl font-bold text-gray-900">
              Driver Offers ({drivers.length})
            </Text>
            <Pressable onPress={onClose} hitSlop={20}>
              <Ionicons
                name="close"
                size={Platform.OS === "ios" ? 30 : 28}
                color="#6B7280"
              />
            </Pressable>
          </View>

          {/* Driver List */}
          <ScrollView
            className="px-4 py-4"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{paddingBottom: 20}}
          >
            {drivers.map((driver) => (
              <Pressable
                key={driver.id}
                onPress={() => onSelectDriver(driver)}
                className="flex-row justify-between items-center p-3 mb-3 bg-gray-50 rounded-xl active:bg-gray-100"
              >
                <View className="flex-row flex-1 gap-3 items-center">
                  <DriverPhotoPair
                    profilePictureUrl={driver.profilePicture}
                    plateImage={driver.plateImage}
                    rating={driver.rating}
                    onPressPhoto={() => onSelectDriver(driver)}
                  />

                  <View className="flex-1">
                    <Text className="text-base font-semibold text-gray-900 capitalize">
                      {driver.name}
                    </Text>
                    <Text className="mt-1 text-sm text-gray-600">
                      {driver.totalBookings} trip
                      {driver.totalBookings !== 1 ? "s" : ""} completed
                    </Text>
                  </View>
                </View>

                <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

/**
 * Auto accept for one scheduled booking. The global `autoAcceptUpdated`
 * handler patches the list cache, which feeds `value`.
 */
const ScheduledAutoAccept = ({
  bookingId,
  value,
  hasOffers,
}: {
  bookingId: string;
  value: boolean;
  hasOffers: boolean;
}) => {
  const {submit, pending} = useAutoAccept(bookingId);
  return (
    <AutoAcceptToggle
      value={value}
      onChange={submit}
      hasOffers={hasOffers}
      pending={pending}
    />
  );
};
