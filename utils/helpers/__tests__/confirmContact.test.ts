import {describe, expect, it} from "vitest";
import {
  confirmChallengeParams,
  lockWaitText,
  normalizeConfirmPhone,
  parseConfirmChallengeParams,
  readConfirmChallenge,
  readConfirmFailure,
} from "../confirmContact";

const httpError = (status: number, data: unknown) => ({response: {status, data}});

const challengeBody = {
  success: false,
  code: "CONFIRM_CONTACT",
  message: "This email is on an account with a mobile number.",
  challengeId: "a".repeat(32),
  needs: "phone",
  hint: "0917 *** **42",
  alternate: "text-in",
  attemptsLeft: 3,
};

describe("readConfirmChallenge", () => {
  it("reads the server's 409 CONFIRM_CONTACT", () => {
    expect(readConfirmChallenge(httpError(409, challengeBody))).toEqual({
      challengeId: "a".repeat(32),
      needs: "phone",
      hint: "0917 *** **42",
      alternate: "text-in",
      attemptsLeft: 3,
      lockedForSeconds: 0,
    });
  });

  it("keeps a lock and a missing hint or alternate", () => {
    expect(
      readConfirmChallenge(
        httpError(409, {
          ...challengeBody,
          needs: "email",
          hint: null,
          alternate: null,
          attemptsLeft: 0,
          lockedForSeconds: 1800,
        }),
      ),
    ).toMatchObject({needs: "email", hint: null, alternate: null, attemptsLeft: 0, lockedForSeconds: 1800});
  });

  it("ignores every other error", () => {
    expect(readConfirmChallenge(httpError(409, {code: "PHONE_IN_USE"}))).toBeNull();
    expect(readConfirmChallenge(httpError(400, challengeBody))).toBeNull();
    expect(readConfirmChallenge(httpError(409, {...challengeBody, needs: "other"}))).toBeNull();
    expect(readConfirmChallenge(httpError(409, {...challengeBody, challengeId: 5}))).toBeNull();
    expect(readConfirmChallenge(new Error("offline"))).toBeNull();
    expect(readConfirmChallenge(null)).toBeNull();
  });
});

describe("route params", () => {
  it("round-trips a challenge", () => {
    const challenge = readConfirmChallenge(httpError(409, challengeBody))!;
    expect(parseConfirmChallengeParams(confirmChallengeParams(challenge))).toEqual(challenge);
    const noHint = {...challenge, hint: null, alternate: null, lockedForSeconds: 600};
    expect(parseConfirmChallengeParams(confirmChallengeParams(noHint))).toEqual(noHint);
  });

  it("refuses params without a challenge", () => {
    expect(parseConfirmChallengeParams({})).toBeNull();
    expect(parseConfirmChallengeParams({challengeId: "x", needs: "fax"})).toBeNull();
  });
});

describe("readConfirmFailure", () => {
  it("tells a wrong answer, a lock and an expired sign-in apart", () => {
    expect(
      readConfirmFailure(httpError(400, {code: "CONFIRM_MISMATCH", attemptsLeft: 2, message: "That doesn't match this account. 2 tries left."})),
    ).toEqual({kind: "mismatch", attemptsLeft: 2, message: "That doesn't match this account. 2 tries left."});
    expect(
      readConfirmFailure(httpError(429, {code: "CONFIRM_LOCKED", lockedForSeconds: 3500, message: "Too many wrong tries."})),
    ).toMatchObject({kind: "locked", lockedForSeconds: 3500});
    expect(readConfirmFailure(httpError(404, {code: "CHALLENGE_EXPIRED"}))).toMatchObject({kind: "expired"});
    expect(readConfirmFailure(httpError(500, {}))).toBeNull();
  });
});

describe("lockWaitText", () => {
  it("rounds up to minutes, at most an hour", () => {
    expect(lockWaitText(30)).toBe("about 1 minute");
    expect(lockWaitText(2700)).toBe("about 45 minutes");
    expect(lockWaitText(3600)).toBe("about 1 hour");
  });
});

describe("normalizeConfirmPhone", () => {
  it("accepts the usual ways of writing a PH mobile number", () => {
    for (const input of ["09171234567", "639171234567", "+63 917 123 4567", "917-123-4567"]) {
      expect(normalizeConfirmPhone(input)).toBe("639171234567");
    }
  });

  it("refuses anything else", () => {
    expect(normalizeConfirmPhone("0917123456")).toBeNull();
    expect(normalizeConfirmPhone("08171234567")).toBeNull();
    expect(normalizeConfirmPhone("")).toBeNull();
  });
});
