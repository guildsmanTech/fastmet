/** Prefix of a FastMet driver QR. The server owns the full format. */
export const DRIVER_QR_PREFIX = "fastmet:driver:";
const DRIVER_QR_MAX_LENGTH = 64;

/** Quick local check, so other QR codes are ignored without asking the server. */
export const isDriverQr = (raw: string): boolean => {
  const value = raw.trim();
  return (
    value.startsWith(DRIVER_QR_PREFIX) && value.length <= DRIVER_QR_MAX_LENGTH
  );
};
