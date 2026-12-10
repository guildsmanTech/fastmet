import {FEE_CHANGED_CODE, quoteRepin, repin} from "@/api/wrongPin";
import {useBookingSettings} from "@/hooks/useBookingSettings";
import {queryClient} from "@/lib/queryClient";
import {invalidateFees} from "@/queries/feeQueries";
import {applyWrongPinState} from "@/sockets/handlers/wrongPin";
import type {ActiveBooking, RepinQuote, WrongPinStage} from "@/types/book";
import {STATIC_IMAGES} from "@/utils/constants";
import {formatPhp} from "@/utils/helpers/feeProof";
import {getFastCurrentPosition, reverseGeocode} from "@/utils/helpers/location";
import {
  localRepinProblem,
  metersBetween,
  placeWord,
  REPIN_DETAILS_MAX,
} from "@/utils/helpers/wrongPin";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";
import {Ionicons} from "@expo/vector-icons";
import {isAxiosError} from "axios";
import {Image} from "expo-image";
import * as Location from "expo-location";
import {useRef, useState} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import {KeyboardAvoidingView} from "react-native-keyboard-controller";
import MapView, {
  Circle,
  Marker,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

type Coords = {lat: number; lng: number};

type Props = {
  booking: ActiveBooking;
  stage: WrongPinStage;
  onBack: () => void;
  onDone: () => void;
};

/** A price for this pin, with the place it resolved to. */
type PricedPin = {
  pin: Coords;
  quote: RepinQuote;
  name: string;
  address: string;
};

/** A priced pin stays valid while the map center moves less than this. */
const QUOTE_KEEP_METERS = 10;
const MAX_NAME = 200;
const MAX_ADDRESS = 300;

const errorOf = (error: unknown) => {
  if (!isAxiosError(error)) {
    return {
      code: null,
      message: "Something went wrong. Please try again.",
      data: null,
    };
  }
  const data = error.response?.data;
  return {
    code: typeof data?.code === "string" ? data.code : null,
    message:
      typeof data?.message === "string"
        ? data.message
        : "Couldn't reach FastMet. Check your connection and try again.",
    data,
  };
};

const isQuote = (value: unknown): value is RepinQuote =>
  !!value &&
  typeof value === "object" &&
  typeof (value as RepinQuote).fee === "number" &&
  typeof (value as RepinQuote).extraKm === "number";

/** Who pays the re-pin fee, in words. */
function feeLine(quote: RepinQuote, stage: WrongPinStage): string {
  if (quote.fee <= 0) return "No extra charge.";
  if (quote.collect === "client_fee") {
    return "You pay this to FastMet in the app; it goes to your driver. You can book again once it's paid.";
  }
  return stage === "dropoff"
    ? "The receiver pays this to the driver with the fare."
    : "Paid to your driver with the fare.";
}

/** Move the pin on the map, see the server's price, confirm (inside WrongPinGate). */
export default function WrongPinRepinView({
  booking,
  stage,
  onBack,
  onDone,
}: Props) {
  const insets = useSafeAreaInsets();
  const {wrongPinMaxKm} = useBookingSettings();
  const place = placeWord(stage);
  const stop = stage === "pickup" ? booking.pickUp : booking.dropOff;
  const other = stage === "pickup" ? booking.dropOff : booking.pickUp;
  // The pin the driver reported; the map starts here.
  const [start] = useState<Coords | null>(() => stop?.coords ?? null);

  const mapRef = useRef<MapView>(null);
  const [center, setCenter] = useState<Coords | null>(start);
  const [details, setDetails] = useState(stop?.additionalDetails ?? "");
  const [priced, setPriced] = useState<PricedPin | null>(null);
  const [maxKm, setMaxKm] = useState(wrongPinMaxKm);
  const [busy, setBusy] = useState<"quote" | "confirm" | "locate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  if (!start) return null;

  const onRegionChangeComplete = (region: Region) => {
    const next = {lat: region.latitude, lng: region.longitude};
    setCenter(next);
    if (priced && metersBetween(priced.pin, next) >= QUOTE_KEEP_METERS) {
      setPriced(null);
    }
  };

  const run = async (
    kind: "quote" | "confirm" | "locate",
    task: () => Promise<void>,
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setError(null);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const goToMyLocation = () =>
    run("locate", async () => {
      try {
        let {status} = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") {
          ({status} = await Location.requestForegroundPermissionsAsync());
        }
        if (status !== "granted") {
          setError(
            "Allow location access to use your position, or move the map.",
          );
          return;
        }
        const {coords} = await getFastCurrentPosition();
        mapRef.current?.animateToRegion(
          {
            latitude: coords.latitude,
            longitude: coords.longitude,
            latitudeDelta: 0.003,
            longitudeDelta: 0.003,
          },
          400,
        );
      } catch (err) {
        console.warn("[wrongPin] current location failed", err);
        setError("Couldn't get your location. Move the map instead.");
      }
    });

  const checkPrice = () =>
    run("quote", async () => {
      const pin = center ?? start;
      const problem = localRepinProblem({
        pin,
        current: start,
        other: other?.coords ?? null,
        stage,
      });
      if (problem) {
        setError(problem);
        return;
      }
      try {
        const [quote, geocoded] = await Promise.all([
          quoteRepin(booking._id, stage, pin),
          reverseGeocode(pin.lat, pin.lng),
        ]);
        setPriced({
          pin,
          quote,
          name: (geocoded?.name || "Dropped pin").slice(0, MAX_NAME),
          address: (
            geocoded?.address || `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`
          ).slice(0, MAX_ADDRESS),
        });
      } catch (err) {
        const {code, message, data} = errorOf(err);
        if (code === "TOO_FAR" && typeof data?.maxKm === "number")
          setMaxKm(data.maxKm);
        setError(message);
      }
    });

  const confirm = () =>
    run("confirm", async () => {
      if (!priced) return;
      try {
        const res = await repin(
          booking._id,
          stage,
          {
            lat: priced.pin.lat,
            lng: priced.pin.lng,
            name: priced.name,
            address: priced.address,
            ...(details.trim() ? {additionalDetails: details.trim()} : {}),
          },
          priced.quote.fee,
        );
        applyWrongPinState(res);
        if (res.clientFeeId) invalidateFees();
        onDone();
        Toast.show({
          type: "success",
          text1: `${place[0].toUpperCase()}${place.slice(1)} pin moved`,
          text2:
            res.quote.fee > 0
              ? `Your driver is going to the new ${place}. Re-pin fee: ${formatPhp(res.quote.fee)}.`
              : `Your driver is going to the new ${place}.`,
          position: "top",
          topOffset: TOAST_TOP_OFFSET,
          visibilityTime: 6000,
        });
      } catch (err) {
        const {code, message, data} = errorOf(err);
        if (code === FEE_CHANGED_CODE && isQuote(data?.quote)) {
          setPriced({...priced, quote: data.quote});
          setError(
            `The price changed to ${formatPhp(data.quote.fee)}. Check it and confirm again.`,
          );
          return;
        }
        setError(message);
        // The report may have changed meanwhile (support decided, booking ended).
        void queryClient.invalidateQueries({
          queryKey: ["userBooking", booking._id],
        });
      }
    });

  return (
    <View className="flex-1 bg-white" style={{paddingTop: insets.top + 5}}>
      <View
        className="flex-row justify-center items-center px-4"
        style={{paddingBottom: Platform.OS === "ios" ? 20 : 14}}
      >
        <Pressable
          onPress={onBack}
          disabled={busy === "confirm"}
          className="absolute -top-1 left-4"
          hitSlop={20}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons
            name="chevron-back-outline"
            size={Platform.OS === "ios" ? 34 : 28}
            color="#FFA840"
          />
        </Pressable>
        <Text className="text-lg font-semibold">Move {place} pin</Text>
      </View>

      <KeyboardAvoidingView style={{flex: 1}} behavior="padding">
        <View className="flex-1">
          <MapView
            ref={mapRef}
            provider={PROVIDER_GOOGLE}
            style={{flex: 1}}
            initialRegion={{
              latitude: start.lat,
              longitude: start.lng,
              latitudeDelta: 0.006,
              longitudeDelta: 0.006,
            }}
            onRegionChangeComplete={onRegionChangeComplete}
          >
            {/* Always mounted (iOS map children rule, utils/helpers/mapChildren.ts). */}
            <Circle
              center={{latitude: start.lat, longitude: start.lng}}
              radius={maxKm * 1000}
              strokeColor="rgba(237,135,24,0.7)"
              strokeWidth={2}
              fillColor="rgba(255,168,64,0.06)"
            />
            <Marker
              coordinate={{latitude: start.lat, longitude: start.lng}}
              anchor={{x: 0.5, y: 0.5}}
              title="Current pin"
              description="Where your driver is now"
            >
              <View
                collapsable={false}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: "#6B7280",
                  borderWidth: 3,
                  borderColor: "#FFFFFF",
                }}
              />
            </Marker>
          </MapView>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              marginLeft: -15,
              marginTop: -50,
            }}
          >
            <Image source={STATIC_IMAGES.pin} style={{width: 30, height: 50}} />
          </View>
          <Pressable
            onPress={goToMyLocation}
            disabled={busy !== null}
            className="absolute right-4 bottom-4 justify-center items-center w-12 h-12 bg-white rounded-full"
            style={{
              elevation: 4,
              shadowColor: "#000",
              shadowOpacity: 0.2,
              shadowRadius: 4,
            }}
            accessibilityRole="button"
            accessibilityLabel="Go to my location"
          >
            {busy === "locate" ? (
              <ActivityIndicator size="small" color="#ED8718" />
            ) : (
              <Ionicons name="locate" size={22} color="#ED8718" />
            )}
          </Pressable>
        </View>

        <View
          className="gap-3 px-5 pt-3 bg-white"
          style={{paddingBottom: insets.bottom || 12}}
        >
          {priced ? (
            <View className="gap-1 p-3 bg-gray-50 rounded-xl">
              <Text
                className="text-sm font-bold text-gray-900"
                numberOfLines={1}
              >
                {priced.name}
              </Text>
              <Text className="text-xs text-gray-600" numberOfLines={2}>
                {priced.address}
              </Text>
              <View className="flex-row justify-between mt-2">
                <Text className="text-sm text-gray-600">
                  Extra distance: {priced.quote.extraKm} km
                </Text>
                <Text className="text-base font-bold text-darkPrimary">
                  {priced.quote.fee > 0
                    ? `+ ${formatPhp(priced.quote.fee)}`
                    : "Free"}
                </Text>
              </View>
              <Text className="text-xs leading-5 text-gray-500">
                {feeLine(priced.quote, stage)}
              </Text>
            </View>
          ) : (
            <Text className="text-xs text-center text-gray-500">
              Move the map so the pin is on the right spot (within {maxKm} km of
              the gray dot), then check the price.
            </Text>
          )}

          <TextInput
            value={details}
            onChangeText={setDetails}
            maxLength={REPIN_DETAILS_MAX}
            placeholder="Landmark or details (optional), e.g. blue gate"
            placeholderTextColor="#9CA3AF"
            editable={busy !== "confirm"}
            className="p-3 text-base text-gray-800 rounded-xl border border-gray-200"
          />

          {!!error && <Text className="text-sm text-red-600">{error}</Text>}

          <Pressable
            onPress={priced ? confirm : checkPrice}
            disabled={busy !== null}
            className="items-center py-3.5 rounded-lg bg-lightPrimary active:bg-darkPrimary"
          >
            {busy === "quote" || busy === "confirm" ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text className="text-base font-bold text-white">
                {priced ? "Confirm new pin" : "Check price"}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
