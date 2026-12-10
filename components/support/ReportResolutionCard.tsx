import type {ReportResolution} from "@/types/report";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {Text, View} from "react-native";

// The decision from the viewer's side. The backend sends only the viewer's
// own penalty and never tells the reported person a report was false.
const DECISION_TEXT: Record<
  "reporter" | "reported",
  Record<ReportResolution["decision"], string>
> = {
  reporter: {
    upheld: "We reviewed your report and took action.",
    not_upheld:
      "We couldn't confirm what you reported, so no action was taken.",
    false_report: "We reviewed your report and found it wasn't accurate.",
  },
  reported: {
    upheld: "We reviewed this report and found it valid.",
    not_upheld: "We reviewed this report. No action was taken against you.",
    false_report: "We reviewed this report. No action was taken against you.",
  },
};

function penaltyText(
  resolution: ReportResolution,
  viewer: "reporter" | "reported",
): string | null {
  switch (resolution.penalty) {
    case "warning":
      return "You received a warning. More reports may lead to a suspension.";
    case "suspension":
      return resolution.suspendedUntil
        ? `Your account is suspended until ${new Date(
            resolution.suspendedUntil,
          ).toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric",
          })}.`
        : "Your account is suspended.";
    case "deactivation":
      return "Your account has been deactivated. Contact support if you think this is a mistake.";
    default:
      if (resolution.fee) {
        return `You owe a ₱${resolution.fee.amount.toLocaleString("en-US")} fee for the driver's trip. You can book again once it's paid.`;
      }
      return viewer === "reported" && resolution.decision === "upheld"
        ? "No penalty this time. Please follow FastMet's rules on every booking."
        : null;
  }
}

export default function ReportResolutionCard({
  resolution,
  viewer,
}: {
  resolution: ReportResolution;
  viewer: "reporter" | "reported";
}) {
  const penalty = penaltyText(resolution, viewer);
  const isPenalty = resolution.penalty !== "none" || !!resolution.fee;

  return (
    <View className="p-4 mb-4 bg-gray-900 rounded-xl">
      <Text className="mb-2 text-xs font-semibold text-gray-400">
        REVIEW RESULT
      </Text>
      <Text className="leading-6 text-white">
        {DECISION_TEXT[viewer][resolution.decision]}
      </Text>
      {penalty && (
        <View className="flex-row gap-2 items-start pt-3 mt-3 border-t border-gray-700">
          <Ionicons
            name={isPenalty ? "shield-outline" : "information-circle-outline"}
            size={16}
            color={isPenalty ? "#F87171" : "#9CA3AF"}
          />
          <Text
            className={`flex-1 text-sm ${
              isPenalty ? "font-semibold text-red-400" : "text-gray-300"
            }`}
          >
            {penalty}
          </Text>
        </View>
      )}
      {resolution.message && (
        <View className="pt-3 mt-3 border-t border-gray-700">
          <Text className="mb-1 text-xs font-semibold text-gray-400">
            MESSAGE FROM FASTMET SUPPORT
          </Text>
          <Text className="leading-6 text-white">{resolution.message}</Text>
        </View>
      )}
    </View>
  );
}
