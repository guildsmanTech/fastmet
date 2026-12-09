import {
  CLIENT_NEGATIVE_REASON_LABELS,
  CLIENT_POSITIVE_REASON_LABELS,
} from "@/constants/clientRatingReasons";
import {useMyRating} from "@/queries/ratingQueries";
import {openSupportChat} from "@/utils/helpers/openSupportChat";
import {Ionicons} from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

const STARS = ["5", "4", "3", "2", "1"] as const;

function ReasonList({
  title,
  icon,
  color,
  items,
}: {
  title: string;
  icon: "thumbs-up-outline" | "construct-outline";
  color: string;
  items: {label: string; count: number}[];
}) {
  if (!items.length) return null;
  return (
    <View className="p-4 bg-gray-50 rounded-2xl">
      <View className="flex-row gap-2 items-center mb-3">
        <Ionicons name={icon} size={18} color={color} />
        <Text className="text-base font-bold text-gray-800">{title}</Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {items.map((item) => (
          <View
            key={item.label}
            className="flex-row gap-1 items-center px-3 py-1.5 bg-white rounded-full border border-gray-200"
          >
            <Text className="text-sm text-gray-700">{item.label}</Text>
            <Text className="text-sm font-bold text-gray-900">
              ×{item.count}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The customer's rating from drivers: totals only, never per booking, and
 * updated after every few new ratings so drivers stay anonymous.
 */
export default function MyRatingScreen() {
  const {data, isPending, isError, refetch, isRefetching} = useMyRating();

  if (isPending) {
    return (
      <View className="flex-1 justify-center items-center bg-white">
        <ActivityIndicator size="large" color="#FFA840" />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View className="flex-1 justify-center items-center px-8 bg-white">
        <Text className="text-base text-center text-gray-500">
          Couldn&apos;t load your rating.
        </Text>
        <Pressable
          onPress={() => refetch()}
          className="px-5 py-2 mt-4 rounded-full bg-lightPrimary active:opacity-80"
        >
          <Text className="font-bold text-white">Try again</Text>
        </Pressable>
      </View>
    );
  }

  const maxBar = Math.max(1, ...STARS.map((s) => data.breakdown[s] ?? 0));
  const remaining = Math.max(0, data.minToShow - data.count);

  const liked = data.reasons
    .filter((r) => CLIENT_POSITIVE_REASON_LABELS[r.code])
    .map((r) => ({label: CLIENT_POSITIVE_REASON_LABELS[r.code], count: r.count}));
  const improve = data.reasons
    .filter((r) => CLIENT_NEGATIVE_REASON_LABELS[r.code])
    .map((r) => ({label: CLIENT_NEGATIVE_REASON_LABELS[r.code], count: r.count}));

  return (
    <ScrollView
      className="flex-1 bg-white"
      contentContainerStyle={{padding: 16, paddingBottom: 48, gap: 16}}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={refetch} />
      }
    >
      {/* Summary */}
      <View className="items-center p-6 rounded-2xl bg-secondary">
        {data.average != null ? (
          <>
            <View className="flex-row gap-2 items-center">
              <Ionicons name="star" size={32} color="#FBBF24" />
              <Text className="text-4xl font-bold text-white">
                {data.average.toFixed(1)}
              </Text>
            </View>
            <Text className="mt-1 text-sm text-white/80">
              from {data.count} rating{data.count === 1 ? "" : "s"}
            </Text>
          </>
        ) : (
          <>
            <View className="px-3 py-1 rounded-full bg-white/15">
              <Text className="text-sm font-bold text-white">New</Text>
            </View>
            <Text className="mt-3 text-base text-center text-white">
              {remaining} more rating{remaining === 1 ? "" : "s"} until drivers
              see your average
            </Text>
          </>
        )}
      </View>

      {/* Breakdown */}
      <View className="p-4 bg-gray-50 rounded-2xl">
        <Text className="mb-3 text-base font-bold text-gray-800">
          Star breakdown
        </Text>
        {STARS.map((star) => {
          const value = data.breakdown[star] ?? 0;
          return (
            <View key={star} className="flex-row gap-3 items-center mb-2">
              <View className="flex-row gap-1 items-center w-8">
                <Text className="text-sm text-gray-700">{star}</Text>
                <Ionicons name="star" size={12} color="#FBBF24" />
              </View>
              <View className="overflow-hidden flex-1 h-2.5 bg-gray-200 rounded-full">
                <View
                  className="h-full rounded-full bg-lightPrimary"
                  style={{width: `${(value / maxBar) * 100}%`}}
                />
              </View>
              <Text className="w-8 text-sm text-right text-gray-600">
                {value}
              </Text>
            </View>
          );
        })}
      </View>

      <ReasonList
        title="What drivers liked"
        icon="thumbs-up-outline"
        color="#16A34A"
        items={liked}
      />
      <ReasonList
        title="What to improve"
        icon="construct-outline"
        color="#ED8718"
        items={improve}
      />

      {/* How it works */}
      <View className="flex-row gap-3 items-start p-4 rounded-2xl border border-gray-200">
        <Ionicons name="eye-off-outline" size={18} color="#6B7280" />
        <Text className="flex-1 text-sm text-gray-600">
          Drivers rate you after each trip. Ratings are anonymous, and your
          numbers update after every few new ratings, so you won&apos;t see
          which driver gave which rating.
        </Text>
      </View>

      <Pressable
        onPress={() => openSupportChat()}
        className="flex-row gap-3 items-center p-4 bg-gray-100 rounded-2xl active:opacity-70"
      >
        <Ionicons name="help-buoy-outline" size={20} color="#FFA840" />
        <Text className="flex-1 text-sm text-gray-800">
          Think a rating is unfair?{" "}
          <Text className="font-bold text-darkPrimary">Contact support</Text>
        </Text>
        <Ionicons name="chevron-forward" size={20} color="#FFA840" />
      </Pressable>
    </ScrollView>
  );
}
