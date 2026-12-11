import {reportAPI} from "@/api/reports";
import {queryClient} from "@/lib/queryClient";
import {PENDING_REPORTS_AGAINST_ME_KEY, reportStateKey} from "@/queries/reportQueries";
import {Booking} from "@/types/book";
import {ReportSubmission} from "@/types/report";
import {useMutation} from "@tanstack/react-query";
import {AxiosError} from "axios";
import {Alert} from "react-native";
import Toast from "react-native-toast-message";

type ReportError = AxiosError<{message?: string; code?: string}>;

/** Everything that shows a report or a booking's report state. */
function invalidateReportQueries(ids: {bookingId?: string; reportId?: string}) {
  void queryClient.invalidateQueries({queryKey: ["reports"]});
  void queryClient.invalidateQueries({queryKey: ["eligibleBookings"]});
  void queryClient.invalidateQueries({queryKey: ["userBookings"]});
  void queryClient.invalidateQueries({queryKey: PENDING_REPORTS_AGAINST_ME_KEY});
  if (ids.reportId) {
    void queryClient.invalidateQueries({queryKey: ["report", ids.reportId]});
  }
  if (ids.bookingId) {
    void queryClient.invalidateQueries({queryKey: reportStateKey(ids.bookingId)});
    void queryClient.invalidateQueries({queryKey: ["userBooking", ids.bookingId]});
  }
}

export const useSubmitReportMutation = () =>
  useMutation({
    mutationFn: (data: ReportSubmission) => reportAPI.submit(data),
    onSuccess: (_data, variables) => {
      // The card shows the booking's current driver: only that pair changed.
      if (!variables.driverId) {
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
      }

      invalidateReportQueries({bookingId: variables.bookingId});

      Toast.show({
        type: "success",
        text1: "Report Submitted",
        text2: "Your report has been filed successfully",
      });
    },
    onError: (error: ReportError, variables) => {
      const data = error.response?.data;
      // Someone reported this driver meanwhile. Reload so the form shows
      // where the booking stands (reply or closed).
      if (data?.code) invalidateReportQueries({bookingId: variables.bookingId});
      if (data?.code === "REPLY_INSTEAD") {
        Alert.alert(
          "The driver reported this booking",
          "Send what you wrote as your reply to their report. Your text and photos are still here.",
        );
        return;
      }
      if (data?.code === "ALREADY_REPORTED") {
        Alert.alert(
          "Already reported",
          "You already reported this driver on this booking. Open the report in Support to add details.",
        );
        return;
      }
      if (data?.code === "REPORT_CLOSED") {
        Alert.alert("Can't report this booking", data.message ?? "Contact support for help.");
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
      invalidateReportQueries({reportId: variables.id});
      void queryClient.invalidateQueries({queryKey: ["reportState"]});
    },
    onError: (error: ReportError) => {
      const message = error.response?.data?.message || "Failed to submit reply";
      Toast.show({
        type: "error",
        text1: "Failed to submit reply",
        text2: message,
      });
    },
  });
};

/** Add details to my report (reporter, at most 2 times). */
export const useAddReportUpdateMutation = () =>
  useMutation({
    mutationFn: reportAPI.addUpdate,
    onSuccess: (_, variables) => {
      Toast.show({
        type: "success",
        text1: "Details added",
        text2: "Support will review them with your report",
      });
      invalidateReportQueries({reportId: variables.id});
    },
    onError: (error: ReportError, variables) => {
      void queryClient.invalidateQueries({queryKey: ["report", variables.id]});
      Toast.show({
        type: "error",
        text1: "Couldn't add details",
        text2: error.response?.data?.message || "Please try again",
      });
    },
  });

/** Answer one update on a report against me (once per update). */
export const useRespondToUpdateMutation = () =>
  useMutation({
    mutationFn: reportAPI.respondToUpdate,
    onSuccess: (_, variables) => {
      Toast.show({
        type: "success",
        text1: "Answer sent",
        text2: "Support will review it with the report",
      });
      invalidateReportQueries({reportId: variables.id});
    },
    onError: (error: ReportError, variables) => {
      void queryClient.invalidateQueries({queryKey: ["report", variables.id]});
      Toast.show({
        type: "error",
        text1: "Couldn't send your answer",
        text2: error.response?.data?.message || "Please try again",
      });
    },
  });
