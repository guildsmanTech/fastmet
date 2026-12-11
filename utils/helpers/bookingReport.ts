import type {Booking} from "@/types/book";

/**
 * Whether the pair's report state still lets the client open the report
 * form. One report per client and driver: not when the client reported
 * them, and when the driver did, only while the client can still reply
 * (pending, no reply yet).
 */
export function isBookingReportOpen(
  booking: Pick<Booking, "clientReport" | "driverReport">,
): boolean {
  if (booking.clientReport) return false;
  const driverReport = booking.driverReport;
  return !driverReport || (driverReport.status === "pending" && !driverReport.hasReply);
}

/**
 * Show Report on a booking card: the server says the booking can be
 * reported (status, driver and window rules), and nothing closed it.
 */
export function canReportBooking(
  booking: Pick<Booking, "clientReport" | "driverReport" | "reportable">,
): boolean {
  return !!booking.reportable && isBookingReportOpen(booking);
}
