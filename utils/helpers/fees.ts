import type {Href} from "expo-router";
import {pushOnce} from "./navigation";

// app/(root_screens)/fees/[id].tsx. Cast until the dev server regenerates
// the typed-routes file with the new screen.
const FEE_SCREEN_PATH = "/(root_screens)/fees/[id]";

/** Opens the fee payment screen (pay, see the review, or the result). */
export function openFeeScreen(feeId: string) {
  pushOnce({pathname: FEE_SCREEN_PATH, params: {id: feeId}} as unknown as Href);
}
