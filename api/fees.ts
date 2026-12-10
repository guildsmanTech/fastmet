import api from "@/lib/axios";
import type {
  ClientFee,
  PaymentAccount,
  SubmitFeeProofPayload,
} from "@/types/fee";
import {UPLOAD_TIMEOUT_MS} from "@/utils/helpers/network";

export type FeesWithAccounts = {fees: ClientFee[]; accounts: PaymentAccount[]};
export type FeeWithAccounts = {fee: ClientFee; accounts: PaymentAccount[]};

/** Open fees (unpaid or being checked) of this client and linked accounts. */
export const getOutstandingFees = async (): Promise<FeesWithAccounts> => {
  const res = await api.get<{success: boolean} & FeesWithAccounts>(
    "/fees/outstanding",
  );
  return {fees: res.data.fees, accounts: res.data.accounts};
};

export const getFee = async (id: string): Promise<FeeWithAccounts> => {
  const res = await api.get<{success: boolean} & FeeWithAccounts>(`/fees/${id}`);
  return {fee: res.data.fee, accounts: res.data.accounts};
};

export const submitFeeProof = async (
  id: string,
  payload: SubmitFeeProofPayload,
): Promise<ClientFee> => {
  const form = new FormData();
  form.append("accountId", payload.accountId);
  form.append("referenceNumber", payload.referenceNumber);
  form.append("amountSent", String(payload.amountSent));
  payload.images.forEach((uri, index) => {
    form.append("images", {
      uri,
      type: "image/jpeg",
      name: `receipt_${index}.jpg`,
    } as unknown as Blob);
  });

  const res = await api.post<{success: boolean; fee: ClientFee}>(
    `/fees/${id}/proof`,
    form,
    {
      headers: {"Content-Type": "multipart/form-data"},
      timeout: UPLOAD_TIMEOUT_MS,
    },
  );
  return res.data.fee;
};
