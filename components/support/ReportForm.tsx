import {reportAPI} from "@/api/reports";
import BookingHelpButton from "@/components/support/BookingHelpButton";
import ReportPhotoSlots, {
  MIN_REPORT_PHOTOS,
} from "@/components/support/ReportPhotoSlots";
import {useBookingSettings} from "@/hooks/useBookingSettings";
import {
  useReplyToReportMutation,
  useSubmitReportMutation,
} from "@/mutations/reportMutation";
import {ReportableBooking} from "@/types/report";
import {formatLocation} from "@/utils/helpers/location";
import {Ionicons} from "@expo/vector-icons";
import {useHeaderHeight} from "@react-navigation/elements";
import {useQuery} from "@tanstack/react-query";
import {router} from "expo-router";
import React, {useEffect, useMemo, useState} from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";

type IconName = keyof typeof Ionicons.glyphMap;

const CATEGORY_ICONS: Record<string, IconName> = {
  no_show_driver: "time-outline",
  late: "timer-outline",
  rude: "person-remove-outline",
  damaged: "warning-outline",
  wrong_dropoff: "location-outline",
  asked_to_cancel: "close-circle-outline",
  off_app_payment: "cash-outline",
  wrong_vehicle: "car-outline",
  off_route: "navigate-outline",
  unfair_cancel: "ban-outline",
  other: "ellipsis-horizontal-circle-outline",
};

/** How a booking's status reads on the form. */
function statusChip(status: string): {
  label: string;
  icon: IconName;
  listIcon: IconName;
  bg: string;
  text: string;
  color: string;
} {
  switch (status) {
    case "completed":
      return {label: "Completed", icon: "checkmark-circle", listIcon: "checkmark-circle-outline", bg: "bg-green-50", text: "text-green-600", color: "#22C55E"};
    case "cancelled":
      return {label: "Cancelled", icon: "close-circle", listIcon: "close-circle-outline", bg: "bg-red-50", text: "text-red-500", color: "#EF4444"};
    case "scheduled":
      return {label: "Scheduled", icon: "calendar", listIcon: "calendar-outline", bg: "bg-blue-50", text: "text-blue-600", color: "#3B82F6"};
    default:
      return {label: "In progress", icon: "car", listIcon: "car-outline", bg: "bg-orange-50", text: "text-orange-600", color: "#F7931E"};
  }
}

/**
 * File a report on a booking with a driver, during the trip or after it, or
 * reply when the driver reported first. Used by Support → File a Report and
 * by the live trip screen (`reportBooking`).
 */
