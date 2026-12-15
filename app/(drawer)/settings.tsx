import {
  fetchDeletionEligibility,
  requestAccountDeletion,
  sendDeletionEmailCode,
  type DeletionEligibility,
} from "@/api/accountDeletion";
import DeleteAccountModal from "@/components/modals/deleteAccountModal";
import DeleteAccountOtpModal from "@/components/modals/DeleteAccountOtpModal";
import LogoutModal from "@/components/modals/logoutModal";
import NotLoggedIn from "@/components/notLoggedIn";
import {getExpoPushToken, savePushTokenToBackend} from "@/hooks/pushToken";
import {useAfterModalDismiss} from "@/hooks/useAfterModalDismiss";
import {useAuth} from "@/hooks/useAuth";
import {useDrawerFallbackBack} from "@/hooks/useDrawerFallbackBack";
import api, {performLogout} from "@/lib/axios";
import {queryClient} from "@/lib/queryClient";
import {outstandingFeesQueryOptions} from "@/queries/feeQueries";
import {useAppStore} from "@/store/useAppStore";
import {openFeeScreen} from "@/utils/helpers/fees";
import {pushOnce} from "@/utils/helpers/navigation";
import {Ionicons} from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
  type AppStateStatus,
} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

const Settings = () => {
  useDrawerFallbackBack();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [eligibility, setEligibility] = useState<DeletionEligibility | null>(
    null,
  );
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const {isLoggedIn} = useAuth();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(true);
  const [osPermissionStatus, setOsPermissionStatus] = useState<
    "granted" | "denied" | "undetermined"
  >("undetermined");
  const appState = useRef(AppState.currentState);
  const lastOsStatus = useRef(osPermissionStatus);
  const isLoggedInRef = useRef(isLoggedIn);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const phoneNumber = useAppStore((s) => s.phoneNumber);
  const phoneVerified = useAppStore((s) => s.phoneVerified);
  // The code modal replaces the delete modal; on iOS it opens once that one is gone.
  const deleteToOtp = useAfterModalDismiss();

  useEffect(() => {
    isLoggedInRef.current = isLoggedIn;
  }, [isLoggedIn]);

  useEffect(() => {
    lastOsStatus.current = osPermissionStatus;
  }, [osPermissionStatus]);

  // Fetch notification settings on mount
  useEffect(() => {
    if (!isLoggedIn) {
      return;
    }

    fetchNotificationSettings();
    void loadDeletionEligibility();
  }, [isLoggedIn]);

  const loadDeletionEligibility = async () => {
    try {
      setEligibilityLoading(true);
      const result = await fetchDeletionEligibility();
      setEligibility(result);
    } catch (error) {
      console.error("Error fetching deletion eligibility:", error);
    } finally {
      setEligibilityLoading(false);
    }
  };

  const fetchNotificationSettings = async () => {
    try {
      // Check OS permission
      const {status} = await Notifications.getPermissionsAsync();
      setOsPermissionStatus(status);
      lastOsStatus.current = status;

      // Check backend setting
      const response = await api.get("/notifications/settings");
      if (response.data.success) {
        const backendEnabled = response.data.data.enabled;
        const hasToken = response.data.data.hasToken;
        // Only enabled if OS allows, backend allows, and a token is registered
        setNotificationsEnabled(
          backendEnabled && hasToken && status === "granted",
        );
      }
    } catch (error) {
      console.error("Error fetching notification settings:", error);
    } finally {
      setIsLoadingNotifications(false);
    }
  };

  const enableNotificationsWithToken = async () => {
    const token = await getExpoPushToken();
    if (!token) {
      throw new Error("Failed to get push token");
    }

    const saved = await savePushTokenToBackend(token);
    if (!saved) {
      throw new Error("Failed to save push token");
    }

    return api.post("/notifications/enable");
  };

  // Resume from OS settings: cheap permission check; sync only if status changed.
  useEffect(() => {
    const onAppStateChange = async (nextState: AppStateStatus) => {
      if (
        appState.current.match(/inactive|background/) &&
        nextState === "active" &&
        isLoggedInRef.current
      ) {
        try {
          const {status} = await Notifications.getPermissionsAsync();
          if (status === lastOsStatus.current) {
            appState.current = nextState;
            return;
          }

          lastOsStatus.current = status;
          setOsPermissionStatus(status);

          if (status === "granted") {
            setIsLoadingNotifications(true);
            try {
              await enableNotificationsWithToken();
              setNotificationsEnabled(true);
              Toast.show({
                type: "success",
                text1: "✅ Notifications Enabled",
                text2: "You will receive alerts for booking updates",
              });
            } catch (error) {
              console.error("Error enabling notifications on resume:", error);
              await fetchNotificationSettings();
            } finally {
              setIsLoadingNotifications(false);
            }
          } else {
            setNotificationsEnabled(false);
          }
        } catch (error) {
          console.error(
            "Error checking notification permission on resume:",
            error,
          );
        }
      }

      appState.current = nextState;
    };

    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => sub.remove();
  }, []);

  const handleNotificationToggle = async (value: boolean) => {
    try {
      if (value) {
        // User wants to ENABLE notifications
        const {status} = await Notifications.getPermissionsAsync();

        if (status === "denied") {
          // OS permission was denied - send to device settings
          Alert.alert(
            "Notifications Blocked",
            "To receive trip alerts, please enable notifications in your device settings.",
            [
              {text: "Cancel", style: "cancel"},
              {
                text: "Open Settings",
                onPress: () => Linking.openSettings(),
              },
            ],
          );
          setNotificationsEnabled(false);
          return;
        }

        if (status === "undetermined") {
          // Haven't asked for permission yet - request it
          Alert.alert(
            "🔔 Enable Notifications",
            "Allow notifications to receive alerts about scheduled trips and booking updates.",
            [
              {
                text: "Not Now",
                style: "cancel",
              },
              {
                text: "Allow",
                onPress: async () => {
                  const {status: newStatus} =
                    await Notifications.requestPermissionsAsync();

                  if (newStatus === "granted") {
                    try {
                      setIsLoadingNotifications(true);
                      await enableNotificationsWithToken();

                      setOsPermissionStatus("granted");
                      setNotificationsEnabled(true);

                      Toast.show({
                        type: "success",
                        text1: "✅ Notifications Enabled",
                        text2: "You will receive alerts for scheduled trips",
                      });
                    } catch (error: any) {
                      console.error("Error toggling notifications:", error);
                      Toast.show({
                        type: "error",
                        text1: "Error",
                        text2:
                          error.response?.data?.error ||
                          error.message ||
                          "Failed to update settings",
                      });
                    } finally {
                      setIsLoadingNotifications(false);
                    }
                  } else {
                    // User denied permission
                    setOsPermissionStatus("denied");
                    Toast.show({
                      type: "error",
                      text1: "Permission Denied",
                      text2: "You can enable it later in device settings",
                    });
                  }
                },
              },
            ],
          );
          return;
        }

        // Permission already granted - save token, then enable on backend
        setIsLoadingNotifications(true);
        const response = await enableNotificationsWithToken();

        if (response.data.success) {
          setNotificationsEnabled(true);
          Toast.show({
            type: "info",
            text1: "✅ Notifications Enabled",
            text2: "You will receive alerts for booking updates",
            visibilityTime: 4000,
          });
        }
      } else {
        // User wants to DISABLE notifications
        setIsLoadingNotifications(true);
        const response = await api.post("/notifications/disable");

        if (response.data.success) {
          setNotificationsEnabled(false);
          Toast.show({
            type: "info",
            text1: "🔕 Notifications Disabled",
            text2: "You won't receive booking update notifications",
            visibilityTime: 4000,
          });
        }
      }
    } catch (error: any) {
      console.error("Error toggling notifications:", error);
      Toast.show({
        type: "error",
        text1: "Error",
        text2:
          error.response?.data?.error ||
          error.message ||
          "Failed to update settings",
      });
    } finally {
      setIsLoadingNotifications(false);
    }
  };

  const canDelete = eligibility?.canDelete === true;
  const deleteBlockedMessage =
    eligibility?.message ||
    "Complete or cancel your booking(s) before deleting your account.";

  const handleSendDeletionOtp = async () => {
    try {
      setOtpSending(true);
      // A verified number confirms by text-in (the modal starts it); an
      // account without one gets a code at its verified email.
      if (!useAppStore.getState().phoneVerified) await sendDeletionEmailCode();
      setShowDeleteModal(false);
      deleteToOtp.after(() => setShowOtpModal(true));
    } catch (error: any) {
      console.error("Error sending deletion OTP:", error);
      Toast.show({
        type: "error",
        text1: "Couldn't send code",
        text2: error.response?.data?.message ?? error.response?.data?.error ?? "Please try again",
        topOffset: TOAST_TOP_OFFSET,
      });
    } finally {
      setOtpSending(false);
    }
  };

  // Blocked by an unpaid cargo fee: open it (or notice it was paid since).
  const openUnpaidFee = async () => {
    try {
      const {fees} = await queryClient.fetchQuery(outstandingFeesQueryOptions);
      const fee = fees[0];
      if (fee) {
        openFeeScreen(fee.id);
        return;
      }
      void loadDeletionEligibility();
      Toast.show({
        type: "info",
        text1: "No fee to pay",
        text2: "Your fee was already settled. Try deleting again.",
        topOffset: TOAST_TOP_OFFSET,
      });
    } catch (error) {
      console.error("Error loading outstanding fees:", error);
      Toast.show({
        type: "error",
        text1: "Couldn't load your fee",
        text2: "Check your connection and try again.",
        topOffset: TOAST_TOP_OFFSET,
      });
    }
  };

  const handleOpenDelete = () => {
    if (eligibilityLoading) return;
    if (!canDelete) {
      if (eligibility?.reason === "unpaid_fee") {
        Alert.alert("Cannot Delete Account", deleteBlockedMessage, [
          {text: "OK", style: "cancel"},
          {text: "View fee", onPress: () => void openUnpaidFee()},
        ]);
        return;
      }
      Alert.alert("Cannot Delete Account", deleteBlockedMessage);
      return;
    }
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async (verifyToken: string) => {
    try {
      setDeleteLoading(true);
      const result = await requestAccountDeletion(verifyToken);
      setShowOtpModal(false);
      const date = new Date(result.scheduledAt);
      const formatted = Number.isNaN(date.getTime())
        ? "the scheduled date"
        : date.toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
      Toast.show({
        type: "info",
        text1: "Deletion scheduled",
        text2: `Your account will be deleted on ${formatted}.`,
        visibilityTime: 5000,
        topOffset: TOAST_TOP_OFFSET,
      });
      await performLogout();
    } catch (error: any) {
      const message =
        error.response?.data?.error ||
        error.response?.data?.message ||
        error.message ||
        "Failed to schedule account deletion";
      Toast.show({
        type: "error",
        text1: "Delete failed",
        text2: message,
        topOffset: TOAST_TOP_OFFSET,
      });
      void loadDeletionEligibility();
    } finally {
      setDeleteLoading(false);
    }
  };

  if (!isLoggedIn) {
    return <NotLoggedIn />;
  }

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["bottom"]}>
      <ScrollView
        contentContainerClassName="gap-6 px-4 pt-5 pb-12"
        showsVerticalScrollIndicator={false}
      >
        <SettingsGroup title="Preferences">
          <SettingsRow
            first
            icon={notificationsEnabled ? "notifications" : "notifications-off"}
            iconColor={notificationsEnabled ? "#FFA840" : "#9CA3AF"}
            label="Notifications"
            subtitle={
              osPermissionStatus === "denied"
                ? "Enable in device settings"
                : undefined
            }
            subtitleClassName="text-orange-600"
            onPress={() =>
              !isLoadingNotifications &&
              handleNotificationToggle(!notificationsEnabled)
            }
            disabled={isLoadingNotifications}
            right={
              isLoadingNotifications ? (
                <ActivityIndicator size="small" color="#FFA840" />
              ) : (
                <Switch
                  value={notificationsEnabled}
                  onValueChange={handleNotificationToggle}
                  disabled={isLoadingNotifications}
                  trackColor={{false: "#D1D5DB", true: "#FFA840"}}
                  thumbColor={notificationsEnabled ? "#fff" : "#f4f3f4"}
                  ios_backgroundColor="#D1D5DB"
                />
              )
            }
          />
        </SettingsGroup>

        <SettingsGroup title="About">
          <SettingsRow
            first
            icon="shield-checkmark-outline"
            label="Privacy Policy"
            onPress={() => pushOnce("/(public_screens)/privacyPolicy")}
          />
          <SettingsRow
            icon="document-text-outline"
            label="Terms & Conditions"
            onPress={() => pushOnce("/(public_screens)/terms&conditions")}
          />
          <SettingsRow
            icon="information-circle-outline"
            label="About Us"
            onPress={() => pushOnce("/(root_screens)/about")}
          />
        </SettingsGroup>

        <SettingsGroup>
          <SettingsRow
            first
            icon="log-out-outline"
            label="Logout"
            onPress={() => setShowLogoutModal(true)}
          />
        </SettingsGroup>

        <View className="gap-2">
          <Text className="ml-1 text-xs font-semibold tracking-wide text-red-500 uppercase">
            Danger Zone
          </Text>
          <Pressable
            onPress={handleOpenDelete}
            disabled={eligibilityLoading}
            className={`flex-row items-center px-5 py-4 border rounded-2xl ${
              canDelete
                ? "bg-red-50 border-red-200 active:opacity-70"
                : "bg-gray-100 border-gray-200 opacity-70"
            }`}
          >
            <Ionicons
              name="trash-outline"
              size={22}
              color={canDelete ? "#DC2626" : "#9CA3AF"}
            />
            <View className="flex-1 ml-4">
              <Text
                className={`text-base font-semibold ${
                  canDelete ? "text-red-600" : "text-gray-500"
                }`}
              >
                Delete Account
              </Text>
              {!canDelete && !eligibilityLoading && (
                <Text className="mt-1 text-xs text-gray-500">
                  {deleteBlockedMessage}
                </Text>
              )}
            </View>
            {eligibilityLoading ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : null}
          </Pressable>
        </View>
      </ScrollView>
      <LogoutModal isOpen={showLogoutModal} setIsOpen={setShowLogoutModal} />
      <DeleteAccountModal
        isOpen={showDeleteModal}
        setIsOpen={setShowDeleteModal}
        onConfirm={handleSendDeletionOtp}
        loading={otpSending}
        onDismiss={deleteToOtp.onDismiss}
      />
      <DeleteAccountOtpModal
        email={useAppStore.getState().email}
        isOpen={showOtpModal}
        setIsOpen={setShowOtpModal}
        phoneNumber={phoneNumber}
        phoneVerified={phoneVerified}
        onVerifySuccess={handleConfirmDelete}
        loading={deleteLoading}
      />
    </SafeAreaView>
  );
};

