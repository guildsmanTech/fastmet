import {useClientFee} from "@/queries/feeQueries";
import type {ClientFeeStatus} from "@/types/fee";
import {formatPhp} from "@/utils/helpers/feeProof";
import {openFeeScreen} from "@/utils/helpers/fees";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Pressable, Text, View} from "react-native";

const STATUS: Record<ClientFeeStatus, {text: string; action: string | null}> = {
  unpaid: {text: "Unpaid. You can book again once it's paid.", action: "Pay now"},
  pending_review: {text: "We're checking your payment.", action: "View"},
  paid: {text: "Paid. Thank you.", action: null},
  waived: {text: "Waived by FastMet. Nothing to pay.", action: null},
};

/** The fee a report decided, with its live status and a way to pay it. */
export default function FeeLinkCard({feeId, amount}: {feeId: string; amount: number}) {
  const {data} = useClientFee(feeId);
  const status = data?.fee.status ?? "unpaid";
  const {text, action} = STATUS[status];

  return (
    <Pressable
      onPress={() => openFeeScreen(feeId)}
      className="flex-row gap-3 items-center p-4 mb-4 bg-white rounded-xl border border-orange-200 active:bg-orange-50"
    >
      <Ionicons name="receipt-outline" size={22} color="#ED8718" />
      <View className="flex-1">
        <Text className="text-sm font-bold text-gray-900">
          Fee: {formatPhp(amount)}
        </Text>
        <Text className="text-xs text-gray-600">{text}</Text>
      </View>
      {action ? (
        <Text className="text-sm font-bold text-darkPrimary">{action}</Text>
      ) : (
        <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
      )}
    </Pressable>
  );
}
