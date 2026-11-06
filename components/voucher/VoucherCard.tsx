import {IssuedReward, VoucherTemplate} from "@/types/voucher";
import {
  formatCurrency,
  formatExpiryDate,
  formatFulfillmentDate,
  getExpiryTimeRemaining,
  getMinAmountLabel,
  getSourceTypeLabel,
  getStatusLabel,
  getVoucherGuidance,
  getVoucherTypeLabel,
  isVoucherExpired,
} from "@/utils/helpers/voucher";
import {Ionicons} from "@expo/vector-icons";
import {ReactNode} from "react";
import {ActivityIndicator, Pressable, Text, View} from "react-native";
import VoucherTicket, {
  getVoucherTheme,
  IconName,
  VoucherCodeChip,
  VoucherMetaRow,
} from "./VoucherTicket";

const PAYOUT_LABELS: Record<string, string> = {
  gcash: "GCash",
  security_bond: "Security bond",
};

const NOTICE_TONES = {
  amber: {box: "bg-amber-100", text: "text-amber-800", icon: "#D97706"},
  red: {box: "bg-red-100", text: "text-red-700", icon: "#DC2626"},
  green: {box: "bg-green-100", text: "text-green-800", icon: "#16A34A"},
  info: {box: "bg-white", text: "text-gray-600", icon: "#6B7280"},
};

type VoucherCardProps = {
  reward?: IssuedReward;
  template?: VoucherTemplate;
  onClaim?: () => void;
  isClaimable?: boolean;
  isClaiming?: boolean;
  showGuidance?: boolean;
  showFulfillment?: boolean;
};

export default function VoucherCard({
  reward,
  template,
  onClaim,
  isClaimable = false,
  isClaiming = false,
  showGuidance = false,
  showFulfillment = false,
}: VoucherCardProps) {
  // Use template from reward's voucherId or standalone template
  const voucherTemplate = reward?.voucherId || template;
  if (!voucherTemplate) return null;

  const status = reward?.status;
  const isExpired = isVoucherExpired(voucherTemplate.expiresAt);
  const statusInfo = status ? getStatusLabel(status) : null;
  const timeRemaining = getExpiryTimeRemaining(voucherTemplate.expiresAt);

  // Owned rewards: ignore template.isActive (gates new claims only).
  // Claimable templates: still require isActive.
  const isOwnedReward = !!reward;
  const isRevoked = status === "revoked";
  const isTerminal =
    isExpired || status === "expired" || status === "fulfilled" || isRevoked;
  const isUnusable =
    isTerminal || (!isOwnedReward && !voucherTemplate.isActive);
  const isInactive = !isOwnedReward && !voucherTemplate.isActive && !isExpired;

  const {type, discountType, maxDiscount} = voucherTemplate;
  const theme = getVoucherTheme(type, isUnusable);
  const guidance =
    showGuidance && status ? getVoucherGuidance(type, status) : null;
  const fulfillment = showFulfillment ? reward?.fulfillment : undefined;

  return (
    <VoucherTicket
      template={voucherTemplate}
      theme={theme}
      bodyClassName="gap-2.5"
    >
      <View className="flex-row gap-2 justify-between items-center">
        <Text
          className="flex-shrink text-[11px] font-bold tracking-wider uppercase"
          style={{color: theme.accent}}
        >
          {getVoucherTypeLabel(type)}
        </Text>
        {statusInfo && (
          <View
            className="px-2 py-0.5 rounded-full"
            style={{backgroundColor: `${statusInfo.color}22`}}
          >
            <Text
              className="text-[11px] font-semibold"
              style={{color: statusInfo.color}}
            >
              {statusInfo.label}
            </Text>
          </View>
        )}
      </View>

      {!!voucherTemplate.description && (
        <Text
          className={`text-sm font-semibold leading-5 ${
            isUnusable ? "text-gray-500" : "text-secondary"
          }`}
        >
          {voucherTemplate.description}
        </Text>
      )}

      <VoucherCodeChip code={voucherTemplate.code} color={theme.accent} />

      <View className="gap-1">
        {voucherTemplate.minOrderValue > 0 && (
          <VoucherMetaRow
            icon="cart-outline"
            text={getMinAmountLabel(voucherTemplate.minOrderValue)}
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
          text={
            isExpired ? "Expired" : formatExpiryDate(voucherTemplate.expiresAt)
          }
          danger={isExpired}
        />
        {showFulfillment && reward?.sourceType && (
          <VoucherMetaRow
            icon="ribbon-outline"
            text={`From: ${getSourceTypeLabel(reward.sourceType)}`}
          />
        )}
      </View>

      {timeRemaining && !isTerminal && (
        <Notice tone="amber" icon="hourglass-outline">
          {timeRemaining}
        </Notice>
      )}

      {isRevoked && (
        <Notice tone="red" icon="close-circle">
          This voucher was revoked and can no longer be used
        </Notice>
      )}

      {isInactive && (
        <Notice tone="red" icon="ban">
          This voucher is no longer active
        </Notice>
      )}

      {guidance && (
        <Notice tone="info" icon="information-circle">
          {guidance}
        </Notice>
      )}

      {fulfillment?.completedAt && (
        <Notice tone="green" icon="checkmark-circle">
          <Text className="font-semibold">
            {formatFulfillmentDate(fulfillment.completedAt)}
          </Text>
          {fulfillment.payoutMethod &&
            `\nVia ${PAYOUT_LABELS[fulfillment.payoutMethod] ?? fulfillment.payoutMethod}`}
          {fulfillment.notes && `\n${fulfillment.notes}`}
        </Notice>
      )}

      {isClaimable && onClaim && !isUnusable && (
        <Pressable
          onPress={onClaim}
          disabled={isClaiming}
          accessibilityRole="button"
          className="flex-row justify-center items-center py-2.5 mt-0.5 rounded-lg active:opacity-80"
          style={[{backgroundColor: theme.stub}, isClaiming && {opacity: 0.7}]}
        >
          {isClaiming ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Ionicons name="gift" size={16} color="#FFF" />
          )}
          <Text className="ml-2 font-semibold text-white">
            {isClaiming ? "Claiming..." : "Claim Voucher"}
          </Text>
        </Pressable>
      )}
    </VoucherTicket>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: keyof typeof NOTICE_TONES;
  icon: IconName;
  children: ReactNode;
}) {
  const t = NOTICE_TONES[tone];
  return (
    <View className={`flex-row items-start px-2.5 py-2 rounded-lg ${t.box}`}>
      <Ionicons name={icon} size={14} color={t.icon} style={{marginTop: 1}} />
      <Text className={`flex-1 ml-1.5 text-xs leading-4 ${t.text}`}>
        {children}
      </Text>
    </View>
  );
}