type IoniconName = ComponentProps<typeof Ionicons>["name"];

/** A titled card that holds rows separated by dividers. */
function SettingsGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-2">
      {title ? (
        <Text className="ml-1 text-xs font-semibold tracking-wide text-gray-500 uppercase">
          {title}
        </Text>
      ) : null}
      <View className="overflow-hidden bg-gray-100 rounded-2xl">{children}</View>
    </View>
  );
}

function SettingsRow({
  icon,
  iconColor = "#FFA840",
  label,
  subtitle,
  subtitleClassName = "text-gray-500",
  onPress,
  disabled,
  right,
  first,
}: {
  icon: IoniconName;
  iconColor?: string;
  label: string;
  subtitle?: string;
  subtitleClassName?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Replaces the chevron (e.g. a Switch). */
  right?: ReactNode;
  /** The first row in its group has no divider above it. */
  first?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`flex-row items-center px-5 py-4 active:bg-gray-200 ${
        first ? "" : "border-t border-gray-200"
      }`}
    >
      <Ionicons name={icon} size={22} color={iconColor} />
      <View className="flex-1 ml-4">
        <Text className="text-base font-semibold text-gray-800">{label}</Text>
        {subtitle ? (
          <Text
            className={`mt-1 text-xs ${subtitleClassName}`}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? <Ionicons name="chevron-forward" size={22} color="#FFA840" />}
    </Pressable>
  );
}

export default Settings;
