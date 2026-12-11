import {getUpgradeOffer} from "@/api/cargoUpgrade";
import {reportAPI} from "@/api/reports";
import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import FeeLinkCard from "@/components/fees/FeeLinkCard";
import UpgradeCard from "@/components/upgrade/UpgradeCard";
import ImageViewer from "@/components/ImageViewer";
import ReportPhotoSlots, {
  MIN_REPORT_PHOTOS,
} from "@/components/support/ReportPhotoSlots";
import ReportResolutionCard from "@/components/support/ReportResolutionCard";
import {
  useAddReportUpdateMutation,
  useReplyToReportMutation,
  useRespondToUpdateMutation,
} from "@/mutations/reportMutation";
import {MAX_REPORT_UPDATES, type CategoryOption} from "@/types/report";
import {upgradeOfferKey} from "@/utils/helpers/upgradeFlow";
import {Ionicons} from "@expo/vector-icons";
import {useHeaderHeight} from "@react-navigation/elements";
import {useQuery} from "@tanstack/react-query";
import {Image} from "expo-image";
import {router, useLocalSearchParams} from "expo-router";
import React, {useState} from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

const STATUS_CONFIG = {
  pending: {color: "#B45309", bg: "#FEF3C7", icon: "time-outline" as const},
  resolved: {
    color: "#15803D",
    bg: "#DCFCE7",
    icon: "checkmark-circle" as const,
  },
  dismissed: {color: "#4B5563", bg: "#F3F4F6", icon: "close-circle" as const},
};

const BOOKING_STATUS_LABELS: Record<string, string> = {
  scheduled: "Scheduled",
  active: "In progress",
  picked_up: "Picked up",
  need_continuance: "Changing driver",
  completed: "Completed",
  cancelled: "Cancelled",
};

