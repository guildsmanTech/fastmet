import { fetchRoadPoint } from "@/api/pricing";
import {
  checkDropoffArea,
  checkPickupArea,
  DropoffCheck,
  PickupCheck,
} from "@/api/serviceAreas";
import { iosToastTopOffset, toastConfig } from "@/config/toastConfig";
import { useBookingSettings } from "@/hooks/useBookingSettings";
import { useServiceAreas } from "@/hooks/useServiceAreas";
import { useShake } from "@/hooks/useShakeAnimation";
import { useAppStore } from "@/store/useAppStore";
import { LocationDetails } from "@/types/book";
import { GOOGLE_MAPS_API_KEY } from "@/utils/constants";
import {
  formatLocation,
  formatMeters,
  getFastCurrentPosition,
  reverseGeocode,
} from "@/utils/helpers/location";
import { invalidateServiceAreas } from "@/utils/helpers/pickupArea";
import {
  getArray,
  pushToArray,
  RECENT_PLACE_KEY,
} from "@/utils/helpers/recentPlaceStorage";
import * as Contacts from "expo-contacts";
import * as Location from "expo-location";
import { router } from "expo-router";
import { getDistance } from "geolib";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  Linking,
  Modal,
  Platform,
  ToastAndroid,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { Place } from "react-native-google-places-textinput";
