import {sendLoginEmailCode} from "@/api/clientVerification";
import {verificationError, verificationErrorCode} from "@/utils/helpers/contactVerification";
import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import LogoWithText from "@/components/LogoWithText";
import { useAppStore } from "@/store/useAppStore";
import { handleSendOtpError, routeAuthGuardError } from "@/utils/helpers/authGuardErrors";
import { getDeviceId } from "@/utils/helpers/deviceId";
import { SEND_OTP_TIMEOUT_MS } from "@/utils/helpers/network";
import { Ionicons } from "@expo/vector-icons";
import axios from "axios";
import { Link, router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { RESEND_KEY, RESEND_TIMEOUT_SECONDS } from "./otp";

const Auth = () => {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [byEmail, setByEmail] = useState(false);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const valid = byEmail ? validEmail : /^9\d{9}$/.test(phoneNumber);
  const setLoading = useAppStore((s) => s.setLoading);
  const loading = useAppStore((s) => s.isLoading);

  const handleSignIn = async () => {
    const formattedPhoneNumber = `63${phoneNumber}`;
    const deviceId = await getDeviceId();

    try {
      setLoading(true);
      if (byEmail) {
        const destination = email.trim().toLowerCase();
        await sendLoginEmailCode(destination, deviceId);
        await SecureStore.setItemAsync(`${RESEND_KEY}_email`, String(Date.now() + RESEND_TIMEOUT_SECONDS * 1000));
        router.push({pathname: "/(auth)/otp", params: {method: "email", destination}});
        return;
      }
      const res = await axios.post(
        `${process.env.EXPO_PUBLIC_BASE_URL}/api/auth/send-otp-client`,
        {
          phoneNumber: formattedPhoneNumber,
          deviceId,
        },
        // The server sends the SMS before answering.
        {timeout: SEND_OTP_TIMEOUT_MS},
      );

      if (res.data.success) {
        useAppStore.getState().setAuthData({
          phoneNumber: formattedPhoneNumber,
        });

        const availableAt = Date.now() + RESEND_TIMEOUT_SECONDS * 1000;
        await SecureStore.setItemAsync(RESEND_KEY, String(availableAt));
        router.replace("/(auth)/otp");
      }
    } catch (error: any) {
      if (byEmail) {
        if (verificationErrorCode(error) === "EMAIL_NOT_VERIFIED") {
          Alert.alert(
            "Verify your email",
            verificationError(error, "Sign in by phone to verify this email."),
            [
              {text: "Cancel", style: "cancel"},
              {text: "Use mobile number", onPress: () => setByEmail(false)},
            ],
          );
        } else if (!routeAuthGuardError(error, {deviceId})) {
          Alert.alert("Couldn't send code", verificationError(error, "Please try again."));
        }
        return;
      }
      handleSendOtpError(
        error,
        {deviceId, phoneNumber: formattedPhoneNumber},
        {onRetry: handleSignIn},
      );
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
        <View className="justify-center flex-1 gap-10 px-6 pt-6">
          <LogoWithText />

          <View className="gap-4">
            <View className="flex-row gap-3">
              <Pressable
                onPress={() => setByEmail(false)}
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
              <TextInput
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                accessibilityLabel="Email address"
                placeholder="Enter email address"
                placeholderTextColor="#9CA3AF"
                className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-4 text-gray-800"
              />
            ) : (
              <View className="flex-row items-center rounded-lg border border-gray-200 bg-gray-100 px-3">
                <Text className="mr-2 border-r-2 border-lightPrimary pr-2 text-gray-600">+63</Text>
                <TextInput
                  value={phoneNumber}
                  onChangeText={(value) => setPhoneNumber(value.replace(/\D/g, "").replace(/^(?:63|0)/, "").slice(0, 10))}
                  keyboardType="phone-pad"
                  autoComplete="tel-national"
                  accessibilityLabel="Mobile number"
                  placeholder="Enter mobile number"
                  placeholderTextColor="#9CA3AF"
                  className="flex-1 py-4 text-gray-800"
                />
              </View>
            )}

            <Text className="mt-4 text-sm text-center text-gray-600">
              By signing in, you agree to FastMet&apos;s{" "}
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
              disabled={!valid || loading}
              className={`mt-4 py-4 rounded-lg bg-lightPrimary items-center justify-center active:bg-darkPrimary ${
                valid ? "" : "opacity-70"
              }`}
              style={{ height: Platform.OS === "ios" ? 50 : 46 }}
              onPress={handleSignIn}
            >
              <Text className="font-semibold text-center text-white">
                {byEmail ? "Send email code" : "Send SMS code"}
              </Text>
            </Pressable>
            {!byEmail && (
              <Pressable
                disabled={!valid || loading}
                onPress={() => router.push({
                  pathname: "/(auth)/text-in",
                  params: {phoneNumber: `63${phoneNumber}`},
                })}
                className={`items-center py-2 ${valid ? "" : "opacity-40"}`}
              >
                <Text className="font-semibold text-darkPrimary">Text a code to FastMet</Text>
              </Pressable>
            )}
          </View>
        </View>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
};

export default Auth;
