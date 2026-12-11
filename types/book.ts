import {GasCategory} from "@/components/VehicleMarkerIcon";
import {BookingType} from "@/store/slices/bookSlice";
import {ILoadVariant, SearchConfig, Service} from "./vehicle";

export type LocationDetails = {
  name: string;
  address: string;
  coords: {lat: number; lng: number};
  /** Pickup only, from the server check: PSGC code of the service city. */
  cityCode?: string;
  /** Pickup only: city name from the server check (for messages). */
  cityName?: string;
  /** Pickup only: service-area version the check ran against. */
  checkedVersion?: number;
  additionalDetails?: string;
  contactName?: string;
  contactPhone?: string;
} | null;

export type RouteData = {
  distance: number;
  duration: number;
  basePrice: number;
  distanceFee: number;
  /** Booking type modifier amount on base + distance. Negative = discount. Absent on older bookings. */
  bookingTypeFee?: number;
  /** Amount added by high demand (surge). 0 or absent when there is no surge. */
  surgeFee?: number;
  serviceFee: number;
  totalPrice: number;
  surgeMultiplier?: number; // optional — only present when pricing is active
  gasAdjFactor?: number;
};

/**
 * Waiting fee terms frozen on a booking from the quote the client confirmed.
 * After the driver arrives at a charged stop, the first `graceMinutes` are
 * free; then `amount` pesos are added each time `intervalMinutes` pass, up to
 * `maxCharges` per stop. Null when the booking has no waiting fee.
 */
export type WaitingFeeTerms = {
  graceMinutes: number;
  intervalMinutes: number;
  amount: number;
  maxCharges: number;
  atPickup: boolean;
  atDropoff: boolean;
};

/** Waiting fee clocks (server times) and final amounts (whole pesos). */
export type WaitingFeeState = {
  pickupStartedAt: string | null;
  /** Set while the driver has the pickup clock paused. */
  pickupPausedAt: string | null;
  /** Total of the pickup clock's finished pauses. */
  pickupPausedMs: number;
  /** The driver waived the pickup waiting fee (it costs 0). */
  pickupWaivedAt: string | null;
  pickupAmount: number;
  dropoffStartedAt: string | null;
  dropoffPausedAt: string | null;
  dropoffPausedMs: number;
  dropoffWaivedAt: string | null;
  dropoffAmount: number;
};

/** `waitingFeeUpdated`: the driver paused, resumed or waived a stop's clock. */
export type WaitingFeeUpdatedPayload = {
  bookingId: string;
  stage: "pickup" | "dropoff";
  action: "pause" | "resume" | "waive";
  waitingFee: WaitingFeeState;
  /** Server time (ms epoch) when sent. */
  serverNow: number;
};

export type WrongPinStage = "pickup" | "dropoff";

/** Open: the report still needs the client or support. */
export type WrongPinOpenStatus = "awaiting_client" | "in_review" | "awaiting_repin";

export type WrongPinStatus =
  | WrongPinOpenStatus
  | "repinned"
  | "rejected"
  | "withdrawn"
  | "closed";

type WrongPinPlace = {
  name: string | null;
  address: string | null;
  coords: {lat: number; lng: number} | null;
};

/** The driver's report that a stop's pin is in the wrong place (client view). */
export type WrongPinReport = {
  status: WrongPinStatus;
  reportedAt: string;
  /** The driver's note. */
  note: string | null;
  /** The driver's photos from the stop. */
  photos: string[];
  /** Server time: after this, support decides. */
  clientReplyBy: string;
  driverCancelAt: string | null;
  reviewReason: "disputed" | "no_reply" | null;
  clientRepliedAt: string | null;
  /** The client's note with "My pin is correct". */
  disputeNote: string | null;
  decision: {
    action: "approve" | "reject";
    at: string;
    note: string | null;
  } | null;
  repin: {
    by: "client" | "admin";
    at: string;
    from: WrongPinPlace | null;
    to: WrongPinPlace | null;
    extraKm: number;
    fee: number;
    /** `driver`: paid with the fare; `client_fee`: paid to FastMet. */
    collect: "driver" | "client_fee";
    note: string | null;
  } | null;
  closedAt: string | null;
};

