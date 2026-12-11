import {describe, expect, it} from "vitest";
import {canReportBooking, isBookingReportOpen} from "../bookingReport";

const driverReport = {
  _id: "r1",
  reportId: "R-000001",
  categoryLabel: "Client Misconduct",
  status: "pending" as const,
  hasReply: false,
};

describe("isBookingReportOpen", () => {
  it("is open when nobody reported the booking", () => {
    expect(isBookingReportOpen({clientReport: null, driverReport: null})).toBe(true);
    expect(isBookingReportOpen({})).toBe(true);
  });

  it("is closed once the client reported it", () => {
    expect(
      isBookingReportOpen({clientReport: {status: "pending", reportId: "R-000002"}}),
    ).toBe(false);
  });

  it("stays open for a reply while the driver's report is pending with no reply", () => {
    expect(isBookingReportOpen({driverReport})).toBe(true);
    expect(isBookingReportOpen({driverReport: {...driverReport, hasReply: true}})).toBe(false);
    expect(isBookingReportOpen({driverReport: {...driverReport, status: "resolved"}})).toBe(false);
  });
});

describe("canReportBooking", () => {
  it("needs the server to allow it", () => {
    expect(canReportBooking({reportable: true})).toBe(true);
    expect(canReportBooking({reportable: false})).toBe(false);
    expect(canReportBooking({})).toBe(false);
  });

  it("stays closed once the pair's report is closed", () => {
    expect(
      canReportBooking({reportable: true, clientReport: {status: "pending", reportId: "R-1"}}),
    ).toBe(false);
    expect(canReportBooking({reportable: true, driverReport})).toBe(true);
    expect(
      canReportBooking({reportable: true, driverReport: {...driverReport, hasReply: true}}),
    ).toBe(false);
  });
});
