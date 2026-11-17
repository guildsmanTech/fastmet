import NotLoggedIn from "@/components/notLoggedIn";
import ScreenErrorBoundary from "@/components/ScreenErrorBoundary";
import { queryClient } from "@/lib/queryClient";
import ActiveRoute from "@/components/request_tabs/Active";
import CancelledRoute from "@/components/request_tabs/Cancelled";
import CompletedRoute from "@/components/request_tabs/Completed";
import RequestRoute from "@/components/request_tabs/Request";
import { useAuth } from "@/hooks/useAuth";
import { useBookingCounts } from "@/queries/bookingQueries";
import {
  type ErrorBoundaryProps,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import {
  NavigationState,
  SceneRendererProps,
  TabView,
} from "react-native-tab-view";

type TabRoute = {
  key: string;
  title: string;
};

type CustomTabBarProps = SceneRendererProps & {
  navigationState: NavigationState<TabRoute>;
  counts: Record<string, number>;
};

function CustomTabBar({ navigationState, jumpTo, counts }: CustomTabBarProps) {
  const layout = useWindowDimensions();
  const tabWidth = layout.width / navigationState.routes.length;

  return (
    <View className="flex-row bg-white border-b border-gray-200">
      {navigationState.routes.map((route, idx) => {
        const isFocused = navigationState.index === idx;
        const count = counts[route.key];

        return (
          <Pressable
            key={route.key}
            onPress={() => jumpTo(route.key)}
            className="flex-1 items-center justify-center py-4"
            style={{ width: tabWidth }}
          >
            <View className="relative">
              <Text
                className={`text-sm font-medium ${
                  isFocused ? "text-[#0F2535]" : "text-gray-400"
                }`}
              >
                {route.title}
              </Text>
              {count !== undefined && count > 0 && (
                <View
                  className={`absolute -top-2 -right-5 bg-red-500 rounded-full justify-center items-center ${count > 9 ? " w-5 h-4" : "size-4"}`}
                >
                  <Text className="text-white text-[8px] scale-125 font-bold">
                    {count > 9 ? "9+" : count}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>
        );
      })}
      <Animated.View
        className="absolute bottom-0 h-[3px] bg-[#0F2535]"
        style={{
          width: tabWidth,
          transform: [
            {
              translateX: navigationState.index * tabWidth,
            },
          ],
        }}
      />
    </View>
  );
}

// A booking the cards can't render shows this instead of closing the app.
// Try again drops the cached lists first, so it doesn't re-render the same data.
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <ScreenErrorBoundary
      {...props}
      screen="request"
      onReset={() => queryClient.resetQueries({ queryKey: ["userBookings"] })}
    />
  );
}

export default function Request() {
  const { isLoggedIn } = useAuth();
  const layout = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [routes] = useState<TabRoute[]>([
    { key: "pending", title: "Request" },
    { key: "active", title: "Active" },
    { key: "completed", title: "Completed" },
    { key: "cancelled", title: "Cancelled" },
  ]);
  const params = useLocalSearchParams<{ tab?: string }>();

  const { data: counts, isPending, error, refetch } = useBookingCounts();

  useFocusEffect(
    useCallback(() => {
      if (params.tab) {
        const tabIndex = routes.findIndex((route) => route.key === params.tab);
        if (tabIndex !== -1) {
          setIndex(tabIndex);
        }
      }
    }, [params.tab, routes]),
  );

  // Lazy render - only renders the active tab
  const renderScene = ({ route }: { route: TabRoute }) => {
    switch (route.key) {
      case "pending":
        return <RequestRoute />;
      case "active":
        return <ActiveRoute />;
      case "completed":
        return <CompletedRoute count={counts?.completed ?? 0} />;
      case "cancelled":
        return <CancelledRoute count={counts?.cancelled ?? 0} />;
      default:
        return null;
    }
  };

  if (!isLoggedIn) {
    return <NotLoggedIn />;
  }

  if (isPending)
    return (
      <View className="flex-1 items-center bg-white justify-center">
        <ActivityIndicator size="large" color="#FFA840" />
      </View>
    );
  if (error)
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-lg font-semibold text-gray-500">
          {error.message}
        </Text>
        <Pressable
          onPress={() => refetch()}
          className="bg-lightPrimary py-2 px-4 rounded-md mt-4"
        >
          <Text className="text-white text-center">Retry</Text>
        </Pressable>
      </View>
    );

  return (
    <TabView
      navigationState={{ index, routes }}
      renderScene={renderScene}
      onIndexChange={setIndex}
      initialLayout={{ width: layout.width }}
      lazy
      renderLazyPlaceholder={() => (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="small" color="#999" />
        </View>
      )}
      className="bg-white"
      renderTabBar={(props) => <CustomTabBar {...props} counts={counts} />}
    />
  );
}
