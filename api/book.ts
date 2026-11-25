import api from "@/lib/axios";
import {
  ActiveBooking,
  CompletedBooking,
  DriverQrPreview,
  DriverQrPreviewInput,
  RequestedDriver,
} from "@/types/book";

export const getUserBookings = async (
  status: string,
  page = 1,
  limit = 5,
): Promise<{
  bookings: CompletedBooking;
  nextPage: number | null;
}> => {
  const res = await api.get<{
    bookings: CompletedBooking;
    nextPage: number | null;
  }>(`/booking/filters/by-status`, {params: {status, page, limit}});

  return res.data;
};

export const getBookingById = async (
  bookingId: string,
): Promise<ActiveBooking> => {
  const res = await api.get(`/booking/${bookingId}`);
  return res.data;
};

export const getBookingOffers = async (
  bookingId: string,
): Promise<{
  bookingId: string;
  status: string;
  bookingType?: string;
  offers: RequestedDriver[];
}> => {
  const res = await api.get(`/booking/${bookingId}/offers`);
  return res.data;
};

/** Who a scanned driver QR belongs to and whether they can take the booking. */
export const previewDriverQr = async (
  qr: string,
  input: DriverQrPreviewInput,
): Promise<DriverQrPreview> => {
  const res = await api.post<DriverQrPreview>(`/booking/driver-qr/preview`, {
    qr,
    ...input,
  });
  return res.data;
};

export const getBookingsCounts = async () => {
  const res = await api.get(`/booking/stats/counts`);
  return res.data;
};

export type RateDriverBody = {
  rating: number;
  /** Chip codes from constants/ratingReasons.ts. */
  reasons: string[];
  /** Seen by FastMet only, never by the driver. */
  comment: string | null;
};

export const rateDriver = async (bookingId: string, body: RateDriverBody) => {
  const res = await api.patch(`/booking/rate-driver/${bookingId}`, body);
  return res.data as {success: boolean; message: string};
};

export const getRecentBookings = async (limit = 5) => {
  const res = await api.get(`/booking/recent/${limit}`);
  return res.data;
};

export const rescheduleBooking = async (
  bookingId: string,
  newScheduledTime: string,
) => {
  const res = await api.patch(`/booking/reschedule/${bookingId}`, {
    newScheduledTime,
  });
  return res.data;
};

export type ShareLinkResponse = {
  success: true;
  url: string;
  /** ISO date. The link also stops working as soon as the trip ends. */
  expiresAt: string;
};

export const createShareLink = async (
  bookingId: string,
): Promise<ShareLinkResponse> => {
  const res = await api.post<ShareLinkResponse>(`/share-links/${bookingId}`);
  return res.data;
};
