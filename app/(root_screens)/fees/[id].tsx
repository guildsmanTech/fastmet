import FeeProofForm from "@/components/fees/FeeProofForm";
import ImageViewerModal from "@/components/fees/ImageViewerModal";
import PaymentAccountCard from "@/components/fees/PaymentAccountCard";
import {useClientFee} from "@/queries/feeQueries";
import type {ClientFee, PaymentAccount} from "@/types/fee";
import {formatDate} from "@/utils/helpers/date";
import {formatPhp} from "@/utils/helpers/feeProof";
import {openSupportChat} from "@/utils/helpers/openSupportChat";
import {Ionicons} from "@expo/vector-icons";
import {useHeaderHeight} from "@react-navigation/elements";
import {router, useLocalSearchParams} from "expo-router";
import React, {useState} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";

const QR_HINT =
  "Save the QR to your photos, then open your bank or e-wallet app and upload it from its QR scanner.";

export default function FeeScreen() {
  const {id} = useLocalSearchParams<{id: string}>();
  const headerHeight = useHeaderHeight();
  const {data, isPending, error, refetch, isRefetching} = useClientFee(id);
  const [qrAccount, setQrAccount] = useState<PaymentAccount | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo("/(drawer)/book");
  };

  if (isPending) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["bottom"]}>
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#FFA840" />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["bottom"]}>
        <View className="flex-1 justify-center items-center px-5">
          <Ionicons name="alert-circle-outline" size={64} color="#EF4444" />
          <Text className="mt-4 text-lg font-semibold text-gray-900">
            Couldn&apos;t load this fee
          </Text>
          <Pressable
            onPress={() => refetch()}
            className="px-6 py-3 mt-4 rounded-xl bg-lightPrimary"
          >
            <Text className="font-semibold text-white">Retry</Text>
          </Pressable>
          <Pressable onPress={goBack} className="mt-3" hitSlop={8}>
            <Text className="text-sm font-semibold text-gray-500">Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const {fee, accounts} = data;

  return (
    <SafeAreaView className="flex-1 bg-gray-50" edges={["bottom"]}>
      <KeyboardAvoidingView
        style={{flex: 1}}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
      >
        <ScrollView
          contentContainerStyle={{padding: 20, paddingBottom: 40, gap: 16}}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              colors={["#FFA840"]}
              tintColor="#FFA840"
            />
          }
        >
          <FeeSummary fee={fee} />

          {fee.status === "unpaid" && fee.canSubmitProof && (
            <>
              {fee.rejection && <RejectionNotice fee={fee} />}

              <View className="gap-3">
                <Text className="text-base font-bold text-gray-900">
                  1. Send {formatPhp(fee.amount)} to one of these accounts
                </Text>
                {accounts.length === 0 ? (
                  <Text className="text-sm text-gray-600">
                    No payment account is available right now. Pull down to
                    refresh, or contact support.
                  </Text>
                ) : (
                  accounts.map((account) => (
                    <PaymentAccountCard
                      key={account.id}
                      account={account}
                      onOpenQr={setQrAccount}
                      selected={accountId === account.id}
                      onSelect={() => setAccountId(account.id)}
                    />
                  ))
                )}
              </View>

              <View className="gap-3">
                <Text className="text-base font-bold text-gray-900">
                  2. Send us your receipt
                </Text>
                <FeeProofForm
                  feeId={fee.id}
                  feeAmount={fee.amount}
                  accounts={accounts}
                  accountId={accountId}
                  submitLabel={fee.rejection ? "Send new receipt" : "Send receipt"}
                  onStaleRequest={() => refetch()}
                />
              </View>
            </>
          )}

          {fee.status === "unpaid" && !fee.canSubmitProof && (
            <>
              {fee.rejection && <RejectionNotice fee={fee} />}
              <View className="gap-3 p-4 bg-white rounded-xl border border-gray-200">
                <Text className="text-sm leading-5 text-gray-700">
                  You can&apos;t send another receipt for this fee. Contact
                  FastMet support and we&apos;ll help you settle it.
                </Text>
                <Pressable
                  onPress={() => openSupportChat()}
                  className="flex-row gap-2 justify-center items-center py-3 rounded-lg bg-lightPrimary active:bg-darkPrimary"
                >
                  <Ionicons name="chatbubbles-outline" size={18} color="#fff" />
                  <Text className="font-bold text-white">Contact support</Text>
                </Pressable>
              </View>
            </>
          )}

          {fee.status === "pending_review" && fee.proof && <ProofSummary fee={fee} />}
        </ScrollView>
      </KeyboardAvoidingView>

      <ImageViewerModal
        uri={qrAccount?.qrImageUrl ?? null}
        title={qrAccount ? `${qrAccount.provider} QR` : undefined}
        hint={QR_HINT}
        allowSave
        onClose={() => setQrAccount(null)}
      />
    </SafeAreaView>
  );
}

