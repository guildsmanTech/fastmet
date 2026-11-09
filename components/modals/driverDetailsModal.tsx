import {RequestedDriver} from "@/types/book";
import {describeOfferWorkload} from "@/utils/helpers/driverWorkload";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import React, {memo, useState} from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import DriverPhotoPair from "../DriverPhotoPair";
import DriverWorkloadNotice from "../DriverWorkloadNotice";
import ImageViewer from "../ImageViewer";
import PlateNumberText from "../PlateNumberText";
import StarDisplay from "../StarDisplay";

function DriverDetailsModal({
  isModalOpen,
  driver,
  handleCloseModal,
  acceptDriver,
  rejectDriver,
  showAvailability = false,
  onDismiss,
  pending = false,
}: {
  isModalOpen: boolean;
  driver: RequestedDriver;
  handleCloseModal: () => void;
  acceptDriver: () => void;
  rejectDriver?: () => void;
  /** ASAP offers only: show what else the driver is handling. */
  showAvailability?: boolean;
  /** iOS only: called once the modal has fully closed. */
  onDismiss?: () => void;
  /**
   * The server is answering an accept: lock the buttons and spin. For iOS,
   * where the app's loading view can't show over this Modal.
   */
  pending?: boolean;
}) {
  const inset = useSafeAreaInsets();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  /** Profile, plate, then vehicle — one swipeable gallery. */
  const gallery = [
    driver.profilePicture,
    driver.plateImage,
    driver.vehicleImage,
  ].filter((uri): uri is string => !!uri);

  const openViewer = (uri?: string) => {
    const index = uri ? gallery.indexOf(uri) : -1;
    if (index >= 0) setViewerIndex(index);
  };

  // Mount only while open so imageIndex is initial-only (no swipe flicker).
  const viewer =
    viewerIndex !== null && gallery.length > 0 ? (
      <ImageViewer
        images={gallery.map((uri) => ({uri}))}
        imageIndex={viewerIndex}
        visible
        onRequestClose={() => setViewerIndex(null)}
        showCounter={gallery.length > 1}
      />
    ) : null;

  return (
    <>
      <Modal
        visible={isModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCloseModal}
        onDismiss={onDismiss}
      >
        <View className="justify-end flex-1 bg-black/50">
          <View className="max-h-[85%] rounded-t-3xl bg-white">
            {/* Header */}
            <View className="items-center justify-center py-4 border-b border-gray-200">
              <Pressable
                onPress={handleCloseModal}
                disabled={pending}
                className="absolute left-5"
                hitSlop={20}
              >
                <Ionicons
                  name="chevron-back"
                  size={Platform.OS === "ios" ? 32 : 28}
                  color="#6B7280"
                />
              </Pressable>
              <Text className="text-xl font-bold text-gray-900">
                Driver Details
              </Text>
            </View>

            <ScrollView
              className="px-6 py-6"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{paddingBottom: inset.bottom + 30}}
            >
              {/* Profile Section */}
              <View className="items-center pb-6">
                <DriverPhotoPair
                  profilePictureUrl={driver.profilePicture}
                  plateImage={driver.plateImage}
                  size={driver.plateImage ? 104 : 120}
                  onPressPhoto={(photo) =>
                    openViewer(
                      photo === "plate"
                        ? driver.plateImage
                        : driver.profilePicture,
                    )
                  }
                />
                <Text className="mt-4 text-2xl font-bold text-gray-900 capitalize">
                  {driver.name}
                </Text>
                {driver.plateNumber ? (
                  <View className="mt-1">
                    <PlateNumberText plateNumber={driver.plateNumber} size="md" />
                  </View>
                ) : null}
                <View className="flex-row items-center gap-2 mt-2">
                  <StarDisplay rating={driver.rating} />
                </View>
                <Text className="text-sm font-semibold text-gray-500">
                  {driver.rating} stars
                </Text>
                <Text className="mt-2 text-lg font-semibold text-gray-700">
                  Total Completed Bookings: {driver.totalBookings}
                </Text>
              </View>

              {/* Info Cards */}
              <View className="gap-4">
                {/* Availability: other deliveries the driver is handling */}
                {showAvailability && (
                  <DriverWorkloadNotice label={describeOfferWorkload(driver)} />
                )}

                {/* Distance */}
                {driver.distance && (
                  <View className="p-4 rounded-xl bg-orange-50">
                    <Text className="mb-1 text-xs font-semibold tracking-wide text-orange-600 uppercase">
                      Approx. distance from pickup
                    </Text>
                    <Text className="text-2xl font-bold text-orange-600">
                      {driver.distance < 1
                        ? `${(driver.distance * 1000).toFixed(0)}m`
                        : `${driver.distance.toFixed(2)}km`}{" "}
                      away
                    </Text>
                  </View>
                )}

                {/* Vehicle Image */}
                <View className="p-4 rounded-xl bg-gray-50">
                  <Text className="mb-3 text-sm font-semibold tracking-wide text-gray-700 uppercase">
                    Vehicle Image
                  </Text>
                  <Pressable
                    className="overflow-hidden w-full bg-white rounded-lg active:opacity-90"
                    style={{aspectRatio: 4 / 3}}
                    disabled={!driver.vehicleImage}
                    onPress={() => openViewer(driver.vehicleImage)}
                  >
                    {driver.vehicleImage ? (
                      <Image
                        source={{uri: driver.vehicleImage}}
                        style={{width: "100%", height: "100%"}}
                        contentFit="cover"
                      />
                    ) : (
                      <View className="items-center justify-center w-full h-full bg-gray-200">
                        <Ionicons
                          name="image-outline"
                          size={40}
                          color="#9CA3AF"
                        />
                        <Text className="mt-1 text-gray-400">Not available</Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              </View>

              {/* Action Buttons */}
              <View className="gap-3 mt-6">
                <Pressable
                  className="items-center py-4 rounded-xl bg-lightPrimary active:bg-darkPrimary"
                  onPress={acceptDriver}
                  disabled={pending}
                >
                  {pending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text className="text-base font-bold text-white">
                      Accept Driver
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={rejectDriver}
                  disabled={pending}
                  className={`items-center py-4 border border-red-300 rounded-xl bg-red-50 active:bg-red-100${
                    pending ? " opacity-50" : ""
                  }`}
                >
                  <Text className="text-base font-bold text-red-600">
                    Decline Offer
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
        {/* The viewer is a Modal too; iOS can only show it from inside this one. */}
        {Platform.OS === "ios" && viewer}
      </Modal>

      {Platform.OS !== "ios" && viewer}
    </>
  );
}

export default memo(DriverDetailsModal);
