// Client fees (backend services/clientFee): a cargo misdeclaration the
// client was found at fault for, or a drop-off re-pin after the sender
// already paid. Paid by bank transfer to a FastMet account; it goes to the
// driver. New bookings are blocked until it's paid or waived.

export type ClientFeeStatus = "unpaid" | "pending_review" | "paid" | "waived";

export type ClientFeeKind = "cargo_misdeclaration" | "wrong_pin";

export type PaymentAccountKind = "bank" | "ewallet";

/** A FastMet account to send the fee to. */
export type PaymentAccount = {
  id: string;
  kind: PaymentAccountKind;
  provider: string;
  accountName: string;
  accountNumber: string | null;
  qrImageUrl: string | null;
};

export type ClientFee = {
  id: string;
  feeRef: string;
  kind: ClientFeeKind;
  amount: number;
  status: ClientFeeStatus;
  bookingId: string;
  bookingRef: string | null;
  /** The report that decided it; null for a re-pin fee. */
  reportId: string | null;
  createdAt: string;
  submittedAt: string | null;
  paidAt: string | null;
  rejectionCount: number;
  maxRejections: number;
  /** Unpaid and not out of tries: the client can send (new) proof. */
  canSubmitProof: boolean;
  waived: boolean;
  /** The last proof FastMet couldn't verify, while it's the latest word. */
  rejection: {
    reason: string | null;
    reasonText: string | null;
    note: string | null;
    at: string;
  } | null;
  /** The latest proof sent. Image links expire after an hour. */
  proof: {
    account: Omit<PaymentAccount, "qrImageUrl">;
    referenceNumber: string;
    amountSent: number;
    images: string[];
    submittedAt: string;
  } | null;
};

export type SubmitFeeProofPayload = {
  accountId: string;
  referenceNumber: string;
  amountSent: number;
  /** Local file URIs, already compressed. */
  images: string[];
};

/** `bookingRequestFailed` code while the client (or a linked account) owes a fee. */
export const FEE_UNPAID_CODE = "FEE_UNPAID";
