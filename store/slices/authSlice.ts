import {UserAddress} from "@/types/user";
import {StateCreator} from "zustand";
import type {ChatSlice} from "./chatSlice";
import type {LiveEtaSlice} from "./liveEtaSlice";
import type {NotificationSlice} from "./notificationSlice";
import {useDriverLocationStore} from "../useDriverLocationStore";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface AuthSlice {
  phoneNumber: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  accountOnHold: boolean;
  id: string | null;
  registrationStep: number;
  approvalStatus: ApprovalStatus;
  name: string;
  email: string | null;
  token: string | null;
  refreshToken: string | null;
  gender: "male" | "female" | null;
  address: UserAddress | null;
  profilePictureUrl: string;
  preRegistered: boolean;

  setAuthData: (
    data: Partial<Omit<AuthSlice, "setAuthData" | "logout">>,
  ) => void;
  logout: () => void;
}

export const createAuthSlice: StateCreator<
  AuthSlice & LiveEtaSlice & NotificationSlice & ChatSlice,
  [],
  [],
  AuthSlice
> = (set, get) => ({
  phoneNumber: "",
  phoneVerified: false,
  emailVerified: false,
  accountOnHold: false,
  id: null,
  registrationStep: 1,
  approvalStatus: "pending",
  name: "",
  email: null,
  token: null,
  refreshToken: null,
  gender: null,
  address: null,
  profilePictureUrl: "",
  preRegistered: false,

  setAuthData: (data) =>
    set((state) => ({
      ...state,
      ...(data.id && data.id !== state.id ? {accountOnHold: false} : {}),
      ...data,
    })),

  logout: () => {
    get().clearLiveEtaCache();
    // Clear all driver location cache entries on logout as safety net
    useDriverLocationStore.getState().clearDriverLocationCache();
    set({
      phoneNumber: "",
      phoneVerified: false,
      emailVerified: false,
      accountOnHold: false,
      id: null,
      name: "",
      email: null,
      token: null,
      refreshToken: null,
      address: null,
      gender: null,
      registrationStep: 1,
      approvalStatus: "pending",
      profilePictureUrl: "",
      preRegistered: false,
      // The next account on this device must not see these until refetched.
      unreadNotificationCount: 0,
      unreadAnnouncementCount: 0,
      unreadConversationsCount: 0,
      activeChat: null,
    });
  },
});
