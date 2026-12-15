import {
  attachClientPhone,
  loginWithOtpProof,
  pollClientTextIn,
  startClientTextIn,
} from "@/api/clientVerification";
import TextInPanel from "@/components/TextInPanel";
import {useTextIn} from "@/hooks/useTextIn";
import {routeAuthGuardError} from "@/utils/helpers/authGuardErrors";
import {completeClientSignIn, openConfirmContact} from "@/utils/helpers/clientSignIn";
import {
  finishPhoneVerification,
  offerExistingPhoneSignIn,
} from "@/utils/helpers/contactVerification";
import {getDeviceId} from "@/utils/helpers/deviceId";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {router, useLocalSearchParams} from "expo-router";
import {useEffect, useRef} from "react";
import {ActivityIndicator, Pressable, ScrollView, Text, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";

/**
 * Sign in, or (attach) verify the signed-in account's number, by texting a
 * code from that number to FastMet.
 */
export default function ClientTextIn() {
  const params = useLocalSearchParams<{phoneNumber: string; attach?: "1"; next?: "face"}>();
  const attach = params.attach === "1";
  const device = useRef("");
  const started = useRef(false);

  const handleError = (err: unknown) => {
    if (attach && offerExistingPhoneSignIn(err)) return true;
    if (!attach && openConfirmContact(err, params.phoneNumber)) return true;
    return isAxiosError(err) && routeAuthGuardError(err, {deviceId: device.current, phoneNumber: params.phoneNumber});
  };

  const textIn = useTextIn({
    create: async () => {
      device.current = await getDeviceId();
      return startClientTextIn(params.phoneNumber, device.current, attach);
    },
    poll: async (attemptId) => pollClientTextIn(attemptId, await getDeviceId(), attach),
    onVerified: async (verifyToken) => {
      if (!verifyToken) return;
      if (attach) {
        finishPhoneVerification(await attachClientPhone(verifyToken), params.next);
      } else {
        completeClientSignIn(await loginWithOtpProof(verifyToken, await getDeviceId()));
      }
    },
    onError: handleError,
    startFailedMessage: attach
      ? "Couldn't create a code. Please try again."
      : "Couldn't create a code. Try again or sign in with your email.",
  });
  const {start} = textIn;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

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
                : "Text the code below to FastMet from this number to sign in. We don't send codes by SMS."}
            </Text>
          </View>
          {textIn.starting && <ActivityIndicator color="#FF8A00" />}
          {textIn.attempt ? (
            <TextInPanel
              key={textIn.attempt.attemptId}
              attempt={textIn.attempt}
              phoneNumber={params.phoneNumber}
              status={textIn.status}
              notice={textIn.notice}
              wrongSender={textIn.hints?.wrongSender}
              wrongWord={textIn.hints?.wrongWord}
              onNewCode={start}
            />
          ) : (
            <View className="gap-3">
              {!!textIn.notice && (
                <View className="flex-row items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <Ionicons name="alert-circle" size={18} color="#DC2626" />
                  <Text accessibilityLiveRegion="polite" className="flex-1 text-sm text-red-700">
                    {textIn.notice}
                  </Text>
                </View>
              )}
              {textIn.stopped && !textIn.starting && (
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
          {textIn.status !== "verified" && (
            attach ? (
              <Pressable onPress={goBack} accessibilityRole="button" className="items-center py-2">
                <Text className="text-sm font-bold text-darkPrimary">Use another number</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => router.replace({pathname: "/(auth)/auth", params: {tab: "email"}})}
                accessibilityRole="button"
                className="items-center py-2"
              >
                <Text className="text-sm font-bold text-darkPrimary">Sign in with email instead</Text>
              </Pressable>
            )
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
