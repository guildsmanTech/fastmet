/**
 * Rating chips. Codes must match the backend
 * (`fastmet_backend/src/utils/helpers/driverRating.ts`): 1–3 stars use the
 * "what went wrong" list (at least one required), 4–5 stars the optional
 * "what went well" list.
 */
export const NEGATIVE_RATING_REASONS = [
  {code: "late", label: "Late"},
  {code: "rude", label: "Rude or unprofessional"},
  {code: "careless_items", label: "Careless with items"},
  {code: "unsafe_driving", label: "Unsafe driving"},
  {code: "poor_communication", label: "Poor communication"},
] as const;

export const POSITIVE_RATING_REASONS = [
  {code: "on_time", label: "On time"},
  {code: "friendly", label: "Friendly"},
  {code: "careful_items", label: "Careful with items"},
  {code: "safe_driving", label: "Safe driving"},
  {code: "helpful_loading", label: "Helpful with loading"},
  {code: "good_communication", label: "Good communication"},
] as const;

export const RATING_COMMENT_MAX = 300;

export function reasonsForStars(stars: number) {
  return stars <= 3 ? NEGATIVE_RATING_REASONS : POSITIVE_RATING_REASONS;
}
