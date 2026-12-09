import api from "@/lib/axios";
import {
  Report,
  ReportableBooking,
  ReportReply,
  ReportSubmission,
} from "@/types/report";
import {UPLOAD_TIMEOUT_MS} from "@/utils/helpers/network";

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
