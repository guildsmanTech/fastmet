import {queryClient} from "@/lib/queryClient";
import {useAppStore} from "@/store/useAppStore";

export const accountHoldKey = (id: string | null | undefined) => ["accountHold", id] as const;

export function applyAccountHold(accountOnHold: boolean) {
  const session = useAppStore.getState();
  if (!session.id || !session.token || session.accountOnHold === accountOnHold) return;

  session.setAuthData({accountOnHold});
}

export function markAccountOnHold() {
  const {id, accountOnHold} = useAppStore.getState();
  if (!id || accountOnHold) return;
  // A status request started before this signal may still return the old state.
  void queryClient.cancelQueries({queryKey: accountHoldKey(id), exact: true});
  applyAccountHold(true);
}

export function refreshAccountHold() {
  const {id} = useAppStore.getState();
  if (id) void queryClient.invalidateQueries({queryKey: accountHoldKey(id), exact: true});
}
