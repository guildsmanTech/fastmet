import {
  confirmPhoneChange,
  pollPhoneChangeTextIn,
  sendPhoneChangeEmailCode,
  startPhoneChangeTextIn,
} from "@/api/clientVerification";
import TextInPanel from "@/components/TextInPanel";
import {Countdown} from "@/components/Timers";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {useTextIn} from "@/hooks/useTextIn";
import {useAppStore} from "@/store/useAppStore";
import {verificationError, verificationErrorCode} from "@/utils/helpers/contactVerification";
import {Ionicons} from "@expo/vector-icons";
import {useRef, useState} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

const RESEND_SECONDS = 60;

/**
 * Settings → Change mobile number: a code to the verified email approves
 * the change, then the user texts a code to FastMet from the new number.
 */
export default function PhoneChangeModal({onClose}: {onClose: () => void}) {
  const email = useAppStore((state) => state.email);
  const currentPhone = useAppStore((state) => state.phoneNumber);
  const [step, setStep] = useState<"number" | "email" | "text-in">("number");
  const [number, setNumber] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canResend, setCanResend] = useState(false);
  const [resendKey, setResendKey] = useState(0);
  const waiting = useRef(false);
  const phone = `63${number}`;

  const backToNumber = (message = "") => {
    setStep("number");
    setError(message);
  };

  const textIn = useTextIn({
    // A new code within ten minutes of the email approval needs no email code.
    create: () => startPhoneChangeTextIn(phone),
    poll: pollPhoneChangeTextIn,
    onVerified: async (verifyToken) => {
      if (!verifyToken) return;
      const accountId = useAppStore.getState().id;
      const updated = await confirmPhoneChange(phone, verifyToken);
      const store = useAppStore.getState();
      if (store.id === accountId) {
        store.setAuthData({phoneNumber: updated.phoneNumber, phoneVerified: updated.phoneVerified});
        onClose();
        Toast.show({type: "success", text1: "Mobile number updated", topOffset: TOAST_TOP_OFFSET});
      }
    },
    onError: (err) => {
      const code = verificationErrorCode(err);
      if (code === "PHONE_CHANGE_EXPIRED" || code === "PHONE_IN_USE" || code === "NEW_DEVICE_COOLDOWN") {
        backToNumber(verificationError(err, "Start the change again."));
        return true;
      }
      return false;
    },
  });

  const run = async (action: () => Promise<void>) => {
    if (waiting.current) return;
    waiting.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      const code = verificationErrorCode(err);
      if (code === "PHONE_CHANGE_EXPIRED" || code === "PHONE_IN_USE") {
        setStep("number");
      }
      setError(verificationError(err, "Couldn't continue. Please try again."));
    } finally {
      waiting.current = false;
      setBusy(false);
    }
  };

  const sendEmail = async () => {
    await sendPhoneChangeEmailCode(phone);
    setEmailCode("");
    setCanResend(false);
    setResendKey((previous) => previous + 1);
    setStep("email");
  };

  /** The server checks the email code when the first text-in code is made. */
  const approve = async () => {
    const attempt = await startPhoneChangeTextIn(phone, emailCode);
    setEmailCode("");
    setStep("text-in");
    textIn.adopt(attempt);
  };

  const valid = step === "email" ? /^\d{6}$/.test(emailCode) : /^9\d{9}$/.test(number) && phone !== currentPhone;
  const close = () => {
    if (!waiting.current) onClose();
  };

  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView className="flex-1 bg-white">
        <Pressable className="self-start p-4" accessibilityRole="button" accessibilityLabel="Close" onPress={close} disabled={busy}>
          <Ionicons name="close" size={25} color="#ED8718" />
        </Pressable>
        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow: 1, justifyContent: "center"}}>
            <View className="gap-4 px-6 py-6">
              <Text accessibilityRole="header" className="text-2xl font-bold text-gray-900">
                {step === "number" ? "Change mobile number" : step === "email" ? "Confirm your email" : "Text from your new number"}
              </Text>
              <Text className="text-sm leading-5 text-gray-700">
                {step === "number" ? "Enter your new number. We'll send a confirmation code to your verified email first." :
                  step === "email" ? `Enter the 6-digit code sent to ${email} to approve this change.` :
                    "Text the code below to FastMet from your new number. Your number changes when we receive it."}
              </Text>

              {step === "text-in" ? (
                textIn.attempt ? (
                  <TextInPanel
                    key={textIn.attempt.attemptId}
                    attempt={textIn.attempt}
                    phoneNumber={phone}
                    status={textIn.status}
                    notice={textIn.notice}
                    wrongSender={textIn.hints?.wrongSender}
                    wrongWord={textIn.hints?.wrongWord}
                    onNewCode={textIn.start}
                  />
                ) : textIn.starting ? (
                  <ActivityIndicator color="#FF8A00" />
                ) : (
                  <>
                    {!!textIn.notice && <Text accessibilityLiveRegion="polite" className="text-sm text-red-700">{textIn.notice}</Text>}
                    <Pressable onPress={textIn.start} accessibilityRole="button" className="items-center rounded-lg bg-lightPrimary py-4 active:bg-darkPrimary">
                      <Text className="font-bold text-white">Try again</Text>
                    </Pressable>
                  </>
                )
              ) : (
                <>
                  <View className="flex-row items-center rounded-xl border border-gray-200 bg-gray-100 px-4">
                    {step === "number" && <Text className="mr-2 font-semibold text-gray-700">+63</Text>}
                    <TextInput
                      key={step}
                      accessibilityLabel={step === "email" ? "Email code" : "New mobile number"}
                      autoComplete={step === "email" ? "one-time-code" : "tel-national"}
                      editable={!busy}
                      keyboardType={step === "email" ? "number-pad" : "phone-pad"}
                      placeholder={step === "email" ? "6-digit code" : "New mobile number"}
                      placeholderTextColor="#6B7280"
                      value={step === "email" ? emailCode : number}
                      onChangeText={(text) => {
                        const digits = text.replace(/\D/g, "");
                        setError("");
                        if (step === "number") setNumber(digits.replace(/^(?:63|0)/, "").slice(0, 10));
                        else setEmailCode(digits.slice(0, 6));
                      }}
                      className="flex-1 py-4 text-base text-gray-900"
                    />
                  </View>
                  {step === "number" && phone === currentPhone && (
                    <Text className="text-sm text-gray-600">Enter a number different from your current one.</Text>
                  )}
                  {!!error && <Text accessibilityLiveRegion="polite" className="text-sm text-red-700">{error}</Text>}
                  <Pressable
                    onPress={() => void run(step === "number" ? sendEmail : approve)}
                    disabled={!valid || busy}
                    accessibilityRole="button"
                    className={`items-center rounded-lg bg-lightPrimary py-4 ${valid && !busy ? "active:bg-darkPrimary" : "opacity-50"}`}
                  >
                    {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                      <Text className="font-bold text-white">
                        {step === "number" ? "Send email code" : "Continue"}
                      </Text>
                    )}
                  </Pressable>
                </>
              )}

              {step !== "number" && (
                <View className="items-center gap-2">
                  {step === "email" && (canResend ? (
                    <Pressable
                      onPress={() => void run(sendEmail)}
                      disabled={busy}
                      accessibilityRole="button"
                      className="px-4 py-2"
                    >
                      <Text className="font-semibold text-darkPrimary">Resend email code</Text>
                    </Pressable>
                  ) : (
                    <View className="flex-row items-center gap-1.5">
                      <Text className="text-sm text-gray-600">Resend available in</Text>
                      <Countdown key={resendKey} seconds={RESEND_SECONDS} onExpire={() => setCanResend(true)} className="text-sm text-gray-600" />
                    </View>
                  ))}
                  {textIn.status !== "verified" && (
                    <Pressable
                      onPress={() => {
                        textIn.reset();
                        backToNumber();
                      }}
                      disabled={busy}
                      accessibilityRole="button"
                      className="px-4 py-2"
                    >
                      <Text className="text-sm text-gray-600">Use a different number</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
