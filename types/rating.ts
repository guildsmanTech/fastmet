/** GET /api/client/profile/rating: drivers' ratings of this customer. */
export type MyRating = {
  /** null until `minToShow` published ratings ("New"). */
  average: number | null;
  count: number;
  minToShow: number;
  breakdown: Record<"1" | "2" | "3" | "4" | "5", number>;
  reasons: {code: string; count: number}[];
};
