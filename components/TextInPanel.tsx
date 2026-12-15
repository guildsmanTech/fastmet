import type {TextInAttempt, TextInStatus} from "@/api/clientVerification";
import {Countdown} from "@/components/Timers";
import {formatPHNumber} from "@/utils/helpers/format";
import {Ionicons} from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import {type ReactNode, useEffect, useState} from "react";
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

type Props = {
  attempt: TextInAttempt;
  /** The number to text from, or a masked one ("0917 *** **42"). */
  phoneNumber: string;
  status: TextInStatus["status"];
  notice: string;
  wrongSender?: string | null;
  wrongWord?: string | null;
  onNewCode: () => void;
};

/** Blinking text cursor at the end of the "typed" message. */
function Caret() {
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const blink = Animated.loop(
      Animated.sequence([
        Animated.delay(530),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.delay(530),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    blink.start();
    return () => blink.stop();
  }, [opacity]);

  return (
    <Animated.View
      accessible={false}
      style={{opacity}}
      className="w-0.5 h-5 ml-0.5 rounded-full bg-darkPrimary"
    />
  );
}

function CopyButton({label, value}: {label: string; value: string}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      setCopied(true);
    } catch {
      // Nothing to do: the value is on screen.
    }
  };

  return (
    <Pressable
      onPress={copy}
      accessibilityRole="button"
      className="flex-row items-center justify-center flex-1 gap-1.5 py-2.5 border border-gray-200 rounded-xl active:bg-gray-50"
    >
      <Ionicons
        name={copied ? "checkmark-outline" : "copy-outline"}
        size={16}
        color={copied ? "#16A34A" : "#6B7280"}
      />
      <Text
        className={`text-xs ${copied ? "text-green-700" : "text-gray-600"}`}
      >
        {copied ? "Copied" : label}
      </Text>
    </Pressable>
  );
}

/** One line in the "Having trouble sending?" list. */
function Tip({
  icon,
  danger,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <View className="flex-row gap-2">
      <Ionicons name={icon} size={16} color={danger ? "#DC2626" : "#6B7280"} />
      <Text
        className={`flex-1 text-xs leading-5 ${danger ? "text-red-600" : "text-gray-600"}`}
      >
        {children}
      </Text>
    </View>
  );
}

