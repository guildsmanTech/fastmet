import {isAxiosError} from "axios";

/**
 * Upper bound for a normal API call. Without one, a request on a dead link
 * (weak signal, Wi-Fi with no internet) can hang for minutes on Android, which
 * sets no networking timeout, and for about 60s on iOS.
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Sending an OTP waits on the SMS provider, so it gets more room. */
export const SEND_OTP_TIMEOUT_MS = 30_000;

/**
 * Upper bound for multi-image uploads. Android counts the timeout over the
 * whole request (iOS only while no data moves), and full-quality photos on
 * slow mobile data take minutes: this only stops a stuck upload.
 */
export const UPLOAD_TIMEOUT_MS = 300_000;

/** True when the request never got a response (dropped/stale connection, offline). */
export const isNetworkError = (err: unknown): boolean =>
  isAxiosError(err) && !err.response;

/** True when an axios request gave up after its `timeout`. */
export const isTimeoutError = (err: unknown): boolean =>
  isAxiosError(err) &&
  (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT");

/**
 * Runs `fn`, retrying once after a short delay if it failed with no response.
 * Android reuses idle keep-alive sockets the server already closed, so the
 * first request after sitting on a screen can fail while the next one works.
 * A timeout is not retried: the link is slow or dead, and a retry would only
 * double the wait.
 */
export async function withNetworkRetry<T>(
  fn: () => Promise<T>,
  delayMs = 500,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isNetworkError(err) || isTimeoutError(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return fn();
  }
}

/**
 * `fetch` with an upper bound on the whole request (React Native resolves
 * fetch only after the body has loaded). On timeout it rejects like any other
 * network failure. A caller's own `signal` still cancels it.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const outer = init.signal;
  const abort = () => controller.abort();

  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", abort);

  const timer = setTimeout(abort, timeoutMs);
  try {
    return await fetch(input, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abort);
  }
}
