// Receipt rules for a fee payment, same as the backend (manualTopUpSchema
// referenceField / moneyField). The server checks again; these only give
// instant feedback.

/** Highest amount a receipt may show (typo guard, same as the backend). */
export const MAX_AMOUNT_SENT = 100_000;

const MONEY = /^\d+(\.\d{1,2})?$/;

/** "₱300" or "₱300.50". */
export const formatPhp = (value: number) =>
  `₱${value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** Peso amount with at most 2 decimals, or null. */
export const parseMoney = (text: string): number | null => {
  const trimmed = text.trim();
  if (!MONEY.test(trimmed)) return null;
  return Number(trimmed);
};

/** Uppercase, letters and digits only (matches the server's normalizing). */
export const normalizeReference = (text: string) =>
  text.replace(/[\s-]/g, "").toUpperCase();

export const isValidReference = (text: string) =>
  /^[A-Z0-9]{4,40}$/.test(normalizeReference(text));
