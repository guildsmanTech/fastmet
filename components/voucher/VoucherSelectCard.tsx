import {IssuedReward} from "@/types/voucher";
import {
  formatCurrency,
  formatExpiryDate,
  getMinAmountLabel,
} from "@/utils/helpers/voucher";
import {Ionicons} from "@expo/vector-icons";
import {ActivityIndicator, Text, View} from "react-native";
import VoucherTicket, {
  getVoucherTheme,
  VoucherCodeChip,
  VoucherMetaRow,
} from "./VoucherTicket";

type VoucherSelectCardProps = {
  reward: IssuedReward;
  isSelected: boolean;
  isChecking: boolean;
};

export default function VoucherSelectCard({
  reward,
  isSelected,
  isChecking,
}: VoucherSelectCardProps) {
  const voucher = reward.voucherId;
  if (!voucher) return null;

  const theme = getVoucherTheme(voucher.type);
  const {discountType, maxDiscount} = voucher;

  return (
    <VoucherTicket template={voucher} theme={theme} bodyClassName="gap-2">
      {/* Code + selection state */}
      <View className="flex-row gap-2 justify-between items-center">
        <VoucherCodeChip code={voucher.code} color={theme.accent} />
        <View className="justify-center items-center size-6">
          {isChecking ? (
            <ActivityIndicator size="small" color={theme.stub} />
          ) : isSelected ? (
            <Ionicons name="checkmark-circle" size={24} color={theme.stub} />
          ) : (
            <View className="bg-white rounded-full border-2 border-gray-300 size-5" />
          )}
        </View>
      </View>

      {!!voucher.description && (
        <Text
          numberOfLines={2}
          className="text-sm font-semibold leading-5 text-secondary"
        >
          {voucher.description}
        </Text>
      )}

      <View className="gap-1">
        {voucher.minOrderValue > 0 && (
          <VoucherMetaRow
            icon="cart-outline"
            text={getMinAmountLabel(voucher.minOrderValue)}
          />
        )}
        {discountType === "percentage" && !!maxDiscount && maxDiscount > 0 && (
          <VoucherMetaRow
            icon="cash-outline"
            text={`Max discount ${formatCurrency(maxDiscount)}`}
          />
        )}
        <VoucherMetaRow
          icon="time-outline"
          text={formatExpiryDate(voucher.expiresAt)}
        />
      </View>
    </VoucherTicket>
  );
}
