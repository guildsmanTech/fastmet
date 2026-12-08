import {reportAPI} from "@/api/reports";
import {queryClient} from "@/lib/queryClient";
import {Booking} from "@/types/book";
import {ReportSubmission} from "@/types/report";
import {useMutation} from "@tanstack/react-query";
import {AxiosError} from "axios";
import {Alert} from "react-native";
import Toast from "react-native-toast-message";

export const useSubmitReportMutation = () =>
  useMutation({
    mutationFn: (data: ReportSubmission) => reportAPI.submit(data),
    onSuccess: (_data, variables) => {
      queryClient.setQueryData(
        ["eligibleBookings"],
        (old: {bookings: Booking[]} | undefined) => {
          if (!old?.bookings) return old;
          return {
            ...old,
            bookings: old.bookings.filter(
              (b) => String(b._id) !== String(variables.bookingId),
            ),
          };
        },
      );

      // Flip Report → pending on completed/cancelled lists immediately
      queryClient.setQueriesData(
        {queryKey: ["userBookings"]},
        (old: {pages: {bookings: Booking[]}[]} | undefined) => {
          if (!old?.pages) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              bookings: page.bookings.map((booking) =>
                String(booking._id) === String(variables.bookingId)
                  ? {
                      ...booking,
                      clientReport: {
                        status: "pending" as const,
                        reportId: "",
                      },
                    }
                  : booking,
              ),
            })),
          };
        },
      );

      void queryClient.invalidateQueries({queryKey: ["reports"]});
      void queryClient.invalidateQueries({queryKey: ["eligibleBookings"]});
      void queryClient.invalidateQueries({queryKey: ["userBookings"]});

      Toast.show({
        type: "success",
        text1: "Report Submitted",
        text2: "Your report has been filed successfully",
      });
    },
    onError: (error: AxiosError<{message?: string; code?: string}>) => {
      const data = error.response?.data;
      // One report per booking: someone reported it meanwhile. Reload the
      // list so the form shows where the booking stands (reply or closed).
      if (data?.code) {
        void queryClient.invalidateQueries({queryKey: ["eligibleBookings"]});
      }
      if (data?.code === "REPLY_INSTEAD") {
        Alert.alert(
          "The driver reported this booking",
          "Send what you wrote as your reply to their report. Your text and photos are still here.",
        );
        return;
      }
      Toast.show({
        type: "error",
        text1: "Failed to submit report",
        text2: data?.message || "Please try again",
      });
    },
  });

export const useReplyToReportMutation = () => {
  return useMutation({
    mutationFn: reportAPI.reply,
    onSuccess: (_, variables) => {
      Toast.show({
        type: "success",
        text1: "Success",
        text2: "Your reply has been submitted",
      });
      queryClient.invalidateQueries({queryKey: ["reports"]});
      queryClient.invalidateQueries({queryKey: ["report", variables.id]});
      queryClient.invalidateQueries({queryKey: ["eligibleBookings"]});
      queryClient.invalidateQueries({queryKey: ["userBookings"]});
    },
    onError: (error: any) => {
      const message = error.response?.data?.message || "Failed to submit reply";
      Toast.show({
        type: "error",
        text1: "Failed to submit reply",
        text2: message,
      });
    },
  });
};
