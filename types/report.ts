export interface Report {
  _id: string;
  reportId: string;
  bookingId: {
    _id: string;
    bookingRef: string;
    status: string;
  };
  reportedBy: "client" | "driver";
  reporterId: string | { _id: string; firstName: string; lastName: string };
  reportedAgainst: "client" | "driver";
  reportedAgainstId: string | { _id: string; firstName: string; lastName: string };
  category: string;
  categoryLabel: string;
  description: string;
  images: string[];
  status: "pending" | "resolved" | "dismissed";
  reply: ReportReply | null;
  resolvedAt: string | null;
  /** The decision from your side; null while pending. */
  resolution: ReportResolution | null;
  createdAt: string;
  updatedAt: string;
}

export type ReportPenalty = "none" | "warning" | "suspension" | "deactivation";

/**
 * What the backend tells each person about a decided report. `penalty` is
 * your own penalty only. The reported person never gets "false_report".
 */
export interface ReportResolution {
  decision: "upheld" | "not_upheld" | "false_report";
  penalty: ReportPenalty;
  suspendedUntil: string | null;
  /** Message from support, written for both people. */
  message: string | null;
  resolvedAt: string | null;
  /**
   * Cargo misdeclaration: the fee you owe instead of a warning (the reported
   * client only). Its status comes from GET /fees/:id.
   */
  fee?: {id: string; amount: number} | null;
}

/**
 * The reported person's side. A booking has one report, so when the driver
 * reported first, the client's own complaint is sent as this reply.
 */
export interface ReportReply {
  message: string;
  /** Missing on replies sent before photos were required. */
  images?: string[];
  repliedBy: "client" | "driver";
  repliedAt: string;
}

export interface ReportSubmission {
  bookingId: string;
  category: string;
  description: string;
  images?: {
    uri: string;
    type?: string;
    fileName?: string;
  }[];
}

export interface CategoryOption {
  category: string;
  label: string;
}

/** The driver's report on a booking, which the client replies to. */
export interface ReplyTarget {
  _id: string;
  reportId: string;
  categoryLabel: string;
}

/** A booking on File a Report, with what the client can send on it. */
export type ReportableBooking = import("./book").Booking & {
  categories: CategoryOption[];
  /** Set when the driver reported it first: the form sends a reply. */
  replyTo: ReplyTarget | null;
};
