/**
 * Chips drivers pick when they rate a customer, shown on My Rating. Codes
 * must match the backend (`fastmet_backend/src/utils/helpers/clientRating.ts`)
 * and the driver app.
 */
export const CLIENT_NEGATIVE_REASON_LABELS: Record<string, string> = {
  not_ready: "Not ready at pickup",
  rude: "Rude",
  wrong_pin: "Wrong pin or address",
  poorly_packed: "Poorly packed items",
  hard_to_reach: "Hard to reach",
  receiver_not_ready: "Receiver not ready",
};

export const CLIENT_POSITIVE_REASON_LABELS: Record<string, string> = {
  ready_on_time: "Ready on time",
  friendly: "Friendly",
  accurate_pin: "Accurate pin",
  well_packed: "Well-packed items",
  easy_to_reach: "Easy to reach",
  receiver_ready: "Receiver ready",
};
