import api from "@/lib/axios";
import type {RepinQuote, WrongPinStage, WrongPinState} from "@/types/book";

// Wrong pin: the driver reported that a stop's pin is in the wrong place.
// The client moves the pin (priced by the server) or says it's correct.
// The server checks everything; the app only shows its answers.

type LatLng = {lat: number; lng: number};

export type RepinLocation = LatLng & {
  name: string;
  address: string;
  additionalDetails?: string;
};

/** 409 codes the re-pin screen answers in its own way. */
export const FEE_CHANGED_CODE = "FEE_CHANGED";

/** Prices a new pin. Changes nothing. */
export const quoteRepin = async (
  bookingId: string,
  stage: WrongPinStage,
  location: LatLng,
): Promise<RepinQuote> => {
  const res = await api.post<{success: boolean; quote: RepinQuote}>(
    `/booking/${bookingId}/wrong-pin/quote`,
    {stage, location},
  );
  return res.data.quote;
};

/**
 * Moves the pin. `expectedFee` is the fee the client confirmed; the server
 * refuses another one (409 FEE_CHANGED with the new `quote`).
 */
export const repin = async (
  bookingId: string,
  stage: WrongPinStage,
  location: RepinLocation,
  expectedFee: number,
): Promise<WrongPinState & {quote: RepinQuote; clientFeeId: string | null}> => {
  const res = await api.post<
    {
      success: boolean;
      quote: RepinQuote;
      clientFeeId: string | null;
    } & WrongPinState
  >(`/booking/${bookingId}/wrong-pin/repin`, {stage, location, expectedFee});
  return res.data;
};

/** "My pin is correct": support checks it. */
export const disputeWrongPin = async (
  bookingId: string,
  stage: WrongPinStage,
  note?: string,
): Promise<WrongPinState> => {
  const res = await api.post<{success: boolean} & WrongPinState>(
    `/booking/${bookingId}/wrong-pin/dispute`,
    {stage, ...(note ? {note} : {})},
  );
  return res.data;
};
