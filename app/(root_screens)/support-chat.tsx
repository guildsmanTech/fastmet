import ImageViewer from "@/components/ImageViewer";
import { renderChatBubble } from "@/components/chat/ChatParts";
import {
  markSupportRead,
  sendSupportImage,
  sendSupportText,
} from "@/api/support";
import { isDeviceOffline } from "@/lib/connectivity";
import {
  addSupportMessageToCache,
  setSupportUnreadInCache,
  useSupportMessages,
  useSupportSummary,
} from "@/queries/supportQueries";
import { SocketContext } from "@/sockets/context/SocketProvider";
import { useAppStore } from "@/store/useAppStore";
import type {
  PendingSupportMessage,
  SupportBookingRef,
  SupportCategory,
  SupportMessage,
} from "@/types/support";
import { pickChatImage, prepareChatImage } from "@/utils/helpers/imagePicker";
import { dismissSupportNotifications } from "@/utils/helpers/notifications";
import {
  availabilityLabel,
  bookingFromParams,
  mergeSupportMessages,
  newSupportMessageId,
  SUPPORT_TOPICS,
} from "@/utils/support/supportMessages";
import { Ionicons } from "@expo/vector-icons";
import { isAxiosError } from "axios";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { GiftedChat, IMessage } from "react-native-gifted-chat";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

const SUPPORT_LOGO = require("@/assets/fastmet/icon.png");
const ME_ID = "me";
const SUPPORT_USER = { _id: "support", name: "FastMet Support", avatar: SUPPORT_LOGO };
// While the socket can't deliver live replies.
const POLL_WHILE_DISCONNECTED_MS = 15_000;

type GiftedSupportMessage = IMessage & {
  pending?: boolean;
  booking?: SupportBookingRef;
};

// Clients never see whether support read their messages, so no ticks at all
// (this also hides Gifted Chat's default clock/check marks).
const noTicks = () => null;

function errorMessage(err: unknown, fallback: string): string {
  if (isAxiosError(err)) {
    const message = (err.response?.data as { message?: string })?.message;
    if (message) return message;
  }
  return fallback;
}

const showOfflineToast = () =>
  Toast.show({
    type: "error",
    text1: "You're offline",
    text2: "Check your connection and try again.",
  });

/** Tag under a sent message: "Booking FM-123". */
const bookingLabel = (booking: SupportBookingRef) =>
  booking.bookingRef ? `Booking ${booking.bookingRef}` : "Booking";

/** Chip above the composer: "About booking FM-123". */
const bookingChipLabel = (booking: SupportBookingRef) =>
  booking.bookingRef ? `About booking ${booking.bookingRef}` : "About this booking";

/**
 * Chat with FastMet Support. Messages go over HTTP (idempotent with a
 * clientMessageId); replies arrive over the socket (support handler) or, while
 * the socket is down, by refetching every 15s. Opening the chat marks it read.
 * Opened from a booking ("Get help with this booking"), that booking is
 * attached to the next message so the CSR sees it right away.
 */
