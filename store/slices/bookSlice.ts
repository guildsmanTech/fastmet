import type {UpgradeOffer, UpgradeOption} from "@/api/cargoUpgrade";
import type {LocationDetails, RouteData, WaitingFeeTerms} from "@/types/book";
import {SelectedVehicle, Service} from "@/types/vehicle";
import {deriveDefaultBookingType} from "@/utils/helpers/bookingType";
import {StateCreator} from "zustand";
import {BookingTypeSlice} from "./bookingTypeSlice";
import {LoadingSlice} from "./loadingStore";

export type Type = "asap" | "pooling" | "schedule";

export type BookingType = {
  type: Type;
  value: string;
};

/** A cargo misdeclaration upgrade being booked (from `startUpgrade`). */
export type UpgradeDraft = {
  fromBookingId: string;
  fromRef: string;
  /** ISO end of the window. */
  until: string;
  /** Only these vehicles and variants can be picked. */
  allowed: UpgradeOption[];
  /** The cancelled booking's services, re-applied to the vehicle chosen. */
  serviceKeys: {key: string; quantity: number}[];
};

export interface BookSlice {
  pickUp: LocationDetails;
  dropOff: LocationDetails;
  bookingType: BookingType | null;
  selectedVehicle: SelectedVehicle | null;
  /** Server-computed price breakdown (from the latest quote/estimate). */
  routeData: RouteData;
  /** Waiting fee terms from the same quote (null = no waiting fee). */
  waitingFeeTerms: WaitingFeeTerms | null;
  /** Price lock for the current inputs. Null for guests and while re-quoting. */
  quoteId: string | null;
  quoteExpiresAt: number | null;
  /** Identity of the inputs `routeData`/`quoteId` were computed for. */
  quoteKey: string | null;
  quoteStatus: "idle" | "loading" | "ready" | "error";
  quoteError: string | null;
  paymentMethod: "cash" | "gcash";
  paidBy: "sender" | "receiver";
  note: string;
  itemType: string | null;
  photos: string[];

  addedServices: Service[];
  setAddedServices: (services: Service[]) => void;
  toggleService: (service: Service) => void;
  updateServiceQuantity: (
    serviceKey: string,
    originalPrice: number,
    quantity: number,
  ) => void;

  setPickUp: (details: LocationDetails) => void;
  setPickUpAdditionalDetails: (details: string) => void;
  setPickUpContactName: (contactName: string) => void;
  setPickUpContactPhone: (contactPhone: string) => void;

  setDropOff: (details: LocationDetails) => void;
  setDropOffAdditionalDetails: (details: string) => void;
  setDropOffContactName: (contactName: string) => void;
  setDropOffContactPhone: (contactPhone: string) => void;
  /**
   * Swap pickup and drop-off. The caller must first check both with the
   * server (checkPickupArea on the drop-off, checkDropoffArea on the pickup)
   * and pass the pickup result for the new pickup.
   */
  swapLocations: (newPickupCheck: {
    cityCode: string;
    city: string;
    version: number;
  }) => void;
  setBookingType: (payload: {type: Type; value: string}) => void;
  setSelectedVehicle: (vehicle: SelectedVehicle) => void;
  setQuoteLoading: () => void;
  setQuoteReady: (quote: {
    key: string;
    quoteId?: string;
    expiresAt?: number;
    routeData: RouteData;
    waitingFeeTerms?: WaitingFeeTerms | null;
  }) => void;
  setQuoteError: (message: string) => void;
  /** Inputs incomplete: drop the price entirely. */
  resetQuote: () => void;
  setNote: (note: string) => void;
  setItemType: (itemType: string | null) => void;
  setPaymentMethod: (method: "cash" | "gcash") => void;
  setPaidBy: (paidBy: "sender" | "receiver") => void;

  setPhoto: (photo: string) => void;
  removePhoto: (photo: string) => void;

  upgrade: UpgradeDraft | null;
  /** Fills the booking with the cancelled one's details; the vehicle is picked again. */
  startUpgrade: (offer: UpgradeOffer) => void;
  /** Leaves upgrade mode; the details stay so the client can book normally. */
  cancelUpgrade: () => void;

  clearStates: () => void;
}

const EMPTY_ROUTE_DATA: RouteData = {
  distance: 0,
  duration: 0,
  basePrice: 0,
  distanceFee: 0,
  bookingTypeFee: 0,
  surgeFee: 0,
  serviceFee: 0,
  totalPrice: 0,
  surgeMultiplier: 1.0,
  gasAdjFactor: 1.0,
};

const EMPTY_QUOTE = {
  waitingFeeTerms: null,
  quoteId: null,
  quoteExpiresAt: null,
  quoteKey: null,
  quoteStatus: "idle" as const,
  quoteError: null,
};

export const createBookSlice: StateCreator<
  BookSlice & BookingTypeSlice & LoadingSlice, // gives get() visibility into bookingTypes
  [],
  [],
  BookSlice
