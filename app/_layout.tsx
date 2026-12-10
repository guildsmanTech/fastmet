import {BookingSettingsBootstrap} from "@/hooks/useBookingSettings";
import {ServiceAreasBootstrap} from "@/hooks/useServiceAreas";
import {queryClient} from "@/lib/queryClient";
import {
  Montserrat_400Regular,
  Montserrat_700Bold,
  useFonts,
} from "@expo-google-fonts/montserrat";
import {QueryClientProvider} from "@tanstack/react-query";
import {SplashScreen, Stack} from "expo-router";
import {useEffect, useState} from "react";
import {Platform, Pressable, StatusBar, Text, View} from "react-native";
import {GestureHandlerRootView} from "react-native-gesture-handler";
import {KeyboardProvider} from "react-native-keyboard-controller";
import {SafeAreaProvider} from "react-native-safe-area-context";

import AnimatedSplash from "@/components/AnimatedSplash";
import BookingHoldGate, {useBookingHoldVisible} from "@/components/BookingHoldGate";
import LoadingModal from "@/components/modals/loading";
import OfflineBanner from "@/components/OfflineBanner";
import PushAnnouncementViewer from "@/components/PushAnnouncementViewer";
import SupportChatFab from "@/components/support/SupportChatFab";
import UpdateGate from "@/components/UpdateGate";
import UpgradePromptGate from "@/components/upgrade/UpgradePromptGate";
import WrongPinGate from "@/components/wrongPin/WrongPinGate";
import {iosToastTopOffset, toastConfig} from "@/config/toastConfig";
import {useAuth} from "@/hooks/useAuth";
import {useSyncAuthMeta} from "@/hooks/useSyncAuthMeta";
import {fetchWithTimeout} from "@/utils/helpers/network";
import SocketProvider from "@/sockets/context/SocketProvider";
import * as Sentry from "@sentry/react-native";
import * as Device from "expo-device";
import Toast from "react-native-toast-message";
import "../global.css";

function AuthMetaSync() {
  useSyncAuthMeta();
  return null;
}

Sentry.init({
  dsn: "https://aceadef3929e78209242fa356db6b552@o4510836378697728.ingest.us.sentry.io/4510836521435136",

  // No IP address, cookies or user data in events.
  // See https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: false,

  // Enable Logs
  enableLogs: true,

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

void SplashScreen.preventAutoHideAsync();

export default Sentry.wrap(function RootLayout() {
  const {hasHydrated} = useAuth();
  const bookingHoldVisible = useBookingHoldVisible();
  const isEmulator = !Device.isDevice;

  const [fontsLoaded] = useFonts({
    Montserrat_400Regular,
    Montserrat_700Bold,
  });

  const [preRegStatus, setPreRegStatus] = useState<
    "loading" | "error" | "loaded"
  >("loading");
  const [preRegActive, setPreRegActive] = useState(false);

  const fetchPreRegStatus = async () => {
    // TEMP: bypass pre-reg gate for sideloaded prod APK testing — restore after
    // setPreRegActive(false);
    // setPreRegStatus("loaded");
    // return;
    setPreRegStatus("loading");
    try {
      // Bounded, so a dead connection reaches the Retry screen instead of
      // holding the splash screen.
      const res = await fetchWithTimeout(
        `${process.env.EXPO_PUBLIC_BASE_URL}/api/app-config/pre-registration`,
      );
      const data = await res.json();
      // iOS has its own flag; Android keeps isClientPreReg.
      setPreRegActive(
        (Platform.OS === "ios"
          ? data?.isClientPreRegIos
          : data?.isClientPreReg) === true,
      );
      setPreRegStatus("loaded");
    } catch {
      setPreRegStatus("error");
    }
  };

  useEffect(() => {
    void fetchPreRegStatus();
  }, []);

  const isReady = fontsLoaded && hasHydrated && preRegStatus !== "loading";
  const [splashAnimationFinished, setSplashAnimationFinished] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    void SplashScreen.hideAsync();
  }, [isReady]);

  if (!isReady) {
    return null;
  }

  // iOS: the launch style (Info.plist) is light text for the navy splash, so
  // the white fallback screens below ask for dark text. Android is unchanged.
  const iosDarkStatusBar = Platform.OS === "ios" && (
    <StatusBar barStyle="dark-content" />
  );

  if (isEmulator) {
    return (
      <View className="items-center justify-center flex-1 px-6 bg-white">
        {iosDarkStatusBar}
        <Text className="text-base text-center text-neutral-700 font-montserrat">
          This app cannot run on an emulator.
        </Text>
      </View>
    );
  }

  if (preRegStatus === "error") {
    return (
      <View className="items-center justify-center flex-1 px-6 bg-white">
        {iosDarkStatusBar}
        <Text className="mb-4 text-base text-center text-neutral-700 font-montserrat">
          Couldn&apos;t connect. Please check your connection and try again.
        </Text>
        <Pressable
          onPress={fetchPreRegStatus}
          className="bg-[#ED8718] active:bg-[#FFA840] px-6 py-3 rounded-full"
        >
          {/* iOS doesn't fake bold on a single-weight custom font, so it
              needs the bold face itself. */}
          <Text
            className={`text-white ${
              Platform.OS === "ios"
                ? "font-montserrat-bold"
                : "font-bold font-montserrat"
            }`}
          >
            Retry
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!splashAnimationFinished) {
    return (
      <>
        <AnimatedSplash onFinish={() => setSplashAnimationFinished(true)} />
        {/* iOS: light text on the navy splash, also after a Retry. */}
        {Platform.OS === "ios" && <StatusBar barStyle="light-content" />}
      </>
    );
  }

  return (
    <GestureHandlerRootView style={{flex: 1}}>
      {/* Tracks the keyboard inside Modals too (RN's own keyboard events
          don't reach an Android Modal's window). Translucent bars keep the
          app edge-to-edge, as safe-area insets already handle the bars. */}
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <BookingSettingsBootstrap />
            <ServiceAreasBootstrap />
            <SocketProvider>
              <AuthMetaSync />
              <Stack screenOptions={{headerShown: false, gestureEnabled: !bookingHoldVisible}}>
                <Stack.Protected guard={preRegActive}>
                  <Stack.Screen name="(pre_registration)" />
                </Stack.Protected>

                <Stack.Protected guard={!preRegActive}>
                  <Stack.Screen name="(drawer)" />
                  <Stack.Screen name="(auth)" />
                  <Stack.Screen name="(root_screens)" />
                  <Stack.Screen name="(public_screens)" />
                </Stack.Protected>
              </Stack>
            </SocketProvider>
            {/* Before Toast, so toasts draw over these. */}
            <SupportChatFab />
            {/* Outside the Stack: shows over any screen, login or account
                status. Before UpdateGate, which hides it. */}
            {!bookingHoldVisible && <PushAnnouncementViewer />}
            {/* Driver cancelled for a cargo misdeclaration: upgrade or keep cancelled. */}
            {!bookingHoldVisible && <UpgradePromptGate />}
            {/* Driver reported a wrong pin: move it or say it's correct. */}
            {!bookingHoldVisible && <WrongPinGate />}
            <OfflineBanner />
            <Toast
              config={toastConfig}
              topOffset={Platform.OS === "ios" ? iosToastTopOffset : undefined}
            />
            {!bookingHoldVisible && <LoadingModal />}
            <BookingHoldGate visible={bookingHoldVisible} />
            {/* Last, so a forced update sits on top of the other modals. */}
            <UpdateGate />
          </QueryClientProvider>

          <StatusBar backgroundColor="#0F2535" barStyle="light-content" />
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
});
