import {sendLoginEmailCode} from "@/api/clientVerification";
import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import LogoWithText from "@/components/LogoWithText";
import {useAllowedDomains} from "@/hooks/useAllowedDomains";
import { useAppStore } from "@/store/useAppStore";
import { routeAuthGuardError } from "@/utils/helpers/authGuardErrors";
import {verificationError} from "@/utils/helpers/contactVerification";
import { getDeviceId } from "@/utils/helpers/deviceId";
import {allowedDomainsMessage, isAllowedEmailDomain} from "@/utils/helpers/emailDomain";
import { Ionicons } from "@expo/vector-icons";
import { Link, router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { RESEND_KEY, RESEND_TIMEOUT_SECONDS } from "./otp";

// Mobile number: the user texts a code to FastMet from that number
// (text-in); FastMet sends no SMS. Email: a code to the inbox.
const Auth = () => {
  const params = useLocalSearchParams<{tab?: "email"}>();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [byEmail, setByEmail] = useState(params.tab === "email");
  const allowedDomains = useAllowedDomains();
  const validEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const domainAllowed = isAllowedEmailDomain(email, allowedDomains);
  const valid = byEmail ? validEmailFormat && domainAllowed : /^9\d{9}$/.test(phoneNumber);
  const setLoading = useAppStore((s) => s.setLoading);
  const loading = useAppStore((s) => s.isLoading);
  const canSubmit = valid && !loading;

  const handleSignIn = async () => {
    if (!canSubmit) return;
    if (!byEmail) {
      router.push({pathname: "/(auth)/text-in", params: {phoneNumber: `63${phoneNumber}`}});
      return;
    }
    let deviceId: string | undefined;
    try {
      setLoading(true);
      deviceId = await getDeviceId();
      const destination = email.trim().toLowerCase();
      await sendLoginEmailCode(destination, deviceId);
      await SecureStore.setItemAsync(`${RESEND_KEY}_email`, String(Date.now() + RESEND_TIMEOUT_SECONDS * 1000));
      router.push({pathname: "/(auth)/otp", params: {method: "email", destination}});
    } catch (error: any) {
      if (!routeAuthGuardError(error, {deviceId})) {
        Alert.alert("Couldn't send code", verificationError(error, "Please try again."));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      {/* iOS has no hardware back button, and after a logout there's no
          screen behind this one to swipe back to. */}
      {Platform.OS === "ios" && (
        <View className="flex-row px-4 pt-2">
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/(drawer)/book");
            }}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={32} color="#FFA840" />
          </Pressable>
        </View>
      )}
      <CustomKeyAvoidingView>
        <View className="justify-center flex-1 gap-16 px-6 pt-6">
          <LogoWithText />

          <View className="gap-4">
            <View className="flex-row gap-3">
              <Pressable
                onPress={() => setByEmail(false)}
                disabled={loading}
                accessibilityRole="tab"
                accessibilityState={{selected: !byEmail}}
                className={`flex-1 flex-row items-center justify-center gap-2 rounded-lg border p-3 ${byEmail ? "border-gray-200" : "border-darkPrimary bg-orange-50"}`}
              >
                <Ionicons
                  name="phone-portrait-outline"
                  size={16}
                  color={byEmail ? "#6B7280" : "#9A3412"}
                />
                <Text className="shrink font-semibold text-gray-800">Mobile number</Text>
              </Pressable>
              <Pressable
                onPress={() => setByEmail(true)}
                disabled={loading}
                accessibilityRole="tab"
                accessibilityState={{selected: byEmail}}
                className={`flex-1 flex-row items-center justify-center gap-2 rounded-lg border p-3 ${byEmail ? "border-darkPrimary bg-orange-50" : "border-gray-200"}`}
              >
                <Ionicons
                  name="mail-outline"
                  size={16}
                  color={byEmail ? "#9A3412" : "#6B7280"}
                />
                <Text className="shrink font-semibold text-gray-800">Email</Text>
              </Pressable>
            </View>
            {byEmail ? (
              <View className="gap-2">
                <View className="flex-row items-center rounded-lg border border-gray-200 bg-gray-100 px-3">
                  <Ionicons name="mail-outline" size={18} color="#6B7280" />
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    accessibilityLabel="Email address"
                    placeholder="you@gmail.com"
                    placeholderTextColor="#9CA3AF"
                    className="ml-2 flex-1 py-0 text-gray-800"
                    style={{height: Platform.OS === "ios" ? 54 : 46}}
                    editable={!loading}
                  />
                </View>
                {validEmailFormat && !domainAllowed && (
                  <Text accessibilityLiveRegion="polite" className="text-xs text-red-600">
                    {allowedDomainsMessage(allowedDomains)}
                  </Text>
                )}
                <Text className="text-xs leading-5 text-gray-500">
                  We&apos;ll email you a 6-digit code.
                </Text>
              </View>
            ) : (
              <View className="gap-2">
                <View className="flex-row items-center rounded-lg border border-gray-200 bg-gray-100 px-3">
                  <Text className="mr-2 border-r-2 border-lightPrimary pr-2 text-gray-600">+63</Text>
                  <TextInput
                    value={phoneNumber}
                    onChangeText={(value) => setPhoneNumber(value.replace(/\D/g, "").replace(/^(?:63|0)/, "").slice(0, 10))}
                    keyboardType="phone-pad"
                    autoComplete="tel-national"
                    accessibilityLabel="Mobile number"
                    placeholder="9123456789"
                    placeholderTextColor="#9CA3AF"
                    className="flex-1 py-0 text-gray-800"
                    style={{height: Platform.OS === "ios" ? 54 : 46}}
                    editable={!loading}
                  />
                </View>
                <Text className="text-xs leading-5 text-gray-500">
                  You&apos;ll text a code to FastMet from this number. Regular SMS rate applies.
                </Text>
              </View>
            )}

            <Text className="mt-4 text-sm text-center text-gray-600">
              By continuing, you agree to FastMet&apos;s{" "}
              <Link href="/(public_screens)/terms&conditions">
                <Text className="font-semibold text-lightPrimary">
                  Terms &amp; Conditions
                </Text>
              </Link>{" "}
              and{" "}
              <Link href="/(public_screens)/privacyPolicy">
                <Text className="font-semibold text-lightPrimary">
                  Privacy Policy
                </Text>
              </Link>
              .
            </Text>

            {/* Button */}
            <Pressable
              disabled={!canSubmit}
              className={`mt-4 rounded-lg bg-lightPrimary items-center justify-center active:bg-darkPrimary ${
                canSubmit ? "" : "opacity-70"
              }`}
              style={{ height: Platform.OS === "ios" ? 50 : 46 }}
              onPress={handleSignIn}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="font-semibold text-center text-white">
                  {byEmail ? "Send email code" : "Continue"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
};

export default Auth;
