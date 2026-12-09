import type {Booking} from "@/types/book";

/**
 * Whether the booking's report state still lets the client open File a
 * Report (the date and booking-status rules are checked by the caller). A
 * booking has one report: not when the client reported it, and when the
 * driver did, only while the client can still reply (pending, no reply yet).
 */
export function isBookingReportOpen(
  booking: Pick<Booking, "clientReport" | "driverReport">,
): boolean {
  if (booking.clientReport) return false;
  const driverReport = booking.driverReport;
  return !driverReport || (driverReport.status === "pending" && !driverReport.hasReply);
}
