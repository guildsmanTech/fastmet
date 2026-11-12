import type {WaitingFeeTerms} from "@/types/book";
import {
  describeWaitingFeeTerms,
  isValidWaitingFeeTerms,
  receiverPaysDropoffNote,
} from "@/utils/helpers/waitingFee";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Text, View} from "react-native";

/**
 * Shown before "Book Now": the exact waiting fee this booking will carry
 * (from the server quote). Renders nothing when no waiting fee applies.
 */
export default function WaitingFeeNotice({
  terms,
  paidBy,
}: {
  terms: WaitingFeeTerms | null | undefined;
  paidBy?: "sender" | "receiver";
}) {
  if (!isValidWaitingFeeTerms(terms)) return null;
  const receiverNote = receiverPaysDropoffNote(terms, paidBy);

  return (
    <View
      className="flex-row gap-2 px-3 py-2 mb-1 rounded-lg border border-amber-200 bg-amber-50"
      accessibilityRole="text"
    >
      <Ionicons name="time-outline" size={16} color="#B45309" />
      <View className="flex-1">
        <Text className="text-xs font-bold text-amber-800">
          Waiting fee if the driver waits
        </Text>
        <Text className="text-xs text-amber-800">
          {describeWaitingFeeTerms(terms)}
        </Text>
        {receiverNote && (
          <Text className="mt-0.5 text-xs font-semibold text-amber-800">
            {receiverNote}
          </Text>
        )}
      </View>
    </View>
  );
}
