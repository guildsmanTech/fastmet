import {useAppStore} from "@/store/useAppStore";
import {ActiveBooking, Booking} from "@/types/book";
import {
  createConversationId,
  getBookingTimelineContext,
  getBookingTimelineItems,
} from "@/utils/helpers/booking";
import {formatDate} from "@/utils/helpers/date";
import {canReportBooking} from "@/utils/helpers/bookingReport";
import {Ionicons} from "@expo/vector-icons";
import {router} from "expo-router";
import React, {useMemo, useState} from "react";
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {
  AttachedImages,
  BookingTimeline,
  ItemType,
  LocationUI,
  Note,
  PaymentInfo,
  SeeMoreHeader,
  SelectedServices,
} from "../BookingSeeMoreInfo";
import BookingReportAction from "../BookingReportAction";
import BookingHelpButton from "../support/BookingHelpButton";
import DriverPhotoPair from "../DriverPhotoPair";
import ImageViewer from "../ImageViewer";
import PlateNumberText from "../PlateNumberText";

function isActiveBooking(
  booking: Booking | ActiveBooking,
): booking is ActiveBooking {
  return "driver" in booking;
}

export default function SeeMoreModalDisplay({
  visible,
  onClose,
  type,
  data,
  onOpenDriverOffers,
  onPressDriverProfile,
  onDismiss,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  type: string;
  data: Booking | ActiveBooking;
  onOpenDriverOffers?: () => void;
  onPressDriverProfile?: () => void;
  /** iOS only: called once the modal has fully closed. */
  onDismiss?: () => void;
  /** Modals opened on top of this one (iOS can only show them from inside it). */
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [selectedImageUrl, setSelectedImageUrl] = useState("");
  const canReport = canReportBooking(data);

  // Memoize calculations to prevent recalculation on every render
  const {totalServicesPrice, hasAddedServices, hasFreeServices} =
    useMemo(() => {
      if (!data)
        return {
          totalServicesPrice: 0,
          hasAddedServices: false,
          hasFreeServices: false,
        };

      const addedServices = data.addedServices ?? [];
      const freeServices = data.selectedVehicle?.freeServices ?? [];

      return {
        // service.price is already total (unit price × quantity) from bookSlice
        totalServicesPrice: addedServices.reduce(
          (total, service) => total + service.price,
          0,
        ),
        hasAddedServices: addedServices.length > 0,
        hasFreeServices: freeServices.length > 0,
      };
    }, [data]);

  const timelineItems = useMemo(
    () =>
      data
        ? getBookingTimelineItems(data, getBookingTimelineContext(type))
        : [],
    [data, type],
  );

  if (!data) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 10, // respect status bar / notch
          paddingBottom: insets.bottom,
          backgroundColor: "white",
        }}
      >
        {/* Header */}
        <SeeMoreHeader onClose={onClose} bookingType={type} />

        {/* Content - Scrollable */}
        <ScrollView
          className="flex-1 px-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{gap: 20, paddingBottom: 30}}
        >
          {/* Vehicle & Time Card */}
          <View
            className={`p-5 rounded-2xl ${type === "Cancelled Booking" ? "bg-red-500" : "bg-lightPrimary"}`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="mb-1 text-sm text-white opacity-90">
                  Vehicle Type
                </Text>
                <Text
                  className="text-xl font-bold text-white"
                  numberOfLines={2}
                >
                  {data.selectedVehicle.name}
                </Text>
                {data.selectedVehicle.maxLoadKg != null && (
                  <Text className="mt-0.5 text-sm text-white opacity-90">
                    {data.selectedVehicle.maxLoadKg}kg
                  </Text>
                )}
              </View>
              <View className="items-end shrink-0">
                <Text className="mb-1 text-sm text-white opacity-90">
                  {type === "Cancelled Booking" ? "Cancelled At" : "Booked At"}
                </Text>
                <Text className="text-sm font-semibold text-white">
                  {formatDate(
                    type === "Cancelled Booking"
                      ? data.cancelledAt!
                      : data.createdAt,
                  )}
                </Text>
              </View>
            </View>
          </View>

          {/* Driver Card */}
          {isActiveBooking(data) && data.driver?.name && (
            <View className="px-4 py-3">
              <Text className="mb-1 text-sm font-semibold text-gray-500">
                Driver
              </Text>
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center justify-center flex-1 gap-2 mr-2">
                  <DriverPhotoPair
                    profilePictureUrl={data.driver.profilePictureUrl}
                    plateImage={data.driver.plateImage}
                    rating={data.driver.rating}
                  />
                  <View className="flex-1">
                    <Text
                      className="text-lg font-semibold text-gray-800 capitalize"
                      numberOfLines={1}
                    >
                      {data.driver.name}
                    </Text>
                    <View className="mt-0.5">
                      <PlateNumberText plateNumber={data.driver.plateNumber} />
                    </View>
                    {onPressDriverProfile && (
                      <Pressable
                        onPress={onPressDriverProfile}
                        hitSlop={8}
                        className="mt-1 active:opacity-80"
                      >
                        <Text className="text-xs font-medium text-lightPrimary">
                          View profile
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>

                {data.status !== "cancelled" ? (
                  <View className="flex-row gap-5">
                    <Pressable
                      className="items-center active:scale-110"
                      hitSlop={20}
                      onPress={() => {
                        // iOS keeps a Modal on top of screens pushed under
                        // it, so the chat would open hidden behind this one.
                        if (Platform.OS === "ios") onClose();
                        router.push({
                          pathname: "/message",
                          params: {
                            conversationId: createConversationId(
                              useAppStore.getState().id!,
                              data.driver.id,
                            ),
                          },
                        });
                      }}
                    >
                      <Ionicons
                        name="chatbubble-ellipses"
                        size={Platform.OS === "ios" ? 28 : 24}
                        color="#F7931E"
                      />
                      <Text className="text-sm text-gray-600">Chat</Text>
                    </Pressable>
                    <Pressable
                      className="items-center active:scale-110"
                      onPress={() => {
                        const phoneNumber = data.driver.phoneNumber;
                        if (!phoneNumber) return;
                        Linking.openURL(`tel:${phoneNumber}`).catch(() => {
                          Alert.alert(
                            "Unable to place call",
                            "Please try again.",
                          );
                        });
                      }}
                    >
                      <Ionicons
                        name="call"
                        size={Platform.OS === "ios" ? 28 : 24}
                        color="#F7931E"
                      />
                      <Text className="text-sm text-gray-600">Call</Text>
                    </Pressable>
                  </View>
                ) : (
                  <BookingReportAction
                    canReport={canReport}
                    reportStatus={data.clientReport?.status ?? null}
                    onPressReport={() => {
                      onClose();
                      router.push({
                        pathname: "/(drawer)/support/fileReport",
                        params: {bookingId: data._id},
                      });
                    }}
                  />
                )}
              </View>
              {/* During the trip or before it: the driver isn't told until it ends. */}
              {data.status !== "cancelled" && (canReport || data.clientReport) && (
                <Pressable
                  disabled={!canReport}
                  onPress={() => {
                    onClose();
                    router.push({
                      pathname: "/(root_screens)/reportBooking",
                      params: {bookingId: data._id},
                    });
                  }}
                  className="flex-row gap-1.5 items-center self-start mt-3 active:opacity-70"
                  hitSlop={8}
                >
                  <Ionicons
                    name={data.clientReport ? "checkmark-done-outline" : "flag-outline"}
                    size={16}
                    color={data.clientReport ? "#6B7280" : "#ED8718"}
                  />
                  <Text
                    className={`text-sm font-medium ${
                      data.clientReport ? "text-gray-500" : "text-darkPrimary"
                    }`}
                  >
                    {data.clientReport
                      ? "You reported this driver"
                      : "Report a problem with this driver"}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Location Details */}
          <View className="p-5 bg-gray-50 rounded-2xl">
            <Text className="mb-4 text-base font-semibold text-gray-800">
              Trip Details
            </Text>

            <LocationUI pickUp={data.pickUp} dropOff={data.dropOff} />

            {/* Distance */}
            <View className="flex-row items-center justify-between p-3 mt-4 bg-white rounded-lg">
              <Text className="text-sm text-gray-600">Distance</Text>
              <Text className="text-lg font-bold text-lightPrimary">
                {data.routeData.distance.toFixed(2)} km
              </Text>
            </View>

            {/* Booking Type */}
            <View className="flex-row items-center justify-between p-3 bg-white rounded-lg">
              <Text className="text-sm font-semibold text-gray-600">
                {data.bookingType.type === "schedule"
                  ? "Scheduled on"
                  : data.bookingType.type === "pooling"
                    ? "Booking Type"
                    : data.bookingType.type.toUpperCase()}
              </Text>
              {data.bookingType.type === "schedule" ? (
                <Text className="text-sm font-bold text-gray-600">
                  {formatDate(data.bookingType.value || "")}
                </Text>
              ) : (
                <Text className="text-sm font-bold text-gray-600">
                  {data.bookingType.value}
                </Text>
              )}
            </View>

            <View className="self-end mt-5">
              <Text className="text-xs font-bold text-gray-600">
                Reference: {data.bookingRef}
              </Text>
            </View>
          </View>

          <BookingTimeline items={timelineItems} />

          {data.status === "need_continuance" && (
            <View className="p-4 bg-amber-50 rounded-2xl">
              <Text className="text-sm font-semibold text-amber-900">
                Replacement in progress
              </Text>
              <Text className="mt-1 text-xs leading-5 text-amber-800">
                Your driver could not continue. We are assigning a replacement
                automatically. You do not need to do anything, and your price is
                unchanged.
              </Text>
            </View>
          )}

          {/* Payment Info */}
          <PaymentInfo
            paymentMethod={data.paymentMethod}
            routeData={data.routeData}
            paidBy={data.paidBy}
            voucherApplied={data.voucherApplied}
            tipAmount={data.tipAmount}
            waitingFee={data.waitingFee}
            wrongPinFee={data.wrongPinFee}
          />

          {/* Selected Services */}
          {(hasFreeServices || hasAddedServices) && (
            <SelectedServices
              addedServices={data.addedServices}
              hasFreeServices={hasFreeServices}
              hasAddedServices={hasAddedServices}
              totalServicesPrice={totalServicesPrice}
              freeServices={data.selectedVehicle?.freeServices}
            />
          )}

          {/* Item Type */}
          {data.itemType && <ItemType itemType={data.itemType} />}

          {/* Note */}
          {data.note && <Note note={data.note} />}

          {/* Images */}
          {data.photos && data.photos.length > 0 && (
            <AttachedImages
              photos={data.photos}
              setImageViewerVisible={setImageViewerVisible}
              setSelectedImageUrl={setSelectedImageUrl}
            />
          )}

          {type === "Active Booking" && (
            <Pressable
              className="flex-row items-center justify-center gap-2 py-3 mx-4 rounded-lg bg-lightPrimary active:bg-darkPrimary"
              onPress={() => {
                onClose();
                router.push({
                  pathname: "/(root_screens)/booking/viewOnMap",
                  params: {bookingId: data._id, shouldGoBack: "true"},
                });
              }}
            >
              <Ionicons name="map-outline" size={20} color="#fff" />
              <Text className="text-lg font-bold text-white">View on Map</Text>
            </Pressable>
          )}

          {type === "Request Booking" && data.requestedDrivers.length > 0 && (
            <Pressable
              className="flex-row items-center justify-center gap-2 py-3 mx-4 rounded-lg bg-lightPrimary active:bg-darkPrimary"
              onPress={() => onOpenDriverOffers?.()}
            >
              <Ionicons name="car-outline" size={22} color="#FFFFFF" />
              <Text className="text-lg font-bold text-white">
                View Driver Offers
              </Text>
            </Pressable>
          )}

          <BookingHelpButton
            bookingId={data._id}
            bookingRef={data.bookingRef}
            onBeforeOpen={onClose}
          />
        </ScrollView>
      </View>
      <ImageViewer
        images={[{uri: selectedImageUrl}]}
        imageIndex={0}
        visible={imageViewerVisible}
        onRequestClose={() => setImageViewerVisible(false)}
      />
      {children}
    </Modal>
  );
}
