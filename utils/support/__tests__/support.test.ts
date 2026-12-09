import {describe, expect, it} from "vitest";
import type {SupportMessage} from "../../../types/support";
import {shouldShowSupportFab, supportBadgeText} from "../fabVisibility";
import {
  availabilityLabel,
  bookingFromParams,
  mergeSupportMessages,
  newSupportMessageId,
  SUPPORT_TOPICS,
  supportHoursRows,
} from "../supportMessages";

describe("shouldShowSupportFab", () => {
  it("shows on the tabs, profile, settings, voucher, support and readers", () => {
    expect(shouldShowSupportFab(["(drawer)", "(tabs)", "request"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "(tabs)", "chats"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "(tabs)", "notification"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "profile"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "profile", "editProfile"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "settings"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "voucher"])).toBe(true);
    expect(shouldShowSupportFab(["(drawer)", "support"])).toBe(true);
    expect(shouldShowSupportFab(["(root_screens)", "about"])).toBe(true);
    expect(shouldShowSupportFab(["(root_screens)", "reportDetail"])).toBe(true);
  });

  it("hides on the Book map and every full-screen page", () => {
    expect(shouldShowSupportFab([])).toBe(false);
    expect(shouldShowSupportFab(["(drawer)"])).toBe(false);
    expect(shouldShowSupportFab(["(drawer)", "book"])).toBe(false);
    expect(shouldShowSupportFab(["(drawer)", "index"])).toBe(false);
    for (const screen of [
      "services",
      "additionalInfo",
      "paymentMethod",
      "searchingDriver",
      "viewOnMap",
    ]) {
      expect(shouldShowSupportFab(["(root_screens)", "booking", screen])).toBe(false);
    }
    expect(shouldShowSupportFab(["(root_screens)", "message"])).toBe(false);
    expect(shouldShowSupportFab(["(root_screens)", "searchChat"])).toBe(false);
    expect(shouldShowSupportFab(["(root_screens)", "support-chat"])).toBe(false);
    expect(shouldShowSupportFab(["(root_screens)", "notifViewer"])).toBe(false);
    expect(shouldShowSupportFab(["(root_screens)", "announcements", "news", "[id]"])).toBe(false);
    expect(shouldShowSupportFab(["(public_screens)", "privacyPolicy"])).toBe(false);
    expect(shouldShowSupportFab(["(public_screens)", "terms&conditions"])).toBe(false);
  });

  it("hides on login, registration, gate screens and pre-registration", () => {
    for (const screen of [
      "auth",
      "otp",
      "profile-register",
      "face-verification",
      "verification-rejected",
      "account-suspended",
      "account-banned",
    ]) {
      expect(shouldShowSupportFab(["(auth)", screen])).toBe(false);
    }
    expect(shouldShowSupportFab(["(pre_registration)"])).toBe(false);
  });
});

describe("supportBadgeText", () => {
  it("caps at 9+ and hides zero or bad values", () => {
    expect(supportBadgeText(0)).toBeNull();
    expect(supportBadgeText(-1)).toBeNull();
    expect(supportBadgeText(Number.NaN)).toBeNull();
    expect(supportBadgeText(3)).toBe("3");
    expect(supportBadgeText(12)).toBe("9+");
  });
});

describe("mergeSupportMessages", () => {
  const server = (over: Partial<SupportMessage>): SupportMessage => ({
    _id: "s1",
    from: "me",
    kind: "text",
    text: "hi",
    image: null,
    createdAt: "2026-11-20T01:00:00.000Z",
    clientMessageId: null,
    ...over,
  });

  it("drops a pending copy once the server has it and keeps booking tags", () => {
    const booking = {bookingId: "b".repeat(24), bookingRef: "FM-1"};
    const merged = mergeSupportMessages(
      [server({_id: "s1", clientMessageId: "c1", booking})],
      [
        {clientMessageId: "c1", text: "hi", image: null, createdAt: "2026-11-20T01:00:00.000Z"},
        {
          clientMessageId: "c2",
          text: "second",
          image: null,
          createdAt: "2026-11-20T01:01:00.000Z",
          booking,
        },
      ],
    );
    expect(merged.map((m) => m._id)).toEqual(["c2", "s1"]);
    expect(merged[0]).toMatchObject({pending: true, booking});
    expect(merged[1].booking).toEqual(booking);
  });

  it("orders newest first and dedupes server pages", () => {
    const a = server({_id: "a", createdAt: "2026-11-20T01:00:00.000Z"});
    const b = server({_id: "b", createdAt: "2026-11-20T02:00:00.000Z"});
    expect(mergeSupportMessages([a, b, a], []).map((m) => m._id)).toEqual(["b", "a"]);
  });
});

describe("bookingFromParams", () => {
  const id = "a".repeat(24);
  it("accepts a valid id and trims the display ref", () => {
    expect(bookingFromParams(id, " FM-77 ")).toEqual({bookingId: id, bookingRef: "FM-77"});
    expect(bookingFromParams([id], ["FM-1"])).toEqual({bookingId: id, bookingRef: "FM-1"});
    expect(bookingFromParams(id, undefined)).toEqual({bookingId: id, bookingRef: ""});
  });

  it("ignores missing or malformed ids", () => {
    expect(bookingFromParams(undefined, "FM-1")).toBeNull();
    expect(bookingFromParams("nope", "FM-1")).toBeNull();
    expect(bookingFromParams(`${id}x`, "FM-1")).toBeNull();
  });
});

describe("topics and labels", () => {
  it("offers only the client app's topics", () => {
    expect(SUPPORT_TOPICS.map((t) => t.category)).toEqual([
      "verification",
      "booking",
      "payment",
      "account",
      "other",
    ]);
  });

  it("describes availability", () => {
    expect(availabilityLabel(null)).toBe("Customer support");
    expect(availabilityLabel({alwaysOpen: true, isOpen: true, nextOpenAt: null})).toBe(
      "We're available 24/7",
    );
    expect(availabilityLabel({alwaysOpen: false, isOpen: true, nextOpenAt: null})).toBe(
      "Online now",
    );
    // Now: Mon 20:00 Manila; opens Tue 08:00 Manila.
    expect(
      availabilityLabel(
        {alwaysOpen: false, isOpen: false, nextOpenAt: "2026-11-17T00:00:00.000Z"},
        new Date("2026-11-16T12:00:00.000Z"),
      ),
    ).toBe("Away · back tomorrow 8:00 AM");
  });

  it("builds hours rows and unique message ids", () => {
    const day = {enabled: true, open: "08:00", close: "17:00"};
    expect(supportHoursRows(Array(7).fill(day))).toEqual([
      {days: "Monday - Sunday", hours: "8:00 AM - 5:00 PM"},
    ]);
    expect(newSupportMessageId()).not.toBe(newSupportMessageId());
    expect(newSupportMessageId()).toMatch(/^sup-[a-z0-9]+-[a-z0-9]+$/);
  });
});
