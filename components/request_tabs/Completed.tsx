import {waitingFeeTotal} from "@/utils/helpers/waitingFee";
import { useBookingSettings } from "@/hooks/useBookingSettings";
import useSeeMoreDetails from "@/hooks/useSeeMoreDetails";
import { useMarkAsReadMutation } from "@/mutations/booking";
import { useRatingPromptStore } from "@/store/useRatingPromptStore";
import { useIsFocused } from "@react-navigation/native";
import { useUserBookings } from "@/queries/bookingQueries";
import { CompletedBooking, Driver, LocationDetails } from "@/types/book";
import { getBookingTimelineItems } from "@/utils/helpers/booking";
import { isWithinReportWindow } from "@/utils/helpers/date";
import {isBookingReportOpen} from "@/utils/helpers/bookingReport";
import { formatLocation } from "@/utils/helpers/location";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { type ReactNode, useEffect, useMemo, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import ImageViewer from "../ImageViewer";
import DriverProfileSheet from "../modals/DriverProfileSheet";
import DriverPhotoPair from "../DriverPhotoPair";
import RateDriverSheet from "../rating/RateDriverSheet";

export default function CompletedRoute({ count }: { count: number }) {
  const { modalVisible, setModalVisible, selectedRequest, handleSeeMorePress } =
    useSeeMoreDetails<CompletedBooking>();
  const [profileDriver, setProfileDriver] = useState<Driver | null>(null);
  // Opened from the card / prompt, or from inside the details modal (iOS
  // must then render it inside that modal).
  const [rateTarget, setRateTarget] = useState<{
    booking: CompletedBooking;
    fromDetails: boolean;
  } | null>(null);
  const { reportWindowDays } = useBookingSettings();
  const isFocused = useIsFocused();
  const promptBookingId = useRatingPromptStore((s) => s.bookingId);
  const clearRatingPrompt = useRatingPromptStore((s) => s.clearRatingPrompt);

  const {
    data,
    isPending,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useUserBookings("completed", 5);

  const { mutate: markAsReadBooking, isPending: isMarkingAsRead } =
    useMarkAsReadMutation();

  const completedBookings = data?.pages.flatMap((page) => page.bookings) ?? [];
  // The list copy stays current after rating; the selected copy is a snapshot.
  const details = selectedRequest
    ? (completedBookings.find((b) => b._id === selectedRequest._id) ??
      selectedRequest)
    : null;

  const canRate = (booking: CompletedBooking) =>
    booking.driverRating == null &&
    !!booking.driver &&
    isWithinReportWindow(booking.completedAt, reportWindowDays);

  const canReportBooking = (booking: CompletedBooking) =>
    isBookingReportOpen(booking) &&
    isWithinReportWindow(booking.completedAt, reportWindowDays);

  useEffect(() => {
    if (count > 0) markAsReadBooking("completed");
  }, [count, markAsReadBooking]);

  // Ask for a rating right after a trip completes: once the booking is in
  // the list, while this screen is in front and nothing else is open.
  const promptBooking = promptBookingId
    ? completedBookings.find((b) => b._id === promptBookingId)
    : undefined;
  const promptReady =
    !!promptBooking &&
    isFocused &&
    !rateTarget &&
    !modalVisible &&
    profileDriver === null;
  useEffect(() => {
    if (!promptReady || !promptBooking) return;
    clearRatingPrompt();
    if (canRate(promptBooking)) {
      setRateTarget({ booking: promptBooking, fromDetails: false });
    }
    // canRate only reads the booking and settings already in the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptReady, promptBooking, clearRatingPrompt, reportWindowDays]);

  if (isPending || isMarkingAsRead)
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

  const profileSheet = (
    <DriverProfileSheet
      visible={profileDriver !== null}
      driver={profileDriver}
      onClose={() => setProfileDriver(null)}
    />
  );

  const rateBooking = rateTarget?.booking;
  const rateSheet = rateBooking ? (
    <RateDriverSheet
      key={rateBooking._id}
      visible
      bookingId={rateBooking._id}
      driver={rateBooking.driver}
      onClose={() => setRateTarget(null)}
      onPressReport={
        canReportBooking(rateBooking)
          ? () => {
              setRateTarget(null);
              setModalVisible(false);
              router.push({
                pathname: "/(drawer)/support/fileReport",
                params: { bookingId: rateBooking._id },
              });
            }
          : undefined
      }
    />
  ) : null;
  const rateSheetInDetails = Platform.OS === "ios" && !!rateTarget?.fromDetails;

  return (
    <>
      <FlatList
        data={completedBookings}
        renderItem={({ item }) => (
          <CompletedCard
            driver={item.driver}
            vehicle={item.selectedVehicle.name}
            maxLoadKg={item.selectedVehicle.maxLoadKg ?? 0}
            bookingType={item.bookingType}
            pickup={item.pickUp}
            dropoff={item.dropOff}
            distance={item.routeData.distance}
            amount={
              item.routeData.totalPrice +
              (item.tipAmount ?? 0) +
              waitingFeeTotal(item.waitingFee) +
              (item.wrongPinFee ?? 0)
            }
            isCash={item.paymentMethod === "cash"}
            completedTime={item.completedAt}
            reportStatus={item.clientReport?.status ?? null}
            canReport={canReportBooking(item)}
            myRating={item.driverRating ?? null}
            canRate={canRate(item)}
            onPressSeeMore={() => handleSeeMorePress(item)}
            onPressReport={() =>
              router.push({
                pathname: "/(drawer)/support/fileReport",
                params: { bookingId: item._id },
              })
            }
            onPressRate={() =>
              setRateTarget({ booking: item, fromDetails: false })
            }
          />
        )}
        keyExtractor={(item) => item._id}
        showsVerticalScrollIndicator={false}
        className="flex-1 p-4"
        contentContainerStyle={{
          paddingBottom: 40,
          gap: 15,
        }}
        ListEmptyComponent={() => (
          <View className="justify-center items-center px-8 py-12">
            <View className="items-center">
              <Ionicons name="alert-circle-outline" size={80} color="#9CA3AF" />
              <Text className="mt-6 text-2xl font-bold text-center text-gray-800">
                No Requests Yet
              </Text>
              <Text className="mt-2 text-base text-center text-gray-500">
                You currently don&apos;t have any active requests.
              </Text>
            </View>
          </View>
        )}
        // pull to refresh
        refreshing={isPending}
        onRefresh={refetch}
        // infinite scroll
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.3}
        // Loading indicator at bottom
        ListFooterComponent={() => {
          if (isFetchingNextPage) {
            return (
              <View className="py-4">
                <ActivityIndicator size="small" color="#FFA840" />
              </View>
            );
          }
          return null;
        }}
      />
      {details && (
        <SeeMoreModal
          key={details._id}
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
          data={details}
          isAccepted={true}
          onPressDriverProfile={() => setProfileDriver(details.driver)}
          canRate={canRate(details)}
          onPressRate={() =>
            setRateTarget({ booking: details, fromDetails: true })
          }
        >
          {/* Opens on top of the details; iOS can only show it from inside them. */}
          {Platform.OS === "ios" && profileSheet}
          {rateSheetInDetails && rateSheet}
        </SeeMoreModal>
      )}

      {Platform.OS !== "ios" && profileSheet}
      {!rateSheetInDetails && rateSheet}
    </>
  );
}

type CompleteCardProps = {
  vehicle: string;
  maxLoadKg: number;
  pickup: LocationDetails;
  bookingType: {
    type: string; // "asap" | "schedule"
    value: string | null;
  };
  dropoff: LocationDetails;
  distance: number;
  isCash: boolean;
  amount: number;
  completedTime: string;
  canReport: boolean;
  reportStatus?: "pending" | "resolved" | "dismissed" | null;
  /** Null when the driver's account no longer exists. */
  driver: Driver | null;
  /** The customer's own stars; null when not rated. */
  myRating: number | null;
  canRate: boolean;
  onPressSeeMore: () => void;
  onPressReport: () => void;
  onPressRate: () => void;
};

/** "You rated ★N", or the Rate button while it can still be rated. */
function RatingAction({
  myRating,
  canRate,
  onPressRate,
}: {
  myRating: number | null;
  canRate: boolean;
  onPressRate: () => void;
}) {
  if (myRating != null) {
    return (
      <View className="flex-row gap-1 items-center">
        <Ionicons name="star" size={14} color="#FFC107" />
        <Text className="text-xs text-gray-500">You rated {myRating}</Text>
      </View>
    );
  }
  if (!canRate) return null;
  return (
    <Pressable
      onPress={onPressRate}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="Rate driver"
      className="flex-row gap-1 items-center px-3 py-1.5 rounded-full border border-lightPrimary active:opacity-70"
    >
      <Ionicons name="star-outline" size={14} color="#ED8718" />
      <Text className="text-xs font-semibold text-darkPrimary">
        Rate driver
      </Text>
    </Pressable>
  );
}

const CompletedCard = ({
  vehicle,
  maxLoadKg,
  completedTime,
  pickup,
  dropoff,
  distance,
  isCash,
  amount,
  canReport,
  reportStatus,
  driver,
  myRating,
  canRate,
  onPressSeeMore,
  onPressReport,
  onPressRate,
}: CompleteCardProps) => {
  const formatted = new Date(completedTime).toLocaleString("en-US", {
    month: "short", // "Nov"
    day: "numeric", // "13"
    hour: "numeric", // "1"
    minute: "2-digit",
    hour12: true,
  });

  return (
    <View
      style={{
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 8, // for Android
      }}
      className="rounded-2xl"
    >
      <Pressable
        onPress={onPressSeeMore}
        className="overflow-hidden bg-white rounded-2xl active:opacity-90"
      >
        {/* Header */}
        <View className="px-5 py-3 bg-lightPrimary">
          <View className="flex-row justify-between items-center">
            <View className="flex-1 mr-4">
              <Text
                className="text-base font-semibold text-white"
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {vehicle}
                {maxLoadKg ? ` · ${maxLoadKg}kg` : ""}
              </Text>
            </View>

            <Text className="text-xs text-white/80 shrink-0">{formatted}</Text>
          </View>
        </View>

        <View className="px-4 py-3">
          <Text className="mb-1 text-sm font-semibold text-gray-500">
            Driver
          </Text>
          <View className="flex-row justify-between items-center">
            {driver ? (
              <View className="flex-row gap-2 justify-center items-center flex-1 mr-2">
                <DriverPhotoPair
                  profilePictureUrl={driver.profilePictureUrl}
                  plateImage={driver.plateImage}
                  rating={driver.rating}
                  onPressPhoto={() => onPressSeeMore()}
                />
                <View className="flex-1 items-start">
                  <Text className="text-lg font-semibold text-gray-800 capitalize">
                    {driver.name}
                  </Text>
                  <View className="mt-1">
                    <RatingAction
                      myRating={myRating}
                      canRate={canRate}
                      onPressRate={onPressRate}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <Text className="flex-1 mr-2 text-base text-gray-500">
                Driver no longer available
              </Text>
            )}

            <BookingReportAction
              canReport={canReport}
              reportStatus={reportStatus}
              onPressReport={onPressReport}
            />
          </View>
        </View>

        {/* Body */}
        <View className="px-3 py-5">
          {/* Pickup & Drop */}
          <View className="relative flex-row justify-between items-center pl-7 mr-2 ml-5 border-l border-dashed">
            <View className="gap-4">
              <Text
                className={`font-medium ${Platform.OS === "ios" ? "max-w-60" : "max-w-52"}`}
                numberOfLines={2}
              >
                {formatLocation(pickup)}
              </Text>
              <Text
                className={`font-medium ${Platform.OS === "ios" ? "max-w-60" : "max-w-52"}`}
                numberOfLines={2}
              >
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
          {/* Payment */}
          <View className="flex-row justify-between items-center p-4 mt-6 bg-gray-100 rounded-lg">
            <Text className="text-base text-gray-600">
              {isCash ? "Cash Payment" : "Online Payment"}
            </Text>
            <Text className="text-lg font-semibold text-darkPrimary">
              Php {amount.toLocaleString("en-US")}
            </Text>
          </View>
          <Pressable
            className="justify-center items-center mt-6 active:scale-105"
            onPress={onPressSeeMore}
          >
            <Text className="text-sm font-medium">+ See more</Text>
          </Pressable>
        </View>
      </Pressable>
    </View>
  );
};

function SeeMoreModal({
  visible,
  onClose,
  data,
  onPressDriverProfile,
  canRate,
  onPressRate,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  data: CompletedBooking;
  isAccepted: boolean;
  onPressDriverProfile?: () => void;
  canRate: boolean;
  onPressRate: () => void;
  /** Modals opened on top of this one (iOS can only show them from inside it). */
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { reportWindowDays } = useBookingSettings();
  const [isImageViewVisible, setIsImageViewVisible] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string>("");

  const canReport =
    isBookingReportOpen(data) &&
    isWithinReportWindow(data.completedAt, reportWindowDays);

  const openImageViewer = (imageUrl: string) => {
    setSelectedImage(imageUrl);
    setIsImageViewVisible(true);
  };

  // Memoize calculations to prevent recalculation on every render
  const { totalServicesPrice, hasAddedServices, hasFreeServices } =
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
    () => (data ? getBookingTimelineItems(data, "completed") : []),
    [data],
  );

  if (!data) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent={true}
    >
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 10,
          paddingBottom: insets.bottom,
          backgroundColor: "white",
        }}
      >
        {/* Header */}
        <SeeMoreHeader onClose={onClose} bookingType={data.bookingType.type} />

        {/* Content - Scrollable */}
        <ScrollView
          className="flex-1 px-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            gap: 20,
            paddingBottom: 30,
          }}
        >
          <View className="p-5 rounded-2xl bg-lightPrimary">
            <View className="flex-row justify-between items-center">
              <View className="flex-1 pr-3">
                <Text className="mb-1 text-sm text-white opacity-90">
                  Order Reference
                </Text>
                <Text className="text-sm font-bold text-white">
                  {data.bookingRef}
                </Text>
              </View>
              <View className="items-end shrink-0 max-w-[55%]">
                <Text className="mb-1 text-sm text-white opacity-90">
                  Vehicle Type
                </Text>
                <Text
                  className="text-lg font-semibold text-right text-white"
                  numberOfLines={2}
                >
                  {data.selectedVehicle.name}
                </Text>
                {data.selectedVehicle.maxLoadKg != null && (
                  <Text className="mt-0.5 text-sm text-white opacity-90 text-right">
                    {data.selectedVehicle.maxLoadKg}kg
                  </Text>
                )}
              </View>
            </View>
          </View>

          {/* Driver Info */}
          {data.driver?.name && (
            <View className="px-4 py-3">
              <Text className="mb-1 text-sm font-semibold text-gray-500">
                Driver
              </Text>
              <View className="flex-row justify-between items-center">
                <View className="flex-row gap-2 justify-center items-center flex-1 mr-2">
                  <DriverPhotoPair
                    profilePictureUrl={data.driver.profilePictureUrl}
                    plateImage={data.driver.plateImage}
                    rating={data.driver.rating}
                  />
                  <View className="flex-1">
                    <Text className="text-lg font-semibold text-gray-800 capitalize">
                      {data.driver.name}
                    </Text>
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
                    <View className="items-start mt-2">
                      <RatingAction
                        myRating={data.driverRating ?? null}
                        canRate={canRate}
                        onPressRate={onPressRate}
                      />
                    </View>
                  </View>
                </View>

                <View className="flex-row gap-4 items-center">
                  <BookingReportAction
                    canReport={canReport}
                    reportStatus={data.clientReport?.status ?? null}
                    onPressReport={() => {
                      onClose();
                      router.push({
                        pathname: "/(drawer)/support/fileReport",
                        params: { bookingId: data._id },
                      });
                    }}
                  />
                </View>
              </View>
            </View>
          )}

          {/* Location Details */}
          <View className="p-5 bg-gray-50 rounded-2xl">
            <Text className="mb-4 text-base font-semibold text-gray-800">
              Trip Details
            </Text>

            <LocationUI pickUp={data.pickUp} dropOff={data.dropOff} />

            {/* Distance */}
            <View className="flex-row justify-between items-center p-3 mt-4 bg-white rounded-lg">
              <Text className="text-sm text-gray-600">Distance</Text>
              <Text className="text-lg font-bold text-lightPrimary">
                {data.routeData.distance.toFixed(2)}km
              </Text>
            </View>
          </View>

          <BookingTimeline items={timelineItems} />

          {/* Note */}
          {data.note && <Note note={data.note} />}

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

          {/* Delivery Proof Images */}
          <View className="p-5 bg-gray-50 rounded-2xl">
            <View className="flex-row gap-2 items-center mb-3">
              <View className="p-1 bg-green-100 rounded-full">
                <Ionicons
                  name="checkmark-done-circle"
                  size={22}
                  color="#10B981"
                />
              </View>
              <Text className="text-base font-bold text-gray-800">
                Delivery Proof Images
              </Text>
            </View>

            <View className="gap-3 p-4 bg-white rounded-xl">
              {/* Pickup Section */}
              <View className="gap-2">
                <Text className="text-xs font-bold text-gray-500">
                  Pickup Confirmation
                </Text>

                <View className="flex-row gap-2">
                  {data.bookingImages.pickup.beforeImageUrl && (
                    <Pressable
                      onPress={() =>
                        openImageViewer(
                          data.bookingImages.pickup.beforeImageUrl,
                        )
                      }
                      className="flex-1"
                    >
                      <Image
                        source={{
                          uri: data.bookingImages.pickup.beforeImageUrl,
                        }}
                        style={{ height: 90, width: "100%" }}
                        contentFit="cover"
                      />
                      <View className="p-2">
                        <Text className="text-xs text-center text-gray-600">
                          Before Loading
                        </Text>
                      </View>
                    </Pressable>
                  )}

                  {data.bookingImages.pickup.afterImageUrl && (
                    <Pressable
                      onPress={() =>
                        openImageViewer(data.bookingImages.pickup.afterImageUrl)
                      }
                      className="flex-1"
                    >
                      <Image
                        source={{
                          uri: data.bookingImages.pickup.afterImageUrl,
                        }}
                        style={{ height: 90, width: "100%" }}
                        contentFit="cover"
                      />
                      <View className="p-2">
                        <Text className="text-xs text-center text-gray-600">
                          After Loading
                        </Text>
                      </View>
                    </Pressable>
                  )}
                </View>
              </View>

              {/* Dropoff Section */}
              <View className="gap-2">
                <Text className="text-xs font-bold text-gray-500">
                  Delivery Confirmation
                </Text>

                <View className="flex-row gap-2">
                  {data.bookingImages.dropoff.signatureImageUrl && (
                    <Pressable
                      onPress={() =>
                        openImageViewer(
                          data.bookingImages.dropoff.signatureImageUrl,
                        )
                      }
                      className="flex-1"
                    >
                      <Image
                        source={{
                          uri: data.bookingImages.dropoff.signatureImageUrl,
                        }}
                        style={{ height: 90, width: "100%" }}
                        contentFit="cover"
                      />
                      <View className="p-2">
                        <Text className="text-xs text-center text-gray-600">
                          Receipt/Signature
                        </Text>
                      </View>
                    </Pressable>
                  )}

                  {data.bookingImages.dropoff.packageImageUrl && (
                    <Pressable
                      onPress={() =>
                        openImageViewer(
                          data.bookingImages.dropoff.packageImageUrl,
                        )
                      }
                      className="flex-1"
                    >
                      <Image
                        source={{
                          uri: data.bookingImages.dropoff.packageImageUrl,
                        }}
                        style={{ height: 90, width: "100%" }}
                        contentFit="cover"
                      />
                      <View className="p-2">
                        <Text className="text-xs text-center text-gray-600">
                          Delivered Package
                        </Text>
                      </View>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          </View>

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

          {/* Images */}
          {data.photos && data.photos.length > 0 && (
            <AttachedImages
              photos={data.photos}
              setImageViewerVisible={setIsImageViewVisible}
              setSelectedImageUrl={setSelectedImage}
            />
          )}

          <BookingHelpButton
            bookingId={data._id}
            bookingRef={data.bookingRef}
            onBeforeOpen={onClose}
          />
        </ScrollView>
      </View>
      <ImageViewer
        images={[{ uri: selectedImage }]}
        imageIndex={0}
        visible={isImageViewVisible}
        onRequestClose={() => setIsImageViewVisible(false)}
      />
      {children}
    </Modal>
  );
}
