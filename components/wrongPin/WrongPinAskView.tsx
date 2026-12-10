import {disputeWrongPin} from "@/api/wrongPin";
import {useServerNow} from "@/hooks/useServerNow";
import {applyWrongPinState} from "@/sockets/handlers/wrongPin";
import type {ActiveBooking, WrongPinReport, WrongPinStage} from "@/types/book";
import {formatCountdown} from "@/utils/helpers/waitingFee";
import {placeWord, WRONG_PIN_NOTE_MAX} from "@/utils/helpers/wrongPin";
import {queryClient} from "@/lib/queryClient";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {Image} from "expo-image";
import {useRef, useState} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {KeyboardAvoidingView} from "react-native-keyboard-controller";

type Props = {
  booking: ActiveBooking;
  stage: WrongPinStage;
  report: WrongPinReport;
  onMovePin: () => void;
  onClose: () => void;
};

const serverMessage = (error: unknown) =>
  isAxiosError(error) && typeof error.response?.data?.message === "string"
    ? error.response.data.message
    : "Couldn't send. Check your connection and try again.";

/** The driver's report and the client's choices (inside WrongPinGate). */
export default function WrongPinAskView({
  booking,
  stage,
  report,
  onMovePin,
  onClose,
}: Props) {
  const place = placeWord(stage);
  const awaitingClient = report.status === "awaiting_client";
  const now = useServerNow(awaitingClient);
  const msLeft = Date.parse(report.clientReplyBy) - now;

  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const sendDispute = async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const state = await disputeWrongPin(
        booking._id,
        stage,
        note.trim() || undefined,
      );
      applyWrongPinState(state);
      setDisputing(false);
    } catch (err) {
      setError(serverMessage(err));
      // The report may have changed meanwhile (support decided, re-pinned).
      void queryClient.invalidateQueries({
        queryKey: ["userBooking", booking._id],
      });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const callDriver = () => {
    const phone = booking.driver?.phoneNumber;
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() => {
      Alert.alert("Unable to place call", "Please try again.");
    });
  };

  let title: string;
  let body: string;
  if (report.status === "awaiting_client") {
    title = `Your driver can't find the ${place}`;
    body = `Your driver is at the ${place} pin but says it's in the wrong place. Move the pin to the right spot, or tell us it's correct.`;
  } else if (report.status === "awaiting_repin") {
    title = `Move your ${place} pin`;
    body = `Support checked your driver's report: the ${place} pin is in the wrong place. Move it to the right spot so your driver can continue.`;
  } else {
    title = `Support is checking the ${place} pin`;
    body =
      report.reviewReason === "disputed"
        ? "You said the pin is correct. Support will decide soon. You can still move the pin."
        : "There was no answer in time, so support will decide soon. You can still move the pin.";
  }

  return (
    <KeyboardAvoidingView style={{flex: 1}} behavior="padding">
      <View className="flex-1 justify-center items-center px-5 bg-black/50">
        <View className="w-full max-h-[90%] bg-white rounded-2xl">
          <ScrollView
            contentContainerClassName="gap-4 p-5"
            keyboardShouldPersistTaps="handled"
          >
            <View className="flex-row gap-3 items-start">
              <View className="justify-center items-center w-10 h-10 bg-amber-50 rounded-full">
                <Ionicons name="location-outline" size={22} color="#B45309" />
              </View>
              <View className="flex-1">
                <Text className="text-base font-bold text-gray-900">
                  {title}
                </Text>
                <Text className="mt-1 text-sm leading-5 text-gray-600">
                  {body}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={24} color="#6B7280" />
              </Pressable>
            </View>

            {awaitingClient && (
              <View className="flex-row gap-2 items-center px-3 py-2 bg-amber-50 rounded-lg">
                <Ionicons name="time-outline" size={16} color="#B45309" />
                <Text className="flex-1 text-xs text-amber-900">
                  {msLeft > 0
                    ? `Answer within ${formatCountdown(msLeft)}, or support will decide.`
                    : "Support will decide now. You can still move the pin."}
                </Text>
              </View>
            )}

            {(!!report.note || report.photos.length > 0) && (
              <View className="gap-2 p-3 bg-gray-50 rounded-xl">
                <Text className="text-xs font-semibold text-gray-500">
                  FROM YOUR DRIVER
                </Text>
                {!!report.note && (
                  <Text className="text-sm leading-5 text-gray-800">
                    &ldquo;{report.note}&rdquo;
                  </Text>
                )}
                {report.photos.length > 0 && (
                  <View className="flex-row gap-2">
                    {report.photos.map((uri) => (
                      <Pressable
                        key={uri}
                        onPress={() => setPreview(uri)}
                        accessibilityRole="imagebutton"
                        accessibilityLabel="Open the driver's photo"
                      >
                        <Image
                          source={{uri}}
                          style={{width: 72, height: 72, borderRadius: 8}}
                          contentFit="cover"
                        />
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            )}

            {report.status === "awaiting_repin" && !!report.decision?.note && (
              <View className="p-3 bg-blue-50 rounded-xl">
                <Text className="text-xs font-semibold text-blue-900">
                  SUPPORT
                </Text>
                <Text className="mt-1 text-sm leading-5 text-blue-900">
                  {report.decision.note}
                </Text>
              </View>
            )}

            {disputing ? (
              <View className="gap-3">
                <Text className="text-sm font-semibold text-gray-800">
                  Why is the pin correct?{" "}
                  <Text className="font-normal text-gray-400">(optional)</Text>
                </Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  maxLength={WRONG_PIN_NOTE_MAX}
                  placeholder="e.g. I'm at the gate in front of the pin"
                  placeholderTextColor="#9CA3AF"
                  multiline
                  textAlignVertical="top"
                  editable={!sending}
                  className="p-3 min-h-20 max-h-32 text-base text-gray-800 rounded-xl border border-gray-200"
                />
                <Text className="text-xs leading-5 text-gray-500">
                  Support will check the pin and your driver&apos;s photos. If
                  they find it in the wrong place, you&apos;ll be asked to move
                  it.
                </Text>
                {!!error && (
                  <Text className="text-sm text-red-600">{error}</Text>
                )}
                <Pressable
                  onPress={sendDispute}
                  disabled={sending}
                  className="items-center py-3.5 rounded-lg bg-lightPrimary active:bg-darkPrimary"
                >
                  {sending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text className="text-base font-bold text-white">
                      Send to support
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => {
                    setDisputing(false);
                    setError(null);
                  }}
                  disabled={sending}
                  className="items-center py-1"
                  hitSlop={8}
                >
                  <Text className="text-sm font-semibold text-gray-500">
                    Back
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-3">
                <Text className="text-xs leading-5 text-gray-500">
                  Moving the pin adds the extra distance to your fare.
                  You&apos;ll see the price before you confirm.
                </Text>
                <Pressable
                  onPress={onMovePin}
                  className="flex-row gap-2 justify-center items-center py-3.5 rounded-lg bg-lightPrimary active:bg-darkPrimary"
                >
                  <Ionicons name="move-outline" size={18} color="#FFFFFF" />
                  <Text className="text-base font-bold text-white">
                    Move the pin
                  </Text>
                </Pressable>
                {awaitingClient && (
                  <Pressable
                    onPress={() => setDisputing(true)}
                    className="items-center py-3 rounded-lg border border-gray-300 active:bg-gray-50"
                  >
                    <Text className="text-base font-semibold text-gray-700">
                      My pin is correct
                    </Text>
                  </Pressable>
                )}
                {!!booking.driver?.phoneNumber && (
                  <Pressable
                    onPress={callDriver}
                    className="flex-row gap-2 justify-center items-center py-1"
                    hitSlop={8}
                  >
                    <Ionicons name="call-outline" size={16} color="#ED8718" />
                    <Text className="text-sm font-semibold text-darkPrimary">
                      Call your driver
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          </ScrollView>
        </View>

        {preview && (
          <View className="absolute inset-0 justify-center items-center bg-black/90">
            <Image
              source={{uri: preview}}
              style={{width: "100%", height: "80%"}}
              contentFit="contain"
            />
            <Pressable
              onPress={() => setPreview(null)}
              className="absolute top-14 right-5"
              hitSlop={16}
              accessibilityRole="button"
              accessibilityLabel="Close photo"
            >
              <Ionicons name="close" size={32} color="#FFFFFF" />
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
