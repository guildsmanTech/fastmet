import type {TextInAttempt, TextInStatus} from "@/api/clientVerification";
import {verificationError} from "@/utils/helpers/contactVerification";
import {isAxiosError} from "axios";
import {useCallback, useEffect, useRef, useState} from "react";
import {AppState} from "react-native";

type Options = {
  /** Asks the server for a code. */
  create: () => Promise<TextInAttempt>;
  /** Reads the attempt's status. */
  poll: (attemptId: string) => Promise<TextInStatus>;
  /**
   * Uses the result once the text arrived. A 4xx it throws ends the attempt;
   * anything else is retried on the next poll (the result stays readable).
   */
  onVerified: (verifyToken: string | undefined) => Promise<void>;
  /** Handles an error itself (another screen, an alert): returns true. */
  onError?: (error: unknown) => boolean;
  startFailedMessage?: string;
};

/**
 * One text-in attempt: the user texts a code to FastMet and the screen polls
 * until the server has it. Shared by sign-in, number verification and
 * change, deletion, the sign-in confirm step and ban appeals.
 */
export function useTextIn(options: Options) {
  const [attempt, setAttempt] = useState<TextInAttempt | null>(null);
  const [status, setStatus] = useState<TextInStatus["status"]>("pending");
  const [hints, setHints] = useState<Pick<TextInStatus, "wrongSender" | "wrongWord"> | null>(null);
  const [notice, setNotice] = useState("");
  const [stopped, setStopped] = useState(false);
  const [starting, setStarting] = useState(false);
  // The latest callbacks, so a new render doesn't restart the poll loop.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const start = useCallback(async () => {
    setStarting(true);
    setNotice("");
    setAttempt(null);
    setStatus("pending");
    setHints(null);
    setStopped(false);
    try {
      setAttempt(await latest.current.create());
    } catch (err) {
      if (!latest.current.onError?.(err)) {
        setNotice(verificationError(err, latest.current.startFailedMessage ?? "Couldn't create a code. Please try again."));
      }
      setStopped(true);
    } finally {
      setStarting(false);
    }
  }, []);

  /** Shows an attempt the caller created itself (to handle its errors there). */
  const adopt = useCallback((created: TextInAttempt) => {
    setNotice("");
    setStatus("pending");
    setHints(null);
    setStopped(false);
    setAttempt(created);
  }, []);

  /** Drops the attempt and stops polling it. */
  const reset = useCallback(() => {
    setAttempt(null);
    setNotice("");
    setStatus("pending");
    setHints(null);
    setStopped(true);
  }, []);

  useEffect(() => {
    if (!attempt || stopped) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function check(attemptId: string) {
      if (AppState.currentState === "active") {
        try {
          const result = await latest.current.poll(attemptId);
          if (cancelled) return;
          if (result.status === "verified") {
            setStatus("verified");
            setNotice("");
            await latest.current.onVerified(result.verifyToken);
            if (!cancelled) setStopped(true);
            return;
          }
          if (result.status === "expired" || result.status === "failed") {
            setStatus(result.status);
            setNotice(result.reason ?? "");
            setStopped(true);
            return;
          }
          setHints({wrongSender: result.wrongSender, wrongWord: result.wrongWord});
          setNotice("");
        } catch (err) {
          if (cancelled) return;
          const httpStatus = isAxiosError(err) ? err.response?.status : undefined;
          if (httpStatus && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429) {
            if (!latest.current.onError?.(err)) {
              setNotice(verificationError(err, "Couldn't complete verification. Get a new code."));
            }
            setStatus("failed");
            setStopped(true);
            return;
          }
          setNotice("Couldn't complete verification yet. We'll try again.");
        }
      }
      if (!cancelled) timer = setTimeout(() => void check(attemptId), 3000);
    }

    void check(attempt.attemptId);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [attempt, stopped]);

  return {attempt, status, hints, notice, starting, stopped, start, adopt, reset};
}
