import { useAppStore } from "@/store/useAppStore";
import { STATIC_IMAGES } from "@/utils/constants";
import { Image } from "expo-image";
import { cssInterop } from "nativewind";
import React, { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  View,
} from "react-native";

const AnimatedView = cssInterop(Animated.View, { className: "style" });

export default function LoadingModal() {
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0)).current;

  const loading = useAppStore((state) => state.isLoading);

  useEffect(() => {
    if (loading) {
      // Scale in animation when modal becomes visible
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 50,
        friction: 7,
        useNativeDriver: true,
      }).start();

      // Start rotation
      Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 1500,
          easing: Easing.bezier(0.65, 0, 0.35, 1),
          useNativeDriver: true,
        })
      ).start();
    } else {
      // Reset animations when hidden
      scaleAnim.setValue(0);
      rotateAnim.setValue(0);
    }
  }, [loading, rotateAnim, scaleAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const content = (
    <View className="items-center justify-center flex-1 bg-black/50">
      <AnimatedView
        className="items-center p-10 rounded-3xl backdrop-blur-xl"
        style={{
          transform: [{ scale: scaleAnim }],
        }}
      >
        <View className="relative items-center justify-center w-24 h-24">
          {/* Outer spinning ring */}
          <AnimatedView
            className="absolute border-[5px] border-orange-500 rounded-full size-32 border-t-transparent border-l-transparent shadow-2xl"
            style={{ transform: [{ rotate: spin }] }}
          />

          {/* Inner glow effect */}
          <View className="absolute rounded-full bg-orange-400/20 size-28 blur-xl" />

          {/* Logo */}
          <Image
            source={STATIC_IMAGES.fastmetLogo}
            style={{ width: 60, height: 75 }}
            contentFit="contain"
          />
        </View>
      </AnimatedView>
    </View>
  );

  // iOS: as a Modal this competes with the screens' own Modals. It fails to
  // show over them, and showing and hiding it quickly (route fetches) can leave
  // an invisible layer that blocks every touch (facebook/react-native#50152).
  // It's rendered above the navigator in app/_layout.tsx, so a full-screen
  // view covers the app the same way.
  if (Platform.OS === "ios") {
    if (!loading) return null;
    return (
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        {content}
      </View>
    );
  }

  return (
    <Modal
      transparent
      animationType="fade"
      visible={loading}
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      {content}
    </Modal>
  );
}
