import DriverPhotoPair from "@/components/DriverPhotoPair";
import {
  RATING_COMMENT_MAX,
  reasonsForStars,
} from "@/constants/ratingReasons";
import {useRateDriverMutation} from "@/mutations/booking";
import type {Driver} from "@/types/book";
import {Ionicons} from "@expo/vector-icons";
import {useRef, useState} from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {KeyboardAvoidingView} from "react-native-keyboard-controller";
import {useSafeAreaInsets} from "react-native-safe-area-context";

type Props = {
  visible: boolean;
  bookingId: string;
  driver: Driver | null | undefined;
  onClose: () => void;
  /** Shown as "File a report instead" when the report window is open. */
  onPressReport?: () => void;
};

const STAR_LABELS = ["", "Very bad", "Bad", "Okay", "Good", "Excellent"];

/**
 * Rate the driver of a completed booking: stars, then chips (required for
 * 1–3 stars, so a low rating always says what the driver did), then an
 * optional comment only FastMet sees. Starts at 5 stars. Mount with
 * `key={bookingId}` so each booking starts fresh.
 */
export default function RateDriverSheet({
  visible,
  bookingId,
  driver,
  onClose,
  onPressReport,
}: Props) {
  const insets = useSafeAreaInsets();
  const [stars, setStars] = useState(5);
  const [reasons, setReasons] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const {mutate, isPending, error, reset} = useRateDriverMutation();
  const scrollRef = useRef<ScrollView>(null);
  const commentFocused = useRef(false);

  // The comment box sits near the bottom, so keep it (and Submit) in view
  // when the keyboard shrinks the sheet.
  const revealComment = () => {
    if (commentFocused.current) scrollRef.current?.scrollToEnd({animated: true});
  };

  const options = stars > 0 ? reasonsForStars(stars) : [];
  const isLow = stars > 0 && stars <= 3;
  const canSubmit = stars > 0 && (!isLow || reasons.length > 0) && !isPending;

  const pickStars = (value: number) => {
    // Chips from the other group don't apply anymore.
    if ((value <= 3) !== (stars <= 3)) setReasons([]);
    setStars(value);
    reset();
  };

  const toggleReason = (code: string) => {
    setReasons((current) =>
      current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code],
    );
  };

  const close = () => {
    if (isPending) return;
    onClose();
  };

  const submit = () => {
    if (!canSubmit) return;
    mutate(
      {
        bookingId,
        rating: stars,
        reasons,
        comment: comment.trim() || null,
      },
      {onSuccess: onClose},
    );
  };

  const errorMessage = error
    ? (error.response?.data?.message ??
      "Couldn't send your rating. Please try again.")
    : null;

  return (
    <Modal
      visible={visible && !!driver}
      animationType="slide"
      transparent
      onRequestClose={close}
      statusBarTranslucent
    >
      {/* keyboard-controller's version: RN's KeyboardAvoidingView gets no
          usable keyboard height inside an Android Modal, so the sheet
          stayed behind the keyboard. */}
      <KeyboardAvoidingView style={{flex: 1}} behavior="padding">
        <View className="flex-1 justify-end bg-black/50">
          <Pressable
            className="flex-1"
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close rating"
          />

          <View
            className="max-h-[90%] rounded-t-3xl bg-white"
            style={{paddingBottom: (insets.bottom || 16) + 8}}
          >
            <View className="flex-row justify-between items-center px-5 pt-5 pb-3">
              <Text className="text-lg font-bold text-gray-900">
                Rate your driver
              </Text>
              <Pressable
                onPress={close}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={24} color="#6B7280" />
              </Pressable>
            </View>

            <ScrollView
              ref={scrollRef}
              className="px-5"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              onLayout={revealComment}
            >
              {driver && (
                <View className="flex-row gap-3 items-center mb-4">
                  <DriverPhotoPair
                    profilePictureUrl={driver.profilePictureUrl}
                    plateImage={driver.plateImage}
                  />
                  <Text
                    className="flex-1 text-base font-semibold text-gray-800 capitalize"
                    numberOfLines={1}
                  >
                    {driver.name}
                  </Text>
                </View>
              )}

              {/* Stars */}
              <View className="flex-row gap-2 justify-center">
                {[1, 2, 3, 4, 5].map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => pickStars(value)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`${value} star${value > 1 ? "s" : ""}`}
                    accessibilityState={{selected: value === stars}}
                  >
                    <Ionicons
                      name={value <= stars ? "star" : "star-outline"}
                      size={40}
                      color={value <= stars ? "#FFC107" : "#D1D5DB"}
                    />
                  </Pressable>
                ))}
              </View>
              <Text className="mt-1 h-5 text-sm text-center text-gray-500">
                {STAR_LABELS[stars]}
              </Text>

              {/* Reasons */}
              {stars > 0 && (
                <View className="mt-4">
                  <Text className="mb-2 text-sm font-semibold text-gray-700">
                    {isLow
                      ? "What did the driver do wrong?"
                      : "What went well? (optional)"}
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {options.map((option) => {
                      const selected = reasons.includes(option.code);
                      return (
                        <Pressable
                          key={option.code}
                          onPress={() => toggleReason(option.code)}
                          accessibilityRole="checkbox"
                          accessibilityState={{checked: selected}}
                          className={`px-3 py-2 rounded-full border ${
                            selected
                              ? "bg-lightPrimary border-lightPrimary"
                              : "bg-white border-gray-300"
                          }`}
                        >
                          <Text
                            className={`text-sm ${
                              selected ? "text-white font-semibold" : "text-gray-700"
                            }`}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {isLow && (
                    <Text className="mt-2 text-xs text-gray-500">
                      Rate the driver only. Problem with the price, the app or
                      a lost item?{" "}
                      {onPressReport ? (
                        <Text
                          className="font-semibold text-darkPrimary"
                          onPress={onPressReport}
                          accessibilityRole="link"
                        >
                          File a report instead
                        </Text>
                      ) : (
                        "Contact support instead."
                      )}
                    </Text>
                  )}
                </View>
              )}

              {/* Comment */}
              {stars > 0 && (
                <View className="mt-4">
                  <TextInput
                    value={comment}
                    onChangeText={setComment}
                    onFocus={() => {
                      commentFocused.current = true;
                      revealComment();
                    }}
                    onBlur={() => {
                      commentFocused.current = false;
                    }}
                    maxLength={RATING_COMMENT_MAX}
                    placeholder="Add a comment for FastMet (optional)"
                    placeholderTextColor="#9CA3AF"
                    multiline
                    textAlignVertical="top"
                    className="px-3 py-2 min-h-[72px] text-sm text-gray-800 rounded-xl border border-gray-300"
                  />
                  <Text className="mt-1 text-xs text-right text-gray-400">
                    {comment.length}/{RATING_COMMENT_MAX}
                  </Text>
                </View>
              )}

              <View className="flex-row gap-2 items-start p-3 mt-3 bg-gray-50 rounded-xl">
                <Ionicons name="eye-off-outline" size={16} color="#6B7280" />
                <Text className="flex-1 text-xs text-gray-600">
                  Your rating is anonymous. The driver won&apos;t see who rated
                  them, and your comment is only seen by FastMet.
                </Text>
              </View>

              {errorMessage && (
                <Text className="mt-3 text-sm text-center text-red-500">
                  {errorMessage}
                </Text>
              )}

              <Pressable
                onPress={submit}
                disabled={!canSubmit}
                accessibilityRole="button"
                className={`py-3 mt-4 mb-2 rounded-xl ${
                  canSubmit ? "bg-lightPrimary" : "bg-gray-300"
                }`}
              >
                {isPending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="text-base font-semibold text-center text-white">
                    {stars === 0
                      ? "Select a rating"
                      : isLow && reasons.length === 0
                        ? "Pick what went wrong"
                        : "Submit rating"}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
