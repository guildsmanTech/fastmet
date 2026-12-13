import {
  UPGRADE_UNAVAILABLE_CODE,
  UPGRADE_VEHICLE_TOO_SMALL_CODE,
} from "@/api/cargoUpgrade";
import {LAUNCH_PENDING_CODE, LAUNCH_STATUS_QUERY_KEY} from "@/api/launch";
import {isVehicleUnavailableError, VEHICLE_UNAVAILABLE_CODE} from "@/api/pricing";
import {PICKUP_AREA_CODE} from "@/api/serviceAreas";
import AutoAcceptToggle from "@/components/AutoAcceptToggle";
import DarkStatusBar from "@/components/DarkStatusBar";
import FeeDueModal from "@/components/fees/FeeDueModal";
import ConfirmBookingModal from "@/components/modals/ConfirmBookingModal";
import ScanDriverQrModal from "@/components/qr/ScanDriverQrModal";
import VoucherPickerModal from "@/components/voucher/VoucherPickerModal";
import WaitingFeeNotice from "@/components/WaitingFeeNotice";
import {useAuth} from "@/hooks/useAuth";
import {clearCachedQuotes, requestFreshQuote} from "@/hooks/useBookingQuote";
import {queryClient} from "@/lib/queryClient";
import {markAccountOnHold} from "@/lib/accountHold";
import {rewardKeys} from "@/queries/rewardQueries";
import {useSocket} from "@/sockets/context/SocketProvider";
import {useAppStore} from "@/store/useAppStore";
import {Booking, DriverQrPreviewInput, RequestBooking} from "@/types/book";
import {ClientFeeKind, ClientFeeStatus, FEE_UNPAID_CODE} from "@/types/fee";
import {invalidateFees} from "@/queries/feeQueries";
import {IssuedReward} from "@/types/voucher";
import {STATIC_IMAGES} from "@/utils/constants";
import {generateBookingRef} from "@/utils/helpers/booking";
import {getBookingOptionName} from "@/utils/helpers/bookingType";
import {handlePickupNoLongerServiced} from "@/utils/helpers/pickupArea";
import {isQuoteRedeemable} from "@/utils/helpers/quote";
import {uploadBookingImages} from "@/utils/helpers/imagePicker";
import {withNetworkRetry} from "@/utils/helpers/network";
import {resyncBookings} from "@/utils/helpers/query";
import {refreshUpgradeState} from "@/utils/helpers/upgradeFlow";
import {
  showNotConnectedToast,
  waitForSocketConnection,
} from "@/utils/helpers/socketConnection";
import {formatCurrency} from "@/utils/helpers/voucher";
import {
  isValidWaitingFeeTerms,
  sameWaitingFeeTerms,
} from "@/utils/helpers/waitingFee";
import {Ionicons} from "@expo/vector-icons";
import {InfiniteData} from "@tanstack/react-query";
import {Image} from "expo-image";
import {router, useFocusEffect} from "expo-router";
import React, {useCallback, useEffect, useRef, useState} from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {SafeAreaView, useSafeAreaInsets} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

// How long Book Now waits for a reconnecting socket before calling it offline.
const SOCKET_WAIT_MS = 5_000;

function promptVehicleReselection() {
  clearCachedQuotes();
  Alert.alert("Vehicle unavailable", "Please choose another vehicle to continue.", [
    {text: "Choose vehicle", onPress: () => router.dismissTo("/(drawer)/book")},
  ]);
}