export type WrongPinReports = {
  pickup: WrongPinReport | null;
  dropoff: WrongPinReport | null;
};

/** Server price for moving a pin (whole pesos). */
export type RepinQuote = {
  stage: WrongPinStage;
  legKm: number;
  mainExtraKm: number;
  extraKm: number;
  fee: number;
  collect: "driver" | "client_fee";
};

/** A stop as `wrongPinUpdated` and the wrong pin routes send it. */
export type WrongPinStop = {
  name: string | null;
  address: string | null;
  coords: {lat: number; lng: number} | null;
  additionalDetails?: string | null;
} | null;

/** Booking fields a wrong pin change updates (REST responses and the socket). */
export type WrongPinState = {
  bookingId: string;
  wrongPin: WrongPinReports;
  pickUp: WrongPinStop;
  dropOff: WrongPinStop;
  wrongPinFee: number;
  waitingFee: WaitingFeeState | null;
  arrivedAtPickUp: string | null;
  arrivedAtDropOff: string | null;
  /** Server time (ms epoch) when sent. */
  serverNow: number;
};

/** `wrongPinUpdated`: a report on one of the client's bookings changed. */
export type WrongPinUpdatedPayload = WrongPinState & {
  stage: WrongPinStage;
  /** The booking's status. */
  status: string;
};

/** `driverArrivedAtPickup` / `driverArrivedAtDropoff`. */
export type DriverArrivedPayload = {
  bookingId: string;
  arrivedAt?: string | null;
  /**
   * Pickup only: set when the driver's GPS was at the pickup. Stops the
   * driver no-show timer; null when the location check failed.
   */
  pickupArrivalVerifiedAt?: string | null;
  waitingFee?: WaitingFeeState;
  waitingFeeTerms?: WaitingFeeTerms | null;
  /** Server time (ms epoch) when sent. */
  serverNow?: number;
};

/**
 * `pickupDueUpdated`: when the driver should reach the pickup and when the
 * customer may cancel as a driver no-show. Both null while it doesn't apply
 * yet (the driver is finishing a priority delivery or earlier pooling stops).
 */
export type PickupDueUpdatedPayload = {
  bookingId: string;
  pickupDueAt: string | null;
  noShowCancelAt: string | null;
  /** Server time (ms epoch) when sent. */
  serverNow?: number;
};

/** `bookingPickedUp`: the driver finished the pickup photos. */
export type BookingPickedUpPayload = {
  bookingId: string;
  pickedUpAt: string;
  waitingFee?: WaitingFeeState;
  serverNow?: number;
};

/** `bookingId` and `ts` are absent from older backends. */
export type DriverLocationResponsePayload = {
  bookingId?: string;
  driverLoc: {lat: number; lng: number} | null;
  /** Server time (ms epoch) the position was received. */
  ts?: number;
};

/** `tipUpdated`: the tip on one of the customer's bookings changed. */
export type TipUpdatedPayload = {
  bookingId: string;
  tipAmount: number;
  tipUpdatedAt: string | null;
};

/** `autoAcceptUpdated`: confirmed value, sent to every device of the customer. */
export type AutoAcceptUpdatedPayload = {
  bookingId: string;
  autoAccept: boolean;
};

/** `autoAcceptUpdateFailed`: refused; `autoAccept` is the current value when known. */
export type AutoAcceptUpdateFailedPayload = {
  bookingId?: string;
  code: "invalid" | "not_found" | "closed" | "has_offers" | "server_error";
  message: string;
  autoAccept?: boolean;
};

/** `tipUpdateFailed`: the change was refused; `tipAmount` is the current tip when known. */
export type TipUpdateFailedPayload = {
  bookingId?: string;
  code:
    | "invalid_amount"
    | "not_found"
    | "closed"
    | "locked"
    | "too_fast"
    | "server_error";
  message: string;
  tipAmount?: number;
};

export type BookingETAUpdatedPayload = {
  bookingId: string;
  distanceKm: number;
  durationMin: number;
  etaRevision: string;
};

