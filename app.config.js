const isPreview = process.env.APP_VARIANT === "preview";

const CAMERA_PERMISSION_TEXT =
  "FastMet uses your camera to take photos, scan your driver's QR code, and verify your identity with a live face scan.";

// The app only asks for location while in use. The "Always" keys are set too
// because expo-location adds a generic default for them otherwise.
const LOCATION_PERMISSION_TEXT =
  "FastMet uses your location to set your pickup point and show it on the map.";

export default {
  expo: {
    name: "FastMet",
    slug: "fastmet",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/fastmet/icon.png",
    scheme: "fastmet",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    ios: {
      icon: "./assets/fastmet/ios-icon.png",
      config: {
        googleMapsApiKey: process.env.EXPO_PUBLIC_IOS_MAP_KEY,
      },
      // iPhone-only: iPads run it in iPhone mode, portrait, as tested.
      supportsTablet: false,
      bundleIdentifier: "com.guildsman.fastmet",
      // The UI is light-only. In iOS dark mode, `dark:` classes, default
      // placeholders, alerts and the keyboard would follow the system.
      userInterfaceStyle: "light",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        // Light status bar text on the navy splash. RN's <StatusBar> sets it
        // per screen after that, which needs the VC-based setting off.
        UIStatusBarStyle: "UIStatusBarStyleLightContent",
        UIViewControllerBasedStatusBarAppearance: false,
        // No background location in the customer app (App Review 2.5.4).
        UIBackgroundModes: ["remote-notification"],
        NSLocationWhenInUseUsageDescription: LOCATION_PERMISSION_TEXT,
        NSLocationAlwaysUsageDescription: LOCATION_PERMISSION_TEXT,
        NSLocationAlwaysAndWhenInUseUsageDescription: LOCATION_PERMISSION_TEXT,
        NSPhotoLibraryUsageDescription:
          "FastMet lets you choose photos for your profile picture, your package details, chat messages with your driver, and reports you file.",
        // expo-media-library "Save to gallery" for FastMet's payment QR (add-only).
        NSPhotoLibraryAddUsageDescription:
          "FastMet saves FastMet's payment QR code to your photos so you can open it in your bank or e-wallet app.",
        NSCameraUsageDescription: CAMERA_PERMISSION_TEXT,
      },
    },
    android: {
      config: {
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_ANDROID_MAP_KEY,
        },
      },
      adaptiveIcon: {
        foregroundImage: "./assets/fastmet/adaptive-icon-foreground.png",
        backgroundColor: "#ffffff",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
      package: "com.guildsman.fastmet",
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
      permissions: [
        "ACCESS_FINE_LOCATION",
        "ACCESS_COARSE_LOCATION",
        "NOTIFICATIONS",
        // Face verification webview (getUserMedia).
        "CAMERA",
      ],
      // expo-media-library only saves the payment QR (no permission needed on
      // Android 10+). Its read permissions would trigger Play's photo and
      // video permission review.
      blockedPermissions: [
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.ACCESS_MEDIA_LOCATION",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        // expo-camera is only used to scan QR codes; nothing records audio.
        "android.permission.RECORD_AUDIO",
      ],
    },
    web: {
      bundler: "metro",
      output: "static",
      favicon: "./assets/fastmet/icon.png",
    },
    notification: {
      icon: "./assets/fastmet/notif-logo.png",
      color: "#FFA840",
      androidMode: "default",
      androidCollapsedTitle: "{{unread_count}} new notifications",
    },
    plugins: [
      "expo-router",
      [
        "expo-splash-screen",
        {
          image: "./assets/fastmet/splash.png",
          resizeMode: "contain",
          backgroundColor: "#1C2B39",
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            // R8 shrink + obfuscate (Play "DEX code optimization" warning).
            enableMinifyInReleaseBuilds: true,
          },
        },
      ],
      "expo-font",
      "expo-web-browser",
      "expo-secure-store",
      [
        "expo-camera",
        {
          cameraPermission: CAMERA_PERMISSION_TEXT,
          microphonePermission: false,
          recordAudioAndroid: false,
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/fastmet/notif-logo.png",
          color: "#fff",
        },
      ],
      [
        "expo-contacts",
        {
          "contactsPermission":
            "FastMet lets you pick a sender or receiver from your contacts.",
        },
      ],
      [
        "@sentry/react-native/expo",
        {
          url: "https://sentry.io/",
          project: "fastmet-client",
          organization: "guildsman-technology",
        },
      ],
      "./plugins/withGradleMemory",
      "./plugins/withOptionalFeatures",
      ...(isPreview ? ["./plugins/withChucker"] : []),
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    updates: {
      url: "https://u.expo.dev/177af201-fa0a-44b7-a20b-c22a01e455a7",
    },
    runtimeVersion: {
      policy: "appVersion",
    },
    extra: {
      router: {},
      eas: {
        projectId: "177af201-fa0a-44b7-a20b-c22a01e455a7",
      },
    },
  },
};
