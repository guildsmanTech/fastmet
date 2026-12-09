import {
  createShareLink,
  rateDriver,
  type RateDriverBody,
  rescheduleBooking,
} from "@/api/book";
import api from "@/lib/axios";
import { queryClient } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { Platform, Share } from "react-native";
import Toast from "react-native-toast-message";
import {TOAST_TOP_OFFSET} from "@/config/toastOffset";

/** Reuse a link while it has this long left, instead of asking the server again. */
const SHARE_LINK_REUSE_MIN_MS = 5 * 60 * 1000;
const shareLinkCache = new Map<string, { url: string; expiresAt: number }>();

async function getShareUrl(bookingId: string): Promise<string> {
  const cached = shareLinkCache.get(bookingId);
  if (cached && cached.expiresAt - Date.now() > SHARE_LINK_REUSE_MIN_MS) {
    return cached.url;
  }
  const { url, expiresAt } = await createShareLink(bookingId);
  shareLinkCache.set(bookingId, { url, expiresAt: Date.parse(expiresAt) });
  return url;
}

/** Get (or reuse) the booking's public tracking link and open the share sheet. */
export const useShareRouteMutation = () =>
  useMutation<void, AxiosError<{ message?: string }>, { bookingId: string }>({
    mutationFn: async ({ bookingId }) => {
      const url = await getShareUrl(bookingId);
      const text = "Track my FastMet delivery live";
      // iOS attaches `url` separately; Android only sends `message`.
      await Share.share(
        Platform.OS === "ios"
          ? { message: text, url }
          : { message: `${text}: ${url}` },
      );
    },
    onError: (error) => {
      Toast.show({
        type: "error",
        text1: "Couldn't share route",
        text2: error.response?.data?.message || "Please try again",
        position: "top",
        visibilityTime: 3000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    },
  });

type RateDriverParams = RateDriverBody & { bookingId: string };

/** Puts the customer's stars on the cached booking so the card updates now. */
function setCachedDriverRating(bookingId: string, stars: number) {
  queryClient.setQueriesData(
    { queryKey: ["userBookings", "completed"] },
    (old: any) =>
      old?.pages
        ? {
            ...old,
            pages: old.pages.map((page: any) => ({
              ...page,
              bookings: (page.bookings ?? []).map((b: any) =>
                b._id === bookingId ? { ...b, driverRating: stars } : b,
              ),
            })),
          }
        : old,
  );
  queryClient.setQueryData(["userBooking", bookingId], (old: any) =>
    old ? { ...old, driverRating: stars } : old,
  );
}

/**
 * Errors are shown inside the rating sheet (a toast would sit behind it), so
 * this only toasts on success, after the sheet closes.
 */
export const useRateDriverMutation = () =>
  useMutation<
    { success: boolean; message: string },
    AxiosError<{ message: string }>,
    RateDriverParams
  >({
    mutationFn: ({ bookingId, ...body }) => rateDriver(bookingId, body),
    onSuccess: (_data, { bookingId, rating }) => {
      setCachedDriverRating(bookingId, rating);
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "completed"],
        exact: false,
      });
      queryClient.invalidateQueries({ queryKey: ["userBooking", bookingId] });

      Toast.show({
        type: "success",
        text1: "Thanks for rating your driver",
        text2: "Your rating is anonymous",
        position: "top",
        visibilityTime: 3000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    },
    onError: (error) => {
      // "Already rated": refresh so the card stops offering it.
      if (error.response?.status === 400) {
        queryClient.invalidateQueries({
          queryKey: ["userBookings", "completed"],
          exact: false,
        });
      }
    },
  });

export const useRescheduleBookingMutation = () =>
  useMutation({
    mutationFn: ({
      bookingId,
      newScheduledTime,
    }: {
      bookingId: string;
      newScheduledTime: string;
    }) => rescheduleBooking(bookingId, newScheduledTime),
    onSuccess: (data: {
      awaitingDriverConfirmation?: boolean;
    }) => {
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "pending"],
        exact: false,
      });
      queryClient.invalidateQueries({
        queryKey: ["userBookings", "scheduled"],
        exact: false,
      });
      queryClient.invalidateQueries({queryKey: ["userBookingCounts"]});

      Toast.show({
        type: data?.awaitingDriverConfirmation ? "info" : "success",
        text1: data?.awaitingDriverConfirmation
          ? "Waiting for driver"
          : "Booking rescheduled",
        text2: data?.awaitingDriverConfirmation
          ? "Your driver has 1 hour to keep or decline the new pickup time."
          : "Pickup time has been updated.",
        position: "top",
        visibilityTime: data?.awaitingDriverConfirmation ? 5000 : 4000,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    },
    onError: (error: AxiosError<{message: string}>) => {
      Toast.show({
        type: "error",
        text1: "Could not reschedule",
        text2: error.response?.data?.message || "Please try again",
        position: "top",
        visibilityTime: 4500,
        swipeable: true,
        topOffset: TOAST_TOP_OFFSET,
      });
    },
  });

export const useMarkAsReadMutation = () =>
  useMutation({
    mutationFn: (status: "completed" | "cancelled") =>
      api.patch(`/booking/mark-as-read/${status}`),
    onSuccess: () => {
      // ✅ Automatically refetch count
      queryClient.invalidateQueries({ queryKey: ["userBookingCounts"] });
    },
    onError: (error) => {
      console.error("Error marking booking as read:", error.message);
    },
  });