> = (set, get) => ({
  pickUp: null,
  dropOff: null,
  bookingType: null,
  selectedVehicle: null,
  routeData: EMPTY_ROUTE_DATA,
  ...EMPTY_QUOTE,
  paymentMethod: "cash",
  paidBy: "sender",
  note: "",
  itemType: null,
  photos: [],
  addedServices: [],
  upgrade: null,

  setAddedServices: (services) => set({addedServices: services}),

  // Prices are never computed here: changing services only changes the
  // selection, and the quote hook asks the server for the new total.
  toggleService: (service: Service) =>
    set((state) => {
      const exists = state.addedServices.some((s) => s.key === service.key);
      return {
        addedServices: exists
          ? state.addedServices.filter((s) => s.key !== service.key)
          : [...state.addedServices, service],
      };
    }),

  updateServiceQuantity: (serviceKey, originalPrice, quantity) =>
    set((state) => ({
      addedServices: state.addedServices.map((service) =>
        service.key === serviceKey
          ? {...service, quantity, price: originalPrice * quantity}
          : service,
      ),
    })),

  setPickUp: (details) => set({pickUp: details}),
  setPickUpAdditionalDetails: (additionalDetails) =>
    set((state) => ({
      pickUp: state.pickUp
        ? {...state.pickUp, additionalDetails: additionalDetails.trim()}
        : null,
    })),

  setPickUpContactName: (contactName) =>
    set((state) => ({
      pickUp: state.pickUp
        ? {...state.pickUp, contactName: contactName.trim()}
        : null,
    })),
  setPickUpContactPhone: (contactPhone) =>
    set((state) => ({
      pickUp: state.pickUp
        ? {...state.pickUp, contactPhone: contactPhone.trim()}
        : null,
    })),
  setDropOff: (details) => set({dropOff: details}),
  setDropOffAdditionalDetails: (additionalDetails) =>
    set((state) => ({
      dropOff: state.dropOff
        ? {...state.dropOff, additionalDetails: additionalDetails.trim()}
        : null,
    })),

  setDropOffContactName: (contactName) =>
    set((state) => ({
      dropOff: state.dropOff
        ? {...state.dropOff, contactName: contactName.trim()}
        : null,
    })),
  setDropOffContactPhone: (contactPhone) =>
    set((state) => ({
      dropOff: state.dropOff
        ? {...state.dropOff, contactPhone: contactPhone.trim()}
        : null,
    })),

  swapLocations: (newPickupCheck) => {
    const {pickUp, dropOff} = get();
    if (!pickUp || !dropOff) return;

    // Pickup-check fields don't apply to a drop-off.
    const newDropOff: NonNullable<LocationDetails> = {...pickUp};
    delete newDropOff.cityCode;
    delete newDropOff.cityName;
    delete newDropOff.checkedVersion;
    set({
      pickUp: {
        ...dropOff,
        cityCode: newPickupCheck.cityCode,
        cityName: newPickupCheck.city,
        checkedVersion: newPickupCheck.version,
      },
      dropOff: newDropOff,
    });
  },

  setBookingType: ({type, value}) => {
    set({bookingType: {type, value}});
  },

  setSelectedVehicle: (vehicle) => set({selectedVehicle: vehicle}),
  setQuoteLoading: () =>
    set({
      quoteStatus: "loading",
      quoteError: null,
      // A quote for different inputs must never be redeemable.
      quoteId: null,
      quoteExpiresAt: null,
    }),
  setQuoteReady: ({key, quoteId, expiresAt, routeData, waitingFeeTerms}) =>
    set({
      routeData,
      waitingFeeTerms: waitingFeeTerms ?? null,
      quoteKey: key,
      quoteId: quoteId ?? null,
      quoteExpiresAt: expiresAt ?? null,
      quoteStatus: "ready",
      quoteError: null,
    }),
  setQuoteError: (message) =>
    set({
      quoteStatus: "error",
      quoteError: message,
      quoteId: null,
      quoteExpiresAt: null,
      quoteKey: null,
    }),
  resetQuote: () => set({routeData: EMPTY_ROUTE_DATA, ...EMPTY_QUOTE}),
  setNote: (note) => set({note}),
  setItemType: (itemType) => set({itemType}),
  setPhoto: (photo) => set((state) => ({photos: [...state.photos, photo]})),
  removePhoto: (photo) =>
    set((state) => ({photos: state.photos.filter((p) => p !== photo)})),
  setPaymentMethod: (method) => set({paymentMethod: method}),
  setPaidBy: (paidBy) => set({paidBy}),

  startUpgrade: (offer) =>
    set((state) => ({
      pickUp: {...offer.prefill.pickUp},
      dropOff: {...offer.prefill.dropOff},
      // ASAP by default, like a new booking; the client can change it.
      bookingType: deriveDefaultBookingType(state.bookingTypes),
      selectedVehicle: null,
      routeData: EMPTY_ROUTE_DATA,
      ...EMPTY_QUOTE,
      note: offer.prefill.note,
      itemType: offer.prefill.itemType,
      photos: [...offer.prefill.photos],
      paymentMethod: offer.prefill.paymentMethod,
      paidBy: offer.prefill.paidBy,
      addedServices: [],
      upgrade: {
        fromBookingId: offer.bookingId,
        fromRef: offer.bookingRef,
        until: offer.until,
        allowed: offer.allowed,
        serviceKeys: offer.prefill.addedServices,
      },
    })),
  cancelUpgrade: () => set({upgrade: null}),

  clearStates: () =>
    set((state) => ({
      pickUp: null,
      dropOff: null,
      bookingType: deriveDefaultBookingType(state.bookingTypes),
      selectedVehicle: null,
      routeData: EMPTY_ROUTE_DATA,
      ...EMPTY_QUOTE,
      note: "",
      itemType: null,
      photos: [],
      paymentMethod: "cash",
      paidBy: "sender",
      addedServices: [],
      upgrade: null,
    })),
});
