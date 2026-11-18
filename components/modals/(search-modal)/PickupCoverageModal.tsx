import {useServiceAreas} from "@/hooks/useServiceAreas";
import {Ionicons} from "@expo/vector-icons";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

type PickupCoverageModalProps = {
  visible: boolean;
  onClose: () => void;
};

const PickupCoverageModal: React.FC<PickupCoverageModalProps> = ({
  visible,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const {data, isPending, isError, refetch} = useServiceAreas();

  // Only cities that take pickups now; regions with none are hidden.
  const regions = (data?.regions ?? [])
    .map((region) => ({
      ...region,
      cities: region.cities.filter((city) => city.enabled),
    }))
    .filter((region) => region.cities.length > 0);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 5,
          paddingBottom: insets.bottom,
          backgroundColor: "white",
        }}
      >
        <View
          className="flex-row items-center justify-center px-4"
          style={{paddingBottom: 16}}
        >
          <Pressable
            onPress={onClose}
            className="absolute -top-1 left-4"
            hitSlop={20}
          >
            <Ionicons name="close" size={28} color="#4B5563" />
          </Pressable>
          <Text className="text-lg font-semibold">Supported pickup areas</Text>
        </View>

        {isPending ? (
          <View className="items-center justify-center flex-1">
            <ActivityIndicator size="large" color="#FFA840" />
          </View>
        ) : isError && regions.length === 0 ? (
          <View className="items-center justify-center flex-1 px-8">
            <Text className="mb-4 text-base text-center text-gray-600">
              We couldn&apos;t load the covered cities. Please check your
              connection.
            </Text>
            <Pressable
              onPress={() => refetch()}
              className="px-5 py-2.5 rounded-lg bg-lightPrimary active:bg-darkPrimary"
            >
              <Text className="font-semibold text-white">Try again</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView className="flex-1 px-4">
            {regions.map((region) => (
              <View key={region.id} className="mb-5">
                <Text className="mb-2 text-xs font-semibold tracking-wider text-gray-500 uppercase">
                  {region.name}
                </Text>
                {region.cities.map((city) => (
                  <View
                    key={city.code}
                    className="flex-row items-center py-2 border-b border-gray-100"
                  >
                    <Ionicons
                      name="location-outline"
                      size={16}
                      color="#6B7280"
                      style={{marginRight: 8}}
                    />
                    <Text className="text-base text-gray-800">{city.label}</Text>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

export default PickupCoverageModal;
