import {VoucherTemplate} from "@/types/voucher";
import {Ionicons} from "@expo/vector-icons";
import {ComponentProps, ReactNode} from "react";
import {Text, View} from "react-native";

export type IconName = ComponentProps<typeof Ionicons>["name"];

// Flat "ticket" shell shared by voucher cards: no shadows (iOS drops shadows on
// overflow-hidden views) and a tinted surface so it stands out on white
// screens. Notches and perforation are painted in the screen color so they
// read as cut-outs; only place tickets on a white background.
const SCREEN_BG = "#FFFFFF";
const STUB_WIDTH = 96;
const NOTCH_SIZE = 18;

const THEMES = {
  delivery: {
    stub: "#ED8718",
    surface: "#FFF3E3",
    accent: "#B45309",
    icon: "cube" as IconName,
  },
  load_credit: {
    stub: "#8B5CF6",
    surface: "#F3EEFF",
    accent: "#6D28D9",
    icon: "phone-portrait" as IconName,
  },
};

const MUTED_THEME = {stub: "#A1A1AA", surface: "#F4F4F5", accent: "#71717A"};

export type VoucherTheme = (typeof THEMES)["delivery"];

export function getVoucherTheme(
  type: VoucherTemplate["type"],
  muted = false,
): VoucherTheme {
  const base = THEMES[type] ?? THEMES.delivery;
  return muted ? {...base, ...MUTED_THEME} : base;
}

type VoucherTicketProps = {
  template: VoucherTemplate;
  theme: VoucherTheme;
  bodyClassName?: string;
  children: ReactNode;
};

export default function VoucherTicket({
  template,
  theme,
  bodyClassName = "",
  children,
}: VoucherTicketProps) {
  const {value, discountType, type} = template;
  const amount =
    discountType === "fixed"
      ? `₱${value.toLocaleString("en-US", {maximumFractionDigits: 2})}`
      : `${value}%`;
  const amountSuffix =
    type === "load_credit" && discountType === "fixed" ? "CREDIT" : "OFF";

  return (
    <View
      className="overflow-hidden flex-row rounded-2xl"
      style={{backgroundColor: theme.surface}}
    >
      {/* Stub - value */}
      <View
        className="justify-center items-center px-2 py-4"
        style={{width: STUB_WIDTH, backgroundColor: theme.stub}}
      >
        <View
          className="justify-center items-center mb-1.5 rounded-full size-8"
          style={{backgroundColor: "rgba(255,255,255,0.22)"}}
        >
          <Ionicons name={theme.icon} size={16} color="#FFF" />
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          className="text-2xl font-extrabold text-white"
        >
          {amount}
        </Text>
        <Text className="text-[11px] font-bold tracking-widest text-white/90">
          {amountSuffix}
        </Text>
      </View>

      {/* Body */}
      <View className={`flex-1 py-3.5 pr-3.5 pl-4 ${bodyClassName}`}>
        {children}
      </View>

      {/* Ticket notches */}
      <View style={[notchStyle, {top: -NOTCH_SIZE / 2}]} />
      <View style={[notchStyle, {bottom: -NOTCH_SIZE / 2}]} />

      {/* Perforation: a uniform dashed border clipped to its left edge, since
          single-side dashed borders don't render on iOS. */}
      <View
        style={{
          position: "absolute",
          left: STUB_WIDTH - 1,
          top: NOTCH_SIZE / 2 + 6,
          bottom: NOTCH_SIZE / 2 + 6,
          width: 2,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: 12,
            borderWidth: 2,
            borderStyle: "dashed",
            borderColor: SCREEN_BG,
          }}
        />
      </View>
    </View>
  );
}

const notchStyle = {
  position: "absolute" as const,
  left: STUB_WIDTH - NOTCH_SIZE / 2,
  width: NOTCH_SIZE,
  height: NOTCH_SIZE,
  borderRadius: NOTCH_SIZE / 2,
  backgroundColor: SCREEN_BG,
};

export function VoucherCodeChip({code, color}: {code: string; color: string}) {
  // Uniform dashed border renders on both platforms.
  return (
    <View
      className="flex-row items-center self-start px-2 py-1 rounded-md"
      style={{borderWidth: 1, borderStyle: "dashed", borderColor: color}}
    >
      <Ionicons name="pricetag" size={11} color={color} />
      <Text
        className="ml-1 text-xs font-bold tracking-widest"
        style={{color}}
      >
        {code}
      </Text>
    </View>
  );
}

export function VoucherMetaRow({
  icon,
  text,
  danger = false,
}: {
  icon: IconName;
  text: string;
  danger?: boolean;
}) {
  return (
    <View className="flex-row items-center">
      <Ionicons name={icon} size={14} color={danger ? "#DC2626" : "#6B7280"} />
      <Text
        className={`ml-1.5 text-xs ${
          danger ? "font-semibold text-red-600" : "text-gray-600"
        }`}
      >
        {text}
      </Text>
    </View>
  );
}
