import {
  attachClientPhone,
  loginWithOtpProof,
  pollClientTextIn,
  startClientTextIn,
  type TextInAttempt,
  type TextInStatus,
} from "@/api/clientVerification";
import TextInPanel from "@/components/TextInPanel";
import {routeAuthGuardError} from "@/utils/helpers/authGuardErrors";
import {completeClientSignIn} from "@/utils/helpers/clientSignIn";
import {
  finishPhoneVerification,
  offerExistingPhoneSignIn,
  verificationError,
} from "@/utils/helpers/contactVerification";
import {getDeviceId} from "@/utils/helpers/deviceId";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {router, useLocalSearchParams} from "expo-router";
import {useCallback, useEffect, useRef, useState} from "react";
import {ActivityIndicator, AppState, Pressable, ScrollView, Text, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";

export default function ClientTextIn() {
  const params = useLocalSearchParams<{phoneNumber: string; attach?: "1"; next?: "face"}>();
  const attach = params.attach === "1";
  const [attempt, setAttempt] = useState<TextInAttempt | null>(null);
  const [device, setDevice] = useState("");
  const [status, setStatus] = useState<TextInStatus["status"]>("pending");
  const [hints, setHints] = useState<Pick<TextInStatus, "wrongSender" | "wrongWord"> | null>(null);
  const [notice, setNotice] = useState("");
  const [stopped, setStopped] = useState(false);
  const [starting, setStarting] = useState(false);
  const started = useRef(false);

  const start = useCallback(async () => {
    setStarting(true);
    setNotice("");
    setAttempt(null);
    setStatus("pending");
    setHints(null);
    setStopped(false);
    try {
      const deviceId = await getDeviceId();
      setDevice(deviceId);
      setAttempt(await startClientTextIn(params.phoneNumber, deviceId, attach));
    } catch (err) {
      if (attach) offerExistingPhoneSignIn(err);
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
            setStatus("verified");
            setNotice("");
            if (attach) {
              const verified = await attachClientPhone(result.verifyToken, "text-in");
              if (cancelled) return;
              finishPhoneVerification(verified, params.next);
            } else {
              const login = await loginWithOtpProof(result.verifyToken, device);
              if (cancelled) return;
              completeClientSignIn(login);
            }
            setStopped(true);
            return;
          }
          if (result.status === "expired" || result.status === "failed") {
            setStatus(result.status);
            setNotice(result.reason ?? "");
            setStopped(true);
            return;
          }
          setHints({wrongSender: result.wrongSender, wrongWord: result.wrongWord});
          setNotice("");
        } catch (err) {
          if (cancelled) return;
          const httpStatus = isAxiosError(err) ? err.response?.status : undefined;
          if (httpStatus && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429) {
            if (attach) offerExistingPhoneSignIn(err);
            if (!isAxiosError(err) || !routeAuthGuardError(err, {deviceId: device, phoneNumber: params.phoneNumber})) {
              setNotice(verificationError(err, "Couldn't complete verification. Request a new code."));
            }
            setStatus("failed");
            setStopped(true);
            return;
          }
          setNotice("Couldn't complete verification yet. We'll try again.");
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
      <Pressable
        className="self-start p-4"
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={26} color="#FFA840" />
      </Pressable>
      <ScrollView contentContainerStyle={{flexGrow: 1, justifyContent: "center"}}>
        <View className="gap-6 px-6 pb-6">
          <View className="items-center gap-3">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-orange-100">
              <Ionicons name="chatbubble-ellipses-outline" size={30} color="#FF8A00" />
            </View>
            <Text accessibilityRole="header" className="text-center text-2xl font-montserrat-bold text-gray-900">
              Text us a code
            </Text>
            <Text className="text-center text-sm leading-5 text-gray-500">
              {attach
                ? "Text the code below to FastMet to verify your mobile number."
                : "Not getting our SMS? Text the code below to FastMet to sign in."}
            </Text>
          </View>
          {starting && <ActivityIndicator color="#FF8A00" />}
          {attempt ? (
            <TextInPanel
              key={attempt.attemptId}
              attempt={attempt}
              phoneNumber={params.phoneNumber}
              status={status}
              notice={notice}
              wrongSender={hints?.wrongSender}
              wrongWord={hints?.wrongWord}
              onNewCode={start}
            />
          ) : (
            <View className="gap-3">
              {!!notice && (
                <View className="flex-row items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <Ionicons name="alert-circle" size={18} color="#DC2626" />
                  <Text accessibilityLiveRegion="polite" className="flex-1 text-sm text-red-700">
                    {notice}
                  </Text>
                </View>
              )}
              {stopped && !starting && (
                <Pressable
                  onPress={start}
                  accessibilityRole="button"
                  className="items-center rounded-xl bg-lightPrimary py-4 active:bg-darkPrimary"
                >
                  <Text className="font-bold text-white">Try again</Text>
                </Pressable>
              )}
            </View>
          )}
          {status !== "verified" && (
            <Pressable onPress={goBack} accessibilityRole="button" className="items-center py-2">
              <Text className="text-sm font-bold text-darkPrimary">Use another method</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