import MapView, { Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import MapPinStepView from "./(search-modal)/MapPinStepView";
import OffRoadWarningModal from "./(search-modal)/OffRoadWarningModal";
import PickupCoverageModal from "./(search-modal)/PickupCoverageModal";
import SearchStepView from "./(search-modal)/SearchStepView";

type SearchType = "pickup" | "dropoff";

type SearchModalProps = {
  visible: boolean;
  onClose: () => void;
  type: SearchType;
};

type Step = "search" | "map";
type Coords = { lat: number; lng: number };
type AllowedPickup = Extract<PickupCheck, { ok: true }>;

const THEME_COLOR = "#FFA840";

const AREA_CHECK_FAILED =
  "Couldn't check this location. Please check your connection and try again.";

const SAME_LOCATION_ERROR =
  "Pickup and drop-off can't be the same location.";

const SAME_LOCATION_THRESHOLD_M = 5;
const MAP_DRAG_VALIDATE_DELAY_MS = 400;
/**
 * The map center must move at least this far from the place the pin step
 * opened on before it counts as a moved pin (new address lookup on confirm).
 * A zoom alone, such as the animateToRegion right after opening, stays put.
 */
const PIN_MOVED_MIN_M = 5;

/** Re-confirming within this distance reuses the last road-point result (no new lookup). */
const ROAD_RECHECK_MIN_MOVE_M = 10;
/** Never hold up "Confirm pin" longer than this for the road lookup. */
const ROAD_LOOKUP_TIMEOUT_MS = 4000;

/** acknowledged = client already saw the off-road warning for this pin. */
type RoadCheck = { pin: Coords; road: Coords | null; acknowledged: boolean };

function metersBetween(a: Coords, b: Coords) {
  return getDistance(
    { latitude: a.lat, longitude: a.lng },
    { latitude: b.lat, longitude: b.lng },
  );
}

/**
 * Local check only (same spot as the other location). The pickup service
 * area and the drop-off area are always checked by the server — see
 * ensurePickupAllowed / ensureDropoffAllowed below.
 */
function validateCoords(
  lat: number,
  lng: number,
  other: LocationDetails | null,
): string | null {
  if (other?.coords) {
    const meters = getDistance(
      { latitude: lat, longitude: lng },
      { latitude: other.coords.lat, longitude: other.coords.lng },
    );
    if (meters <= SAME_LOCATION_THRESHOLD_M) {
      return SAME_LOCATION_ERROR;
    }
  }
  return null;
}

function showValidationError(message: string) {
  if (Platform.OS === "android") {
    ToastAndroid.showWithGravity(message, ToastAndroid.LONG, ToastAndroid.TOP);
  } else {
    // Non-blocking, like Android's toast (an Alert here fired after every pin
    // drag outside the area). Drawn by the <Toast /> inside this modal.
    Toast.show({
      type: "error",
      text1: "Not Available",
      text2: message,
      position: "top",
    });
  }
}

function cleanPhoneInput(value: string) {
  let cleaned = value.replace(/\D/g, "");
  if (cleaned.startsWith("63")) cleaned = cleaned.slice(2);
  if (cleaned.startsWith("0")) cleaned = cleaned.slice(1);
  if (!cleaned.startsWith("9")) cleaned = cleaned.slice(1);
  return cleaned.slice(0, 10);
}

/** Pickup fields from the server check, kept on the saved location. */
function pickupFields(check: AllowedPickup) {
  return {
    cityCode: check.cityCode,
    cityName: check.city,
    checkedVersion: check.version,
  };
}

const SearchModal: React.FC<SearchModalProps> = ({ visible, onClose, type }) => {
  const [recentPlaces, setRecentPlaces] = useState<LocationDetails[]>([]);
  const inset = useSafeAreaInsets();
  const insets = useSafeAreaInsets();
  // Road point farther than this from the pin = not reachable by vehicle (admin setting).
  const { offRoadThresholdMeters } = useBookingSettings();
  const { data: serviceAreas } = useServiceAreas();
  const listVersion = serviceAreas?.version;

  const setPickUp =useAppStore((state) => state.setPickUp);
  const setPickUpAdditionalDetails = useAppStore(
    (state) => state.setPickUpAdditionalDetails,
  );
  const setPickUpContactName = useAppStore(
    (state) => state.setPickUpContactName,
  );
  const setPickUpContactPhone = useAppStore(
    (state) => state.setPickUpContactPhone,
  );

  const setDropOff = useAppStore((state) => state.setDropOff);
  const setDropOffAdditionalDetails = useAppStore(
    (state) => state.setDropOffAdditionalDetails,
  );
  const setDropOffContactName = useAppStore(
    (state) => state.setDropOffContactName,
  );
  const setDropOffContactPhone = useAppStore(
    (state) => state.setDropOffContactPhone,
  );

  const dropOff = useAppStore((state) => state.dropOff);
  const pickUp = useAppStore((state) => state.pickUp);
  const homeAddress = useAppStore((state) => state.address);
  const { shake, animatedStyle } = useShake();
  const [additionalDetails, setAdditionalDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingArea, setCheckingArea] = useState(false);

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [nameError, setNameError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);

  const [showCoverage, setShowCoverage] = useState(false);
  const [offRoadPrompt, setOffRoadPrompt] = useState<{
    distanceLabel: string;
    onUse: () => void;
  } | null>(null);

  const contactLabel = type === "pickup" ? "Sender" : "Receiver";
  const isContactValid = useMemo(
    () => contactName.trim().length > 0 && contactPhone.length === 10,
    [contactName, contactPhone],
  );

  const haveValue = type === "pickup" ? pickUp : dropOff;
  const otherValue = type === "pickup" ? dropOff : pickUp;

  const [searchText, setSearchText] = useState("");
  const [confirmedLocation, setConfirmedLocation] =
    useState<LocationDetails | null>(null);

  const [step, setStep] = useState<Step>("search");
  const [markerCoord, setMarkerCoord] = useState<Coords | null>(null);
  const [mapName, setMapName] = useState("");
  const [mapAddress, setMapAddress] = useState("");
  const [pinMoved, setPinMoved] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const mapRef = useRef<MapView>(null);
  const isInitialRegion = useRef(true);
  // The spot mapName / mapAddress describe (where the pin step opened).
  const addressPinRef = useRef<Coords | null>(null);
  const dragValidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  // Both recent places and manual pin confirmations check road proximity.
  const [roadCheck, setRoadCheck] = useState<RoadCheck | null>(null);
  const roadAbortRef = useRef<AbortController | null>(null);

  // Last server area checks (reused while the pin stays put).
  const pickupCheckRef = useRef<{ pin: Coords; result: PickupCheck } | null>(
    null,
  );
  const dropoffCheckRef = useRef<{ pin: Coords; result: DropoffCheck } | null>(
    null,
  );
  const areaAbortRef = useRef<AbortController | null>(null);
  // One place selection at a time (a slow check + a second tap).
  const selectingRef = useRef(false);
  const sessionRef = useRef(0);

  const cancelRoadCheck = () => {
    roadAbortRef.current?.abort();
    roadAbortRef.current = null;
  };

  const cancelAreaCheck = () => {
    areaAbortRef.current?.abort();
    areaAbortRef.current = null;
  };

  /** Resolves null on failure/timeout — informational, never blocks confirm. */
  const lookupRoadPoint = async (pin: Coords): Promise<Coords | null> => {
    cancelRoadCheck();
    const controller = new AbortController();
    roadAbortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), ROAD_LOOKUP_TIMEOUT_MS);
    try {
      return await fetchRoadPoint(pin, controller.signal);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (roadAbortRef.current === controller) roadAbortRef.current = null;
    }
  };

  /** Last result for (about) this pin, if still current. */
  const cachedPickupCheck = (pin: Coords): PickupCheck | null => {
    const last = pickupCheckRef.current;
    if (!last) return null;
    if (metersBetween(last.pin, pin) >= ROAD_RECHECK_MIN_MOVE_M) return null;
    if (listVersion !== undefined && last.result.version !== listVersion) {
      return null;
    }
    return last.result;
  };

  /**
   * The server's pickup check — the same one quotes and bookings use. Null
   * when it couldn't run (offline / cancelled); the message is shown here.
   */
  const fetchPickupCheck = async (
    pin: Coords,
    signal?: AbortSignal,
  ): Promise<PickupCheck | null> => {
    try {
      const result = await checkPickupArea(pin, signal);
      pickupCheckRef.current = { pin, result };
      // The list changed on the server: refresh it (coverage list, guard).
      if (listVersion !== undefined && result.version !== listVersion) {
        invalidateServiceAreas();
      }
      return result;
    } catch {
      if (!signal?.aborted) showValidationError(AREA_CHECK_FAILED);
      return null;
    }
  };

  /** Last drop-off result for (about) this pin. */
  const cachedDropoffCheck = (pin: Coords): DropoffCheck | null => {
    const last = dropoffCheckRef.current;
    if (!last || metersBetween(last.pin, pin) >= ROAD_RECHECK_MIN_MOVE_M) {
      return null;
    }
    return last.result;
  };

  /**
   * The server's drop-off check (road-reachable, no ferry) — the same one
   * quotes and bookings use. Null when it couldn't run; message shown here.
   */
  const fetchDropoffCheck = async (
    pin: Coords,
    signal?: AbortSignal,
  ): Promise<DropoffCheck | null> => {
    try {
      const result = await checkDropoffArea(pin, signal);
      dropoffCheckRef.current = { pin, result };
      return result;
    } catch {
      if (!signal?.aborted) showValidationError(AREA_CHECK_FAILED);
      return null;
    }
  };

  /** Drop-off gate for every entry path. Shows the error when not allowed. */
  const ensureDropoffAllowed = async (pin: Coords): Promise<boolean> => {
    const result = cachedDropoffCheck(pin) ?? (await fetchDropoffCheck(pin));
    if (!result) return false;
    if (!result.ok) {
      showValidationError(result.message);
      shake();
      return false;
    }
    return true;
  };

  /** Pickup gate for every entry path. Shows the error when not allowed. */
  const ensurePickupAllowed = async (
    pin: Coords,
  ): Promise<AllowedPickup | null> => {
    const result = cachedPickupCheck(pin) ?? (await fetchPickupCheck(pin));
    if (!result) return null;
    if (!result.ok) {
      showValidationError(result.message);
      shake();
      return null;
    }
    return result;
  };

  /**
   * Runs one place selection at a time, with the "checking" indicator.
   * Resolves undefined when another selection is already running.
   */
  const withAreaCheck = async <T,>(
    run: () => Promise<T>,
  ): Promise<T | undefined> => {
    if (selectingRef.current) return undefined;
    selectingRef.current = true;
    setCheckingArea(true);
    try {
      return await run();
    } finally {
      selectingRef.current = false;
      setCheckingArea(false);
    }
  };

  useEffect(() => {
    const session = sessionRef.current;
    setOffRoadPrompt(null);
    if (visible) {
      setAdditionalDetails(haveValue?.additionalDetails || "");
      setConfirmedLocation(haveValue ?? null);
      setSearchText(haveValue ? formatLocation(haveValue) : "");
      setStep("search");
      setMarkerCoord(null);
      setContactName(haveValue?.contactName || "");
      setContactPhone(haveValue?.contactPhone || "");
      setNameError(false);
      setPhoneError(false);
    } else {
      if (dragValidateTimerRef.current) {
        clearTimeout(dragValidateTimerRef.current);
        dragValidateTimerRef.current = null;
      }
      cancelRoadCheck();
      cancelAreaCheck();
      setRoadCheck(null);
      pickupCheckRef.current = null;
      dropoffCheckRef.current = null;
    }
    return () => {
      sessionRef.current = session + 1;
    };
  }, [visible, type, haveValue?.additionalDetails, haveValue]);

  useEffect(() => {
    return () => {
      if (dragValidateTimerRef.current)
        clearTimeout(dragValidateTimerRef.current);
      cancelRoadCheck();
      cancelAreaCheck();
    };
  }, []);

  useEffect(() => {
    async function getRecentPlaces() {
      setRecentPlaces(await getArray(RECENT_PLACE_KEY));
    }
    getRecentPlaces();
  }, [visible]);

  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) router.back();
  }, []);

  const handleUseMyInfo = () => {
    const { name, phoneNumber } = useAppStore.getState();
    if (name) {
      setContactName(name);
      setNameError(false);
    }
    if (phoneNumber) {
      setContactPhone(cleanPhoneInput(phoneNumber));
      setPhoneError(false);
    }
  };

  const handlePickContact = async () => {
    try {
      if (Platform.OS === "android") {
        const { status } = await Contacts.requestPermissionsAsync();
        if (status !== "granted") return;
      }
      const contact = await Contacts.presentContactPickerAsync();
      if (!contact) return;
      if (contact.name) setContactName(contact.name);
      const rawNumber = contact.phoneNumbers?.[0]?.number;
      if (rawNumber) setContactPhone(cleanPhoneInput(rawNumber));
    } catch (err) {
      console.warn("Contact pick failed:", err);
    }
  };

  const goToMapStep = (coords: Coords, name: string, address: string) => {
    const boundsError = validateCoords(coords.lat, coords.lng, otherValue);
    if (boundsError) {
      showValidationError(boundsError);
      shake();
      return;
    }

    isInitialRegion.current = true;
    addressPinRef.current = coords;
    setPinMoved(false);
    setMarkerCoord(coords);
    setMapName(name);
    setMapAddress(address);
    setStep("map");

    cancelRoadCheck();
    setRoadCheck(null);

    requestAnimationFrame(() => {
      mapRef.current?.animateToRegion(
        {
          latitude: coords.lat,
          longitude: coords.lng,
          latitudeDelta: 0.003,
          longitudeDelta: 0.003,
        },
        300,
      );
    });
  };

  /** Search and home open the map after the area check. */
  const selectPlace = (coords: Coords, name: string, address: string) =>
    withAreaCheck(async () => {
      if (type === "pickup" && !(await ensurePickupAllowed(coords))) return;
      if (type === "dropoff" && !(await ensureDropoffAllowed(coords))) return;

      goToMapStep(coords, name, address);
    });

  const handleOnPlaceSelect = async (place: Place) => {
    const loc = place.details?.location;
    if (!loc) return;
    await selectPlace(
      { lat: loc.latitude, lng: loc.longitude },
      place.details?.displayName?.text || "Unknown location",
      place.details?.formattedAddress || "Unknown address",
    );
  };

  const handleRecentPlacePress = async (place: LocationDetails) => {
    if (!place) return;
    Keyboard.dismiss();
    await withAreaCheck(() => confirmPin(place, "recent"));
  };

  const handleCurrentLocation = async () => {
    try {
      setLoading(true);
      const isLocationEnabled = await Location.hasServicesEnabledAsync();

      if (!isLocationEnabled) {
        Alert.alert(
          "Location Services Disabled",
          "Please enable location services in your device settings to use this feature.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Open Settings",
              onPress: () => {
                if (Platform.OS === "ios") Linking.openURL("app-settings:");
                else Linking.openSettings();
              },
            },
          ],
        );
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        showValidationError("Permission to access location was denied");
        return;
      }

      const location = await getFastCurrentPosition();
      const { latitude, longitude } = location.coords;
      const coords = { lat: latitude, lng: longitude };

      const [geocoded, allowed] = await Promise.all([
        reverseGeocode(latitude, longitude),
        type === "pickup"
          ? ensurePickupAllowed(coords)
          : ensureDropoffAllowed(coords),
      ]);
      if (!allowed) return;

      goToMapStep(
        coords,
        geocoded?.name || "Current Location",
        geocoded?.address || "Current Location",
      );
    } catch (error) {
      console.error("Error getting current location:", error);
      showValidationError("Failed to get current location");
    } finally {
      setLoading(false);
    }
  };

  const handleHomePress = async () => {
    if (!homeAddress) return;
    await selectPlace(
      { lat: homeAddress.coords.lat, lng: homeAddress.coords.lng },
      homeAddress.name,
      homeAddress.fullAddress,
    );
  };

  const handleRegionChangeComplete = (region: Region) => {
    const { latitude, longitude } = region;

    if (isInitialRegion.current) {
      isInitialRegion.current = false;
      return;
    }

    if (dragValidateTimerRef.current)
      clearTimeout(dragValidateTimerRef.current);
    dragValidateTimerRef.current = null;
    cancelAreaCheck();

    // Zoom or tiny drift: still the opened place. Keep its exact coords and
    // address (already area-checked), so confirm needs no new lookup.
    const opened = addressPinRef.current;
    if (
      opened &&
      metersBetween(opened, { lat: latitude, lng: longitude }) < PIN_MOVED_MIN_M
    ) {
      setMarkerCoord(opened);
      setPinMoved(false);
      return;
    }

    setMarkerCoord({ lat: latitude, lng: longitude });
    setPinMoved(true);

    dragValidateTimerRef.current = setTimeout(() => {
      dragValidateTimerRef.current = null;
      const error = validateCoords(latitude, longitude, otherValue);
      if (error) {
        showValidationError(error);
        shake();
        return;
      }
      // Early feedback while dragging; "Confirm pin" re-uses this result.
      const pin = { lat: latitude, lng: longitude };
      const controller = new AbortController();
      areaAbortRef.current = controller;
      const check =
        type === "pickup"
          ? fetchPickupCheck(pin, controller.signal)
          : fetchDropoffCheck(pin, controller.signal);
      void check.then((result) => {
        if (areaAbortRef.current === controller) areaAbortRef.current = null;
        if (result && !result.ok) {
          showValidationError(result.message);
          shake();
        }
      });
    }, MAP_DRAG_VALIDATE_DELAY_MS);
  };

  // Car marker + notice after the warning, while the pin stays put.
  const offRoad = useMemo(() => {
    if (!markerCoord || !roadCheck?.road) return null;
    if (metersBetween(roadCheck.pin, markerCoord) >= ROAD_RECHECK_MIN_MOVE_M)
      return null;
    const meters = metersBetween(markerCoord, roadCheck.road);
    if (meters <= offRoadThresholdMeters) return null;
    return { roadPoint: roadCheck.road, meters };
  }, [markerCoord, roadCheck, offRoadThresholdMeters]);

  const confirmPin = async (
    { coords: pin, name, address }: NonNullable<LocationDetails>,
    source: "recent" | "map",
  ) => {
    const session = sessionRef.current;
    const fromMap = source === "map";
    const moved = fromMap && pinMoved;
    const boundsError = validateCoords(pin.lat, pin.lng, otherValue);
    if (boundsError) {
      showValidationError(boundsError);
      shake();
      return;
    }

    let finalName = name;
    let finalAddress = address;

    // Same spot as the last check → reuse it (no new lookup).
    const previous =
      fromMap &&
      roadCheck &&
      metersBetween(roadCheck.pin, pin) < ROAD_RECHECK_MIN_MOVE_M
        ? roadCheck
        : null;

    // Address, road and area lookups run in parallel.
    if (fromMap) setResolvingAddress(true);
    const [geocoded, road, pickupCheck, dropoffCheck] = await Promise.all([
      moved ? reverseGeocode(pin.lat, pin.lng) : Promise.resolve(null),
      previous ? Promise.resolve(previous.road) : lookupRoadPoint(pin),
      type === "pickup"
        ? ((fromMap ? cachedPickupCheck(pin) : null) ?? fetchPickupCheck(pin))
        : Promise.resolve(null),
      type === "dropoff"
        ? ((fromMap ? cachedDropoffCheck(pin) : null) ?? fetchDropoffCheck(pin))
        : Promise.resolve(null),
    ]);
    if (fromMap) setResolvingAddress(false);
    if (session !== sessionRef.current) return;

    const areaCheck = type === "pickup" ? pickupCheck : dropoffCheck;
    if (!areaCheck) return; // couldn't check; message already shown
    if (!areaCheck.ok) {
      showValidationError(areaCheck.message);
      shake();
      return;
    }

    if (moved) {
      finalName = geocoded?.name || "Dropped pin";
      finalAddress =
        geocoded?.address || `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;
    }

    const newLoc: NonNullable<LocationDetails> = {
      name: finalName,
      address: finalAddress,
      coords: pin,
      ...(pickupCheck?.ok ? pickupFields(pickupCheck) : {}),
    };
    const finishConfirm = () => {
      setConfirmedLocation(newLoc);
      setSearchText(formatLocation(newLoc));
      setStep("search");
    };

    const roadMeters = road ? metersBetween(pin, road) : 0;
    const isOffRoad = road !== null && roadMeters > offRoadThresholdMeters;

    // Warn once per pin; confirming again at the same spot means "keep it".
    if (!isOffRoad || previous?.acknowledged) {
      setRoadCheck({ pin, road, acknowledged: previous?.acknowledged ?? false });
      finishConfirm();
      return;
    }

    // Shows the car marker + notice on the map behind the dialog.
    if (!fromMap) goToMapStep(pin, name, address);
    setRoadCheck({ pin, road, acknowledged: true });
    setOffRoadPrompt({
      distanceLabel: formatMeters(roadMeters),
      onUse: finishConfirm,
    });
  };

  const handleMapConfirmPin = async () => {
    if (!markerCoord) return;
    await confirmPin(
      { coords: markerCoord, name: mapName, address: mapAddress },
      "map",
    );
  };

  const handleFinalConfirm = async () => {
    if (!confirmedLocation) return;

    const validName = contactName.trim().length > 0;
    const validPhone = contactPhone.length === 10;

    if (!validName || !validPhone) {
      setNameError(!validName);
      setPhoneError(!validPhone);
      shake();
      showValidationError(
        `${contactLabel} name and mobile number are required.`,
      );
      return;
    }

    let location = confirmedLocation;
    if (type === "pickup") {
      // Re-check if the service areas changed since this pin was checked.
      const stale =
        location.checkedVersion === undefined ||
        (listVersion !== undefined && location.checkedVersion !== listVersion);
      if (stale) {
        const coords = location.coords;
        const allowed = await withAreaCheck(() => ensurePickupAllowed(coords));
        if (!allowed) return;
        location = { ...location, ...pickupFields(allowed) };
      }
      setPickUp(location);
      setPickUpAdditionalDetails(additionalDetails);
      setPickUpContactName(contactName);
      setPickUpContactPhone(contactPhone);
    } else {
      setDropOff(location);
      setDropOffAdditionalDetails(additionalDetails);
      setDropOffContactName(contactName);
      setDropOffContactPhone(contactPhone);
    }

    await pushToArray(RECENT_PLACE_KEY, location);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View
          style={{
            flex: 1,
            paddingTop: insets.top + 5,
            backgroundColor: "white",
          }}
        >
          {step === "map" && markerCoord ? (
            <MapPinStepView
              type={type}
              themeColor={THEME_COLOR}
              additionalDetails={additionalDetails}
              setAdditionalDetails={setAdditionalDetails}
              pinMoved={pinMoved}
              mapAddress={mapAddress}
              markerCoord={markerCoord}
              mapRef={mapRef}
              onRegionChangeComplete={handleRegionChangeComplete}
              resolvingAddress={resolvingAddress}
              offRoad={offRoad}
              onConfirmPin={handleMapConfirmPin}
              onBack={() => setStep("search")}
              bottomInset={inset.bottom}
            />
          ) : (
            <SearchStepView
              type={type}
              themeColor={THEME_COLOR}
              onClose={onClose}
              animatedStyle={animatedStyle}
              searchText={searchText}
              setSearchText={setSearchText}
              onPlaceSelect={handleOnPlaceSelect}
              contactLabel={contactLabel}
              contactName={contactName}
              setContactName={(value) => {
                setContactName(value);
                if (nameError) setNameError(false);
              }}
              contactPhone={contactPhone}
              setContactPhone={(value) => {
                setContactPhone(value);
                if (phoneError) setPhoneError(false);
              }}
              additionalDetails={additionalDetails}
              onUseMyInfo={handleUseMyInfo}
              onPickContact={handlePickContact}
              nameError={nameError}
              phoneError={phoneError}
              cleanPhoneInput={cleanPhoneInput}
              loading={loading}
              checkingLocation={checkingArea}
              onCurrentLocation={handleCurrentLocation}
              homeAddress={homeAddress}
              onHomePress={handleHomePress}
              recentPlaces={recentPlaces}
              onRecentPlacePress={handleRecentPlacePress}
              confirmedLocation={confirmedLocation}
              onEditPin={() => {
                if (!confirmedLocation) return;
                const { coords, name, address } = confirmedLocation;
                goToMapStep(coords, name, address);
              }}
              isContactValid={isContactValid}
              onFinalConfirm={handleFinalConfirm}
              onShowCoverage={
                type === "pickup" ? () => setShowCoverage(true) : undefined
              }
              bottomInset={inset.bottom}
            />
          )}
        </View>
      </TouchableWithoutFeedback>

      <OffRoadWarningModal
        visible={offRoadPrompt !== null}
        distanceLabel={offRoadPrompt?.distanceLabel ?? ""}
        onMovePin={() => setOffRoadPrompt(null)}
        onUsePin={() => {
          offRoadPrompt?.onUse();
          setOffRoadPrompt(null);
        }}
      />

      {type === "pickup" && (
        <PickupCoverageModal
          visible={showCoverage}
          onClose={() => setShowCoverage(false)}
        />
      )}

      {/* iOS draws the app's root toast behind this modal. The last mounted
          <Toast /> takes Toast.show calls, so toasts show here while it's open. */}
      {Platform.OS === "ios" && (
        <Toast config={toastConfig} topOffset={iosToastTopOffset} />
      )}
    </Modal>
  );
};

export default SearchModal;
