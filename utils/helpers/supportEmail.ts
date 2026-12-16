import {Platform} from "react-native";
import {INSTALLED_BUILD} from "@/utils/appVersion";
import {SUPPORT_EMAIL} from "@/utils/constants";

const APP_NAME = "Client app";

const DEFAULT_BODY =
  "Hi FastMet Support,\n\nFull name:\nRegistered mobile number:\n\n";

/**
 * A mailto link to support. The subject and footer name the app, so support
 * can tell client and driver emails apart in the shared inbox.
 */
export function supportMailto(subject: string, body = DEFAULT_BODY): string {
  const platform = Platform.OS === "ios" ? "iOS" : "Android";
  const build = INSTALLED_BUILD !== null ? `, build ${INSTALLED_BUILD}` : "";
  const footer = `\n\n---\nSent from: FastMet ${APP_NAME} (${platform}${build})`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `[${APP_NAME}] ${subject}`,
  )}&body=${encodeURIComponent(body + footer)}`;
}
