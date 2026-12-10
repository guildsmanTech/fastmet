import type {ClientFee} from "@/types/fee";
import {formatPhp} from "@/utils/helpers/feeProof";
import {openFeeScreen} from "@/utils/helpers/fees";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Modal, Platform, Pressable, Text, View} from "react-native";

/**
 * Shown instead of booking while the client (or a linked account) owes a
 * client fee (cargo misdeclaration or re-pin). The server refuses the
 * booking too (FEE_UNPAID).
 */
const FeeDueModal = ({
  fee,
  onClose,
}: {
  fee: (Pick<ClientFee, "id" | "amount" | "status"> & {kind?: ClientFee["kind"]}) | null;
  onClose: () => void;
}) => {
  const checking = fee?.status === "pending_review";

  return (
    <Modal
      visible={!!fee}
      statusBarTranslucent
      transparent
      onRequestClose={onClose}
      animationType="fade"
    >
      <View className="flex-1 justify-center items-center bg-black/50">
        <View className="relative gap-5 items-center p-6 w-4/5 bg-white rounded-xl">
          <Pressable
            className="absolute top-4 right-4"
            onPress={onClose}
            hitSlop={20}
          >
            <Ionicons
              name="close"
              size={Platform.OS === "ios" ? 34 : 28}
              color="#FFA840"
            />
          </Pressable>

          <View className="justify-center items-center w-20 h-20 rounded-full bg-lightPrimary/15">
            <Ionicons
              name={checking ? "time-outline" : "receipt-outline"}
              size={40}
              color="#FFA840"
            />
          </View>

          <Text className="text-lg font-bold text-center text-secondary">
            {checking ? "We're checking your payment" : "You have a fee to pay"}
          </Text>

          <Text className="text-sm text-center text-gray-600">
            {fee
              ? checking
                ? `You can book again once we confirm your ${formatPhp(fee.amount)} payment. We'll notify you.`
                : fee.kind === "wrong_pin"
                  ? `You have a ${formatPhp(fee.amount)} re-pin fee for the extra distance your driver went. Pay it to book again.`
                  : `A driver's trip was wasted because an item wasn't as declared. Pay the ${formatPhp(fee.amount)} fee to book again.`
              : ""}
          </Text>

          {fee && (
            <Pressable
              onPress={() => {
                onClose();
                openFeeScreen(fee.id);
              }}
              className="mt-2 w-full rounded-lg bg-lightPrimary"
              style={{paddingBlock: Platform.OS === "ios" ? 14 : 12}}
            >
              <Text className="font-semibold text-center text-white">
                {checking ? "View payment" : "Pay fee"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default FeeDueModal;