const STATUS_TEXT: Record<
  ClientFee["status"],
  {label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap}
> = {
  unpaid: {label: "Unpaid", color: "#B91C1C", bg: "#FEE2E2", icon: "alert-circle"},
  pending_review: {
    label: "Checking your payment",
    color: "#B45309",
    bg: "#FEF3C7",
    icon: "time-outline",
  },
  paid: {label: "Paid", color: "#15803D", bg: "#DCFCE7", icon: "checkmark-circle"},
  waived: {label: "Waived", color: "#4B5563", bg: "#F3F4F6", icon: "close-circle"},
};

function FeeSummary({fee}: {fee: ClientFee}) {
  const status = STATUS_TEXT[fee.status];
  return (
    <View className="gap-3 p-4 bg-white rounded-xl">
      <View className="flex-row justify-between items-center">
        <Text className="text-xs font-semibold text-gray-500">
          FEE {fee.feeRef}
        </Text>
        <View
          className="flex-row gap-1 items-center px-3 py-1 rounded-full"
          style={{backgroundColor: status.bg}}
        >
          <Ionicons name={status.icon} size={12} color={status.color} />
          <Text className="text-xs font-semibold" style={{color: status.color}}>
            {status.label}
          </Text>
        </View>
      </View>
      <Text className="text-3xl font-bold text-gray-900">
        {formatPhp(fee.amount)}
      </Text>
      <Text className="text-sm leading-5 text-gray-600">
        {fee.status === "paid"
          ? `Paid${fee.paidAt ? ` on ${formatDate(fee.paidAt)}` : ""}. You can book again. Thank you.`
          : fee.status === "waived"
            ? "FastMet waived this fee. You don't need to pay it, and you can book again."
            : fee.status === "pending_review"
              ? "We're checking your transfer. You can book again once it's confirmed. We'll notify you."
              : fee.kind === "wrong_pin"
                ? `The drop-off pin on booking ${fee.bookingRef ?? ""} was moved after the fare was paid. This fee pays the driver for the extra distance. You can book again once it's paid.`
                : `The item on booking ${fee.bookingRef ?? ""} wasn't as declared, so the driver's trip to the pickup was wasted. This fee goes to the driver. You can book again once it's paid.`}
      </Text>
    </View>
  );
}

function RejectionNotice({fee}: {fee: ClientFee}) {
  if (!fee.rejection) return null;
  return (
    <View className="flex-row gap-2 p-4 bg-red-50 rounded-xl border border-red-200">
      <Ionicons name="close-circle-outline" size={20} color="#B91C1C" />
      <View className="flex-1 gap-1">
        <Text className="text-sm font-bold text-red-800">
          We couldn&apos;t verify your last receipt
        </Text>
        {!!fee.rejection.reasonText && (
          <Text className="text-sm leading-5 text-red-800">
            {fee.rejection.reasonText}
          </Text>
        )}
        {!!fee.rejection.note && (
          <Text className="text-sm leading-5 text-red-700">
            “{fee.rejection.note}”
          </Text>
        )}
        {fee.canSubmitProof && (
          <Text className="text-xs text-red-700">
            Tries left: {Math.max(0, fee.maxRejections - fee.rejectionCount)}
          </Text>
        )}
      </View>
    </View>
  );
}

function ProofSummary({fee}: {fee: ClientFee}) {
  const proof = fee.proof!;
  return (
    <View className="gap-2 p-4 bg-white rounded-xl">
      <Text className="text-xs font-semibold text-gray-500">YOUR RECEIPT</Text>
      <Row label="Sent to" value={`${proof.account.provider} · ${proof.account.accountName}`} />
      <Row label="Reference" value={proof.referenceNumber} />
      <Row label="Amount" value={formatPhp(proof.amountSent)} />
      <Row label="Sent on" value={formatDate(proof.submittedAt)} />
    </View>
  );
}

function Row({label, value}: {label: string; value: string}) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text className="text-sm text-gray-500">{label}</Text>
      <Text className="flex-1 text-sm font-semibold text-right text-gray-900">
        {value}
      </Text>
    </View>
  );
}