export default function PaymentMethod() {
  const insets = useSafeAreaInsets();
  const paymentMethod = useAppStore((state) => state.paymentMethod);
  const loading = useAppStore((state) => state.isLoading);
  const accountOnHold = useAppStore((state) => state.accountOnHold);
  const bookingDisabled = loading || accountOnHold;
  const setLoading = useAppStore((state) => state.setLoading);
  const routeData = useAppStore((state) => state.routeData);
  const waitingFeeTerms = useAppStore((state) => state.waitingFeeTerms);
  const paidBy = useAppStore((state) => state.paidBy);
  const {bookingType, setPaymentMethod} = useAppStore.getState();
  const bookingTypes = useAppStore((state) => state.bookingTypes);
  const bookingOptionName = getBookingOptionName(bookingTypes, bookingType);
  const [requireSignature, setRequireSignature] = useState(false);
  // Off for every new booking; the choice is never remembered.
  const [autoAccept, setAutoAccept] = useState(false);
  // The price panel overlays the bottom; the options scroll above it.
  const [bottomPanelHeight, setBottomPanelHeight] = useState(0);

  // Voucher state
  const [showVoucherPicker, setShowVoucherPicker] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<{
    reward: IssuedReward;
    discountAmount: number;
    netAmount: number;
  } | null>(null);

  const {id} = useAuth();
  const socket = useSocket();
  // A token refresh during submit (quote, upload) replaces the socket; the
  // request must go out on the new one, where the reply listeners are.
  const socketRef = useRef(socket);
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);
  const hasNavigatedRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const lastBookingRefRef = useRef<string | null>(null);
  const submitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSubmitTimeout = () => {
    if (submitTimeoutRef.current) {
      clearTimeout(submitTimeoutRef.current);
      submitTimeoutRef.current = null;
    }
  };

  // Clear voucher selection when screen loses focus or fare changes
  useFocusEffect(
    useCallback(() => {
      // Keep voucher selected on focus
      return () => {
        // Cleanup on unfocus if needed
      };
    }, []),
  );

  const handleVoucherSelect = (
    reward: IssuedReward,
    preview: {discountAmount: number; netAmount: number},
  ) => {
    setSelectedVoucher({
      reward,
      discountAmount: preview.discountAmount,
      netAmount: preview.netAmount,
    });
  };

  const handleRemoveVoucher = () => {
    setSelectedVoucher(null);
  };

  // Book the driver the client is with by scanning their QR (ASAP only)
  const isAsap = bookingType?.type === "asap";
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrPreviewInput, setQrPreviewInput] =
    useState<DriverQrPreviewInput | null>(null);

  const openQrScanner = () => {
    if (isSubmittingRef.current || bookingDisabled) return;
    const {selectedVehicle, pickUp, addedServices} = useAppStore.getState();
    if (!selectedVehicle || !pickUp || !bookingType) return;

    // The driver is checked against what is about to be booked.
    setQrPreviewInput({
      draft: {
        vehicleTypeId: selectedVehicle._id,
        variantId: selectedVehicle.variant?._id ?? null,
        bookingTypeValue: bookingType.value ?? null,
        addedServices: addedServices.map((service) => ({
          key: service.key,
          quantity: service.quantity ?? 1,
        })),
        pickUp: pickUp.coords,
      },
    });
    setQrScannerOpen(true);
  };

  const handleQrConfirmed = (driverQr: string) => {
    setQrScannerOpen(false);
    void handleBookNow(driverQr);
  };

  // Book Now first shows the amount and waiting fee terms to confirm.
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The server refused the booking: a fee is still owed (FEE_UNPAID).
  const [feeDue, setFeeDue] = useState<{
    id: string;
    amount: number;
    status: ClientFeeStatus;
    kind?: ClientFeeKind;
  } | null>(null);

  const openConfirm = () => {
    if (isSubmittingRef.current || bookingDisabled) return;
    setConfirmOpen(true);
  };

  const handleBookingConfirmed = () => {
    setConfirmOpen(false);
    void handleBookNow();
  };

  const handleBookNow = async (driverQr?: string) => {
    // Immediate protection against rapid clicks (ref is synchronous, no render delay)
    if (isSubmittingRef.current || loading || useAppStore.getState().accountOnHold) {
      return;
    }

    try {
      isSubmittingRef.current = true;
      setLoading(true);

      // Offline: stop before locking a price or uploading photos.
      if (!(await waitForSocketConnection(socketRef.current, SOCKET_WAIT_MS))) {
        setLoading(false);
        isSubmittingRef.current = false;
        showNotConnectedToast();
        return;
      }

      const {
        selectedVehicle,
        pickUp,
        dropOff,
        addedServices,
        photos,
        note,
        itemType,
        paidBy,
        upgrade,
      } = useAppStore.getState();

      if (!selectedVehicle || !selectedVehicle.variant || !pickUp || !dropOff) {
        setLoading(false);
        isSubmittingRef.current = false;
        return;
      }

      if (!bookingType) {
        Toast.show({
          type: "error",
          text1: "Booking type required",
          text2: "Please select a booking type and try again.",
          position: "top",
          visibilityTime: 4000,
        });
        setLoading(false);
        isSubmittingRef.current = false;
        router.back();
        return;
      }

      if (!selectedVehicle.refCode) {
        Toast.show({
          type: "error",
          text1: "Vehicle unavailable",
          text2: "Please reselect your vehicle and try again.",
          position: "top",
          visibilityTime: 4000,
        });
        setLoading(false);
        isSubmittingRef.current = false;
        return;
      }

      const bookingRef = generateBookingRef({
        bookingType: bookingType.type,
        refCode: selectedVehicle.refCode,
        priority: bookingType.type === "asap" ? bookingType.value : undefined,
      });

      // Idempotency check: prevent duplicate submission with same booking ref
      if (lastBookingRefRef.current === bookingRef) {
        console.warn(
          "⚠️ Duplicate booking ref detected, ignoring:",
          bookingRef,
        );
        setLoading(false);
        isSubmittingRef.current = false;
        return;
      }

      // The price must be a fresh server-locked quote. If the one we hold is
      // missing or about to expire, lock a new one first; when the price moved,
      // stop here so the user sees the new total before confirming.
      if (!isQuoteRedeemable(useAppStore.getState())) {
        const previousTotal = useAppStore.getState().routeData.totalPrice;
        const previousWaitingFee = useAppStore.getState().waitingFeeTerms;
        const fresh = await withNetworkRetry(requestFreshQuote);
        const newTotal = fresh.routeData.totalPrice;

        if (newTotal !== previousTotal) {
          if (selectedVoucher) setSelectedVoucher(null);
          setLoading(false);
          isSubmittingRef.current = false;
          Alert.alert(
            "Price updated",
            `Your total is now Php ${newTotal.toFixed(2)}.${selectedVoucher ? " Please re-apply your voucher." : ""} ${driverQr ? "Scan the driver's QR again to confirm." : "Tap Book Now to confirm."}`,
          );
          return;
        }

        // The booking carries the waiting fee of the quote it redeems: never
        // book on terms the client hasn't seen.
        if (!sameWaitingFeeTerms(previousWaitingFee, fresh.waitingFeeTerms)) {
          setLoading(false);
          isSubmittingRef.current = false;
          Alert.alert(
            "Waiting fee updated",
            `Please review the new waiting fee before booking. ${driverQr ? "Scan the driver's QR again to see it." : "Tap Book Now to see it."}`,
          );
          return;
        }
      }

      const lockedQuoteId = useAppStore.getState().quoteId;
      if (!lockedQuoteId) {
        throw new Error("We couldn't lock your price. Please try again.");
      }

      lastBookingRefRef.current = bookingRef;

      // Upload images first
      const uploadResult = await withNetworkRetry(() =>
        uploadBookingImages(photos, bookingRef),
      );

      if (!uploadResult.success) {
        Toast.show({
          type: "error",
          text1: "Upload Failed",
          text2: "Could not upload photos. Please try again.",
          position: "top",
          visibilityTime: 4000,
        });
        setLoading(false);
        isSubmittingRef.current = false;
        lastBookingRefRef.current = null;
        return;
      }

      const payload: RequestBooking = {
        customerId: id!,
        bookingRef,
        quoteId: lockedQuoteId,
        pickUp: pickUp,
        dropOff: dropOff,
        bookingType: bookingType,
        selectedVehicle: {
          _id: selectedVehicle._id,
          key: selectedVehicle.key,
          variant: selectedVehicle.variant,
          searchConfig: selectedVehicle.searchConfig,
        },
        paymentMethod: paymentMethod,
        paidBy: paidBy,
        addedServices: addedServices.map((service) => ({
          key: service.key,
          quantity: service.quantity ?? 1,
        })),
        photos: uploadResult.images, // Cloudinary URLs
        note: note.trim(),
        itemType: itemType,
        requireSignature,
        autoAccept,
        voucherRewardId: selectedVoucher?.reward._id, // Include voucher if selected
        // Scanned QR: the server assigns that driver directly (ASAP only)
        ...(driverQr && bookingType.type === "asap" ? {driverQr} : {}),
        // Re-booking a cargo misdeclaration cancel with a bigger vehicle.
        ...(upgrade ? {upgradeOf: upgrade.fromBookingId} : {}),
      };

      // Send via socket. Only while connected: socket.io would otherwise hold
      // the request and create the booking at some later reconnect.
      const liveSocket = socketRef.current;
      if (!(await waitForSocketConnection(liveSocket, SOCKET_WAIT_MS))) {
        setLoading(false);
        isSubmittingRef.current = false;
        lastBookingRefRef.current = null;
        showNotConnectedToast();
        return;
      }

      if (bookingType.type === "asap") {
        liveSocket.emit("request_asap_booking", payload);
      } else if (bookingType.type === "schedule") {
        liveSocket.emit("request_schedule_booking", payload);
      } else if (bookingType.type === "pooling") {
        liveSocket.emit("request_pooling_booking", payload);
      }

      clearSubmitTimeout();
      submitTimeoutRef.current = setTimeout(() => {
        if (hasNavigatedRef.current) return;
        setLoading(false);
        isSubmittingRef.current = false;
        lastBookingRefRef.current = null;
        Toast.show({
          type: "error",
          text1: "Request Timeout",
          text2: "Server not responding. Please try again.",
          position: "top",
          visibilityTime: 4000,
        });
        // It may have gone through with the reply lost: refresh the
        // Request tab so a created booking shows up there.
        resyncBookings();
      }, 15000);
    } catch (error) {
      console.error("Booking submission error:", error);
      clearSubmitTimeout();
      setLoading(false);
      isSubmittingRef.current = false;
      lastBookingRefRef.current = null;

      if (isVehicleUnavailableError(error)) {
        promptVehicleReselection();
        return;
      }

      Toast.show({
        type: "error",
        text1: "Booking Failed",
        text2: error instanceof Error ? error.message : "Something went wrong",
        position: "top",
        visibilityTime: 4000,
      });
    }
  };

  useEffect(() => {
    const bookingSaved = (data: {
      success: boolean;
      bookingId: string;
      message: string;
      /** "on_hold": saved, but held for verification before any search. */
      status?: string;
      noDriversOnline?: boolean;
      /** Scanned-QR booking: the driver was assigned directly. */
      driverAssigned?: boolean;
      /** Scanned-QR booking that fell back to the normal search: why. */
      qrError?: string;
    }) => {
      clearSubmitTimeout();
      // Guard against duplicate events causing multiple navigation
      if (hasNavigatedRef.current) return;

      setLoading(false);

      if (data.success) {
        hasNavigatedRef.current = true;

        // Invalidate voucher queries if a voucher was used
        if (selectedVoucher) {
          void queryClient.invalidateQueries({queryKey: rewardKeys.all});
        }

        // Build a Booking from store state and prepend to pending cache
        const state = useAppStore.getState();
        // The cancelled booking now shows it was upgraded.
        if (state.upgrade) refreshUpgradeState(state.upgrade.fromBookingId);
        const newBooking: Booking = {
          _id: data.bookingId,
          bookingRef: lastBookingRefRef.current ?? "",
          customerId: id!,
          pickUp: state.pickUp,
          dropOff: state.dropOff,
          bookingType: {
            type: state.bookingType!.type,
            value: state.bookingType!.value,
          },
          selectedVehicle: {
            name: state.selectedVehicle?.name ?? "",
            maxLoadKg: state.selectedVehicle?.variant?.maxLoadKg ?? 0,
            freeServices: state.selectedVehicle?.freeServices ?? [],
          },
          routeData: state.routeData,
          waitingFeeTerms: state.waitingFeeTerms,
          paymentMethod: state.paymentMethod,
          paidBy: state.paidBy,
          addedServices: state.addedServices,
          note: state.note.trim(),
          itemType: state.itemType,
          photos: state.photos,
          requireSignature,
          createdAt: new Date().toISOString(),
          status: "pending",
          driverRating: null,
          cancelledAt: null,
          requestedDrivers: [],
          voucherApplied: selectedVoucher
            ? {
                issuedRewardId: selectedVoucher.reward._id,
                voucherTemplateId: selectedVoucher.reward.voucherId?._id ?? "",
                discountAmount: selectedVoucher.discountAmount,
              }
            : null,
        };

        if (!state.bookingType) return;

        const onHold = data.status === "on_hold";
        if (onHold) newBooking.status = "on_hold";

        if (state.bookingType.type === "asap" && data.driverAssigned) {
          // Scanned driver took it directly: straight to the trip map.
          queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
          queryClient.invalidateQueries({
            queryKey: ["userBookings", "active"],
            exact: false,
          });
          if (router.canDismiss()) router.dismissAll();
          router.replace({
            pathname: "/(root_screens)/booking/viewOnMap",
            params: {bookingId: data.bookingId},
          });
          Toast.show({
            type: "driverAccepted",
            text1: "Driver Assigned! 🎉",
            text2: "Your driver is getting ready for pickup",
            position: "top",
            visibilityTime: 10_000,
            swipeable: true,
            topOffset: TOAST_TOP_OFFSET,
          });
        } else if (
          state.bookingType.type === "asap" ||
          state.bookingType.type === "pooling"
        ) {
          // The Request tab lists searching bookings too.
          queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});
          queryClient.invalidateQueries({
            queryKey: ["userBookings", "pending"],
            exact: false,
          });
          // Drop the setup screens so back can't return to a submitted booking
          if (router.canDismiss()) router.dismissAll();
          router.replace({
            pathname: "/(root_screens)/booking/searchingDriver",
            params: {
              bookingId: data.bookingId,
              type: state.bookingType.type,
              ...(onHold ? {onHold: "1"} : {}),
            },
          });

          // The scanned driver couldn't take it; the normal search runs.
          if (data.qrError) {
            Toast.show({
              type: "info",
              text1: "Couldn't assign that driver",
              text2: `${data.qrError} We're finding drivers nearby instead.`,
              position: "top",
              visibilityTime: 8_000,
              swipeable: true,
              topOffset: TOAST_TOP_OFFSET,
            });
          }
        } else {
          Toast.show({
            type: onHold || data.noDriversOnline ? "info" : "success",
            text1: onHold
              ? "Verifying your booking"
              : data.noDriversOnline
                ? "Booking saved"
                : "Booking Request Saved",
            text2: data.message,
            position: "top",
            visibilityTime: 5_000,
            swipeable: true,
            topOffset: TOAST_TOP_OFFSET,
          });
          queryClient.invalidateQueries({
            queryKey: ["userBookingCounts"],
          });
          router.dismissTo("/(drawer)/(tabs)/request");

          // Prepend to pending cache so the Request tab shows it immediately
          queryClient.setQueriesData<
            InfiniteData<{bookings: Booking[]; nextPage: number | null}>
          >({queryKey: ["userBookings", "pending"]}, (oldData) => {
            if (!oldData) return oldData;
            const newPages = [...oldData.pages];
            newPages[0] = {
              ...newPages[0],
              bookings: [newBooking, ...newPages[0].bookings],
            };
            return {...oldData, pages: newPages};
          });
        }

        state.clearStates();
        clearCachedQuotes();
      }
    };

    socket.on("bookingRequestSaved", bookingSaved);
    return () => {
      socket.off("bookingRequestSaved", bookingSaved);
      clearSubmitTimeout();
    };
  }, [
    id,
    setLoading,
    socket,
    bookingType?.type,
    selectedVoucher,
    requireSignature,
  ]);

  useEffect(() => {
    const handleBookingFailed = (data: {
      message: string;
      code?: string;
      approvalStatus?: string;
      /** FEE_UNPAID: the fee to pay first. */
      feeId?: string;
      amount?: number;
      status?: ClientFeeStatus;
      kind?: ClientFeeKind;
    }) => {
      clearSubmitTimeout();
      setLoading(false);
      isSubmittingRef.current = false;
      lastBookingRefRef.current = null;

      if (data.code === "account_on_hold") {
        markAccountOnHold();
        return;
      }

      // A client fee is owed: show it instead of a toast.
      if (data.code === FEE_UNPAID_CODE && data.feeId) {
        invalidateFees();
        setFeeDue({
          id: data.feeId,
          amount: data.amount ?? 0,
          status: data.status ?? "unpaid",
          kind: data.kind,
        });
        return;
      }

      // The upgrade window closed (or the booking was already upgraded or
      // reviewed): book normally with the same details.
      if (data.code === UPGRADE_UNAVAILABLE_CODE) {
        const {upgrade, cancelUpgrade} = useAppStore.getState();
        if (upgrade) refreshUpgradeState(upgrade.fromBookingId);
        cancelUpgrade();
        Alert.alert(
          "Can't upgrade this booking",
          `${data.message} Your details are still here: tap Book Now to make a new booking.`,
        );
        return;
      }

      // The vehicle isn't bigger than the cancelled one: pick another.
      if (data.code === UPGRADE_VEHICLE_TOO_SMALL_CODE) {
        Alert.alert("Choose a bigger vehicle", data.message, [
          {text: "OK", onPress: () => router.dismissTo("/(drawer)/book")},
        ]);
        return;
      }

      if (data.code === VEHICLE_UNAVAILABLE_CODE) {
        promptVehicleReselection();
        return;
      }

      // The price lock was rejected (expired / inputs changed / missing):
      // lock a fresh one and let the user review before booking again.
      if (
        data.code === "QUOTE_EXPIRED" ||
        data.code === "QUOTE_MISMATCH" ||
        data.code === "QUOTE_REQUIRED"
      ) {
        const previousTotal = useAppStore.getState().routeData.totalPrice;
        clearCachedQuotes();
        void requestFreshQuote()
          .then((fresh) => {
            const newTotal = fresh.routeData.totalPrice;
            if (selectedVoucher && newTotal !== previousTotal) {
              setSelectedVoucher(null);
            }
            Alert.alert(
              "Price updated",
              newTotal !== previousTotal
                ? `Your total is now Php ${newTotal.toFixed(2)}. Tap Book Now to confirm.`
                : "Your price was refreshed. Tap Book Now to continue.",
            );
          })
          .catch((err) => {
            if (isVehicleUnavailableError(err)) {
              promptVehicleReselection();
              return;
            }
            Toast.show({
              type: "error",
              text1: "Couldn't refresh price",
              text2: err instanceof Error ? err.message : data.message,
              position: "top",
              visibilityTime: 4000,
            });
          });
        return;
      }

      // Pickup no longer serviced (e.g. its city was switched off after the
      // quote): clear it and send the client back to pick another location.
      if (data.code === PICKUP_AREA_CODE) {
        clearCachedQuotes();
        handlePickupNoLongerServiced({
          message: data.message,
          leaveBookingFlow: true,
        });
        return;
      }

      // Scanned driver refused before anything was created: the price lock
      // still holds, so the client can scan again or book normally.
      if (
        data.code === "DRIVER_QR_INVALID" ||
        data.code === "DRIVER_QR_UNAVAILABLE"
      ) {
        Toast.show({
          type: "error",
          text1: "Can't book this driver",
          text2: data.message,
          position: "top",
          visibilityTime: 6000,
        });
        return;
      }

      // Quote already used / being used: drop it so the next try locks a new one.
      if (data.code === "QUOTE_USED" || data.code === "QUOTE_IN_USE") {
        clearCachedQuotes();
        useAppStore.getState().resetQuote();
      }

      // The voucher was rejected (used elsewhere, expired, below minimum...).
      // The server released the quote, so the user can book again right away.
      if (data.code === "VOUCHER_INVALID") {
        // Invalidate voucher queries to refresh the list
        void queryClient.invalidateQueries({queryKey: rewardKeys.all});

        // Clear invalid voucher selection
        setSelectedVoucher(null);

        Toast.show({
          type: "error",
          text1: "Voucher Error",
          text2: data.message || "Selected voucher is no longer valid",
          position: "top",
          visibilityTime: 5000,
        });
        return;
      }

      // Not launched yet (or the admin moved the date): refresh the status so
      // the Next button on the book screen shows the launch modal.
      if (data.code === LAUNCH_PENDING_CODE) {
        void queryClient.invalidateQueries({
          queryKey: [LAUNCH_STATUS_QUERY_KEY],
        });
      }

      if (data.code === "PHONE_NOT_VERIFIED" || data.code === "EMAIL_NOT_VERIFIED") {
        const kind = data.code === "PHONE_NOT_VERIFIED" ? "phone" : "email";
        useAppStore.getState().setAuthData(kind === "phone" ? {phoneVerified: false} : {emailVerified: false});
        router.push({pathname: "/(auth)/verify-contact", params: {kind}});
        return;
      }

      if (data.approvalStatus) {
        useAppStore.getState().setAuthData({
          approvalStatus: data.approvalStatus as
            "pending" | "approved" | "rejected",
        });
      }

      Toast.show({
        type: "error",
        text1: "Booking Failed",
        text2: data.message || "Something went wrong",
        position: "top",
        visibilityTime: 4000,
      });
    };

    socket.on("bookingRequestFailed", handleBookingFailed);
    return () => {
      socket.off("bookingRequestFailed", handleBookingFailed);
    };
  }, [socket, setLoading, selectedVoucher]);

  useEffect(() => {
    const handleNoDriversAvailable = (data: {message: string}) => {
      // ASAP/pooling keep existing behavior. Schedule already toasts via
      // bookingRequestSaved; only show this if that event already ran.
      if (bookingType?.type !== "schedule") return;
      if (!hasNavigatedRef.current) return;

      Toast.show({
        type: "info",
        text1: "No drivers online yet",
        text2:
          data.message ||
          "Your booking is saved. You'll be notified when a driver offers.",
        position: "top",
        visibilityTime: 5000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    };

    socket.on("no_drivers_available", handleNoDriversAvailable);
    return () => {
      socket.off("no_drivers_available", handleNoDriversAvailable);
    };
  }, [bookingType?.type, socket]);

  return (
    <SafeAreaView style={{flex: 1, backgroundColor: "white"}}>
      <DarkStatusBar />
      {/* header */}
      <View className="relative flex-row items-center justify-center px-6 pt-2 pb-8">
        <Pressable
          className="absolute left-5 top-1.5"
          onPress={() => router.back()}
          hitSlop={20}
        >
          <Ionicons
            name="chevron-back"
            size={Platform.OS === "ios" ? 32 : 28}
            color="#FFA840"
          />
        </Pressable>
        <Text className="text-lg font-semibold">Confirm Booking</Text>
        <Text className="absolute text-sm font-semibold right-5 top-3.5">
          Step 4/4
        </Text>
      </View>

      <ScrollView
        contentContainerClassName="gap-4 px-6"
        contentContainerStyle={{paddingBottom: bottomPanelHeight + 16}}
        showsVerticalScrollIndicator={false}
      >
        {/* Payment Method Group */}
        <View>
          <Text className="mb-2 ml-1 text-xs font-semibold text-gray-500 uppercase">
            Payment Method
          </Text>
          <View className="overflow-hidden bg-white border border-gray-200 rounded-xl">
            <Pressable
              onPress={() => setPaymentMethod("cash")}
              className={`flex-row items-center justify-between px-4 py-3 border-b border-gray-100 ${
                paymentMethod === "cash" ? "bg-[#FFF6EB]" : "bg-white"
              }`}
            >
              <View className="flex-row items-center gap-3">
                <View className="items-center justify-center w-10 h-10 rounded-full bg-blue-50">
                  <Image
                    source={STATIC_IMAGES.cashPayment}
                    style={{width: 24, height: 24}}
                    contentFit="contain"
                  />
                </View>
                <View>
                  <Text className="text-sm font-medium text-gray-800">
                    Cash Payment
                  </Text>
                  <Text className="text-xs text-gray-500">
                    Pay directly to driver
                  </Text>
                </View>
              </View>
              {paymentMethod === "cash" && (
                <Ionicons name="checkmark-circle" size={22} color="#FFA840" />
              )}
            </Pressable>

            <Pressable
              onPress={() => setPaymentMethod("gcash")}
              className={`flex-row items-center justify-between px-4 py-3 ${
                paymentMethod === "gcash" ? "bg-[#FFF6EB]" : "bg-white"
              }`}
            >
              <View className="flex-row items-center gap-3">
                <View className="items-center justify-center w-10 h-10 rounded-full bg-blue-50">
                  <Image
                    source={STATIC_IMAGES.gcash}
                    style={{width: 24, height: 24}}
                    contentFit="contain"
                  />
                </View>
                <View>
                  <Text className="text-sm font-medium text-gray-800">
                    GCash Manual Payment
                  </Text>
                  <Text className="text-xs text-gray-500">
                    Pay via GCash wallet manually
                  </Text>
                </View>
              </View>
              {paymentMethod === "gcash" && (
                <Ionicons name="checkmark-circle" size={22} color="#FFA840" />
              )}
            </Pressable>
          </View>
        </View>

        {/* Voucher */}
        <View>
          <Text className="mb-2 ml-1 text-xs font-semibold text-gray-500 uppercase">
            Voucher
          </Text>
          {selectedVoucher ? (
            <Pressable
              onPress={() => setShowVoucherPicker(true)}
              className="flex-row items-center justify-between px-4 py-3 border border-green-500 rounded-xl bg-green-50"
            >
              <View className="flex-row items-center flex-1 gap-3">
                <View className="items-center justify-center w-10 h-10 bg-green-100 rounded-full">
                  <Ionicons name="ticket" size={24} color="#10B981" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-green-900">
                    {selectedVoucher.reward.voucherId?.code}
                  </Text>
                  <Text className="text-xs text-green-700">
                    Saving {formatCurrency(selectedVoucher.discountAmount)}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={handleRemoveVoucher}
                hitSlop={10}
                className="p-1 ml-2"
              >
                <Ionicons name="close-circle" size={24} color="#EF4444" />
              </Pressable>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => setShowVoucherPicker(true)}
              className="flex-row items-center justify-between px-4 py-3 bg-white border border-gray-200 rounded-xl active:bg-gray-50"
            >
              <View className="flex-row items-center gap-3">
                <View className="items-center justify-center w-10 h-10 rounded-full bg-orange-50">
                  <Ionicons name="ticket-outline" size={24} color="#FFA840" />
                </View>
                <View>
                  <Text className="text-sm font-medium text-gray-800">
                    Use Voucher
                  </Text>
                  <Text className="text-xs text-gray-500">
                    Apply discount to your booking
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
            </Pressable>
          )}
        </View>

        {/* Booking Options */}
        <View>
          <Text className="mb-2 ml-1 text-xs font-semibold text-gray-500 uppercase">
            Booking Options
          </Text>
          <View className="overflow-hidden bg-white border border-gray-200 rounded-xl">
            {/* Delivery confirmation */}
            <Pressable
              onPress={() => setRequireSignature((v) => !v)}
              disabled={loading}
              className="flex-row items-center justify-between px-4 py-3 bg-white border-b border-gray-100 active:bg-gray-50"
            >
              <View className="flex-row items-center flex-1 gap-3">
                <View className="items-center justify-center w-10 h-10 rounded-full bg-orange-50">
                  <Ionicons name="create-outline" size={22} color="#FFA840" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-medium text-gray-800">
                    Delivery Signature
                  </Text>
                  <Text className="text-xs text-gray-500">
                    Require receiver&apos;s signature at drop-off.
                  </Text>
                </View>
              </View>
              <Ionicons
                name={requireSignature ? "checkbox" : "square-outline"}
                size={24}
                color={requireSignature ? "#FFA840" : "#9CA3AF"}
              />
            </Pressable>

            {/* The first driver to offer gets the booking. Can also be
                changed while waiting for a driver. */}
            <AutoAcceptToggle
              value={autoAccept}
              onChange={setAutoAccept}
              disabled={loading}
              bare
            />
          </View>
        </View>
      </ScrollView>
      <View
        onLayout={(e) => setBottomPanelHeight(e.nativeEvent.layout.height)}
        className="z-30 gap-2 px-5 py-3 bg-white"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          paddingBottom: insets.bottom + 10,
        }}
      >
        {/* Fare Breakdown */}
        {routeData.basePrice > 0 && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold text-gray-500">
              Base Fare
            </Text>
            <Text className="text-xs font-semibold text-gray-500">
              Php {routeData.basePrice.toFixed(2)}
            </Text>
          </View>
        )}

        {routeData.distanceFee > 0 && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold text-gray-500">
              Distance / Duration ({routeData.distance.toFixed(2)} km -{" "}
              {routeData.duration.toFixed(0)} min)
            </Text>
            <Text className="text-xs font-semibold text-gray-500">
              Php {routeData.distanceFee.toFixed(2)}
            </Text>
          </View>
        )}

        {!!routeData.bookingTypeFee && (
          <View className="flex-row items-center justify-between">
            <Text
              className={`text-xs font-semibold ${routeData.bookingTypeFee < 0 ? "text-green-600" : "text-gray-500"}`}
            >
              {bookingOptionName ?? "Booking Option"}{" "}
              {routeData.bookingTypeFee < 0 ? "Discount" : "Fee"}
            </Text>
            <Text
              className={`text-xs font-semibold ${routeData.bookingTypeFee < 0 ? "text-green-600" : "text-gray-500"}`}
            >
              {routeData.bookingTypeFee < 0 ? "- " : ""}Php{" "}
              {Math.abs(routeData.bookingTypeFee).toFixed(2)}
            </Text>
          </View>
        )}

        {/* Gray like the other rows; the icon quietly marks the surge. */}
        {(routeData.surgeFee ?? 0) > 0 && (
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1">
              <Ionicons name="trending-up" size={14} color="#ED8718" />
              <Text className="text-xs font-semibold text-gray-500">
                High Demand Fee
              </Text>
            </View>
            <Text className="text-xs font-semibold text-gray-500">
              Php {(routeData.surgeFee ?? 0).toFixed(2)}
            </Text>
          </View>
        )}

        {routeData.serviceFee > 0 && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold text-gray-500">
              Added Services ({useAppStore.getState().addedServices.length})
            </Text>
            <Text className="text-xs font-semibold text-gray-500">
              Php {routeData.serviceFee.toFixed(2)}
            </Text>
          </View>
        )}

        {/* Voucher Discount */}
        {selectedVoucher && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold text-green-600">
              Voucher Discount
            </Text>
            <Text className="text-xs font-semibold text-green-600">
              - Php {selectedVoucher.discountAmount.toFixed(2)}
            </Text>
          </View>
        )}

        {/* Total / Amount to Pay */}
        <View className="flex-row items-center justify-between mt-1">
          <Text className="font-semibold">
            {selectedVoucher ? "Amount to Pay" : "Total Amount"}
          </Text>
          <Text className="text-lg font-bold text-lightPrimary">
            Php{" "}
            {selectedVoucher
              ? selectedVoucher.netAmount.toFixed(2)
              : routeData.totalPrice.toFixed(2)}
          </Text>
        </View>

        {selectedVoucher && (
          <Text className="-mt-1 text-xs text-right text-gray-500">
            Original: Php {routeData.totalPrice.toFixed(2)}
          </Text>
        )}

        <View className="flex-row gap-2">
          {isAsap && (
            <Pressable
              className={`flex-row gap-1.5 justify-center items-center px-4 py-3 rounded-md border-2 border-lightPrimary ${bookingDisabled ? "opacity-50" : "active:bg-orange-50"}`}
              onPress={openQrScanner}
              disabled={bookingDisabled}
            >
              <Ionicons name="qr-code-outline" size={20} color="#FFA840" />
              <Text className="font-bold text-lightPrimary">Driver QR</Text>
            </Pressable>
          )}
          <Pressable
            className={`flex-1 py-3 rounded-md bg-lightPrimary ${bookingDisabled ? "opacity-50" : "active:bg-darkPrimary"}`}
            onPress={openConfirm}
            disabled={bookingDisabled}
          >
            <Text className="text-lg font-bold text-center text-white">
              {loading ? "Booking..." : "Book Now"}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScanDriverQrModal
        visible={qrScannerOpen && !accountOnHold}
        previewInput={qrPreviewInput}
        onClose={() => setQrScannerOpen(false)}
        onConfirm={handleQrConfirmed}
        notice={
          isValidWaitingFeeTerms(waitingFeeTerms) ? (
            <WaitingFeeNotice terms={waitingFeeTerms} paidBy={paidBy} />
          ) : undefined
        }
      />

      <ConfirmBookingModal
        visible={confirmOpen && !accountOnHold}
        amountToPay={selectedVoucher?.netAmount ?? routeData.totalPrice}
        paymentMethod={paymentMethod}
        waitingFeeTerms={waitingFeeTerms}
        paidBy={paidBy}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleBookingConfirmed}
      />

      <FeeDueModal fee={feeDue} onClose={() => setFeeDue(null)} />

      {/* Voucher Picker Modal */}
      <VoucherPickerModal
        visible={showVoucherPicker && !accountOnHold}
        onClose={() => setShowVoucherPicker(false)}
        onSelect={handleVoucherSelect}
        orderValue={routeData.totalPrice}
        selectedRewardId={selectedVoucher?.reward._id}
      />
    </SafeAreaView>
  );
}
