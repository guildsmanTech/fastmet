import {create} from "zustand";
import {persist} from "zustand/middleware";
import {INSTALLED_BUILD} from "@/utils/appVersion";
import {createSecureStorage} from "./secureStorage";
import {AppUpdateSlice, createAppUpdateSlice} from "./slices/appUpdateSlice";
import {AuthSlice, createAuthSlice} from "./slices/authSlice";
import {
  BookingTypeSlice,
  createBookingTypeSlice,
} from "./slices/bookingTypeSlice";
import {BookSlice, createBookSlice} from "./slices/bookSlice";
import {ChatSlice, createChatSlice} from "./slices/chatSlice";
import {createLoadingSlice, LoadingSlice} from "./slices/loadingStore";
import {
  createNotificationSlice,
  NotificationSlice,
} from "./slices/notificationSlice";
import {createLiveEtaSlice, LiveEtaSlice} from "./slices/liveEtaSlice";
import {createVehicleSlice, VehicleSlice} from "./slices/vehicleSlice";

export type AppStore = BookSlice &
  LoadingSlice &
  AuthSlice &
  ChatSlice &
  VehicleSlice &
  NotificationSlice &
  BookingTypeSlice &
  LiveEtaSlice &
  AppUpdateSlice;

/** The fields that survive an app restart. Add a field here and in `partialize`. */
type PersistedState = Pick<
  AppStore,
  | "phoneNumber"
  | "accountOnHold"
  | "token"
  | "refreshToken"
  | "id"
  | "registrationStep"
  | "approvalStatus"
  | "name"
  | "profilePictureUrl"
  | "gender"
  | "address"
  | "preRegistered"
  | "email"
  | "dismissedSoftBuild"
  | "whatsNewSeenBuild"
  | "supportFabCollapsed"
>;

export const useAppStore = create<AppStore>()(
  persist(
    (...a) => ({
      ...createBookSlice(...a),
      ...createLoadingSlice(...a),
      ...createAuthSlice(...a),
      ...createChatSlice(...a),
      ...createVehicleSlice(...a),
      ...createNotificationSlice(...a),
      ...createBookingTypeSlice(...a),
      ...createLiveEtaSlice(...a),
      ...createAppUpdateSlice(...a),
    }),
    {
      name: "fastmet-client-storage",
      // A fresh install starts at this build. Existing installs keep their
      // acknowledgement, or are eligible for notes on their first upgrade.
      merge: (persisted, current) => ({
        ...current,
        whatsNewSeenBuild: persisted ? null : INSTALLED_BUILD,
        ...(persisted as Partial<PersistedState> | undefined),
      }),
      storage: createSecureStorage<PersistedState>(["token", "refreshToken"]),
      partialize: (state): PersistedState => ({
        phoneNumber: state.phoneNumber,
        accountOnHold: state.accountOnHold,
        token: state.token,
        refreshToken: state.refreshToken,
        id: state.id,
        registrationStep: state.registrationStep,
        approvalStatus: state.approvalStatus,
        name: state.name,
        profilePictureUrl: state.profilePictureUrl,
        gender: state.gender,
        address: state.address,
        preRegistered: state.preRegistered,
        email: state.email,
        dismissedSoftBuild: state.dismissedSoftBuild,
        whatsNewSeenBuild: state.whatsNewSeenBuild,
        supportFabCollapsed: state.supportFabCollapsed,
      }),
    },
  ),
);