export type Booking = {
  _id: string;
  bookingRef: string;
  customerId: string;
  pickUp: LocationDetails;
  dropOff: LocationDetails;
  bookingType: {
    type: string; // "asap" | "schedule"
    value: string;
  };
  /** ASAP priority option: the driver handles it before their other bookings. */
  isPriority?: boolean;
  /** When the driver became free to work on this booking (null while behind a priority one). */
  unlockedAt?: string | null;
  /**
   * When the driver should reach the pickup (server-set: their route ETA,
   * including their earlier bookings, or the scheduled time). Null while it
   * doesn't apply yet.
   */
  pickupDueAt?: string | null;
  /** From when the customer may cancel as a driver no-show (server-set). */
  noShowCancelAt?: string | null;
  /** The driver's GPS-checked arrival at the pickup: ends the no-show timer. */
  pickupArrivalVerifiedAt?: string | null;
  /** In-progress bookings: the rest of the driver's work. Null when not applicable. */
  driverQueue?: DriverQueue | null;
  selectedVehicle: {
    name: string;
    gasCategory?: GasCategory; // populated on read for active bookings (live tracking icon)
    freeServices: Service[];
    maxLoadKg?: number | null;
  };
  routeData: RouteData;
  paymentMethod: string;
  paidBy?: "sender" | "receiver";
  addedServices: Service[];
  note: string;
  itemType: string | null;
  photos: string[];
  /** Driver must collect a signature at dropoff. */
  requireSignature?: boolean;
  createdAt: string;
  status: string;
  /** Replacement driver must collect cargo from the previous driver. */
  handoverPending?: boolean;
  driverRating: number | null;
  acceptedAt?: string | null;
  activeAt?: string | null;
  pickedUpAt?: string | null;
  /** Driver's first "arrived at pickup" (server time). */
  arrivedAtPickUp?: string | null;
  /** Driver's first "arrived at drop-off" (server time). */
  arrivedAtDropOff?: string | null;
  /** Waiting fee rules for this booking; null/absent = no waiting fee. */
  waitingFeeTerms?: WaitingFeeTerms | null;
  waitingFee?: WaitingFeeState | null;
  completedAt?: string | null;
  cancelledAt: string | null;
  cancelledBy?: "client" | "driver" | "system" | "admin" | null;
  cancellationReason?:
    | "no_show_client"
    | "no_show_driver"
    | "cargo_misdeclaration"
    | "wrong_pin"
    | "suspicious_booking"
    | "verification_timeout"
    | "other"
    | null;
  requestedDrivers: RequestedDriver[];
  driver?: Driver;
  voucherApplied?: {
    issuedRewardId: string;
    voucherTemplateId: string;
    discountAmount: number;
  } | null;
  /** Tip for the driver (whole pesos), paid on top of the fare. */
  tipAmount?: number;
  tipUpdatedAt?: string | null;
  /** The driver's wrong pin reports, one per stop at most. */
  wrongPin?: WrongPinReports;
  /**
   * Re-pin fees paid to the driver with the fare (whole pesos). A sender-paid
   * drop-off re-pin is a client fee instead and is not counted here.
   */
  wrongPinFee?: number;
  /** The first driver to offer gets the booking. */
  autoAccept?: boolean;
  /**
   * The report between this client and the booking's driver (one per pair),
   * on the booking lists: this client's own, or the driver's, which the
   * client can reply to. A report the driver filed during the trip is left
   * out until the trip ends.
   */
  clientReport?: {
    status: "pending" | "resolved" | "dismissed";
    reportId: string;
  } | null;
  driverReport?: {
    _id: string;
    reportId: string;
    categoryLabel: string;
    status: "pending" | "resolved" | "dismissed";
    hasReply: boolean;
  } | null;
  /** The server's answer: a report on this booking's driver can be filed now. */
  reportable?: boolean;
  /** Pending while assigned driver must confirm a client reschedule. */
  rescheduleConfirmation?: {
    status: "pending";
    requestedAt: string;
    expiresAt: string;
  } | null;
  /**
   * Pooling: the customer accepted a driver who hasn't started the trip yet
   * (status "pending"). Request list only.
   */
  awaitingTripStart?: boolean;
  /**
   * Cancelled for a cargo misdeclaration: the client's one chance to book the
   * same trip with a bigger vehicle. Null on other bookings.
   */
  upgrade?: BookingUpgrade | null;
  /** The cancelled booking this one replaced with a bigger vehicle. */
  upgradeOf?: string | null;
};

