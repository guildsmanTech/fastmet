import {getActiveRejection} from "@/api/profile";
import RestrictedScreen, {RestrictedAction} from "@/components/RestrictedScreen";
import {useAuth} from "@/hooks/useAuth";
import {useSupportSummary} from "@/queries/supportQueries";
import {openSupportChat} from "@/utils/helpers/openSupportChat";
import {router} from "expo-router";
import React, {useEffect, useState} from "react";
import {Alert, Linking} from "react-native";
import {supportMailto} from "@/utils/helpers/supportEmail";

export default function VerificationRejectedScreen() {
  const [adminNote, setAdminNote] = useState<string | undefined>();
  const {isLoggedIn} = useAuth();
  // Rejected clients past the profile step can ask support in the app.
  const {data: support} = useSupportSummary(isLoggedIn);

  useEffect(() => {
    getActiveRejection()
      .then((data) => setAdminNote(data.adminNote))
      .catch(() => setAdminNote(undefined));
  }, []);

  const handleEmail = () => {
    Linking.openURL(supportMailto("Verification rejected")).catch(() =>
      Alert.alert("Error", "Unable to open mail app."),
    );
  };

  return (
    <RestrictedScreen
      iconName="shield-outline"
      iconColor="#DC2626"
      iconBgClass="bg-red-100"
      title="Verification Not Approved"
      description="We couldn't approve your FastMet account. You can still browse the app, but booking is not available."
      reasonText={adminNote}
      infoBoxText="If you believe this is a mistake, please contact our support team."
      infoBoxVariant="error"
      actions={[
        ...(support?.eligible
          ? [
              {
                label: "Chat with Support",
                icon: "chatbubbles-outline",
                onPress: () => openSupportChat(),
                variant: "filled",
              } satisfies RestrictedAction,
            ]
          : []),
        {
          label: "Email Support",
          icon: "mail-outline",
          onPress: handleEmail,
          variant: support?.eligible ? "ghost" : "filled",
        },
        {
          label: "Back to home",
          icon: "arrow-back-outline",
          onPress: () => router.replace("/(drawer)/book"),
          variant: "ghost",
        },
      ]}
    />
  );
}
