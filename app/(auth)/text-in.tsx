import {
  attachClientPhone,
  loginWithOtpProof,
  pollClientTextIn,
  startClientTextIn,
  TextInAttempt,
} from "@/api/clientVerification";
import {Countdown} from "@/components/Timers";
import {useAppStore} from "@/store/useAppStore";
import {routeAuthGuardError} from "@/utils/helpers/authGuardErrors";
import {completeClientSignIn} from "@/utils/helpers/clientSignIn";
import {finishContactVerification, verificationError} from "@/utils/helpers/contactVerification";
import {getDeviceId} from "@/utils/helpers/deviceId";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import * as Clipboard from "expo-clipboard";
import {router, useLocalSearchParams} from "expo-router";
import {useCallback, useEffect, useRef, useState} from "react";
import {ActivityIndicator, AppState, Linking, Platform, Pressable, Text, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";

export default function ClientTextIn() {
  const params = useLocalSearchParams<{phoneNumber: string; attach?: "1"; next?: "face"}>();
  const attach = params.attach === "1";
  const [attempt, setAttempt] = useState<TextInAttempt | null>(null);
  const [device, setDevice] = useState("");
  const [notice, setNotice] = useState("");
  const [stopped, setStopped] = useState(false);
  const [starting, setStarting] = useState(false);
  const started = useRef(false);

  const start = useCallback(async () => {
    setStarting(true);
    setNotice("");
    setAttempt(null);
    setStopped(false);
    try {
      const deviceId = await getDeviceId();
      setDevice(deviceId);
      setAttempt(await startClientTextIn(params.phoneNumber, deviceId, attach));
    } catch (err) {
      if (!isAxiosError(err) || !routeAuthGuardError(err, {phoneNumber: params.phoneNumber})) {
        setNotice(verificationError(err, "Couldn't create a code. Try again or use SMS."));
      }
      setStopped(true);
    } finally {
      setStarting(false);
    }
  }, [attach, params.phoneNumber]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  useEffect(() => {
    if (!attempt || stopped) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll(attemptId: string) {
      if (AppState.currentState === "active") {
        try {
          const result = await pollClientTextIn(attemptId, device, attach);
          if (cancelled) return;
          if (result.status === "verified" && result.verifyToken) {
            if (attach) {
              const verified = await attachClientPhone(result.verifyToken, "text-in");
              if (cancelled) return;
              useAppStore.getState().setAuthData(verified);
              finishContactVerification(params.next);
            } else {
              const login = await loginWithOtpProof(result.verifyToken, device);
              if (cancelled) return;
              completeClientSignIn(login);
            }
            setStopped(true);
            return;
          }
          if (result.status === "expired" || result.status === "failed") {
            setNotice(result.reason ?? "This code has expired. Request a new code.");
            setStopped(true);
            return;
          }
          if (result.wrongSender) {
            setNotice("Send the text from the mobile number you entered.");
          } else if (result.wrongWord) {
            setNotice("Send the full message shown below.");
          } else {
            setNotice("");
          }
        } catch (err) {
          if (cancelled) return;
          const status = isAxiosError(err) ? err.response?.status : undefined;
          if (status && status >= 400 && status < 500 && status !== 429) {
            if (!isAxiosError(err) || !routeAuthGuardError(err, {deviceId: device, phoneNumber: params.phoneNumber})) {
              setNotice(verificationError(err, "Couldn't complete verification. Request a new code."));
            }
            setStopped(true);
            return;
          }
          setNotice("Couldn't check your text yet. We'll try again.");
        }
      }
      if (!cancelled) timer = setTimeout(() => void poll(attemptId), 3000);
    }

    void poll(attempt.attemptId);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [attempt, attach, device, params.next, params.phoneNumber, stopped]);

  const goBack = () => {
    if (attach) {
      router.replace({pathname: "/(auth)/verify-contact", params: {kind: "phone", next: params.next}});
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/auth");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      <Pressable className="self-start p-4" onPress={goBack} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color="#FFA840" />
      </Pressable>
      <View className="flex-1 justify-center gap-5 px-6">
        <Text className="text-3xl font-bold text-gray-900">Text a code to FastMet</Text>
        {starting && <ActivityIndicator color="#FF8A00" />}
        {attempt && !stopped && (
          <>
            <Text className="text-base text-gray-700">
              Send this message to {attempt.toNumber} from your registered SIM. The app will continue when it receives the text.
            </Text>
            <Pressable
              className="rounded-xl border border-gray-200 bg-gray-50 p-4"
              onPress={() => Clipboard.setStringAsync(attempt.message).then(() => setNotice("Message copied."))}
              accessibilityLabel="Copy message"
            >
              <Text className="font-semibold text-gray-900">{attempt.message}</Text>
              <Text className="text-sm text-gray-600">Tap to copy</Text>
            </Pressable>
            <Countdown
              key={attempt.attemptId}
              seconds={attempt.expiresInSeconds}
              onExpire={() => setNotice("Checking whether your text arrived before the code expired.")}
              className="text-sm text-gray-600"
            />
            <Pressable
              onPress={() => {
                const separator = Platform.OS === "ios" ? "&" : "?";
                Linking.openURL("sms:" + attempt.smsTo + separator + "body=" + encodeURIComponent(attempt.message))
                  .catch(() => setNotice("Open Messages and send the message shown above."));
              }}
              className="items-center rounded-lg bg-lightPrimary py-4"
            >
              <Text className="font-semibold text-white">Open Messages</Text>
            </Pressable>
          </>
        )}
        {!!notice && <Text accessibilityLiveRegion="polite" className="text-sm text-gray-700">{notice}</Text>}
        {stopped && !starting && (
          <Pressable onPress={start} className="items-center rounded-lg bg-lightPrimary py-4">
            <Text className="font-semibold text-white">Request a new code</Text>
          </Pressable>
        )}
        <Pressable onPress={goBack} className="items-center py-2">
          <Text className="font-semibold text-darkPrimary">Use another method</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