export type BookingUpgrade = {
  /** ISO; null when no bigger vehicle was available. */
  until: string | null;
  /** Server-computed when the booking was read; check `until` too. */
  open: boolean;
  /** The bigger booking, once the client upgraded. */
  bookingId: string | null;
  declined: boolean;
};

export type ActiveBooking = Booking & {driver: Driver};
export type CompletedBooking = ActiveBooking & {
  completedAt: string;
  bookingImages: {
    pickup: {
      beforeImageUrl: string;
      afterImageUrl: string;
    };
    dropoff: {
      signatureImageUrl: string;
      packageImageUrl: string;
    };
  };
};

export type Driver = {
  id: string;
  name: string;
  rating: number;
  profilePictureUrl: string;
  phoneNumber: string;
  /** Full plate, so the client can match it against the arriving vehicle */
  plateNumber?: string | null;
  /** Close-up photo of the plate */
  plateImage?: string | null;
  /** Up to 2 vehicle exterior photos */
  vehicleImages?: string[];
  /** Completed trips for this driver */
  totalBookings?: number;
};

export type RequestBooking = {
  customerId: string;
  bookingRef: string;
  /** Price lock from POST /pricing/quote. The server prices the booking from it. */
  quoteId: string;
  pickUp: LocationDetails;
  dropOff: LocationDetails;
  bookingType: BookingType;
  selectedVehicle: {
    _id: string;
    key: string;
    variant: ILoadVariant | null;
    searchConfig: SearchConfig;
  };
  paymentMethod: "cash" | "gcash";
  paidBy: "sender" | "receiver";
  /** Only identifies what was chosen; the server prices services itself. */
  addedServices: Pick<Service, "key" | "quantity">[];
  photos: string[];
  note: string;
  itemType: string | null;
  requireSignature: boolean;
  voucherRewardId?: string;
  /** ASAP only: scanned QR of the driver the client is with. Assigns them directly. */
  driverQr?: string;
  /** The first driver to offer gets the booking. */
  autoAccept: boolean;
  /** Cargo misdeclaration upgrade: the cancelled booking this one replaces. */
  upgradeOf?: string;
};

/** The driver behind a scanned QR, and whether they can take the booking. */
export type DriverQrPreview = {
  driver: {
    id: string;
    name: string;
    profilePictureUrl: string | null;
    plateNumber: string | null;
    vehicleName: string | null;
    maxLoadKg: number | null;
    rating: number;
  };
  eligible: boolean;
  code?: string;
  message?: string;
};

/** Searching screen sends the booking; payment screen sends what it will book. */
export type DriverQrPreviewInput =
  | {bookingId: string}
  | {
      draft: {
        vehicleTypeId: string;
        variantId: string | null;
        bookingTypeValue: string | null;
        addedServices: Pick<Service, "key" | "quantity">[];
        pickUp: {lat: number; lng: number};
      };
    };

export type RequestedDriver = {
  id: string;
  name: string;
  rating: number;
  vehicleImage: string;
  /** Full plate, so the client can match it against the arriving vehicle */
  plateNumber?: string | null;
  /** Close-up photo of the plate */
  plateImage?: string;
  totalBookings: number;
  distance?: number;
  profilePicture: string;
  bookingId?: string;
  /** Other deliveries the driver was handling when they offered (ASAP offers). */
  activeBookingCount?: number;
  /** The driver will finish a priority delivery before this booking. */
  hasPriority?: boolean;
  /** Milliseconds left on the offer timer (from server clock). */
  remainingMs?: number;
};

/** Where a booking stands in its driver's work (in-progress ASAP / scheduled bookings). */
export type DriverQueue = {
  /** Other deliveries the same driver is handling. */
  otherActiveCount: number;
  /** The driver must finish a priority delivery before this one. */
  waitingForPriority: boolean;
  /**
   * The driver is on the way to this booking. With other regular deliveries
   * the driver picks the order, so only this booking gets a live ETA.
   */
  headingHere: boolean;
};

export type BookingQueueUpdatedPayload = {
  bookingId: string;
  driverQueue: DriverQueue;
};
