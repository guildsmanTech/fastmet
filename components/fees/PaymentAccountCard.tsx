import {PaymentAccount} from "@/types/fee";
import {Ionicons} from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import {Image} from "expo-image";
import {useEffect, useState} from "react";
import {Pressable, Text, View} from "react-native";

export const ACCOUNT_KIND_LABEL: Record<PaymentAccount["kind"], string> = {
  bank: "Bank",
  ewallet: "E-wallet",
};

/**
 * One FastMet account to send money to: copy the number or open the QR. With
 * `onSelect`, the card is also where the client says which account they paid.
 * Same card as the driver app's deposit top-up.
 */
export default function PaymentAccountCard({
  account,
  onOpenQr,
  selected = false,
  onSelect,
}: {
  account: PaymentAccount;
  onOpenQr: (account: PaymentAccount) => void;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const details = (
    <View className="flex-row gap-3">
      <View className="flex-1">
        <View className="flex-row items-center gap-2 mb-1">
          <Ionicons
            name={account.kind === "bank" ? "business-outline" : "wallet-outline"}
            size={16}
            color="#6B7280"
          />
          <Text className="text-sm font-bold text-gray-900">
            {account.provider}
          </Text>
          <Text className="text-[11px] text-gray-500">
            {ACCOUNT_KIND_LABEL[account.kind]}
          </Text>
        </View>
        <Text className="text-xs text-gray-500">Account name</Text>
        <Text className="mb-1 text-sm text-gray-800">{account.accountName}</Text>
        {!!account.accountNumber && (
          <>
            <Text className="text-xs text-gray-500">Account number</Text>
            <View className="flex-row items-center gap-2">
              <Text
                className="text-base font-bold tracking-wider text-gray-900"
                selectable
              >
                {account.accountNumber}
              </Text>
              <CopyChip value={account.accountNumber} />
            </View>
          </>
        )}
      </View>

      {!!account.qrImageUrl && (
        <Pressable
          onPress={() => onOpenQr(account)}
          className="items-center"
          accessibilityLabel={`Open ${account.provider} QR code`}
        >
          <Image
            source={{uri: account.qrImageUrl}}
            style={{width: 84, height: 84, borderRadius: 8}}
            contentFit="contain"
          />
          <Text className="mt-1 text-[11px] font-semibold text-[#D97706]">
            Tap to open QR
          </Text>
        </Pressable>
      )}
    </View>
  );

  if (!onSelect) {
    return (
      <View className="p-4 bg-white border border-gray-200 rounded-2xl">
        {details}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onSelect}
      accessibilityRole="radio"
      accessibilityState={{selected}}
      accessibilityLabel={`I sent the money to ${account.provider}`}
      className={`p-4 border-2 rounded-2xl ${
        selected ? "border-[#FFA840] bg-orange-50" : "border-gray-200 bg-white"
      }`}
    >
      {details}
      <View
        className={`flex-row items-center gap-2 pt-3 mt-3 border-t ${
          selected ? "border-[#FFA840]/30" : "border-gray-100"
        }`}
      >
        <Ionicons
          name={selected ? "radio-button-on" : "radio-button-off"}
          size={18}
          color={selected ? "#FFA840" : "#9CA3AF"}
        />
        <Text
          className={`text-xs font-bold ${
            selected ? "text-[#D97706]" : "text-gray-500"
          }`}
        >
          {selected ? "You sent it here" : "I sent it here"}
        </Text>
      </View>
    </Pressable>
  );
}

export function CopyChip({value, label = "Copy"}: {value: string; label?: string}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      setCopied(true);
    } catch {
      // Nothing to do: the value is on screen and selectable.
    }
  };

  return (
    <Pressable
      onPress={copy}
      hitSlop={8}
      className="flex-row items-center gap-1 px-2 py-1 border border-gray-200 rounded-lg active:bg-gray-50"
    >
      <Ionicons
        name={copied ? "checkmark-outline" : "copy-outline"}
        size={13}
        color={copied ? "#16A34A" : "#6B7280"}
      />
      <Text className={`text-[11px] ${copied ? "text-green-700" : "text-gray-600"}`}>
        {copied ? "Copied" : label}
      </Text>
    </Pressable>
  );
}
