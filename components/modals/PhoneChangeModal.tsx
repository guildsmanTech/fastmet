import {
  confirmPhoneChange,
  sendPhoneChangeEmailCode,
  sendPhoneChangeSmsCode,
} from "@/api/clientVerification";
import {Countdown} from "@/components/Timers";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {useAppStore} from "@/store/useAppStore";
import {verificationError, verificationErrorCode} from "@/utils/helpers/contactVerification";
import {formatPHNumber} from "@/utils/helpers/format";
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

export default function PhoneChangeModal({onClose}: {onClose: () => void}) {
  const email = useAppStore((state) => state.email);
  const currentPhone = useAppStore((state) => state.phoneNumber);
  const [step, setStep] = useState<"number" | "email" | "sms">("number");
  const [number, setNumber] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canResend, setCanResend] = useState(false);
  const [resendKey, setResendKey] = useState(0);
  const waiting = useRef(false);
  const phone = `63${number}`;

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

  const resetCountdown = () => {
    setCanResend(false);
    setResendKey((previous) => previous + 1);
  };

  const sendEmail = async () => {
    await sendPhoneChangeEmailCode(phone);
    setEmailCode("");
    resetCountdown();
    setStep("email");
  };

  const sendSms = async () => {
    await sendPhoneChangeSmsCode(phone, step === "email" ? emailCode : undefined);
    setEmailCode("");
    setSmsCode("");
    resetCountdown();
    setStep("sms");
  };

  const complete = async () => {
    const accountId = useAppStore.getState().id;
    const updated = await confirmPhoneChange(phone, smsCode);
    const store = useAppStore.getState();
    if (store.id === accountId) {
      store.setAuthData({phoneNumber: updated.phoneNumber, phoneVerified: updated.phoneVerified});
      onClose();
      Toast.show({type: "success", text1: "Mobile number updated", topOffset: TOAST_TOP_OFFSET});
    }
  };

  const codeStep = step !== "number";
  const code = step === "email" ? emailCode : smsCode;
  const submit = step === "number" ? sendEmail : step === "email" ? sendSms : complete;
  const valid = codeStep ? /^\d{6}$/.test(code) : /^9\d{9}$/.test(number) && phone !== currentPhone;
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
                {step === "number" ? "Change mobile number" : step === "email" ? "Confirm your email" : "Verify your new mobile number"}
              </Text>
              <Text className="text-sm leading-5 text-gray-700">
                {step === "number" ? "Enter your new number. We'll send a confirmation code to your verified email first." :
                  step === "email" ? `Enter the 6-digit code sent to ${email} to approve this change.` :
                    `Enter the 6-digit SMS code sent to ${formatPHNumber(phone)}.`}
              </Text>

              <View className="flex-row items-center rounded-xl border border-gray-200 bg-gray-100 px-4">
                {!codeStep && <Text className="mr-2 font-semibold text-gray-700">+63</Text>}
                <TextInput
                  key={step}
                  accessibilityLabel={codeStep ? "Verification code" : "New mobile number"}
                  autoComplete={codeStep ? "one-time-code" : "tel-national"}
                  editable={!busy}
                  keyboardType={codeStep ? "number-pad" : "phone-pad"}
                  placeholder={codeStep ? "6-digit code" : "New mobile number"}
                  placeholderTextColor="#6B7280"
                  value={codeStep ? code : number}
                  onChangeText={(text) => {
                    const digits = text.replace(/\D/g, "");
                    setError("");
                    if (step === "number") setNumber(digits.replace(/^(?:63|0)/, "").slice(0, 10));
                    else if (step === "email") setEmailCode(digits.slice(0, 6));
                    else setSmsCode(digits.slice(0, 6));
                  }}
                  className="flex-1 py-4 text-base text-gray-900"
                />
              </View>
              {step === "number" && phone === currentPhone && (
                <Text className="text-sm text-gray-600">Enter a number different from your current one.</Text>
              )}
              {!!error && <Text accessibilityLiveRegion="polite" className="text-sm text-red-700">{error}</Text>}
              <Pressable
                onPress={() => void run(submit)}
                disabled={!valid || busy}
                accessibilityRole="button"
                className={`items-center rounded-lg bg-lightPrimary py-4 ${valid && !busy ? "active:bg-darkPrimary" : "opacity-50"}`}
              >
                {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                  <Text className="font-bold text-white">
                    {step === "number" ? "Send email code" : step === "email" ? "Send SMS code" : "Verify and change number"}
                  </Text>
                )}
              </Pressable>

              {codeStep && (
                <View className="items-center gap-2">
                  {canResend ? (
                    <Pressable
                      onPress={() => void run(step === "email" ? sendEmail : sendSms)}
                      disabled={busy}
                      accessibilityRole="button"
                      className="px-4 py-2"
                    >
                      <Text className="font-semibold text-darkPrimary">Resend {step === "email" ? "email" : "SMS"} code</Text>
                    </Pressable>
                  ) : (
                    <View className="flex-row items-center gap-1.5">
                      <Text className="text-sm text-gray-600">Resend available in</Text>
                      <Countdown key={resendKey} seconds={RESEND_SECONDS} onExpire={() => setCanResend(true)} className="text-sm text-gray-600" />
                    </View>
                  )}
                  <Pressable
                    onPress={() => {
                      setError("");
                      setStep("number");
                    }}
                    disabled={busy}
                    accessibilityRole="button"
                    className="px-4 py-2"
                  >
                    <Text className="text-sm text-gray-600">Use a different number</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
