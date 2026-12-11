import api from "@/lib/axios";
import {
  BookingReportState,
  Report,
  ReportableBooking,
  ReportReply,
  ReportSubmission,
  ReportUpdate,
} from "@/types/report";
import {UPLOAD_TIMEOUT_MS} from "@/utils/helpers/network";

/** A message with 1-5 photos, as multipart form data. */
function messageForm(fields: Record<string, string | undefined>, photoUris: string[], name: string) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value) formData.append(key, value);
  }
  photoUris.forEach((uri, i) => {
    formData.append("images", {
      uri,
      type: "image/jpeg",
      name: `${name}-${i + 1}.jpg`,
    } as any);
  });
  return formData;
}

export const reportAPI = {
  // Get eligible bookings for filing reports
  getEligibleBookings: async (): Promise<{bookings: ReportableBooking[]}> => {
    const response = await api.get("/reports/eligible-bookings");
    return response.data;
  },

  // Submit a new report
  submit: async (data: ReportSubmission): Promise<{report: Report}> => {
    const formData = new FormData();
    formData.append("bookingId", data.bookingId);
    if (data.driverId) formData.append("driverId", data.driverId);
    formData.append("category", data.category);
    formData.append("description", data.description);

    if (data.images) {
      data.images.forEach((image, index) => {
        formData.append("images", {
          uri: image.uri,
          type: image.type || "image/jpeg",
          name: image.fileName || `image_${index}.jpg`,
        } as any);
      });
    }

    const response = await api.post("/reports", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      timeout: UPLOAD_TIMEOUT_MS,
    });

    return response.data;
  },

  // Get my reports (filed or received)
  getReports: async (params: {
    type?: "filed" | "received";
    status?: "pending" | "resolved" | "dismissed";
    limit?: number;
    offset?: number;
  }): Promise<{
    reports: Report[];
    total: number;
    limit: number;
    offset: number;
  }> => {
    const response = await api.get("/reports", {params});
    return response.data;
  },

  // Pending reports filed against this client (badge count)
  getPendingAgainstMeCount: async (): Promise<{count: number}> => {
    const response = await api.get<{count: number}>(
      "/reports/pending-against-me-count",
    );
    return response.data;
  },

  // Get report by ID
  getReportById: async (reportId: string): Promise<{report: Report}> => {
    const response = await api.get(`/reports/${reportId}`);
    return response.data;
  },

  // What this client can do about one booking (live trip, booking details)
  getBookingReportState: async (bookingId: string): Promise<BookingReportState> => {
    const response = await api.get<BookingReportState>(`/reports/booking/${bookingId}`);
    return response.data;
  },

  // Add details to my pending report (at most 2 times, 1-5 photos)
  addUpdate: async (data: {
    id: string;
    message: string;
    category?: string;
    photoUris: string[];
  }): Promise<{update: ReportUpdate}> => {
    const response = await api.post(
      `/reports/${data.id}/updates`,
      messageForm({message: data.message, category: data.category}, data.photoUris, "update"),
      {headers: {"Content-Type": "multipart/form-data"}, timeout: UPLOAD_TIMEOUT_MS},
    );
    return response.data;
  },

  // Answer one update on a report against this client (once, 1-5 photos)
  respondToUpdate: async (data: {
    id: string;
    updateId: string;
    message: string;
    photoUris: string[];
  }): Promise<{response: NonNullable<ReportUpdate["response"]>}> => {
    const response = await api.post(
      `/reports/${data.id}/updates/${data.updateId}/response`,
      messageForm({message: data.message}, data.photoUris, "answer"),
      {headers: {"Content-Type": "multipart/form-data"}, timeout: UPLOAD_TIMEOUT_MS},
    );
    return response.data;
  },

  // Reply to a report against this client (once, 1-5 photos)
  reply: async (data: {
    id: string;
    message: string;
    photoUris: string[];
  }): Promise<{message: string; reply: ReportReply}> => {
    const formData = new FormData();
    formData.append("message", data.message);
    data.photoUris.forEach((uri, i) => {
      formData.append("images", {
        uri,
        type: "image/jpeg",
        name: `reply-${i + 1}.jpg`,
      } as any);
    });

    const response = await api.post(`/reports/${data.id}/reply`, formData, {
      headers: {"Content-Type": "multipart/form-data"},
      timeout: UPLOAD_TIMEOUT_MS,
    });
    return response.data;
  },
};
