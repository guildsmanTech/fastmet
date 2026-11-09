import DarkStatusBar from "@/components/DarkStatusBar";
import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} initialRouteName="auth" />
      {/* Every auth screen has a white top. */}
      <DarkStatusBar />
    </>
  );
}
