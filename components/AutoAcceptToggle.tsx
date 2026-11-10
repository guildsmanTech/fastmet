import {Ionicons} from "@expo/vector-icons";
import {ActivityIndicator, Pressable, Switch, Text, View} from "react-native";

/**
 * Auto accept on/off: the first driver to offer gets the booking. Turning it
 * on is blocked while offers are waiting (`hasOffers`); the customer chooses
 * or rejects them first. Turning it off always works. `dark` is for the
 * searching screen's map overlay.
 */
export default function AutoAcceptToggle({
  value,
  onChange,
  hasOffers = false,
  pending = false,
  disabled = false,
  variant = "light",
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  hasOffers?: boolean;
  pending?: boolean;
  disabled?: boolean;
  variant?: "light" | "dark";
}) {
  const dark = variant === "dark";
  const lockedOff = !value && hasOffers;
  const blocked = disabled || pending || lockedOff;

  const subtitle = lockedOff
    ? "Choose or reject all offers first to turn this on."
    : value
      ? "The first driver to offer gets your booking."
      : "Give your booking to the first driver who offers.";

  return (
    <Pressable
      onPress={() => {
        if (!blocked) onChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityLabel="Auto accept"
      accessibilityHint={subtitle}
      accessibilityState={{checked: value, disabled: blocked}}
      className={`flex-row gap-3 items-center rounded-xl border ${
        dark
          ? `px-3 py-2 ${value ? "bg-orange-500/20 border-lightPrimary/60" : "bg-white/10 border-white/25"}`
          : `px-4 py-3 bg-white ${value ? "border-lightPrimary" : "border-gray-200"} active:bg-gray-50`
      }`}
    >
      <View
        className={`justify-center items-center rounded-full ${
          dark ? "size-8" : "w-10 h-10"
        } ${value ? (dark ? "bg-orange-500" : "bg-orange-100") : dark ? "bg-white/15" : "bg-orange-50"}`}
      >
        <Ionicons
          name={value ? "flash" : "flash-outline"}
          size={dark ? 16 : 22}
          color={dark ? "#FFFFFF" : value ? "#ED8718" : "#FFA840"}
        />
      </View>
      <View className="flex-1">
        <Text
          className={`text-sm ${dark ? "font-semibold text-white" : "font-medium text-gray-800"}`}
        >
          Auto accept
        </Text>
        <Text
          className={`text-xs ${
            lockedOff
              ? dark
                ? "text-orange-300"
                : "text-darkPrimary"
              : dark
                ? "text-gray-300"
                : "text-gray-500"
          }`}
        >
          {subtitle}
        </Text>
      </View>
      {pending ? (
        <ActivityIndicator size="small" color="#FFA840" />
      ) : (
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={blocked}
          trackColor={{false: dark ? "#6B7280" : "#D1D5DB", true: "#FFA840"}}
          thumbColor={value ? "#fff" : "#f4f3f4"}
          ios_backgroundColor={dark ? "#6B7280" : "#D1D5DB"}
        />
      )}
    </Pressable>
  );
}