export default function SupportChatScreen() {
  const socket = useContext(SocketContext).socket;
  const [connected, setConnected] = useState(!!socket?.connected);
  const name = useAppStore((s) => s.name);
  const firstName = (name ?? "").trim().split(/\s+/)[0] ?? "";
  const setActiveSupportChat = useAppStore((s) => s.setActiveSupportChat);
  const { data: summary } = useSupportSummary(true);

  const params = useLocalSearchParams<{ bookingId?: string; bookingRef?: string }>();
  const [attachedBooking, setAttachedBooking] = useState<SupportBookingRef | null>(
    () => bookingFromParams(params.bookingId, params.bookingRef),
  );
  // Opened again from another booking while the chat is already on the stack.
  useEffect(() => {
    const next = bookingFromParams(params.bookingId, params.bookingRef);
    if (next) setAttachedBooking(next);
  }, [params.bookingId, params.bookingRef]);

  const [text, setText] = useState("");
  const [pending, setPending] = useState<PendingSupportMessage[]>([]);
  const [imagesInFlight, setImagesInFlight] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Android KeyboardAvoidingView keeps its first measured height forever. On a
  // cold start (e.g. opened from a push) insets are still 0 at that point, so
  // the input ends up under the keyboard. Remount once the real insets land.
  const insets = useSafeAreaInsets();
  const kavKey =
    Platform.OS === "android" ? `kav-${insets.top}-${insets.bottom}` : undefined;
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const lastFailedRef = useRef<{ text: string; clientMessageId: string } | null>(
    null,
  );
  const focusedRef = useRef(false);

  const query = useSupportMessages({
    enabled: true,
    pollMs: connected ? false : POLL_WHILE_DISCONNECTED_MS,
  });
  const { refetch } = query;
  const pages = query.data?.pages;
  const serverMessages = useMemo(
    () => (pages ?? []).flatMap((page) => page.messages),
    [pages],
  );
  const thread = pages?.[0]?.thread ?? null;
  const availability = pages?.[0]?.availability ?? summary?.availability;

  useEffect(() => {
    if (!socket) {
      setConnected(false);
      return;
    }
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    setConnected(socket.connected);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [socket]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const markRead = useCallback(() => {
    setSupportUnreadInCache(0);
    markSupportRead().catch(() => {});
    void dismissSupportNotifications();
  }, []);

  // Open + in the foreground = "active": replies are marked read instead of
  // raising the badge, and no toast is shown.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      setActiveSupportChat(true);
      markRead();
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          focusedRef.current = true;
          setActiveSupportChat(true);
          markRead();
          void refetch();
        } else {
          focusedRef.current = false;
          setActiveSupportChat(false);
        }
      });
      return () => {
        focusedRef.current = false;
        sub.remove();
        setActiveSupportChat(false);
      };
    }, [markRead, refetch, setActiveSupportChat]),
  );

  // A reply that came in by refetch (socket down) while the chat is open.
  const newestId = serverMessages[0]?._id;
  const newestFromSupport = serverMessages[0]?.from === "support";
  useEffect(() => {
    if (newestId && newestFromSupport && focusedRef.current) markRead();
  }, [newestId, newestFromSupport, markRead]);

  const merged = useMemo(
    () => mergeSupportMessages(serverMessages, pending),
    [serverMessages, pending],
  );

  const giftedMessages = useMemo<GiftedSupportMessage[]>(
    () =>
      merged.map((m) => ({
        _id: m._id,
        text: m.text,
        image: m.image ?? undefined,
        createdAt: new Date(m.createdAt),
        system: m.kind === "system",
        pending: m.pending,
        booking: m.booking,
        user: m.from === "me" ? { _id: ME_ID } : SUPPORT_USER,
      })),
    [merged],
  );

  const showTopics =
    !query.isPending &&
    !query.isError &&
    pending.length === 0 &&
    (serverMessages.length === 0 || thread?.status === "resolved");

  /** After a send: show the server copy, and catch up if live updates are off. */
  const afterSent = (message: SupportMessage) => {
    const applied = addSupportMessageToCache(message);
    // The away reply is created with the message; fetch it when the socket
    // can't deliver it.
    if (!applied || !socket?.connected) void refetch();
  };

  /** Resolves false when the text was not sent, so the input can keep it. */
  const sendText = async (raw: string, category?: SupportCategory) => {
    const value = raw.trim();
    if (!value) return false;
    if (isDeviceOffline()) {
      showOfflineToast();
      return false;
    }

    // Retrying the same failed text reuses its id, so the server can't save
    // it twice if the first attempt did go through.
    const lastFailed = lastFailedRef.current;
    const clientMessageId =
      lastFailed?.text === value ? lastFailed.clientMessageId : newSupportMessageId();
    lastFailedRef.current = null;
    const booking = attachedBooking;

    setPending((prev) => [
      ...prev,
      {
        clientMessageId,
        text: value,
        image: null,
        createdAt: new Date().toISOString(),
        ...(booking ? { booking } : {}),
      },
    ]);
    try {
      afterSent(
        await sendSupportText({
          text: value,
          clientMessageId,
          category,
          bookingId: booking?.bookingId,
        }),
      );
      // Attached once: later messages are about the same chat.
      if (booking) setAttachedBooking(null);
      return true;
    } catch (err) {
      lastFailedRef.current = { text: value, clientMessageId };
      // A booking that isn't ours (or is gone) can't be attached: drop it.
      if (booking && isAxiosError(err) && err.response?.status === 404) {
        setAttachedBooking(null);
      }
      Toast.show({
        type: "error",
        text1: "Message not sent",
        text2: errorMessage(err, "Please try again."),
      });
      return false;
    } finally {
      setPending((prev) => prev.filter((p) => p.clientMessageId !== clientMessageId));
    }
  };

  const handleSendText = async () => {
    const value = text;
    if (!value.trim()) return;
    setText("");
    const sent = await sendText(value);
    if (!sent) setText((current) => current || value);
  };

  const handleTopic = (label: string, category: SupportCategory) => {
    void sendText(label, category);
  };

  const handleImage = async (source: "camera" | "gallery") => {
    let picked;
    try {
      picked = await pickChatImage(source);
    } catch (e) {
      console.error("Error picking image:", e);
      return;
    }
    if (!picked) return;
    if (isDeviceOffline()) {
      showOfflineToast();
      return;
    }

    const clientMessageId = newSupportMessageId();
    const booking = attachedBooking;
    setPending((prev) => [
      ...prev,
      {
        clientMessageId,
        text: "",
        image: picked.uri,
        createdAt: new Date().toISOString(),
        ...(booking ? { booking } : {}),
      },
    ]);
    setImagesInFlight((n) => n + 1);
    try {
      const uri = await prepareChatImage(picked);
      afterSent(
        await sendSupportImage({ uri, clientMessageId, bookingId: booking?.bookingId }),
      );
      if (booking) setAttachedBooking(null);
    } catch (err) {
      if (booking && isAxiosError(err) && err.response?.status === 404) {
        setAttachedBooking(null);
      }
      Toast.show({
        type: "error",
        text1: "Image not sent",
        text2: errorMessage(err, "Unable to send the image. Please try again."),
      });
    } finally {
      setPending((prev) => prev.filter((p) => p.clientMessageId !== clientMessageId));
      setImagesInFlight((n) => n - 1);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const isSendingImage = imagesInFlight > 0;
  const isOpen = availability?.alwaysOpen || availability?.isOpen;

  const renderInputToolbar = () => (
    <View className="px-2 py-3 border-t border-gray-700 bg-secondary">
      {attachedBooking && (
        <View className="flex-row items-center self-start px-3 py-1.5 mb-2 ml-1 rounded-full border border-[#FFA840] bg-[#FFA840]/10">
          <Ionicons name="receipt-outline" size={14} color="#FFA840" />
          <Text className="ml-1.5 text-xs text-[#FFA840]" numberOfLines={1}>
            {bookingChipLabel(attachedBooking)}
          </Text>
          <Pressable
            onPress={() => setAttachedBooking(null)}
            hitSlop={12}
            className="ml-2"
            accessibilityRole="button"
            accessibilityLabel="Don't attach this booking"
          >
            <Ionicons name="close" size={14} color="#FFA840" />
          </Pressable>
        </View>
      )}
      <View className="flex-row gap-3 items-end">
        <View className="flex-row gap-3 items-center h-11">
          <Pressable
            onPress={() => handleImage("camera")}
            disabled={isSendingImage}
            accessibilityLabel="Take a photo"
          >
            <Ionicons
              name="camera"
              size={Platform.OS === "ios" ? 32 : 28}
              color={isSendingImage ? "#666" : "#FFA840"}
            />
          </Pressable>
          <Pressable
            onPress={() => handleImage("gallery")}
            disabled={isSendingImage}
            accessibilityLabel="Send a photo from the gallery"
          >
            <Ionicons
              name="image"
              size={Platform.OS === "ios" ? 32 : 28}
              color={isSendingImage ? "#666" : "#FFA840"}
            />
          </Pressable>
        </View>

        <View className="flex-1 px-2 bg-white rounded-2xl">
          <TextInput
            placeholder="Type a message..."
            placeholderTextColor="#9FABB4"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={2000}
            className="py-3 text-base"
            style={{ maxHeight: 120, textAlignVertical: "top" }}
          />
        </View>

        <View className="flex-row gap-3 items-center h-11">
          <Pressable
            disabled={!text.trim()}
            hitSlop={20}
            onPress={handleSendText}
            accessibilityLabel="Send message"
          >
            <Ionicons
              name="send"
              size={Platform.OS === "ios" ? 32 : 28}
              color={text.trim() ? "#FFA840" : "#666"}
            />
          </Pressable>
        </View>
      </View>

      {isSendingImage && (
        <View className="flex-row gap-2 justify-center items-center mt-2">
          <ActivityIndicator size="small" color="#FFA840" />
          <Text className="text-sm text-gray-400">Sending image...</Text>
        </View>
      )}
    </View>
  );

  const renderTopics = () =>
    showTopics && !attachedBooking ? (
      <View className="pt-2 pb-1">
        <Text className="px-4 mb-2 text-xs text-gray-400">
          What do you need help with?
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}
        >
          {SUPPORT_TOPICS.map((topic) => (
            <Pressable
              key={topic.category}
              onPress={() => handleTopic(topic.label, topic.category)}
              className="px-4 py-2 rounded-full border border-[#FFA840] active:opacity-70"
              accessibilityRole="button"
            >
              <Text className="text-sm text-[#FFA840]">{topic.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    ) : null;

  const renderEmpty = () => (
    <View
      className="items-center px-6 pb-20"
      style={{
        transform: [{ scaleY: -1 }, { scaleX: Platform.OS === "android" ? -1 : 1 }],
      }}
    >
      {query.isPending ? (
        <ActivityIndicator size="large" color="#FFA840" />
      ) : query.isError ? (
        <>
          <Ionicons name="cloud-offline-outline" size={64} color="#9CA3AF" />
          <Text className="mt-4 text-base text-center text-gray-300">
            Couldn&apos;t load your messages.
          </Text>
          <Pressable
            onPress={() => void refetch()}
            className="px-5 py-2 mt-4 rounded-full bg-[#FFA840]"
          >
            <Text className="font-bold text-white">Try again</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Image
            source={SUPPORT_LOGO}
            style={{ width: 72, height: 72, borderRadius: 36 }}
            contentFit="cover"
          />
          <Text className="mt-4 text-xl font-semibold text-center text-gray-200">
            Hi{firstName ? ` ${firstName}` : ""}! How can we help?
          </Text>
          <Text className="mt-2 text-sm text-center text-gray-400">
            {attachedBooking
              ? "Tell us what happened with this booking. Our support team will reply here."
              : "Pick a topic below or type your message. Our support team will reply here."}
          </Text>
        </>
      )}
    </View>
  );

  const renderMessageImage = (props: any) => (
    <Pressable
      onPress={() => {
        if (!props.currentMessage.pending) setViewerUrl(props.currentMessage.image);
      }}
    >
      <Image
        source={{ uri: props.currentMessage.image }}
        contentFit="contain"
        style={{
          width: 200,
          height: 200,
          borderRadius: 13,
          margin: 3,
          opacity: props.currentMessage.pending ? 0.6 : 1,
        }}
      />
    </Pressable>
  );

  // "Booking FM-123" under our messages that had a booking attached.
  const renderCustomView = (props: any) => {
    const booking: SupportBookingRef | undefined = props.currentMessage?.booking;
    if (!booking) return null;
    return (
      <View className="flex-row items-center px-2.5 pt-2">
        <Ionicons name="receipt-outline" size={12} color="#FFFFFF" />
        <Text className="ml-1 text-xs text-white" numberOfLines={1}>
          {bookingLabel(booking)}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-secondary">
      <KeyboardAvoidingView
        key={kavKey}
        style={{ flex: 1 }}
        behavior={
          Platform.OS === "ios" ? "padding" : keyboardVisible ? "height" : undefined
        }
        keyboardVerticalOffset={0}
      >
        <View className="flex-row gap-2 items-center px-4 py-3 bg-secondary">
          <Pressable hitSlop={20} onPress={goBack} className="p-2" accessibilityLabel="Back">
            <Ionicons
              name="chevron-back"
              size={Platform.OS === "ios" ? 30 : 28}
              color="#FFA840"
            />
          </Pressable>
          <Image
            source={SUPPORT_LOGO}
            style={{ width: 40, height: 40, borderRadius: 20 }}
            contentFit="cover"
          />
          <View className="flex-1">
            <Text className="text-base font-bold text-white" numberOfLines={1}>
              FastMet Support
            </Text>
            <View className="flex-row gap-1.5 items-center">
              <View
                className={`w-2 h-2 rounded-full ${isOpen ? "bg-green-400" : "bg-gray-400"}`}
              />
              <Text className="text-xs text-gray-300" numberOfLines={1}>
                {availabilityLabel(availability)}
              </Text>
            </View>
          </View>
        </View>

        <GiftedChat
          messages={giftedMessages}
          user={{ _id: ME_ID }}
          loadEarlier={!!query.hasNextPage}
          onLoadEarlier={() => void query.fetchNextPage()}
          isLoadingEarlier={query.isFetchingNextPage}
          renderBubble={(props) => renderChatBubble({ ...props, renderTicks: noTicks })}
          renderCustomView={renderCustomView}
          renderInputToolbar={renderInputToolbar}
          renderChatFooter={renderTopics}
          renderSend={() => null}
          renderMessageImage={renderMessageImage}
          renderAvatarOnTop
          keyboardShouldPersistTaps="handled"
          isKeyboardInternallyHandled={false}
          renderChatEmpty={renderEmpty}
          listViewProps={{ contentContainerStyle: { paddingTop: 10 } } as any}
        />
      </KeyboardAvoidingView>

      <ImageViewer
        images={[{ uri: viewerUrl ?? "" }]}
        imageIndex={0}
        visible={!!viewerUrl}
        onRequestClose={() => setViewerUrl(null)}
      />
    </SafeAreaView>
  );
}
