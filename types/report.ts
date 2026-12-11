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
  kind: "standard" | "cargo_misdeclaration";
  /** When it was filed: during the trip or after it. */
  filedStage: ReportStage;
  /** When the reported person was told; null while the trip is live. */
  revealedAt: string | null;
  /** Details the reporter added later (at most MAX_REPORT_UPDATES). */
  updates: ReportUpdate[];
  /**
   * Categories the reporter may attach to new details (the server's list);
   * empty for the reported person and once no more details can be added.
   */
  updateCategories: CategoryOption[];
  resolvedAt: string | null;
  /** The decision from your side; null while pending. */
  resolution: ReportResolution | null;
  createdAt: string;
  updatedAt: string;
}

export type ReportPenalty = "none" | "warning" | "suspension" | "deactivation";

export type ReportStage = "scheduled" | "before_pickup" | "in_transit" | "after_trip";

/** Same limit as the backend (Report MAX_REPORT_UPDATES). */
export const MAX_REPORT_UPDATES = 2;

/** Details the reporter added, with the reported person's one answer. */
export interface ReportUpdate {
  _id: string;
  /** Another issue the reporter added with this update, if any. */
  category: string | null;
  categoryLabel: string | null;
  message: string;
  images: string[];
  addedAt: string;
  response: {message: string; images: string[]; respondedAt: string} | null;
}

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
  /** Only on a handed-over booking, to report an earlier driver. */
  driverId?: string;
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

/** One driver the client can report on a handed-over booking. */
export interface ReportDriverChoice {
  driverId: string;
  driverName: string | null;
  /** The driver on the booking now (or the last one). */
  current: boolean;
  categories: CategoryOption[];
  state: "report" | "reply";
  replyTo: ReplyTarget | null;
}

/** A booking on File a Report, with what the client can send on it. */
export type ReportableBooking = import("./book").Booking & {
  /** The trip isn't over yet: the driver isn't told until it ends. */
  live: boolean;
  categories: CategoryOption[];
  /** Set when the driver reported it first: the form sends a reply. */
  replyTo: ReplyTarget | null;
  /** The driver the categories and replyTo are for. */
  driverId: string | null;
  /** Set when the client can choose between several drivers. */
  drivers: ReportDriverChoice[] | null;
};

/** What the client can do about one booking (GET /reports/booking/:id). */
export interface BookingReportState {
  bookingId: string;
  live: boolean;
  canReport: boolean;
  /** Why it can't be reported, when it can't. */
  reason: string | null;
  /** The client's own report on the current driver. */
  ownReport: {
    _id: string;
    reportId: string;
    status: "pending" | "resolved" | "dismissed";
  } | null;
  categories: CategoryOption[];
  replyTo: ReplyTarget | null;
  driverId: string | null;
  drivers: ReportDriverChoice[] | null;
}
