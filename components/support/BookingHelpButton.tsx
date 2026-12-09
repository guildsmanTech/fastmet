import { useAuth } from "@/hooks/useAuth";
import { useSupportSummary } from "@/queries/supportQueries";
import { openSupportChat } from "@/utils/helpers/openSupportChat";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, Text } from "react-native";

/**
 * "Get help with this booking": opens the FastMet Support chat with the
 * booking attached, so the CSR sees it right away. Hidden when support chat
 * isn't available to this client. `onBeforeOpen` closes the surrounding modal.
 */
export default function BookingHelpButton({
  bookingId,
  bookingRef,
  onBeforeOpen,
  className = "mx-4",
}: {
  bookingId: string;
  bookingRef?: string | null;
  onBeforeOpen?: () => void;
  className?: string;
}) {
  const { isLoggedIn } = useAuth();
  const { data: summary } = useSupportSummary(isLoggedIn);
  if (!summary?.eligible || !bookingId) return null;

  return (
    <Pressable
      className={`flex-row items-center justify-center gap-2 py-3 rounded-lg border border-lightPrimary active:bg-orange-50 ${className}`}
      onPress={() => {
        onBeforeOpen?.();
        openSupportChat({ bookingId, bookingRef: bookingRef ?? "" });
      }}
      accessibilityRole="button"
      accessibilityLabel="Get help with this booking from FastMet Support"
    >
      <Ionicons name="headset-outline" size={20} color="#ED8718" />
      <Text className="text-base font-semibold text-darkPrimary">
        Get help with this booking
      </Text>
    </Pressable>
  );
}
