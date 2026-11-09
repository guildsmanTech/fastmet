import DarkStatusBar from "@/components/DarkStatusBar";
import React, {useState} from "react";
import {ActivityIndicator, Platform, StyleSheet, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {WebView} from "react-native-webview";

const URL = "https://www.fastmet.com.ph/app-view/user-register";

export default function UserPreRegistrationScreen() {
  const [loading, setLoading] = useState(true);
  const inset = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        // iOS: the page's 20px top pad is less than the notch / Dynamic
        // Island (47–62pt), so keep the page below it.
        paddingTop: Platform.OS === "ios" ? inset.top : 0,
        paddingBottom: inset.bottom,
        backgroundColor: "white",
      }}
    >
      <DarkStatusBar />
      {loading && (
        <View
          style={{
            ...StyleSheet.absoluteFillObject,
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1,
          }}
        >
          <ActivityIndicator size="large" />
        </View>
      )}
      <WebView
        source={{uri: URL}}
        style={{flex: 1}}
        injectedJavaScriptBeforeContentLoaded={`
          document.addEventListener('DOMContentLoaded', function() {
            document.body.style.paddingTop = '20px';
          });
          true;
        `}
        onLoadEnd={() => setLoading(false)}
        onShouldStartLoadWithRequest={(request) =>
          request.url === URL ||
          // iOS also asks for iframe loads (the form's reCAPTCHA); they can't
          // move the user to another page.
          (Platform.OS === "ios" && request.isTopFrame === false)
        }
        setSupportMultipleWindows={false}
        onOpenWindow={() => {}}
        originWhitelist={["https://*"]}
        onError={(syntheticEvent) => {
          console.log("WebView error:", syntheticEvent.nativeEvent);
        }}
        onHttpError={(syntheticEvent) => {
          console.log("WebView HTTP error:", syntheticEvent.nativeEvent);
        }}
      />
    </View>
  );
}
