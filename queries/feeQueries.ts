import {getFee, getOutstandingFees, submitFeeProof} from "@/api/fees";
import {queryClient} from "@/lib/queryClient";
import type {SubmitFeeProofPayload} from "@/types/fee";
import {useMutation, useQuery} from "@tanstack/react-query";

export const feeKeys = {
  all: ["clientFees"] as const,
  outstanding: ["clientFees", "outstanding"] as const,
  detail: (id: string) => ["clientFees", "detail", id] as const,
};

/** Always fresh: it decides whether the client may book. */
export const outstandingFeesQueryOptions = {
  queryKey: feeKeys.outstanding,
  queryFn: getOutstandingFees,
  staleTime: 0,
};

export const useOutstandingFees = (enabled = true) =>
  useQuery({...outstandingFeesQueryOptions, enabled});

export const useClientFee = (id: string | undefined) =>
  useQuery({
    queryKey: feeKeys.detail(id ?? ""),
    queryFn: () => getFee(id!),
    enabled: !!id,
    // Receipt links are signed for an hour; refetch well before that.
    staleTime: 0,
  });

/** After any fee change: the screen, the block check and reports showing it. */
export const invalidateFees = () => {
  void queryClient.invalidateQueries({queryKey: feeKeys.all});
  void queryClient.invalidateQueries({queryKey: ["report"]});
};

export const useSubmitFeeProof = () =>
  useMutation({
    mutationFn: ({id, payload}: {id: string; payload: SubmitFeeProofPayload}) =>
      submitFeeProof(id, payload),
    onSettled: invalidateFees,
  });
