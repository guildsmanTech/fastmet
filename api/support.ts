import api from "@/lib/axios";
import type {
  SupportCategory,
  SupportMessage,
  SupportMessagesPage,
  SupportSummary,
} from "@/types/support";
import { REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from "@/utils/helpers/network";

// Support chat with FastMet Support. The server finds the client's thread
// from the token; there is no thread id here.

export const fetchSupportSummary = async (): Promise<SupportSummary> => {
  const { data } = await api.get<SupportSummary>("/support/summary", {
    timeout: REQUEST_TIMEOUT_MS,
  });
  return {
    eligible: data.eligible,
    unread: data.unread,
    availability: data.availability,
    schedule: data.schedule ?? [],
  };
};

/** Newest first. `before` is the oldest message id already loaded. */
export const fetchSupportMessages = async (
  before?: string,
): Promise<SupportMessagesPage> => {
  const { data } = await api.get<SupportMessagesPage>("/support/messages", {
    params: before ? { before } : undefined,
    timeout: REQUEST_TIMEOUT_MS,
  });
  return {
    messages: data.messages,
    hasMore: data.hasMore,
    thread: data.thread,
    availability: data.availability,
  };
};

/**
 * The same clientMessageId on retry never saves the message twice.
 * `bookingId` attaches one of the client's bookings (checked by the server).
 */
export const sendSupportText = async (input: {
  text: string;
  clientMessageId: string;
  category?: SupportCategory;
  bookingId?: string;
}): Promise<SupportMessage> => {
  const { data } = await api.post<{ message: SupportMessage }>(
    "/support/messages",
    input,
    { timeout: REQUEST_TIMEOUT_MS },
  );
  return data.message;
};

export const sendSupportImage = async (input: {
  uri: string;
  clientMessageId: string;
  category?: SupportCategory;
  bookingId?: string;
}): Promise<SupportMessage> => {
  const form = new FormData();
  form.append("clientMessageId", input.clientMessageId);
  if (input.category) form.append("category", input.category);
  if (input.bookingId) form.append("bookingId", input.bookingId);
  form.append("image", {
    uri: input.uri,
    type: "image/jpeg",
    name: `${input.clientMessageId}.jpg`,
  } as unknown as Blob);

  const { data } = await api.post<{ message: SupportMessage }>(
    "/support/messages/image",
    form,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: UPLOAD_TIMEOUT_MS,
    },
  );
  return data.message;
};

export const markSupportRead = async (): Promise<void> => {
  await api.post("/support/read", undefined, { timeout: REQUEST_TIMEOUT_MS });
};
