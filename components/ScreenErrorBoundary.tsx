import {Ionicons} from "@expo/vector-icons";
import * as Sentry from "@sentry/react-native";
import type {ErrorBoundaryProps} from "expo-router";
import {useEffect, useState} from "react";
import {Pressable, Text, View} from "react-native";

type Props = ErrorBoundaryProps & {
  /** Tag on the Sentry event, so reports show which screen failed. */
  screen: string;
  /** Runs before the screen renders again, e.g. to drop cached data that broke it. */
  onReset?: () => Promise<unknown> | void;
};

/**
 * Fallback for a route's `ErrorBoundary` export. A render error then replaces
 * only that screen instead of closing the app. Caught errors are not reported
 * automatically, so this sends them to Sentry.
 */
export default function ScreenErrorBoundary({
  error,
  retry,
  screen,
  onReset,
}: Props) {
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    Sentry.captureException(error, {tags: {errorBoundary: screen}});
  }, [error, screen]);

  const handleRetry = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    try {
      await onReset?.();
    } catch {
      // Render the screen again anyway; it fetches what it needs.
    }
    setIsRetrying(false);
    await retry();
  };

  return (
    <View className="items-center justify-center flex-1 px-8 bg-white">
      <Ionicons name="alert-circle-outline" size={72} color="#9CA3AF" />
      <Text className="mt-4 text-xl font-bold text-center text-gray-800">
        Something went wrong
      </Text>
      <Text className="mt-2 text-base text-center text-gray-500">
        This screen couldn&apos;t load. Please try again.
      </Text>
      <Pressable
        onPress={handleRetry}
        disabled={isRetrying}
        className="px-6 py-3 mt-6 rounded-md bg-lightPrimary active:opacity-80"
      >
        <Text className="font-semibold text-center text-white">
          {isRetrying ? "Please wait..." : "Try again"}
        </Text>
      </Pressable>
    </View>
  );
}
