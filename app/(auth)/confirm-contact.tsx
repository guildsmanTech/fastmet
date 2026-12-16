import {
  answerConfirmContact,
  completeConfirmAlternate,
  pollConfirmAlternate,
  rejectConfirmContact,
  startConfirmAlternate,
  verifyConfirmAlternateEmail,
} from "@/api/clientVerification";
import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import TextInPanel from "@/components/TextInPanel";
import {Countdown} from "@/components/Timers";
import {useTextIn} from "@/hooks/useTextIn";
import {SUPPORT_EMAIL} from "@/utils/constants";
import {routeAuthGuardError} from "@/utils/helpers/authGuardErrors";
import {completeClientSignIn} from "@/utils/helpers/clientSignIn";
import {
  lockWaitText,
  normalizeConfirmPhone,
  parseConfirmChallengeParams,
  readConfirmFailure,
} from "@/utils/helpers/confirmContact";
import {verificationError} from "@/utils/helpers/contactVerification";
import {getDeviceId} from "@/utils/helpers/deviceId";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {router, useLocalSearchParams} from "expo-router";
import {useEffect, useState} from "react";
import {ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, TextInput, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {supportMailto} from "@/utils/helpers/supportEmail";

const RESEND_SECONDS = 60;

/**
 * Sign-in confirm step (409 CONFIRM_CONTACT). The contact just proven is
 * only typed on an account that has another verified contact: the person
 * types that contact, proves it (a text from the number on the account, or
 * a code to its email), or says it isn't their account.
 */
export default function ConfirmContact() {
  const params = useLocalSearchParams<Record<string, string>>();
  const [challenge] = useState(() => parseConfirmChallengeParams(params));
  const proven = typeof params.proven === "string" ? params.proven : "";
  const needsPhone = challenge?.needs === "phone";

  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(challenge?.attemptsLeft ?? 0);
  const [lockSeconds, setLockSeconds] = useState(challenge?.lockedForSeconds ?? 0);
  const [mode, setMode] = useState<"answer" | "text-in" | "email">("answer");
  const [textFrom, setTextFrom] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [canResend, setCanResend] = useState(false);
  const [resendKey, setResendKey] = useState(0);
  const locked = lockSeconds > 0;

  useEffect(() => {
    if (!challenge) router.replace("/(auth)/auth");
  }, [challenge]);

  // Typing opens again when the server's lock ends.
  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = setTimeout(() => setLockSeconds(0), lockSeconds * 1000);
    return () => clearTimeout(timer);
  }, [lockSeconds]);

  const startAgain = () => router.replace({pathname: "/(auth)/auth", params: needsPhone ? {tab: "email"} : {}});

  /** True when the error was shown or led elsewhere. */
  const handleFailure = (err: unknown, deviceId: string): boolean => {
    const failure = readConfirmFailure(err);
    if (failure?.kind === "mismatch") {
      setAttemptsLeft(failure.attemptsLeft);
      setError(failure.message);
      return true;
    }
    if (failure?.kind === "locked") {
      setAttemptsLeft(0);
      setLockSeconds(failure.lockedForSeconds);
      setError("");
      return true;
    }
    if (failure?.kind === "expired") {
      Alert.alert("Sign-in expired", "Please start signing in again.", [{text: "OK", onPress: startAgain}]);
      return true;
    }
    if (isAxiosError(err) && routeAuthGuardError(err, {deviceId})) return true;
    return false;
  };

  const run = async (action: (deviceId: string) => Promise<void>, fallback: string) => {
    if (busy || !challenge) return;
    setBusy(true);
    setError("");
    let deviceId = "";
    try {
      deviceId = await getDeviceId();
      await action(deviceId);
    } catch (err) {
      if (!handleFailure(err, deviceId)) setError(verificationError(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const textIn = useTextIn({
    create: async () => {
      const started = await startConfirmAlternate(challenge!.challengeId, await getDeviceId());
      if (started.method !== "text-in") throw new Error("Unexpected proof method");
      setTextFrom(started.phoneNumber);
      return started;
    },
    poll: async (attemptId) => pollConfirmAlternate(attemptId, await getDeviceId()),
    onVerified: async () => {
      completeClientSignIn(await completeConfirmAlternate(challenge!.challengeId, await getDeviceId()));
    },
    onError: (err) => {
      // Synchronous: the device id is only needed for a claimed device.
      const failure = readConfirmFailure(err);
      if (failure?.kind === "expired") {
        Alert.alert("Sign-in expired", "Please start signing in again.", [{text: "OK", onPress: startAgain}]);
        return true;
      }
      return isAxiosError(err) && routeAuthGuardError(err);
    },
    startFailedMessage: "Couldn't create a code. Please try again.",
  });

  if (!challenge) return null;

  const normalized = needsPhone ? normalizeConfirmPhone(value) : value.trim().toLowerCase();
  const answerValid = needsPhone ? !!normalized : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized ?? "");
  const contactWord = needsPhone ? "number" : "email";
  const provenWord = needsPhone ? "email" : "number";

  const answer = () =>
    run(async (deviceId) => {
      completeClientSignIn(await answerConfirmContact(challenge.challengeId, deviceId, normalized ?? ""));
    }, "Couldn't check that. Please try again.");

  const sendEmailCode = () =>
    run(async (deviceId) => {
      const started = await startConfirmAlternate(challenge.challengeId, deviceId);
      if (started.method !== "email") throw new Error("Unexpected proof method");
      setMaskedEmail(started.maskedEmail);
      setEmailCode("");
      setCanResend(false);
      setResendKey((key) => key + 1);
      setMode("email");
    }, "Couldn't send the code. Please try again.");

  const verifyEmailCode = () =>
    run(async (deviceId) => {
      completeClientSignIn(await verifyConfirmAlternateEmail(challenge.challengeId, deviceId, emailCode));
    }, "Couldn't check the code. Please try again.");

  const notMine = () => {
    Alert.alert(
      "Use a separate account?",
      `${proven || `This ${provenWord}`} will be removed from that account, and you'll continue with it on a separate account. If you don't have one yet, it will be new and empty.`,
      [
        {text: "Cancel", style: "cancel"},
        {
          text: "Continue",
          style: "destructive",
          onPress: () =>
            void run(async (deviceId) => {
              completeClientSignIn(await rejectConfirmContact(challenge.challengeId, deviceId));
            }, "Couldn't continue. Please try again."),
        },
      ],
    );
  };

  const hint = challenge.hint ? ` (${challenge.hint})` : "";

  return (
    <SafeAreaView className="flex-1 bg-white">
      <Pressable
        className="self-start p-4"
        onPress={startAgain}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={26} color="#FFA840" />
      </Pressable>
      <CustomKeyAvoidingView>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow: 1, justifyContent: "center"}}>
          <View className="gap-4 px-6 pb-6">
            <Text accessibilityRole="header" className="text-2xl font-bold text-gray-900">
              {needsPhone ? "Confirm your mobile number" : "Confirm your email"}
            </Text>
            <Text className="text-sm leading-5 text-gray-700">
              {needsPhone
                ? `This email is on a FastMet account with a mobile number${hint}. Enter that number to sign in. This also verifies your email.`
                : `This number was added to a FastMet account that has an email${hint}. Enter that email to sign in. This also verifies your number.`}
            </Text>

            {mode === "answer" && (
              locked ? (
                <View className="flex-row gap-2 rounded-xl border border-yellow-300 bg-yellow-50 p-3">
                  <Ionicons name="lock-closed" size={18} color="#D97706" />
                  <Text accessibilityLiveRegion="polite" className="flex-1 text-sm leading-5 text-yellow-800">
                    Too many wrong tries. You can type it again in {lockWaitText(lockSeconds)}.
                    {challenge.alternate ? " You can still prove it below." : ""}
                  </Text>
                </View>
              ) : (
                <>
                  <View className="flex-row items-center rounded-xl border border-gray-200 bg-gray-100 px-4">
                    {needsPhone && <Text className="mr-2 font-semibold text-gray-700">+63</Text>}
                    <TextInput
                      value={value}
                      onChangeText={(text) => {
                        setValue(needsPhone ? text.replace(/[^\d+\s-]/g, "").slice(0, 16) : text);
                        setError("");
                      }}
                      editable={!busy}
                      autoCapitalize="none"
                      keyboardType={needsPhone ? "phone-pad" : "email-address"}
                      autoComplete={needsPhone ? "tel-national" : "email"}
                      accessibilityLabel={needsPhone ? "Mobile number on the account" : "Email on the account"}
                      placeholder={needsPhone ? "917 123 4567" : "Email address"}
                      placeholderTextColor="#9CA3AF"
                      className="flex-1 py-4 text-base text-gray-900"
                    />
                  </View>
                  {attemptsLeft > 0 && attemptsLeft < 3 && !error && (
                    <Text className="text-sm text-gray-600">
                      {attemptsLeft} {attemptsLeft === 1 ? "try" : "tries"} left.
                    </Text>
                  )}
                  <Pressable
                    onPress={() => void answer()}
                    disabled={!answerValid || busy}
                    accessibilityRole="button"
                    className={`items-center rounded-lg bg-lightPrimary py-4 ${answerValid && !busy ? "active:bg-darkPrimary" : "opacity-50"}`}
                  >
                    {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text className="font-bold text-white">Continue</Text>}
                  </Pressable>
                </>
              )
            )}

            {mode === "text-in" && (
              textIn.attempt ? (
                <TextInPanel
                  key={textIn.attempt.attemptId}
                  attempt={textIn.attempt}
                  phoneNumber={textFrom}
                  status={textIn.status}
                  notice={textIn.notice}
                  wrongSender={textIn.hints?.wrongSender}
                  wrongWord={textIn.hints?.wrongWord}
                  onNewCode={textIn.start}
                />
              ) : textIn.starting ? (
                <ActivityIndicator color="#FF8A00" />
              ) : (
                <Pressable onPress={textIn.start} accessibilityRole="button" className="items-center rounded-xl bg-lightPrimary py-4 active:bg-darkPrimary">
                  <Text className="font-bold text-white">Try again</Text>
                </Pressable>
              )
            )}

            {mode === "email" && (
              <>
                <Text className="text-sm text-gray-700">Enter the 6-digit code sent to {maskedEmail}.</Text>
                <TextInput
                  value={emailCode}
                  onChangeText={(text) => {
                    setEmailCode(text.replace(/\D/g, "").slice(0, 6));
                    setError("");
                  }}
                  editable={!busy}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  accessibilityLabel="Email code"
                  placeholder="6-digit code"
                  placeholderTextColor="#9CA3AF"
                  className="rounded-xl border border-gray-200 bg-gray-100 px-4 py-4 text-center text-lg tracking-[8px] text-gray-900"
                />
                <Pressable
                  onPress={() => void verifyEmailCode()}
                  disabled={emailCode.length !== 6 || busy}
                  accessibilityRole="button"
                  className={`items-center rounded-lg bg-lightPrimary py-4 ${emailCode.length === 6 && !busy ? "active:bg-darkPrimary" : "opacity-50"}`}
                >
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text className="font-bold text-white">Verify and sign in</Text>}
                </Pressable>
                {canResend ? (
                  <Pressable onPress={() => void sendEmailCode()} disabled={busy} accessibilityRole="button" className="items-center py-2">
                    <Text className="font-semibold text-darkPrimary">Send a new code</Text>
                  </Pressable>
                ) : (
                  <View className="flex-row items-center justify-center gap-1.5">
                    <Text className="text-sm text-gray-600">New code available in</Text>
                    <Countdown key={resendKey} seconds={RESEND_SECONDS} onExpire={() => setCanResend(true)} className="text-sm text-gray-600" />
                  </View>
                )}
              </>
            )}

            {!!error && (
              <Text accessibilityLiveRegion="polite" className="text-sm text-red-700">{error}</Text>
            )}

            <View className="gap-1 pt-2">
              {mode !== "answer" && !locked && (
                <Pressable onPress={() => { setError(""); setMode("answer"); }} disabled={busy} accessibilityRole="button" className="items-center py-2">
                  <Text className="font-semibold text-darkPrimary">Type the {contactWord} instead</Text>
                </Pressable>
              )}
              {mode !== "text-in" && challenge.alternate === "text-in" && (
                <Pressable
                  onPress={() => {
                    setError("");
                    setMode("text-in");
                    if (!textIn.attempt) void textIn.start();
                  }}
                  disabled={busy}
                  accessibilityRole="button"
                  className="items-center py-2"
                >
                  <Text className="font-semibold text-darkPrimary">Text from that number instead</Text>
                </Pressable>
              )}
              {mode !== "email" && challenge.alternate === "email" && (
                <Pressable onPress={() => void sendEmailCode()} disabled={busy} accessibilityRole="button" className="items-center py-2">
                  <Text className="font-semibold text-darkPrimary">Email me a code instead</Text>
                </Pressable>
              )}
              <Pressable onPress={notMine} disabled={busy} accessibilityRole="button" className="items-center py-2">
                <Text className="text-sm font-semibold text-gray-700">This isn&apos;t my account</Text>
              </Pressable>
              <Pressable
                onPress={() => void Linking.openURL(supportMailto("Help signing in")).catch(() => Alert.alert("Contact support", SUPPORT_EMAIL))}
                accessibilityRole="button"
                className="items-center py-2"
              >
                <Text className="text-xs text-gray-500">Can&apos;t do any of these? Contact {SUPPORT_EMAIL}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
}
