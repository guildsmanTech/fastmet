import {useAppStore} from "@/store/useAppStore";
import {profilePatch} from "@/utils/helpers/profileSync";
import {Socket} from "socket.io-client";

type ProfileUpdatedPayload = {
  fullName?: string | null;
  gender?: string | null;
  profilePictureUrl?: string | null;
};

/**
 * An admin changed this client's name, gender or photo (e.g. after a support
 * request). Patch the stored profile so the drawer and profile screen update.
 */
export const profileUpdated = (socket: Socket) => {
  const handler = (payload: ProfileUpdatedPayload = {}) => {
    useAppStore.getState().setAuthData(profilePatch(payload));
  };
  socket.on("profileUpdated", handler);
  return () => {
    socket.off("profileUpdated", handler);
  };
};
