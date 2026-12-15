import {fetchAuthMeta} from "@/api/auth";
import {sendVerifyEmailCode} from "@/api/clientVerification";
import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import {useAppStore} from "@/store/useAppStore";
import {verificationError} from "@/utils/helpers/contactVerification";
import {Ionicons} from "@expo/vector-icons";
import {router, useLocalSearchParams} from "expo-router";
import * as SecureStore from "expo-secure-store";
import {useEffect, useState} from "react";
import {Pressable, Text, TextInput, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {RESEND_KEY, RESEND_TIMEOUT_SECONDS} from "./otp";

export default function VerifyContact() {
  const params = useLocalSearchParams<{kind?: "phone" | "email"; next?: "face"}>();
  const byEmail = params.kind === "email";
  const emailVerified = useAppStore((state) => state.emailVerified);
  const changingEmail = byEmail && emailVerified;
  const contactLabel = changingEmail ? "New email address" : byEmail ? "Email address" : "Mobile number";
  const [value, setValue] = useState(() => byEmail && !changingEmail ? useAppStore.getState().email ?? "" : "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const destination = byEmail ? value.trim().toLowerCase() : "63" + value;
  const valid = byEmail ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination) : /^639\d{9}$/.test(destination);

  // Email sign-ups typed a number at sign-up (or pre-registration): offer it.
  useEffect(() => {
    if (byEmail || !useAppStore.getState().token) return;
    let cancelled = false;
    fetchAuthMeta()
      .then((meta) => {
        const pending = meta.pendingPhoneNumber?.replace(/^63/, "") ?? "";
        if (!cancelled && /^9\d{9}$/.test(pending)) {
          setValue((typed) => typed || pending);
        }
      })
      .catch(() => {
        // Nothing to prefill; the user types the number.
      });
    return () => {
      cancelled = true;
    };
  }, [byEmail]);

  const send = async () => {
    if (!valid || loading) return;
    if (!useAppStore.getState().token) {
      router.replace("/(auth)/auth");
      return;
    }
    if (!byEmail) {
      router.replace({pathname: "/(auth)/text-in", params: {phoneNumber: destination, attach: "1", next: params.next}});
      return;
    }
    setLoading(true);
    setError("");
    try {
      await sendVerifyEmailCode(destination);
      await SecureStore.setItemAsync(
        RESEND_KEY + "_verify-email",
        String(Date.now() + RESEND_TIMEOUT_SECONDS * 1000),
      );
      router.replace({pathname: "/(auth)/otp", params: {method: "verify-email", destination, next: params.next}});
    } catch (err) {
      setError(verificationError(err, "Couldn't send the code. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      <Pressable
        className="self-start p-4"
        accessibilityLabel="Back"
        onPress={() => router.canGoBack() ? router.back() : router.replace("/(drawer)/book")}
      >
        <Ionicons name="chevron-back" size={26} color="#FFA840" />
      </Pressable>
      <CustomKeyAvoidingView>
        <View className="flex-1 justify-center gap-4 px-6">
          <Text className="text-3xl font-bold text-gray-900">
            {changingEmail ? "Change your email" : byEmail ? "Verify your email" : "Verify your mobile number"}
          </Text>
          {!byEmail && (
            <Text className="text-sm text-gray-700">
              You&apos;ll text a code to FastMet from this number. If you pre-registered, use the number you pre-registered with.
            </Text>
          )}
          {byEmail && !changingEmail && !!useAppStore.getState().email && (
            <Text className="text-sm text-gray-700">
              Fix the address here if it has a typo, then we&apos;ll send a code to it.
            </Text>
          )}
          <View className="flex-row items-center rounded-lg border border-gray-200 bg-gray-100 px-3">
            {!byEmail && <Text className="mr-2 text-gray-700">+63</Text>}
            <TextInput
              value={value}
              onChangeText={(text) => {
                setValue(byEmail ? text : text.replace(/\D/g, "").replace(/^(?:63|0)/, "").slice(0, 10));
                setError("");
              }}
              autoCapitalize="none"
              keyboardType={byEmail ? "email-address" : "phone-pad"}
              autoComplete={byEmail ? "email" : "tel-national"}
              accessibilityLabel={contactLabel}
              placeholder={contactLabel}
              placeholderTextColor="#9CA3AF"
              className="flex-1 py-4 text-gray-800"
            />
          </View>
          {!!error && <Text accessibilityLiveRegion="polite" className="text-red-700">{error}</Text>}
          <Pressable
            disabled={!valid || loading}
            onPress={send}
            className={"items-center rounded-lg bg-lightPrimary py-4" + (valid && !loading ? "" : " opacity-50")}
          >
            <Text className="font-semibold text-white">{loading ? "Sending…" : byEmail ? "Send code" : "Continue"}</Text>
          </Pressable>
        </View>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
}
