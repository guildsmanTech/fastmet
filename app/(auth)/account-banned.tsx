import RestrictedScreen, {
  type RestrictedAction,
} from "@/components/RestrictedScreen";
import { banAppealRoute } from "@/constants/routes";
import { formatAppealDate } from "@/utils/helpers/banAppeal";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, Linking, Text, View } from "react-native";
import {supportMailto} from "@/utils/helpers/supportEmail";

type Params = {
  banReason?: string;
  appealStatus?: string;
  appealSubmittedAt?: string;
  appealCanAppealAt?: string;
  appealClientNote?: string;
  phoneNumber?: string;
};

function AppealStatusBox({
  status,
  submittedAt,
  canAppealAt,
  clientNote,
}: {
  status: "pending" | "denied";
  submittedAt?: string;
  canAppealAt?: string;
  clientNote?: string;
}) {
  if (status === "pending") {
    return (
      <View className="flex-row items-start px-4 py-3 mb-6 bg-yellow-50 rounded-xl border border-yellow-300">
        <Ionicons name="time-outline" size={18} color="#D97706" />
        <Text className="flex-1 ml-2 text-sm leading-5 text-yellow-800">
          Your appeal
          {submittedAt ? ` sent on ${formatAppealDate(submittedAt)}` : ""} is
          under review. We will notify you once it is reviewed.
        </Text>
      </View>
    );
  }

  const waiting = !!canAppealAt && new Date(canAppealAt).getTime() > Date.now();
  return (
    <View className="px-4 py-3 mb-6 bg-gray-50 rounded-xl border border-gray-300">
      <View className="flex-row items-start">
        <Ionicons name="close-circle-outline" size={18} color="#6B7280" />
        <Text className="flex-1 ml-2 text-sm leading-5 text-gray-700">
          Your last appeal was not approved.
          {waiting && canAppealAt
            ? ` You can appeal again on ${formatAppealDate(canAppealAt)}.`
            : " You can send a new appeal."}
        </Text>
      </View>
      {clientNote ? (
        <View className="pt-3 mt-3 border-t border-gray-200">
          <Text className="text-sm font-semibold text-gray-700">
            Note from our team
          </Text>
          <Text className="mt-1 text-sm text-gray-600">{clientNote}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function AccountBannedScreen() {
  const {
    banReason,
    appealStatus,
    appealSubmittedAt,
    appealCanAppealAt,
    appealClientNote,
    phoneNumber,
  } = useLocalSearchParams<Params>();

  const status =
    appealStatus === "pending" || appealStatus === "denied"
      ? appealStatus
      : null;
  // The server checks again; this only hides a button that would be refused.
  const canAppeal =
    status !== "pending" &&
    !(
      status === "denied" &&
      appealCanAppealAt &&
      new Date(appealCanAppealAt).getTime() > Date.now()
    );

  const handleEmail = () => {
    Linking.openURL(supportMailto("Account banned")).catch(() =>
      Alert.alert("Error", "Unable to open mail app."),
    );
  };

  const actions: RestrictedAction[] = [
    ...(canAppeal
      ? [
          {
            label: "Appeal this ban",
            icon: "document-text-outline",
            onPress: () =>
              router.push(banAppealRoute(phoneNumber ?? "", banReason ?? "")),
            variant: "filled",
          } satisfies RestrictedAction,
        ]
      : []),
    {
      label: "Email Support",
      icon: "mail-outline",
      onPress: handleEmail,
      variant: "filled",
    },
    {
      label: "Go back to login",
      icon: "arrow-back-outline",
      onPress: () => router.replace("/(auth)/auth"),
      variant: "ghost",
    },
  ];

  return (
    <RestrictedScreen
      iconName="ban-outline"
      iconColor="#DC2626"
      iconBgClass="bg-red-100"
      title="Account Banned"
      description="Your Fastmet account has been banned by an administrator."
      reasonText={banReason || undefined}
      topExtra={
        status ? (
          <AppealStatusBox
            status={status}
            submittedAt={appealSubmittedAt || undefined}
            canAppealAt={appealCanAppealAt || undefined}
            clientNote={appealClientNote || undefined}
          />
        ) : null
      }
      infoBoxText="You cannot sign in or receive OTP with this account unless the ban is lifted. If you believe this is a mistake, you can send an appeal and our team will review it."
      infoBoxVariant="error"
      actions={actions}
    />
  );
}
