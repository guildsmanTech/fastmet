import WaitingFeeBanner from "@/components/WaitingFeeBanner";
import WrongPinNotice from "@/components/wrongPin/WrongPinNotice";
import DriverPhotoPair from "@/components/DriverPhotoPair";
import DriverWorkloadNotice from "@/components/DriverWorkloadNotice";
import LiveTrackingMapScreen from "@/components/maps/LiveTrackingMapScreen";
import {
  describeDriverQueue,
  isOtherBookingFirst,
} from "@/utils/helpers/driverWorkload";
import {useShareRouteMutation} from "@/mutations/booking";
import {useBooking} from "@/queries/bookingQueries";
import {useBookingReportState} from "@/queries/reportQueries";
import {useSupportSummary} from "@/queries/supportQueries";
import {
  clearConversationUnreadInCache,
  getConversationUnreadFromCache,
} from "@/queries/conversation";
import {useSocket} from "@/sockets/context/SocketProvider";
import {useAppStore} from "@/store/useAppStore";
import {createConversationId} from "@/utils/helpers/booking";
import {openChat as openChatScreen} from "@/utils/helpers/openChat";
import {openSupportChat} from "@/utils/helpers/openSupportChat";
import {Ionicons} from "@expo/vector-icons";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  InteractionManager,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import {Region} from "react-native-maps";
import {SafeAreaView, useSafeAreaInsets} from "react-native-safe-area-context";

function normalizeParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function ViewOnMap() {
  const [region, setRegion] = useState<Region | null>(null);
  // Unmount the live map before navigating — replace while MapView is mounted
  // is unreliable and can leave this screen stuck until the user presses back.
  // The Request tab to land on once the trip has ended.
  const [leavingTo, setLeavingTo] = useState<"completed" | "cancelled" | null>(
    null,
  );
  const hasNavigatedRef = useRef(false);

  const params = useLocalSearchParams<{
    bookingId: string | string[];
    shouldGoBack: string | string[];
  }>();
  const bookingId = normalizeParam(params.bookingId);
  const shouldGoBack = normalizeParam(params.shouldGoBack);

  const insets = useSafeAreaInsets();
  const socket = useSocket();

  const {data: booking, isPending, error} = useBooking(bookingId ?? "");
  const {data: reportState} = useBookingReportState(bookingId);
  const shareRoute = useShareRouteMutation();
  // "Get help with this booking" (headset, top right of the sheet).
  const {data: support} = useSupportSummary(true);

  const clientId = useAppStore((s) => s.id);
  const activeConversationId = useMemo(() => {
    const driverId = booking?.driver?.id;
    if (!clientId || !driverId) return null;
    return createConversationId(clientId, driverId);
  }, [booking?.driver?.id, clientId]);

  const [chatUnreadCount, setChatUnreadCount] = useState(0);

  const clearActiveChatUnread = useCallback(() => {
    setChatUnreadCount(0);
    if (!activeConversationId) return;
    clearConversationUnreadInCache(activeConversationId);
  }, [activeConversationId]);

  const openChat = useCallback(() => {
    clearActiveChatUnread();
    if (!activeConversationId) return;
    openChatScreen(activeConversationId);
  }, [activeConversationId, clearActiveChatUnread]);

  useEffect(() => {
    if (!activeConversationId) {
      setChatUnreadCount(0);
      return;
    }
    setChatUnreadCount(getConversationUnreadFromCache(activeConversationId));
  }, [activeConversationId]);

  useFocusEffect(
    useCallback(() => {
      if (!activeConversationId) return;
      setChatUnreadCount(getConversationUnreadFromCache(activeConversationId));
    }, [activeConversationId]),
  );

  useEffect(() => {
    if (!activeConversationId || !socket) return;

    const handleNewMessageBadge = ({
      conversationId,
    }: {
      conversationId: string;
    }) => {
      if (conversationId !== activeConversationId) return;
      if (
        useAppStore.getState().activeChat?.conversationId === conversationId
      ) {
        return;
      }
      setChatUnreadCount((n) => n + 1);
    };

    socket.on("new_message_badge", handleNewMessageBadge);
    return () => {
      socket.off("new_message_badge", handleNewMessageBadge);
    };
  }, [socket, activeConversationId]);

  const leaveTo = useCallback((tab: "completed" | "cancelled") => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    // Drop MapView from the tree first; navigation runs in the effect below.
    setLeavingTo(tab);
  }, []);

  // After MapView unmounts, land on the matching Request tab.
  useEffect(() => {
    if (!leavingTo) return;

    const task = InteractionManager.runAfterInteractions(() => {
      router.dismissTo(
        leavingTo === "completed"
          ? "/(drawer)/(tabs)/request?tab=completed"
          : "/(drawer)/(tabs)/request?tab=cancelled",
      );
    });

    return () => task.cancel();
  }, [leavingTo]);

  useFocusEffect(
    useCallback(() => {
      if (!socket || !bookingId || leavingTo) return;

      const handleBookingCompleted = ({
        bookingId: completedId,
      }: {
        bookingId: string;
      }) => {
        if (String(completedId) !== String(bookingId)) return;
        leaveTo("completed");
      };

      socket.on("bookingCompleted", handleBookingCompleted);
      return () => {
        socket.off("bookingCompleted", handleBookingCompleted);
      };
    }, [bookingId, socket, leaveTo, leavingTo]),
  );

  // Query fallback — the global socket handlers invalidate this booking on
  // completion and on any cancellation (driver, admin, system), so the
  // refetched status closes the map.
  useEffect(() => {
    if (leavingTo) return;
    if (booking?.status === "completed") {
      leaveTo("completed");
    } else if (booking?.status === "cancelled") {
      leaveTo("cancelled");
    }
  }, [booking?.status, leaveTo, leavingTo]);

  // Opened from the Request tab (shouldGoBack): pop back to it. Otherwise this
  // replaced the booking flow, so go to the Active tab instead.
  const handleBack = useCallback(() => {
    if (shouldGoBack === "true" && router.canGoBack()) {
      router.back();
    } else {
      router.dismissTo("/(drawer)/(tabs)/request?tab=active");
    }
  }, [shouldGoBack]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        handleBack();
        return true;
      });
      return () => sub.remove();
    }, [handleBack]),
  );

  // iOS has no back button to catch, and a swipe back skips handleBack: after
  // a booking starts it lands on whatever is under the booking flow (usually
  // Book). The swipe is handled by whichever stack can pop, so turn it off on
  // this screen and the two that hold it; back then goes through the header
  // button. Opened from the Request tab, a swipe already does what
  // handleBack does, so it stays on.
  const navigation = useNavigation();
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "ios" || shouldGoBack === "true") return;
      const holders = [
        navigation,
        navigation.getParent(),
        navigation.getParent()?.getParent(),
      ].filter((nav) => nav !== undefined);
      const swipeOff = {gestureEnabled: false};
      const swipeOn = {gestureEnabled: true};
      holders.forEach((nav) => nav.setOptions(swipeOff));
      return () => holders.forEach((nav) => nav.setOptions(swipeOn));
    }, [navigation, shouldGoBack]),
  );

  if (leavingTo) {
    return (
      <View className="items-center justify-center flex-1 bg-white">
        <ActivityIndicator size="large" color="#FFA840" />
      </View>
    );
  }

  if (isPending || !bookingId)
    return (
      <View className="items-center justify-center flex-1">
        <ActivityIndicator size="large" color="#FFA840" />
      </View>
    );
  if (error)
    return (
      <View className="items-center justify-center flex-1">
        <Text className="text-lg font-semibold text-gray-500">
          {error.message}
        </Text>
      </View>
    );

  // Same statuses the backend accepts for a share link.
  const canShareRoute =
    !!booking.driver &&
    ["active", "picked_up", "need_continuance"].includes(booking.status);

  // Other customers' stops are never shown; this says why the driver may not
  // come straight here. Priority bookings are always handled first.
  const driverQueueLabel =
    booking.bookingType?.type === "pooling" || booking.isPriority
      ? null
      : describeDriverQueue(booking.driverQueue, booking.status);

  return (
    <SafeAreaView
      style={{flex: 1, backgroundColor: "white"}}
      edges={["right", "bottom", "left"]}
    >
      <View className="relative flex-1">
        <LiveTrackingMapScreen
          pickUp={booking.pickUp}
          dropOff={booking.dropOff}
          gasCategory={booking.selectedVehicle.gasCategory ?? "light"}
          region={region}
          setRegion={setRegion}
          bookingId={bookingId}
          driver={booking.driver!}
          status={booking.status}
          isPooling={booking.bookingType?.type === "pooling"}
          isPriority={booking.isPriority === true}
          driverQueue={booking.driverQueue}
          handoverPending={booking.handoverPending === true}
        />
      </View>
      <View className="absolute bottom-0 left-0 right-0">
        <View
          className="justify-center w-full gap-3 px-5 py-6 bg-white rounded-t-3xl"
          style={{paddingBottom: insets.bottom + 15}}
        >
          <View className="flex-row items-center justify-center px-4">
            <Pressable
              onPress={handleBack}
              className="absolute left-0 -top-1"
              hitSlop={20}
            >
              <Ionicons
                name="chevron-back-outline"
                size={Platform.OS === "ios" ? 30 : 28}
                color="#FFA840"
              />
            </Pressable>
            <Text className="text-lg font-semibold">
              {booking.status === "need_continuance"
                ? "Finding a replacement"
                : booking.driverQueue?.waitingForPriority ||
                    isOtherBookingFirst(booking.driverQueue)
                  ? "Finishing another delivery"
                  : booking.handoverPending
                    ? "Collecting your package"
                    : "On the way"}
            </Text>
            {support?.eligible && (
              <Pressable
                onPress={() =>
                  openSupportChat({
                    bookingId: booking._id,
                    bookingRef: booking.bookingRef,
                  })
                }
                className="absolute right-0 -top-1"
                hitSlop={20}
                accessibilityRole="button"
                accessibilityLabel="Get help with this booking from FastMet Support"
              >
                <Ionicons
                  name="headset-outline"
                  size={Platform.OS === "ios" ? 28 : 26}
                  color="#FFA840"
                />
              </Pressable>
            )}
          </View>

          {booking.handoverPending && booking.status !== "need_continuance" && (
            <View className="px-1 py-2">
              <Text className="text-sm text-center text-gray-600">
                Your new driver is meeting the previous driver to collect your
                package.
              </Text>
            </View>
          )}

          {booking.status !== "need_continuance" && driverQueueLabel && (
            <DriverWorkloadNotice label={driverQueueLabel} />
          )}

          <WaitingFeeBanner booking={booking} />
          <WrongPinNotice booking={booking} />

          <View>
            <Text className="mb-1 text-sm font-semibold text-gray-500">
              Driver
            </Text>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 gap-2 mr-3">
                <DriverPhotoPair
                  profilePictureUrl={booking.driver.profilePictureUrl}
                  plateImage={booking.driver.plateImage}
                  rating={booking.driver.rating}
                  size={booking.driver.plateImage ? 40 : 44}
                />
                <View className="flex-1">
                  <Text
                    className="text-lg font-semibold text-gray-800 capitalize"
                    numberOfLines={1}
                  >
                    {booking.driver.name}
                  </Text>
                </View>
              </View>

              <View className="flex-row gap-4 mr-2">
                <Pressable
                  className="items-center active:scale-110"
                  hitSlop={20}
                  onPress={openChat}
                >
                  <View className="relative">
                    <Ionicons
                      name="chatbubble-ellipses"
                      size={24}
                      color="#F7931E"
                    />
                    {chatUnreadCount > 0 && (
                      <View className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-red-500">
                        <Text className="text-[10px] font-bold text-white">
                          {chatUnreadCount > 9 ? "9+" : chatUnreadCount}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text className="text-sm text-gray-600">Chat</Text>
                </Pressable>
                <Pressable
                  className="items-center active:scale-110"
                  hitSlop={20}
                  onPress={() => {
                    const phoneNumber = booking.driver.phoneNumber;
                    if (!phoneNumber) return;
                    Linking.openURL(`tel:${phoneNumber}`).catch(() => {
                      Alert.alert("Unable to place call", "Please try again.");
                    });
                  }}
                >
                  <Ionicons name="call" size={24} color="#F7931E" />
                  <Text className="text-sm text-gray-600">Call</Text>
                </Pressable>
                {canShareRoute && (
                  <Pressable
                    className="items-center active:scale-110"
                    hitSlop={20}
                    disabled={shareRoute.isPending}
                    onPress={() => shareRoute.mutate({bookingId})}
                  >
                    {shareRoute.isPending ? (
                      <ActivityIndicator size={28} color="#F7931E" />
                    ) : (
                      <Ionicons name="share-social" size={24} color="#F7931E" />
                    )}
                    <Text className="text-sm text-gray-600">Share</Text>
                  </Pressable>
                )}
              </View>
            </View>
            {/* The driver isn't told about the report until the trip ends. */}
            {reportState?.ownReport ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/(root_screens)/reportDetail",
                    params: {reportId: reportState.ownReport!._id},
                  })
                }
                className="flex-row gap-1.5 items-center self-start mt-3 active:opacity-70"
                hitSlop={8}
              >
                <Ionicons name="checkmark-done-outline" size={16} color="#6B7280" />
                <Text className="text-sm font-medium text-gray-500">
                  You reported this driver · View or add details
                </Text>
              </Pressable>
            ) : reportState?.canReport ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/(root_screens)/reportBooking",
                    params: {bookingId},
                  })
                }
                className="flex-row gap-1.5 items-center self-start mt-3 active:opacity-70"
                hitSlop={8}
              >
                <Ionicons name="flag-outline" size={16} color="#ED8718" />
                <Text className="text-sm font-medium text-darkPrimary">
                  Report a problem with this driver
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
