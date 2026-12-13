import {fetchAuthMeta} from "@/api/auth";
import {LaunchStatus} from "@/api/launch";
import {useAuth} from "@/hooks/useAuth";
import {outstandingFeesQueryOptions} from "@/queries/feeQueries";
import {
  launchStatusQueryOptions,
  useLaunchStatus,
} from "@/queries/launchQueries";
import {ApprovalStatus} from "@/store/slices/authSlice";
import type {ClientFee} from "@/types/fee";
import {BOOKING_QUOTE_KEY} from "@/hooks/useBookingQuote";
import {useAppStore} from "@/store/useAppStore";
import {isLaunchPending} from "@/utils/helpers/launch";
import {canBook, hasProfile, hasSubmittedId} from "@/utils/helpers/onboarding";
import {isQuoteCurrent} from "@/utils/helpers/quote";
import {useQueryClient} from "@tanstack/react-query";
import {router, type Href} from "expo-router";
import React, {useState} from "react";
import {ActivityIndicator, Pressable, Text, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import FeeDueModal from "../fees/FeeDueModal";
import LaunchPendingModal from "../modals/launchPendingModal";
import NotLoggedInModal from "../modals/notLoggedInModal";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

const SheetButton = ({next, isLast}: {next: () => void; isLast?: boolean}) => {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [showLaunchModal, setShowLaunchModal] = useState(false);
  const [launchAt, setLaunchAt] = useState<string | null>(null);
  const [feeDue, setFeeDue] = useState<ClientFee | null>(null);
  const {isLoggedIn} = useAuth();
  const accountOnHold = useAppStore((state) => state.accountOnHold);
  useLaunchStatus(isLoggedIn);

  const quoteStatus = useAppStore((state) => state.quoteStatus);
  const quoteError = useAppStore((state) => state.quoteError);
  const quoteReady = useAppStore((state) => isQuoteCurrent(state, isLoggedIn));

  const bookingType = useAppStore((state) => state.bookingType);
  const selectedVehicle = useAppStore((state) => state.selectedVehicle);
  const pickUp = useAppStore((state) => state.pickUp);
  const dropOff = useAppStore((state) => state.dropOff);
  const routeData = useAppStore((state) => state.routeData);
  const registrationStep = useAppStore((state) => state.registrationStep);
  const approvalStatus = useAppStore((state) => state.approvalStatus);

  const refreshApprovalStatus = async (): Promise<ApprovalStatus> => {
    setCheckingStatus(true);
    try {
      const meta = await fetchAuthMeta();
      useAppStore.getState().setAuthData({
        registrationStep: meta.registrationStep,
        approvalStatus: meta.approvalStatus,
        email: meta.email,
        emailVerified: meta.emailVerified,
        phoneNumber: meta.phoneNumber,
        phoneVerified: meta.phoneVerified,
      });
      return meta.approvalStatus;
    } catch {
      return approvalStatus;
    } finally {
      setCheckingStatus(false);
    }
  };

  const checkLaunchStatus = async (): Promise<LaunchStatus | null> => {
    setCheckingStatus(true);
    try {
      return await queryClient.fetchQuery(launchStatusQueryOptions);
    } catch {
      // Don't block on a failed check: the server refuses pre-launch
      // bookings anyway, with a message.
      return null;
    } finally {
      setCheckingStatus(false);
    }
  };

  /** The first open client fee, or null (also when the check fails). */
  const checkOutstandingFee = async (): Promise<ClientFee | null> => {
    setCheckingStatus(true);
    try {
      const {fees} = await queryClient.fetchQuery(outstandingFeesQueryOptions);
      return fees[0] ?? null;
    } catch (error) {
      // Don't block on a failed check: the server refuses the booking too
      // (FEE_UNPAID), and the booking screen shows the fee then.
      console.warn("Outstanding fee check failed:", error);
      return null;
    } finally {
      setCheckingStatus(false);
    }
  };

  // Last checks, so people can finish their profile and verification first.
  const nextIfLaunched = async () => {
    const {phoneVerified, emailVerified} = useAppStore.getState();
    if (!phoneVerified || !emailVerified) {
      router.push({pathname: "/(auth)/verify-contact", params: {kind: phoneVerified ? "email" : "phone"}});
      return;
    }
    const fee = await checkOutstandingFee();
    if (fee) {
      setFeeDue(fee);
      return;
    }
    const launch = await checkLaunchStatus();
    if (launch && isLaunchPending(launch)) {
      setLaunchAt(launch.launchAt);
      setShowLaunchModal(true);
      return;
    }
    next();
  };

  const handleNext = async () => {
    if (useAppStore.getState().accountOnHold) return;
    if (!isLoggedIn) {
      setShowModal(true);
      return;
    }

    if (!hasProfile(registrationStep)) {
      Toast.show({
        type: "info",
        text1: "Complete your profile",
        text2: "Profile is required before you can book.",
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      router.push("/(auth)/profile-register");
      return;
    }

    if (!hasSubmittedId(registrationStep)) {
      if (!useAppStore.getState().emailVerified) {
        router.push({pathname: "/(auth)/verify-contact", params: {kind: "email", next: "face"}});
        return;
      }
      Toast.show({
        type: "info",
        text1: "Face verification required",
        text2: "Verify your face to continue.",
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      router.push("/(auth)/face-verification" as Href);
      return;
    }

    if (approvalStatus === "rejected") {
      router.push("/(auth)/verification-rejected" as Href);
      return;
    }

    if (!canBook(approvalStatus)) {
      // The stored status only syncs on launch, so an admin decision made
      // while the app was open would otherwise go unnoticed.
      const latest = await refreshApprovalStatus();
      if (latest === "approved") {
        await nextIfLaunched();
        return;
      }
      if (latest === "rejected") {
        router.push("/(auth)/verification-rejected" as Href);
        return;
      }

      Toast.show({
        type: "info",
        text1: "Verification in progress",
        text2: "You can book once your account is approved.",
        position: "top",
        visibilityTime: 5_000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
      return;
    }

    await nextIfLaunched();
  };

  // The price shown is only trusted while it matches what's currently chosen.
  const isDisabled =
    accountOnHold ||
    !bookingType ||
    !selectedVehicle ||
    !pickUp ||
    !dropOff ||
    !routeData.totalPrice ||
    !quoteReady;

  const isPriceLoading =
    quoteStatus === "loading" || (quoteStatus === "ready" && !quoteReady);
  const hasQuoteError = quoteStatus === "error";

  const retryQuote = () =>
    void queryClient.invalidateQueries({queryKey: [BOOKING_QUOTE_KEY]});

  return (
    <View
      className="z-30 gap-3 px-5 py-3 bg-white"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingBottom: insets.bottom + 10,
      }}
    >
      <View className="flex-row items-center justify-between">
        <Text className="font-semibold">Total Amount</Text>

        {isPriceLoading ? (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator size="small" color="#FFA840" />
            <Text className="text-sm text-gray-400">Calculating...</Text>
          </View>
        ) : hasQuoteError ? (
          <Pressable
            onPress={retryQuote}
            hitSlop={8}
            className="flex-row items-center justify-end flex-1 gap-2 pl-4"
          >
            <Text
              className="flex-1 text-xs text-right text-red-500"
              numberOfLines={2}
            >
              {quoteError}
            </Text>
            <Text className="text-sm font-semibold underline text-lightPrimary">
              Retry
            </Text>
          </Pressable>
        ) : (
          <Text className="text-lg font-bold text-lightPrimary">
            Php {routeData.totalPrice.toFixed(2)}
          </Text>
        )}
      </View>

      <Pressable
        disabled={isDisabled || checkingStatus}
        className={`flex-1 py-3 rounded-md bg-lightPrimary active:bg-darkPrimary ${isDisabled ? "opacity-60" : ""}`}
        onPress={handleNext}
      >
        {isPriceLoading || checkingStatus ? (
          <ActivityIndicator color="white" />
        ) : (
          <Text className="text-lg font-bold text-center text-white">
            {isLast ? "Book Now" : "Next"}
          </Text>
        )}
      </Pressable>

      <NotLoggedInModal visible={showModal} setVisible={setShowModal} />
      <LaunchPendingModal
        visible={showLaunchModal}
        launchAt={launchAt}
        onClose={() => setShowLaunchModal(false)}
      />
      <FeeDueModal fee={feeDue} onClose={() => setFeeDue(null)} />
    </View>
  );
};

export default SheetButton;
