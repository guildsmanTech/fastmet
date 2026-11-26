import WaitingFeeNotice from "@/components/WaitingFeeNotice";
import type {WaitingFeeTerms} from "@/types/book";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Modal, Pressable, Text, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

interface ConfirmBookingModalProps {
  visible: boolean;
  /** What the client pays (after any voucher). */
  amountToPay: number;
  paymentMethod: "cash" | "gcash";
  waitingFeeTerms: WaitingFeeTerms | null | undefined;
  paidBy?: "sender" | "receiver";
  onClose: () => void;
  onConfirm: () => void;
}

const PAYMENT_LABEL: Record<ConfirmBookingModalProps["paymentMethod"], string> =
  {
    cash: "Cash",
    gcash: "GCash",
  };

/**
 * Last step before "Book Now" sends the booking: the amount, how it's paid,
 * and the waiting fee this booking will carry.
 */
export default function ConfirmBookingModal({
  visible,
  amountToPay,
  paymentMethod,
  waitingFeeTerms,
  paidBy,
  onClose,
  onConfirm,
}: ConfirmBookingModalProps) {
  const inset = useSafeAreaInsets();

  return (
    <Modal
      transparent
      animationType="slide"
      statusBarTranslucent
      visible={visible}
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/50">
        <View
          className="p-6 bg-white rounded-t-3xl"
          style={{paddingBottom: inset.bottom + 20}}
        >
          <View className="items-center mb-4">
            <View className="justify-center items-center w-14 h-14 bg-orange-100 rounded-full">
              <Ionicons name="cube-outline" size={28} color="#ED8718" />
            </View>
          </View>

          <Text className="text-xl font-bold text-center text-neutral-900">
            Confirm your booking
          </Text>

          <View className="gap-2 p-4 mt-4 rounded-2xl bg-neutral-100">
            <View className="flex-row justify-between">
              <Text className="text-sm text-neutral-500">Amount to pay</Text>
              <Text className="text-sm font-bold text-neutral-900">
                Php {amountToPay.toFixed(2)}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-neutral-500">Payment</Text>
              <Text className="text-sm font-bold text-neutral-900">
                {PAYMENT_LABEL[paymentMethod]}
              </Text>
            </View>
          </View>

          <View className="mt-3">
            <WaitingFeeNotice terms={waitingFeeTerms} paidBy={paidBy} />
          </View>

          <View className="flex-row gap-3 mt-5">
            <Pressable
              onPress={onClose}
              className="flex-1 py-3 rounded-xl bg-neutral-200 active:opacity-80"
            >
              <Text className="font-semibold text-center text-neutral-800">
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              className="flex-1 py-3 rounded-xl bg-lightPrimary active:bg-darkPrimary"
            >
              <Text className="font-semibold text-center text-white">
                Book Now
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
