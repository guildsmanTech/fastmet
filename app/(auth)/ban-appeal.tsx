import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import TextInPanel from "@/components/TextInPanel";
import {
  APPEAL_MESSAGE_MAX,
  APPEAL_MESSAGE_MIN,
  pollBanAppealTextIn,
  sendBanAppealEmailCode,
  startBanAppealTextIn,
  submitBanAppeal,
  type AppealSummary,
} from "@/api/banAppeal";
import { accountBannedRoute } from "@/constants/routes";
import { useTextIn } from "@/hooks/useTextIn";
import { describeAppealError } from "@/utils/helpers/banAppeal";
import { getDeviceId } from "@/utils/helpers/deviceId";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const RESEND_SECONDS = 60;

type Step = "form" | "text-in" | "code" | "sent";

// The banned number proves itself by text-in, or, without the SIM, the
// account's verified email gets a code.

export default function BanAppealScreen() {
  const params = useLocalSearchParams<{
    phoneNumber?: string;
    banReason?: string;
  }>();
  const banReason = params.banReason ?? "";

  const [step, setStep] = useState<Step>("form");
  const [byEmail, setByEmail] = useState(false);
  const [phone, setPhone] = useState(params.phoneNumber ?? "");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [result, setResult] = useState<AppealSummary | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedMessage = message.trim();
  const messageOk =
    trimmedMessage.length >= APPEAL_MESSAGE_MIN &&
    trimmedMessage.length <= APPEAL_MESSAGE_MAX;
  const contactOk = byEmail
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    : trimmedPhone.length > 0;
  const canSend = contactOk && messageOk && !sending;
  const canSubmit = /^\d{6}$/.test(code) && !submitting;

  /**
   * Back to the ban screen (popped to, not stacked again) with the latest
   * appeal state.
   */
  const showBanScreen = (appeal: Partial<AppealSummary>) =>
    router.dismissTo(accountBannedRoute({ banReason, appeal }, trimmedPhone));

  const handleError = (error: unknown) => {
    const failure = describeAppealError(error);
    switch (failure.kind) {
      case "invalid_code":
        setCodeError(failure.message);
        return;
      case "pending":
        Alert.alert("Appeal under review", failure.message, [
          {
            text: "OK",
            onPress: () =>
              showBanScreen({
                status: "pending",
                submittedAt: failure.appeal?.submittedAt ?? null,
              }),
          },
        ]);
        return;
      case "cooldown":
        Alert.alert("Appeal not available yet", failure.message, [
          {
            text: "OK",
            onPress: () =>
              showBanScreen({
                status: "denied",
                canAppealAt: failure.appeal?.canAppealAt ?? null,
                clientNote: failure.appeal?.clientNote ?? null,
              }),
          },
        ]);
        return;
      case "not_banned":
        Alert.alert("No banned account", failure.message);
        return;
      default:
        Alert.alert("Couldn't continue", failure.message);
    }
  };

  const textIn = useTextIn({
    create: async () =>
      startBanAppealTextIn(trimmedPhone, await getDeviceId()),
    poll: async (attemptId) => pollBanAppealTextIn(attemptId, await getDeviceId()),
    onVerified: async (verifyToken) => {
      if (!verifyToken) return;
      try {
        const appeal = await submitBanAppeal({
          verifyToken,
          deviceId: await getDeviceId(),
          message: trimmedMessage,
        });
        setResult(appeal);
        setStep("sent");
      } catch (error) {
        const failure = describeAppealError(error);
        // The form has no code field: say it here.
        if (failure.kind === "invalid_code") Alert.alert("Couldn't confirm", failure.message);
        else handleError(error);
        setStep("form");
      }
    },
    onError: (error) => {
      handleError(error);
      setStep("form");
      return true;
    },
  });

  const handleContinue = async () => {
    if (sending || !canSend) return;
    if (!byEmail) {
      setStep("text-in");
      void textIn.start();
      return;
    }
    try {
      setSending(true);
      await sendBanAppealEmailCode(trimmedEmail);
      setCode("");
      setCodeError(null);
      setResendIn(RESEND_SECONDS);
      setStep("code");
    } catch (error) {
      handleError(error);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    try {
      setSubmitting(true);
      setCodeError(null);
      const appeal = await submitBanAppeal({
        email: trimmedEmail,
        code,
        message: trimmedMessage,
      });
      setResult(appeal);
      setStep("sent");
    } catch (error) {
      handleError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const backToForm = () => {
    textIn.reset();
    setStep("form");
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else showBanScreen({});
  };

  if (step === "sent") {
    return (
      <SafeAreaView className="flex-1 bg-white">
        <View className="flex-1 justify-center items-center px-6">
          <View className="justify-center items-center mb-4 w-20 h-20 bg-green-100 rounded-full">
            <Ionicons name="checkmark-circle-outline" size={44} color="#16A34A" />
          </View>
          <Text className="text-2xl font-extrabold text-[#111] mb-2 text-center">
            Appeal sent
          </Text>
          <Text className="mb-8 text-sm leading-6 text-center text-gray-500">
            Our team will review your appeal. We will send you a notification
            once it is reviewed.
          </Text>
          <Pressable
            onPress={() =>
              showBanScreen(
                result ?? {
                  status: "pending",
                  submittedAt: new Date().toISOString(),
                },
              )
            }
            className="items-center py-4 w-full rounded-xl bg-lightPrimary active:bg-darkPrimary"
          >
            <Text className="text-base font-semibold text-white">Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <CustomKeyAvoidingView>
        <View className="flex-1 px-6 pt-4">
          <Pressable
            onPress={goBack}
            hitSlop={12}
            className="self-start p-1 mb-4 active:opacity-60"
          >
            <Ionicons name="arrow-back" size={24} color="#111" />
          </Pressable>

          <Text className="text-2xl font-extrabold text-[#111] mb-2">
            Appeal your ban
          </Text>
          <Text className="mb-6 text-sm leading-6 text-gray-500">
            Tell us why the ban should be lifted, then confirm the account is
            yours: text a code from its number, or get a code at its verified
            email.
          </Text>

          {step === "form" ? (
            <>
              <View className="flex-row gap-3 mb-3">
                {([false, true] as const).map((email) => (
                  <Pressable
                    key={String(email)}
                    onPress={() => setByEmail(email)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: byEmail === email }}
                    className={`flex-1 flex-row items-center justify-center gap-2 rounded-lg border p-3 ${byEmail === email ? "border-darkPrimary bg-orange-50" : "border-gray-200"}`}
                  >
                    <Ionicons
                      name={email ? "mail-outline" : "phone-portrait-outline"}
                      size={16}
                      color={byEmail === email ? "#9A3412" : "#6B7280"}
                    />
                    <Text className="shrink font-semibold text-gray-800">
                      {email ? "Email" : "Mobile number"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {byEmail ? (
                <TextInput
                  className="w-full border-2 border-gray-300 rounded-xl px-4 py-3 text-sm text-[#111] mb-4 bg-white"
                  placeholder="Verified email on the account"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChangeText={setEmail}
                />
              ) : (
                <TextInput
                  className="w-full border-2 border-gray-300 rounded-xl px-4 py-3 text-sm text-[#111] mb-4 bg-white"
                  placeholder="09XX XXX XXXX"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  maxLength={20}
                  value={phone}
                  onChangeText={setPhone}
                />
              )}

              <Text className="text-sm font-semibold text-[#111] mb-2">
                Your appeal
              </Text>
              <TextInput
                className="w-full border-2 border-gray-300 rounded-xl px-4 py-3 text-sm text-[#111] mb-2 bg-white"
                placeholder="Explain what happened and why the ban should be lifted."
                placeholderTextColor="#9CA3AF"
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                maxLength={APPEAL_MESSAGE_MAX}
                value={message}
                onChangeText={setMessage}
                style={{ minHeight: 120 }}
              />
              <Text className="mb-6 text-xs text-gray-400">
                {trimmedMessage.length}/{APPEAL_MESSAGE_MAX}
                {trimmedMessage.length < APPEAL_MESSAGE_MIN
                  ? ` · at least ${APPEAL_MESSAGE_MIN} characters`
                  : ""}
              </Text>

              <Pressable
                onPress={handleContinue}
                disabled={!canSend}
                className={`rounded-xl py-4 items-center w-full mb-4 bg-lightPrimary active:bg-darkPrimary ${
                  canSend ? "" : "opacity-50"
                }`}
              >
                {sending ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text className="text-base font-semibold text-white">
                    {byEmail ? "Send email code" : "Continue"}
                  </Text>
                )}
              </Pressable>
            </>
          ) : step === "text-in" ? (
            <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
              {textIn.attempt ? (
                <TextInPanel
                  key={textIn.attempt.attemptId}
                  attempt={textIn.attempt}
                  phoneNumber={trimmedPhone}
                  status={textIn.status}
                  notice={textIn.notice}
                  wrongSender={textIn.hints?.wrongSender}
                  wrongWord={textIn.hints?.wrongWord}
                  onNewCode={textIn.start}
                />
              ) : (
                <ActivityIndicator color="#FF8A00" />
              )}
              {textIn.status !== "verified" && (
                <Pressable
                  onPress={backToForm}
                  className="items-center mt-1 active:opacity-70"
                >
                  <Text className="text-sm font-medium text-gray-500">
                    Change number or appeal
                  </Text>
                </Pressable>
              )}
            </ScrollView>
          ) : (
            <>
              <Text className="mb-4 text-sm leading-6 text-gray-700">
                We sent a 6-digit code to{" "}
                <Text className="font-semibold">{trimmedEmail}</Text>.
              </Text>
              <TextInput
                className={`w-full border-2 rounded-xl px-4 py-3 text-lg tracking-[8px] text-center text-[#111] mb-2 bg-white ${
                  codeError ? "border-red-400" : "border-gray-300"
                }`}
                placeholder="000000"
                placeholderTextColor="#D1D5DB"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                value={code}
                onChangeText={(text) => {
                  setCode(text.replace(/\D/g, ""));
                  setCodeError(null);
                }}
              />
              {codeError ? (
                <Text className="mb-2 text-xs text-red-600">{codeError}</Text>
              ) : null}

              <Pressable
                onPress={handleContinue}
                disabled={resendIn > 0 || sending}
                className="self-start py-2 mb-4 active:opacity-60"
              >
                <Text
                  className={`text-sm font-medium ${
                    resendIn > 0 || sending ? "text-gray-400" : "text-darkPrimary"
                  }`}
                >
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleSubmit}
                disabled={!canSubmit}
                className={`rounded-xl py-4 items-center w-full mb-4 bg-lightPrimary active:bg-darkPrimary ${
                  canSubmit ? "" : "opacity-50"
                }`}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text className="text-base font-semibold text-white">
                    Submit appeal
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => setStep("form")}
                disabled={submitting}
                className="items-center mt-1 active:opacity-70"
              >
                <Text className="text-sm font-medium text-gray-500">
                  Change email or appeal
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
}