export default function ReportForm({
  bookingId,
  onBack,
}: {
  /** Preselects this booking. */
  bookingId?: string;
  /** Shows a back arrow (screens without a header back button). */
  onBack?: () => void;
}) {
  const headerHeight = useHeaderHeight();
  const {reportWindowDays} = useBookingSettings();

  const [selectedBooking, setSelectedBooking] =
    useState<ReportableBooking | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  /** Chosen on a handed-over booking; null means the default driver. */
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [showBookingPicker, setShowBookingPicker] = useState(false);
  /** Last bookingId param we applied — must update when navigating to a different booking. */
  const [preselectedId, setPreselectedId] = useState<string | null>(null);

  // Fetch eligible bookings from backend (already filtered)
  const {
    data: eligibleBookingsData,
    isLoading: isLoadingBookings,
    error: bookingsError,
  } = useQuery({
    queryKey: ["eligibleBookings"],
    queryFn: reportAPI.getEligibleBookings,
  });

  const eligibleBookings = useMemo(
    () => eligibleBookingsData?.bookings ?? [],
    [eligibleBookingsData?.bookings],
  );

  // Pre-select booking when navigated with bookingId (e.g. from Completed/Cancelled)
  useEffect(() => {
    if (!bookingId || isLoadingBookings || !eligibleBookingsData) return;
    if (preselectedId === bookingId) return;

    const match = eligibleBookings.find(
      (b) => String(b._id) === String(bookingId),
    );
    setPreselectedId(bookingId);

    if (match) {
      setSelectedBooking(match);
      setSelectedDriverId(null);
      setSelectedCategory(null);
      setDescription("");
      setPhotos([]);
      setShowBookingPicker(false);
      return;
    }

    Alert.alert(
      "Unable to report",
      `This booking can't be reported right now. You can report a driver during the trip and up to ${reportWindowDays} days after it ends. If your report on this driver was already reviewed, or you already replied to theirs, contact support.`,
    );
  }, [
    bookingId,
    preselectedId,
    eligibleBookings,
    eligibleBookingsData,
    isLoadingBookings,
    reportWindowDays,
  ]);

  // Drop selection if that booking was reported / removed from eligible list
  useEffect(() => {
    if (!eligibleBookingsData || isLoadingBookings || !selectedBooking) return;

    const stillEligible = eligibleBookings.some(
      (b) => String(b._id) === String(selectedBooking._id),
    );
    if (stillEligible) return;

    setSelectedBooking(null);
    setSelectedDriverId(null);
    setSelectedCategory(null);
    setDescription("");
    setPhotos([]);
    setShowBookingPicker(false);
  }, [
    eligibleBookings,
    eligibleBookingsData,
    isLoadingBookings,
    selectedBooking,
  ]);

  // Read from the latest list: the driver may have reported the booking
  // since it was picked (then the form sends a reply).
  const liveBooking = selectedBooking
    ? eligibleBookings.find((b) => String(b._id) === String(selectedBooking._id))
    : undefined;
  // A handed-over booking: the client picks which driver; categories and
  // reply target follow that driver.
  const drivers = liveBooking?.drivers ?? null;
  const pair =
    drivers?.find((d) => d.driverId === (selectedDriverId ?? liveBooking?.driverId)) ??
    null;
  const availableCategories = pair?.categories ?? liveBooking?.categories ?? [];
  const replyTo = pair ? pair.replyTo : (liveBooking?.replyTo ?? null);
  const selectedChip = selectedBooking ? statusChip(selectedBooking.status) : null;

  const submitMutation = useSubmitReportMutation();
  const replyMutation = useReplyToReportMutation();
  const isSending = submitMutation.isPending || replyMutation.isPending;

  const handleSubmit = () => {
    if (!selectedBooking) {
      Alert.alert("Required", "Please select a booking");
      return;
    }
    if (!replyTo && !selectedCategory) {
      Alert.alert("Required", "Please select a category");
      return;
    }
    if (!description.trim()) {
      Alert.alert("Required", "Please provide a description");
      return;
    }
    if (photos.length < MIN_REPORT_PHOTOS) {
      Alert.alert("Required", "Please add at least one photo");
      return;
    }

    if (replyTo) {
      Alert.alert(
        "Send your reply?",
        "It's added to the driver's report. You can only send it once.",
        [
          {text: "Cancel", style: "cancel"},
          {
            text: "Send",
            onPress: () =>
              replyMutation.mutate(
                {
                  id: replyTo._id,
                  message: description.trim(),
                  photoUris: photos,
                },
                {onSuccess: () => router.back()},
              ),
          },
        ],
      );
      return;
    }

    submitMutation.mutate(
      {
        bookingId: selectedBooking._id,
        driverId: drivers ? pair?.driverId : undefined,
        category: selectedCategory!,
        description: description.trim(),
        images: photos.map((uri, i) => ({
          uri,
          type: "image/jpeg",
          fileName: `report-${i + 1}.jpg`,
        })),
      },
      {onSuccess: () => router.back()},
    );
  };

  const canSubmit =
    !!selectedBooking &&
    (!!replyTo || !!selectedCategory) &&
    description.trim().length > 0 &&
    photos.length >= MIN_REPORT_PHOTOS &&
    !isSending;

  return (
    <SafeAreaView className="flex-1 bg-gray-50" edges={["bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        // It measures from below the screen header, so add the header back.
        keyboardVerticalOffset={headerHeight}
        className="flex-1"
      >
        <ScrollView
          className="flex-1 px-5 py-4"
          contentContainerStyle={{paddingBottom: 40}}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View className="flex-row gap-2 items-start mb-5">
            {onBack && (
              <Pressable onPress={onBack} className="p-1 -ml-1" hitSlop={8}>
                <Ionicons name="arrow-back" size={24} color="#111827" />
              </Pressable>
            )}
            <View className="flex-1">
              <Text className="text-xl font-bold text-gray-900">
                File a Report
              </Text>
              <Text className="mt-1 text-sm text-gray-500">
                Report a problem with your driver, during the trip or up to{" "}
                {reportWindowDays} days after it ends
              </Text>
            </View>
          </View>

          {/* Booking Selector */}
          <View className="mb-5">
            <Text className="mb-2 text-sm font-semibold text-gray-800">
              Select Booking <Text className="text-red-500">*</Text>
            </Text>

            <Pressable
              onPress={() => setShowBookingPicker(!showBookingPicker)}
              className={`flex-row items-center p-4 bg-white rounded-xl border active:bg-gray-50 ${
                selectedBooking
                  ? "border-lightPrimary"
                  : "border-gray-200"
              }`}
            >
              {selectedBooking && selectedChip ? (
                <>
                  <View
                    className={`justify-center items-center mr-3 w-10 h-10 rounded-full ${selectedChip.bg}`}
                  >
                    <Ionicons
                      name={selectedChip.icon}
                      size={22}
                      color={selectedChip.color}
                    />
                  </View>
                  <View className="flex-1 mr-2">
                    <Text className="font-semibold text-gray-900">
                      {selectedBooking.bookingRef}
                    </Text>
                    <View className="flex-row items-center mt-0.5">
                      <Text
                        className="flex-1 text-xs text-gray-500"
                        numberOfLines={1}
                      >
                        {formatLocation(selectedBooking.pickUp) ?? "Unknown"}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={11}
                        color="#9CA3AF"
                        style={{marginHorizontal: 4}}
                      />
                      <Text
                        className="flex-1 text-xs text-gray-500"
                        numberOfLines={1}
                      >
                        {formatLocation(selectedBooking.dropOff) ?? "Unknown"}
                      </Text>
                    </View>
                  </View>
                </>
              ) : (
                <Text className="flex-1 text-gray-400">Choose a booking</Text>
              )}
              <Ionicons
                name={showBookingPicker ? "chevron-up" : "chevron-down"}
                size={20}
                color="#9CA3AF"
              />
            </Pressable>

          {showBookingPicker && (
            <View className="overflow-hidden mt-2 max-h-60 bg-white rounded-xl border border-gray-200">
              {isLoadingBookings ? (
                <View className="justify-center items-center p-6">
                  <ActivityIndicator size="small" color="#FFA840" />
                  <Text className="mt-2 text-sm text-center text-gray-500">
                    Loading bookings...
                  </Text>
                </View>
              ) : bookingsError ? (
                <View className="justify-center items-center p-6">
                  <Ionicons name="alert-circle" size={28} color="#EF4444" />
                  <Text className="mt-2 text-sm text-center text-red-600">
                    Failed to load bookings
                  </Text>
                </View>
              ) : eligibleBookings.length === 0 ? (
                <View className="justify-center items-center p-6">
                  <Ionicons
                    name="calendar-outline"
                    size={28}
                    color="#D1D5DB"
                  />
                  <Text className="mt-2 text-sm text-center text-gray-500">
                    No bookings to report
                  </Text>
                  <Text className="mt-1 text-xs text-center text-gray-400">
                    Bookings with a driver, during the trip or up to{" "}
                    {reportWindowDays} days after it ends
                  </Text>
                </View>
              ) : (
                <ScrollView nestedScrollEnabled>
                  {eligibleBookings.map((booking) => {
                      const isSelected = selectedBooking?._id === booking._id;
                      const chip = statusChip(booking.status);
                      return (
                        <Pressable
                          key={booking._id}
                          onPress={() => {
                            setSelectedBooking(booking);
                            setShowBookingPicker(false);
                            setSelectedDriverId(null);
                            setSelectedCategory(null);
                          }}
                          className={`flex-row items-center px-4 py-3.5 border-b border-gray-100 active:bg-gray-50 ${
                            isSelected ? "bg-orange-50" : ""
                          }`}
                        >
                          <View
                            className={`justify-center items-center mr-3 w-9 h-9 rounded-full ${chip.bg}`}
                          >
                            <Ionicons
                              name={chip.listIcon}
                              size={19}
                              color={chip.color}
                            />
                          </View>

                          <View className="flex-1 mr-2">
                            <View className="flex-row items-center">
                              <Text
                                className="flex-1 font-semibold text-gray-900"
                                numberOfLines={1}
                              >
                                {booking.bookingRef}
                              </Text>
                              <Text
                                className={`ml-2 text-xs font-medium ${chip.text}`}
                              >
                                {chip.label}
                              </Text>
                            </View>

                            <View className="flex-row items-center mt-1">
                              <Text
                                className="flex-1 text-xs text-gray-500"
                                numberOfLines={1}
                              >
                                {formatLocation(booking.pickUp) ?? "Unknown"}
                              </Text>
                              <Ionicons
                                name="arrow-forward"
                                size={12}
                                color="#9CA3AF"
                                style={{marginHorizontal: 5}}
                              />
                              <Text
                                className="flex-1 text-xs text-gray-500"
                                numberOfLines={1}
                              >
                                {formatLocation(booking.dropOff) ?? "Unknown"}
                              </Text>
                            </View>
                            {booking.drivers ? (
                              <Text className="mt-1 text-xs font-medium text-amber-700">
                                More than one driver had this booking
                              </Text>
                            ) : booking.replyTo ? (
                              <Text className="mt-1 text-xs font-medium text-amber-700">
                                The driver reported this booking. You can reply.
                              </Text>
                            ) : null}
                          </View>

                          {isSelected ? (
                            <Ionicons
                              name="checkmark-circle"
                              size={20}
                              color="#FFA840"
                            />
                          ) : (
                            <Ionicons
                              name="chevron-forward"
                              size={18}
                              color="#9CA3AF"
                            />
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            )}
          </View>

          {/* Handed-over booking: which driver */}
          {selectedBooking && drivers && (
            <View className="mb-5">
              <Text className="mb-2 text-sm font-semibold text-gray-800">
                Which driver? <Text className="text-red-500">*</Text>
              </Text>
              <View className="gap-2">
                {drivers.map((d) => {
                  const isSelected = pair?.driverId === d.driverId;
                  return (
                    <Pressable
                      key={d.driverId}
                      onPress={() => {
                        setSelectedDriverId(d.driverId);
                        setSelectedCategory(null);
                      }}
                      className={`flex-row items-center p-3.5 rounded-xl border active:opacity-80 ${
                        isSelected
                          ? "border-lightPrimary bg-[#FFF6EB]"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <Ionicons
                        name="person-circle-outline"
                        size={22}
                        color={isSelected ? "#FFA840" : "#6B7280"}
                      />
                      <View className="flex-1 ml-3">
                        <Text className="font-medium text-gray-900 capitalize">
                          {d.driverName ?? "Driver"}
                        </Text>
                        <Text className="text-xs text-gray-500">
                          {d.current ? "Your driver now" : "Handed the booking over"}
                          {d.state === "reply" ? " · reported you, you can reply" : ""}
                        </Text>
                      </View>
                      {isSelected && (
                        <Ionicons name="checkmark-circle" size={20} color="#FFA840" />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* During the trip: the driver isn't told until it ends */}
          {selectedBooking && liveBooking?.live && !replyTo && (
            <View className="p-4 mb-5 bg-blue-50 rounded-xl border border-blue-200">
              <View className="flex-row gap-3">
                <Ionicons name="eye-off-outline" size={20} color="#1D4ED8" />
                <View className="flex-1">
                  <Text className="mb-1 text-sm font-semibold text-blue-900">
                    Your trip isn&apos;t over yet
                  </Text>
                  <Text className="text-xs leading-5 text-blue-800">
                    The driver won&apos;t be told about your report until the
                    trip ends. Support reviews it after that. Reporting
                    doesn&apos;t cancel your booking. If you need help now,
                    message support.
                  </Text>
                </View>
              </View>
              <BookingHelpButton
                bookingId={selectedBooking._id}
                bookingRef={selectedBooking.bookingRef}
                className="mt-3 bg-white"
              />
            </View>
          )}

          {/* Already reported by the driver: this form sends a reply */}
          {selectedBooking && replyTo && (
            <View className="flex-row gap-3 p-4 mb-5 bg-amber-50 rounded-xl border border-amber-200">
              <Ionicons name="information-circle" size={20} color="#B45309" />
              <View className="flex-1">
                <Text className="mb-1 text-sm font-semibold text-amber-900">
                  The driver already reported this booking
                </Text>
                <Text className="text-xs leading-5 text-amber-800">
                  Their report: {replyTo.reportId} · {replyTo.categoryLabel}.
                  What you send here is added as your reply to their report. An
                  admin reviews both sides together. You can only send it once.
                </Text>
              </View>
            </View>
          )}

          {/* Category Selector */}
          {selectedBooking && !replyTo && (
            <View className="mb-5">
              <Text className="mb-2 text-sm font-semibold text-gray-800">
                Category <Text className="text-red-500">*</Text>
              </Text>

              <View className="gap-2">
                {availableCategories.map((cat) => {
                  const isSelected = selectedCategory === cat.category;
                  const iconName =
                    CATEGORY_ICONS[cat.category] ?? "help-circle-outline";

                  return (
                    <Pressable
                      key={cat.category}
                      onPress={() => setSelectedCategory(cat.category)}
                      className={`flex-row items-center p-3.5 rounded-xl border active:opacity-80 ${
                        isSelected
                          ? "border-lightPrimary bg-[#FFF6EB]"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <View
                        className={`justify-center items-center mr-3 w-9 h-9 rounded-full ${
                          isSelected ? "bg-orange-100" : "bg-gray-100"
                        }`}
                      >
                        <Ionicons
                          name={iconName}
                          size={18}
                          color={isSelected ? "#FFA840" : "#6B7280"}
                        />
                      </View>
                      <Text
                        className={`flex-1 font-medium ${
                          isSelected ? "text-[#0F2535]" : "text-gray-800"
                        }`}
                      >
                        {cat.label}
                      </Text>
                      {isSelected && (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color="#FFA840"
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Description + Photos */}
          {selectedBooking && (replyTo || selectedCategory) && (
            <>
              <View className="mb-5">
                <Text className="mb-2 text-sm font-semibold text-gray-800">
                  {replyTo ? "Your side" : "Description"}{" "}
                  <Text className="text-red-500">*</Text>
                </Text>
                <View className="overflow-hidden bg-white rounded-xl border border-gray-200">
                  <TextInput
                    value={description}
                    onChangeText={setDescription}
                    placeholder={
                      replyTo
                        ? "Explain what happened, including any problem you had with the driver..."
                        : "Describe what happened in detail..."
                    }
                    placeholderTextColor="#9CA3AF"
                    multiline
                    numberOfLines={6}
                    textAlignVertical="top"
                    maxLength={2000}
                    className="p-4 text-gray-900 min-h-[140px]"
                  />
                  <View className="flex-row justify-end items-center px-4 py-2 bg-gray-50 border-t border-gray-100">
                    <Text
                      className={`text-xs ${
                        description.length >= 1900
                          ? "text-orange-500"
                          : "text-gray-400"
                      }`}
                    >
                      {description.length}/2000
                    </Text>
                  </View>
                </View>
              </View>

              <View className="mb-6">
                <ReportPhotoSlots
                  photos={photos}
                  onChange={setPhotos}
                  inset={40}
                />
              </View>

              {/* Submit */}
              <Pressable
                onPress={handleSubmit}
                disabled={!canSubmit}
                className={`justify-center items-center p-4 rounded-xl ${
                  canSubmit ? "bg-lightPrimary active:opacity-90" : "bg-gray-300"
                }`}
              >
                {isSending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="text-base font-bold text-white">
                    {replyTo ? "Send Reply" : "Submit Report"}
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
