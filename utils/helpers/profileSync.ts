import type {AuthSlice} from "@/store/slices/authSlice";

type ServerProfile = {
  fullName?: string | null;
  gender?: string | null;
  profilePictureUrl?: string | null;
};

/**
 * Store patch for a profile an admin may have changed (`profileUpdated`
 * socket event, or `/auth/me` on launch). Missing fields (older servers)
 * leave the stored value alone.
 */
export function profilePatch(
  profile: ServerProfile | null | undefined,
): Partial<Pick<AuthSlice, "name" | "gender" | "profilePictureUrl">> {
  if (!profile) return {};
  const patch: Partial<Pick<AuthSlice, "name" | "gender" | "profilePictureUrl">> =
    {};
  if (typeof profile.fullName === "string") patch.name = profile.fullName;
  if (profile.gender === "male" || profile.gender === "female") {
    patch.gender = profile.gender;
  }
  if (profile.profilePictureUrl !== undefined) {
    patch.profilePictureUrl = profile.profilePictureUrl ?? "";
  }
  return patch;
}
