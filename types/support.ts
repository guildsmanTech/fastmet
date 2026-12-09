/** Support chat with "FastMet Support" (client ↔ CSR). */

export type SupportAvailability = {
  alwaysOpen: boolean;
  isOpen: boolean;
  /** ISO time support opens next; null while open. */
  nextOpenAt: string | null;
};

/** One day of support hours, "HH:mm" Asia/Manila; close may be "24:00". */
export type SupportDay = {
  enabled: boolean;
  open: string;
  close: string;
};

export type SupportSummary = {
  /** Profile done (registration step 2+): the button shows, messages can be sent. */
  eligible: boolean;
  unread: number;
  availability: SupportAvailability;
  /** Weekly hours, index 0 = Sunday. */
  schedule: SupportDay[];
};

/** A booking attached to a message ("Get help with this booking"). */
export type SupportBookingRef = {
  bookingId: string;
  bookingRef: string;
};

/**
 * A message as the server sends it. Everything from the support side is
 * "support" (never a CSR name); `kind: "system"` is an automatic reply.
 */
export type SupportMessage = {
  _id: string;
  from: "me" | "support";
  kind: "text" | "system";
  text: string;
  image: string | null;
  createdAt: string;
  clientMessageId: string | null;
  /** Only on our messages that had a booking attached. */
  booking?: SupportBookingRef;
};

export type SupportThreadState = {
  status: "open" | "resolved";
  unread: number;
};

export type SupportMessagesPage = {
  messages: SupportMessage[];
  hasMore: boolean;
  thread: SupportThreadState | null;
  availability: SupportAvailability;
};

/** The client app's topics (the server rejects others). */
export type SupportCategory =
  | "verification"
  | "booking"
  | "payment"
  | "account"
  | "other";

/** A message of ours still on its way. */
export type PendingSupportMessage = {
  clientMessageId: string;
  text: string;
  image: string | null;
  createdAt: string;
  booking?: SupportBookingRef;
};