/** SMS-style preview with a shortcut to the prefilled Messages composer. */
export default function TextInPanel({
  attempt,
  phoneNumber,
  status,
  notice,
  wrongSender,
  wrongWord,
  onNewCode,
}: Props) {
  const [composerFailed, setComposerFailed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [countdownEnded, setCountdownEnded] = useState(false);
  const from = phoneNumber.includes("*") ? phoneNumber : formatPHNumber(phoneNumber);
  const done = status === "verified";
  const ended = status === "expired" || status === "failed";
  const active = !done && !ended;

  const openMessages = () => {
    if (!active) return;
    setComposerFailed(false);
    const separator = Platform.OS === "ios" ? "&" : "?";
    const url = `sms:${attempt.smsTo}${separator}body=${encodeURIComponent(attempt.message)}`;
    Linking.openURL(url).catch(() => {
      setComposerFailed(true);
      setHelpOpen(true);
    });
  };

  return (
    <View className="gap-4">
      {/* Phone-style Messages screen */}
      <View className="overflow-hidden bg-white border border-gray-200 rounded-3xl">
        {/* Contact header */}
        <View className="items-center gap-1 px-4 pt-4 pb-3 border-b border-gray-100 bg-gray-50">
          <View className="items-center justify-center rounded-full w-14 h-14 bg-orange-100">
            <Ionicons name="person" size={28} color="#ED8718" />
          </View>
          <Text className="text-base font-bold text-[#111]" selectable>
            {attempt.toNumber}
          </Text>
          <Text className="text-xs text-gray-400">FastMet</Text>
        </View>

        {/* Thread */}
        <View className="justify-center px-4 py-4 min-h-[104px]">
          {done ? (
            <View className="items-end gap-1">
              <View className="max-w-[85%] px-4 py-2.5 rounded-3xl rounded-br-md bg-lightPrimary">
                <Text className="text-sm font-bold tracking-wide text-white">
                  {attempt.message}
                </Text>
              </View>
              <View className="flex-row items-center gap-1 pr-1">
                <Ionicons name="checkmark-done" size={14} color="#16A34A" />
                <Text className="text-[11px] text-gray-400">Delivered</Text>
              </View>
            </View>
          ) : (
            <View className="items-center gap-2">
              <Text className="text-[11px] text-gray-400">
                Text Message · SMS
              </Text>
              {active ? (
                <View className="flex-row items-start gap-1.5 px-3 py-2 border border-amber-200 rounded-xl bg-amber-50">
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={14}
                    color="#B45309"
                    style={{marginTop: 2}}
                  />
                  <Text className="text-xs leading-5 shrink text-amber-800">
                    Only text a code shown on your own screen. FastMet staff
                    will never ask you for one.
                  </Text>
                </View>
              ) : (
                <Text className="text-xs text-gray-500">
                  This code no longer works.
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Composer */}
        <View className="gap-1.5 px-3 pt-2 pb-2.5 border-t border-gray-100">
          {!done ? (
            <View className="flex-row items-center gap-1 px-1">
              <Ionicons
                name="phone-portrait-outline"
                size={12}
                color="#9CA3AF"
              />
              <Text className="text-[11px] text-gray-400">
                Send from{" "}
                <Text className="text-[11px] font-bold text-gray-600">
                  {from}
                </Text>
              </Text>
            </View>
          ) : null}
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={openMessages}
              disabled={!active}
              accessibilityRole="button"
              className={`flex-row items-center flex-1 px-4 py-2.5 border border-gray-200 rounded-3xl bg-gray-50 ${
                ended ? "opacity-50" : ""
              }`}
            >
              {done ? (
                <Text className="text-sm text-gray-400">Text message</Text>
              ) : (
                <>
                  <Text
                    className={`shrink text-sm font-bold tracking-wide text-[#111] ${
                      ended ? "line-through" : ""
                    }`}
                  >
                    {attempt.message}
                  </Text>
                  {active ? <Caret /> : null}
                </>
              )}
            </Pressable>
            <Pressable
              onPress={openMessages}
              disabled={!active}
              accessibilityRole="button"
              accessibilityLabel="Open Messages to send this text"
              hitSlop={6}
              className={`items-center justify-center w-11 h-11 rounded-full ${
                active ? "bg-lightPrimary active:bg-darkPrimary" : "bg-gray-200"
              }`}
            >
              <Ionicons
                name="send"
                size={18}
                color={active ? "#fff" : "#9CA3AF"}
                style={{marginLeft: 2}}
              />
            </Pressable>
          </View>
        </View>
      </View>

      {status === "pending" && wrongWord ? (
        <View className="flex-row gap-2 p-3 border border-orange-200 rounded-xl bg-orange-50">
          <Ionicons name="warning-outline" size={18} color="#EA580C" />
          <Text accessibilityLiveRegion="polite" className="flex-1 text-xs leading-5 text-orange-800">
            We got your text, but it was missing the word {wrongWord}. Send
            exactly{" "}
            <Text className="text-xs font-bold text-orange-800">
              {attempt.message}
            </Text>
            .
          </Text>
        </View>
      ) : null}

      {status === "pending" && wrongSender ? (
        <View className="flex-row gap-2 p-3 border border-orange-200 rounded-xl bg-orange-50">
          <Ionicons name="warning-outline" size={18} color="#EA580C" />
          <Text accessibilityLiveRegion="polite" className="flex-1 text-xs leading-5 text-orange-800">
            We got your text from {wrongSender}. Send it again from{" "}
            <Text className="text-xs font-bold text-orange-800">{from}</Text>.
            On a dual-SIM phone, pick that SIM before sending.
          </Text>
        </View>
      ) : null}

      {status === "pending" ? (
        <View className="items-center gap-1">
          <View className="flex-row flex-wrap items-center justify-center gap-2">
            <ActivityIndicator size="small" color="#FF8A00" />
            <Text accessibilityLiveRegion="polite" className="text-sm text-gray-600">
              {countdownEnded ? "Checking whether your text arrived" : "Waiting for your text"}
            </Text>
            {!countdownEnded && (
              <>
                <Text className="text-sm text-gray-300">·</Text>
                <Countdown
                  seconds={attempt.expiresInSeconds}
                  onExpire={() => setCountdownEnded(true)}
                  className="text-sm text-gray-500"
                />
              </>
            )}
          </View>
          <Text className="text-xs text-center text-gray-400">
            This screen updates when FastMet receives your text.
          </Text>
        </View>
      ) : null}

      {done ? (
        <View className="flex-row items-center justify-center gap-2 p-3 border border-green-200 rounded-xl bg-green-50">
          <Ionicons name="checkmark-circle" size={20} color="#16A34A" />
          <Text accessibilityLiveRegion="polite" className="text-sm font-bold text-green-700">
            Number verified
          </Text>
        </View>
      ) : null}

      {!ended && !!notice && (
        <Text accessibilityLiveRegion="polite" className="text-xs text-center text-gray-600">
          {notice}
        </Text>
      )}

      {ended ? (
        <View className="gap-3">
          <View
            className={`flex-row gap-2 p-3 rounded-xl border ${
              status === "failed"
                ? "border-red-200 bg-red-50"
                : "border-gray-200 bg-gray-50"
            }`}
          >
            <Ionicons
              name={
                status === "failed" ? "alert-circle-outline" : "time-outline"
              }
              size={18}
              color={status === "failed" ? "#DC2626" : "#6B7280"}
            />
            <Text
              accessibilityLiveRegion="polite"
              className={`flex-1 text-xs leading-5 ${
                status === "failed" ? "text-red-700" : "text-gray-600"
              }`}
            >
              {notice || (status === "failed"
                ? "We couldn't verify this number."
                : "This code expired. Get a new code and try again.")}
            </Text>
          </View>
          <Pressable
            onPress={onNewCode}
            accessibilityRole="button"
            className="items-center justify-center py-4 rounded-xl bg-lightPrimary active:bg-darkPrimary"
          >
            <Text className="font-bold text-white">Get a new code</Text>
          </Pressable>
        </View>
      ) : null}

      {active ? (
        <View className="gap-3">
          <Pressable
            onPress={() => setHelpOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{expanded: helpOpen}}
            className="flex-row items-center justify-center gap-1 py-1"
          >
            <Text className="text-xs text-gray-500">
              Having trouble sending?
            </Text>
            <Ionicons
              name={helpOpen ? "chevron-up" : "chevron-down"}
              size={14}
              color="#6B7280"
            />
          </Pressable>
          {helpOpen ? (
            <View className="gap-3 p-3 border border-gray-200 rounded-xl bg-gray-50">
              <Tip icon="cellular-outline">
                You need load. Regular SMS rate applies.
              </Tip>
              <Tip icon="swap-horizontal-outline">
                Dual-SIM phone? Send from the SIM with {from}.
              </Tip>
              <Tip icon="copy-outline" danger={composerFailed}>
                {composerFailed
                  ? "Couldn't open Messages. Copy the message and number, then send the text from your Messages app."
                  : "Messages didn't open? Copy the message and number, then send the text yourself."}
              </Tip>
              <View className="flex-row gap-2">
                <CopyButton label="Copy message" value={attempt.message} />
                <CopyButton label="Copy number" value={attempt.toNumber} />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