const formatDateTime = (value: string) =>
  new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function PhotoRow({
  images,
  onOpen,
}: {
  images: string[];
  onOpen: (images: string[], index: number) => void;
}) {
  if (images.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{gap: 8}}
      className="mt-3"
    >
      {images.map((img, index) => (
        <Pressable key={index} onPress={() => onOpen(images, index)}>
          <Image
            source={{uri: img}}
            style={{width: 96, height: 96}}
            contentFit="cover"
            className="rounded-lg"
          />
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Message box, photos and send button for an update or an answer. */
function MessageForm({
  message,
  onChangeMessage,
  photos,
  onChangePhotos,
  placeholder,
  sendLabel,
  sending,
  onSend,
  onCancel,
  categories = [],
  category = null,
  onChangeCategory,
}: {
  message: string;
  onChangeMessage: (text: string) => void;
  photos: string[];
  onChangePhotos: (photos: string[]) => void;
  placeholder: string;
  sendLabel: string;
  sending: boolean;
  onSend: () => void;
  onCancel: () => void;
  /** Optional category chips (added details only); tap again to clear. */
  categories?: CategoryOption[];
  category?: string | null;
  onChangeCategory?: (category: string | null) => void;
}) {
  const ready = !!message.trim() && photos.length >= MIN_REPORT_PHOTOS && !sending;
  return (
    <View className="gap-3 mt-3">
      {categories.length > 0 && onChangeCategory && (
        <View>
          <Text className="mb-2 text-xs text-gray-500">Another problem? (optional)</Text>
          <View className="flex-row flex-wrap gap-2">
            {categories.map((c) => {
              const selected = c.category === category;
              return (
                <Pressable
                  key={c.category}
                  onPress={() => onChangeCategory(selected ? null : c.category)}
                  disabled={sending}
                  className={`px-3 py-2 rounded-full border ${
                    selected ? "bg-orange-50 border-lightPrimary" : "bg-white border-gray-200"
                  }`}
                >
                  <Text
                    className={`text-xs ${selected ? "font-semibold text-darkPrimary" : "text-gray-700"}`}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View className="overflow-hidden bg-white rounded-xl border border-gray-200">
        <TextInput
          value={message}
          onChangeText={onChangeMessage}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          multiline
          numberOfLines={5}
          textAlignVertical="top"
          maxLength={2000}
          className="p-4 text-gray-900 min-h-[120px]"
        />
        <View className="flex-row justify-end items-center px-4 py-2 bg-gray-50 border-t border-gray-100">
          <Text className={`text-xs ${message.length >= 1900 ? "text-orange-500" : "text-gray-400"}`}>
            {message.length}/2000
          </Text>
        </View>
      </View>
      {/* Screen px-5 and card p-4 on both sides. */}
      <ReportPhotoSlots photos={photos} onChange={onChangePhotos} inset={72} />
      <View className="flex-row gap-2">
        <Pressable
          onPress={onCancel}
          disabled={sending}
          className="flex-1 items-center p-3 rounded-xl border border-gray-300 active:bg-gray-50"
        >
          <Text className="py-1 font-semibold text-gray-700">Cancel</Text>
        </Pressable>
        <Pressable
          onPress={onSend}
          disabled={!ready}
          className={`flex-1 p-3 rounded-xl items-center ${
            ready ? "bg-lightPrimary active:bg-darkPrimary" : "bg-gray-300"
          }`}
        >
          {sending ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className="py-1 font-bold text-white">{sendLabel}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

export default function ReportDetailScreen() {
  const {reportId} = useLocalSearchParams<{reportId: string}>();
  const [replyMessage, setReplyMessage] = useState("");
  const [replyPhotos, setReplyPhotos] = useState<string[]>([]);
  // The report's photos or the reply's, whichever was tapped.
  const [viewer, setViewer] = useState<{images: string[]; index: number} | null>(
    null,
  );
  const headerHeight = useHeaderHeight();

  const {data, isLoading, error, refetch} = useQuery({
    queryKey: ["report", reportId],
    queryFn: () => reportAPI.getReportById(reportId!),
    enabled: !!reportId,
  });

  const report = data?.report;
  const replyMutation = useReplyToReportMutation();
  const addUpdateMutation = useAddReportUpdateMutation();
  const respondMutation = useRespondToUpdateMutation();
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("");
  const [updatePhotos, setUpdatePhotos] = useState<string[]>([]);
  const [updateCategory, setUpdateCategory] = useState<string | null>(null);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerMessage, setAnswerMessage] = useState("");
  const [answerPhotos, setAnswerPhotos] = useState<string[]>([]);
  const openViewer = (images: string[], index: number) => setViewer({images, index});

  const handleAddUpdate = () => {
    Alert.alert(
      "Add these details?",
      "They're added to your report. You can't edit them after sending.",
      [
        {text: "Cancel", style: "cancel"},
        {
          text: "Send",
          onPress: () =>
            addUpdateMutation.mutate(
              {
                id: reportId!,
                message: updateMessage.trim(),
                category: updateCategory ?? undefined,
                photoUris: updatePhotos,
              },
              {
                onSuccess: () => {
                  setUpdateOpen(false);
                  setUpdateMessage("");
                  setUpdatePhotos([]);
                  setUpdateCategory(null);
                },
              },
            ),
        },
      ],
    );
  };

  const handleAnswer = (updateId: string) => {
    Alert.alert("Send your answer?", "You can answer each update once.", [
      {text: "Cancel", style: "cancel"},
      {
        text: "Send",
        onPress: () =>
          respondMutation.mutate(
            {id: reportId!, updateId, message: answerMessage.trim(), photoUris: answerPhotos},
            {
              onSuccess: () => {
                setAnsweringId(null);
                setAnswerMessage("");
                setAnswerPhotos([]);
              },
            },
          ),
      },
    ]);
  };

  // Cargo misdeclaration against this client: still time to book bigger?
  // The server answers 409 once it isn't, and the card stays hidden.
  const upgradeBookingId =
    report &&
    report.category === "cargo_misdeclaration" &&
    report.status === "pending" &&
    report.reportedAgainst === "client"
      ? (report.bookingId?._id ?? null)
      : null;
  const {data: upgradeOffer, refetch: refetchUpgradeOffer} = useQuery({
    queryKey: upgradeOfferKey(upgradeBookingId ?? ""),
    queryFn: () => getUpgradeOffer(upgradeBookingId!),
    enabled: !!upgradeBookingId,
    retry: false,
    staleTime: 0,
  });

  const handleSubmitReply = () => {
    if (!replyMessage.trim()) {
      Toast.show({
        type: "error",
        text1: "Required",
        text2: "Please enter a reply message",
      });
      return;
    }
    if (replyMessage.length > 2000) {
      Toast.show({
        type: "error",
        text1: "Too Long",
        text2: "Reply must be 2000 characters or less",
      });
      return;
    }
    if (replyPhotos.length < MIN_REPORT_PHOTOS) {
      Toast.show({
        type: "error",
        text1: "Required",
        text2: "Please add at least one photo",
      });
      return;
    }

    Alert.alert(
      "Submit Reply?",
      "You can only reply once. Make sure your message is complete.",
      [
        {text: "Cancel", style: "cancel"},
        {
          text: "Submit",
          onPress: () => {
            replyMutation.mutate(
              {id: reportId!, message: replyMessage.trim(), photoUris: replyPhotos},
              {
                onSuccess: () => {
                  setReplyMessage("");
                  setReplyPhotos([]);
                  refetch();
                },
              },
            );
          },
        },
      ],
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["bottom"]}>
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#FFA840" />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !report) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["bottom"]}>
        <View className="flex-1 justify-center items-center px-5">
          <Ionicons name="alert-circle-outline" size={64} color="#EF4444" />
          <Text className="mt-4 text-lg font-semibold text-gray-900">
            Failed to load report
          </Text>
          <Pressable
            onPress={() => refetch()}
            className="px-6 py-3 mt-4 bg-orange-500 rounded-xl"
          >
            <Text className="font-semibold text-white">Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const status = STATUS_CONFIG[report.status];
  // The reported person replies once, and only before the decision.
  const canReply =
    report.reportedAgainst === "client" &&
    report.reply === null &&
    report.status === "pending";
  const reportImages = report.images ?? [];
  const replyImages = report.reply?.images ?? [];
  const replyReady =
    !!replyMessage.trim() && replyPhotos.length >= MIN_REPORT_PHOTOS;
  const rawBookingStatus =
    typeof report.bookingId === "object" ? report.bookingId?.status : null;
  const bookingStatus = rawBookingStatus
    ? (BOOKING_STATUS_LABELS[rawBookingStatus] ?? rawBookingStatus)
    : "N/A";
  const isReporter = report.reportedBy === "client";
  const updates = report.updates ?? [];
  const canAddUpdate =
    isReporter && report.status === "pending" && updates.length < MAX_REPORT_UPDATES;
  const updatesLeft = MAX_REPORT_UPDATES - updates.length;

  return (
    <SafeAreaView className="flex-1 bg-gray-50" edges={["bottom"]}>
      <CustomKeyAvoidingView keyboardVerticalOffset={headerHeight}>
        <View className="flex-1 px-5 py-3">
          {/* Header */}
          <View className="flex-row justify-between items-center mb-4">
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.dismissTo("/(drawer)/support");
                }
              }}
              className="p-2 -ml-2"
            >
              <Ionicons name="arrow-back" size={24} color="#111827" />
            </Pressable>
            <View
              className="flex-row items-center gap-1 px-3 py-1 rounded-full"
              style={{backgroundColor: status.bg}}
            >
              <Ionicons name={status.icon} size={12} color={status.color} />
              <Text
                className="text-xs font-semibold capitalize"
                style={{color: status.color}}
              >
                {report.status}
              </Text>
            </View>
          </View>

          <Text className="mb-1 text-2xl font-bold text-gray-900">
            {report.categoryLabel}
          </Text>
          <View className="flex-row items-center mb-6">
            <Text className="text-sm text-gray-500">
              Report ID: {report.reportId}
            </Text>
          </View>

          {upgradeBookingId && upgradeOffer && (
            <View className="mb-4">
              <UpgradeCard
                bookingId={upgradeBookingId}
                until={upgradeOffer.until}
                onDone={() => void refetchUpgradeOffer()}
              />
            </View>
          )}

          {report.resolution?.fee && (
            <FeeLinkCard
              feeId={report.resolution.fee.id}
              amount={report.resolution.fee.amount}
            />
          )}

          {/* Booking Info */}
          <View className="p-4 mb-4 bg-white rounded-xl">
            <Text className="mb-1 text-xs font-semibold text-gray-500">
              BOOKING
            </Text>
            <View className="flex-row justify-between items-center">
              <Text className="text-base font-semibold text-gray-900">
                {typeof report.bookingId === "object"
                  ? report.bookingId.bookingRef
                  : "N/A"}
              </Text>
              <Text className="text-xs font-medium text-gray-600">
                {bookingStatus}
              </Text>
            </View>
          </View>

          {/* Report Details */}
          <View className="p-4 mb-4 bg-white rounded-xl">
            <Text className="mb-2 text-xs font-semibold text-gray-500">
              DESCRIPTION
            </Text>
            <Text className="leading-6 text-gray-900">
              {report.description}
            </Text>

            {reportImages.length > 0 && (
              <View className="mt-4">
                <Text className="mb-2 text-xs font-semibold text-gray-500">
                  ATTACHED PHOTOS ({reportImages.length})
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{gap: 8}}
                >
                  {reportImages.map((img, index) => (
                    <Pressable
                      key={index}
                      onPress={() => setViewer({images: reportImages, index})}
                    >
                      <Image
                        source={{uri: img}}
                        style={{width: 128, height: 128}}
                        contentFit="cover"
                        className="rounded-lg"
                      />
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            <Text className="mt-4 text-xs text-gray-400">
              Filed on{" "}
              {new Date(report.createdAt).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </Text>
          </View>

          {/* Filed during the trip: the driver hasn't been told yet */}
          {isReporter && report.revealedAt === null && (
            <View className="flex-row gap-2 items-start p-4 mb-4 bg-blue-50 rounded-xl border border-blue-200">
              <Ionicons name="eye-off-outline" size={18} color="#1D4ED8" />
              <Text className="flex-1 text-xs leading-5 text-blue-800">
                The driver hasn&apos;t been told about your report yet. They
                will be once the trip ends, and can reply then. Support reviews
                your report after that.
              </Text>
            </View>
          )}

          {/* Details added later, each with the other person's answer */}
          {updates.length > 0 && (
            <View className="p-4 mb-4 bg-white rounded-xl">
              <Text className="text-xs font-semibold text-gray-500">
                ADDED LATER
              </Text>
              {updates.map((u, i) => (
                <View
                  key={u._id}
                  className={i > 0 ? "pt-4 mt-4 border-t border-gray-100" : "mt-2"}
                >
                  <Text className="text-xs text-gray-400">
                    Update {i + 1} · {formatDateTime(u.addedAt)}
                  </Text>
                  {u.categoryLabel && (
                    <Text className="mt-1 text-sm font-semibold text-gray-900">
                      Also reported: {u.categoryLabel}
                    </Text>
                  )}
                  <Text className="mt-1 leading-6 text-gray-900">{u.message}</Text>
                  <PhotoRow images={u.images} onOpen={openViewer} />

                  {u.response ? (
                    <View className="p-3 mt-3 bg-blue-50 rounded-lg border border-blue-200">
                      <Text className="mb-1 text-xs font-semibold text-blue-700">
                        {isReporter ? "ANSWER FROM THE DRIVER" : "YOUR ANSWER"}
                      </Text>
                      <Text className="leading-6 text-gray-900">{u.response.message}</Text>
                      <PhotoRow images={u.response.images} onOpen={openViewer} />
                      <Text className="mt-2 text-xs text-blue-600">
                        Answered {formatDateTime(u.response.respondedAt)}
                      </Text>
                    </View>
                  ) : !isReporter && report.status === "pending" ? (
                    answeringId === u._id ? (
                      <MessageForm
                        message={answerMessage}
                        onChangeMessage={setAnswerMessage}
                        photos={answerPhotos}
                        onChangePhotos={setAnswerPhotos}
                        placeholder="Your answer to this update..."
                        sendLabel="Send Answer"
                        sending={respondMutation.isPending}
                        onSend={() => handleAnswer(u._id)}
                        onCancel={() => setAnsweringId(null)}
                      />
                    ) : (
                      <Pressable
                        onPress={() => {
                          setAnsweringId(u._id);
                          setAnswerMessage("");
                          setAnswerPhotos([]);
                        }}
                        className="flex-row gap-1.5 justify-center items-center p-3 mt-3 rounded-xl border border-lightPrimary active:bg-orange-50"
                      >
                        <Ionicons name="chatbox-outline" size={16} color="#ED8718" />
                        <Text className="font-semibold text-darkPrimary">
                          Answer this update (once)
                        </Text>
                      </Pressable>
                    )
                  ) : report.status === "pending" ? (
                    <Text className="mt-2 text-xs text-gray-500">No answer yet</Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}

          {/* Reply Section */}
          {report.reply ? (
            <View className="p-4 mb-4 bg-blue-50 rounded-xl border border-blue-200">
              <View className="flex-row items-center mb-2">
                <Ionicons name="chatbox" size={16} color="#3B82F6" />
                <Text className="ml-1 text-xs font-semibold text-blue-700">
                  REPLY FROM {report.reply.repliedBy.toUpperCase()}
                </Text>
              </View>
              <Text className="leading-6 text-gray-900">
                {report.reply.message}
              </Text>
              {replyImages.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{gap: 8}}
                  className="mt-3"
                >
                  {replyImages.map((img, index) => (
                    <Pressable
                      key={index}
                      onPress={() => setViewer({images: replyImages, index})}
                    >
                      <Image
                        source={{uri: img}}
                        style={{width: 96, height: 96}}
                        contentFit="cover"
                        className="rounded-lg"
                      />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <Text className="mt-2 text-xs text-blue-600">
                Replied on{" "}
                {new Date(report.reply.repliedAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </Text>
            </View>
          ) : canReply ? (
            <View className="flex-col gap-3 p-4 mb-4 bg-white rounded-xl">
              <Text className="text-sm font-semibold text-gray-700">
                Submit Your Reply (One-Time Only)
              </Text>
              <View className="overflow-hidden bg-white rounded-xl border border-gray-200">
                <TextInput
                  value={replyMessage}
                  onChangeText={setReplyMessage}
                  placeholder="Explain your side, including any problem you had with the driver..."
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
                      replyMessage.length >= 1900
                        ? "text-orange-500"
                        : "text-gray-400"
                    }`}
                  >
                    {replyMessage.length}/2000
                  </Text>
                </View>
              </View>

              {/* Screen px-5 and card p-4 on both sides. */}
              <ReportPhotoSlots
                photos={replyPhotos}
                onChange={setReplyPhotos}
                inset={72}
              />

              <Pressable
                onPress={handleSubmitReply}
                disabled={replyMutation.isPending || !replyReady}
                className={`p-3 rounded-xl items-center ${
                  replyMutation.isPending || !replyReady
                    ? "bg-gray-300"
                    : "bg-lightPrimary active:bg-darkPrimary"
                }`}
              >
                {replyMutation.isPending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="py-1 font-bold text-white">
                    Submit Reply
                  </Text>
                )}
              </Pressable>

              <View className="flex-row gap-2 items-start p-3 bg-amber-50 rounded-lg">
                <Ionicons name="warning-outline" size={14} color="#B45309" />
                <Text className="flex-1 text-xs text-amber-700">
                  You can only reply once, with at least one photo. If you also
                  have a problem to report about this driver, write it here: you
                  and the driver share one report, and support reviews both
                  sides together.
                </Text>
              </View>
            </View>
          ) : report.status === "pending" && !(isReporter && report.revealedAt === null) ? (
            <View className="flex-row gap-2 justify-center items-center p-4 mb-4 bg-gray-100 rounded-xl">
              <Ionicons name="hourglass-outline" size={16} color="#6B7280" />
              <Text className="text-sm text-center text-gray-600">
                {report.reportedAgainst === "client"
                  ? "Waiting for reply or admin review"
                  : "Reported party has not replied yet"}
              </Text>
            </View>
          ) : null}

          {canAddUpdate && (
            <View className="p-4 mb-4 bg-white rounded-xl">
              <Text className="text-sm font-semibold text-gray-700">
                Something else happened?
              </Text>
              <Text className="mt-1 text-xs text-gray-500">
                Add details with at least one photo. You can do this{" "}
                {updatesLeft === 1 ? "1 more time" : `${updatesLeft} more times`}.
              </Text>
              {updateOpen ? (
                <MessageForm
                  message={updateMessage}
                  onChangeMessage={setUpdateMessage}
                  photos={updatePhotos}
                  onChangePhotos={setUpdatePhotos}
                  placeholder="What happened since you reported..."
                  sendLabel="Add Details"
                  sending={addUpdateMutation.isPending}
                  categories={report.updateCategories}
                  category={updateCategory}
                  onChangeCategory={setUpdateCategory}
                  onSend={handleAddUpdate}
                  onCancel={() => setUpdateOpen(false)}
                />
              ) : (
                <Pressable
                  onPress={() => setUpdateOpen(true)}
                  className="flex-row gap-1.5 justify-center items-center p-3 mt-3 rounded-xl border border-lightPrimary active:bg-orange-50"
                >
                  <Ionicons name="add-circle-outline" size={16} color="#ED8718" />
                  <Text className="font-semibold text-darkPrimary">Add details</Text>
                </Pressable>
              )}
            </View>
          )}

          {report.resolution && (
            <ReportResolutionCard
              resolution={report.resolution}
              viewer={report.reportedBy === "client" ? "reporter" : "reported"}
            />
          )}
        </View>
      </CustomKeyAvoidingView>

      <ImageViewer
        images={(viewer?.images ?? []).map((uri) => ({uri}))}
        imageIndex={viewer?.index ?? 0}
        visible={!!viewer}
        onRequestClose={() => setViewer(null)}
        showCounter={(viewer?.images.length ?? 0) > 1}
      />
    </SafeAreaView>
  );
}
