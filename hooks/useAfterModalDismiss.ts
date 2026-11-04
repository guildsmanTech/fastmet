import {useCallback, useMemo, useRef} from "react";
import {Platform} from "react-native";

/**
 * iOS can't show a Modal while another one is still on screen or animating
 * out (facebook/react-native#50152): the new one doesn't appear, or leaves an
 * invisible layer that blocks every touch. On iOS, `after(fn)` keeps `fn` until
 * the closing Modal's `onDismiss` (pass `onDismiss` to that Modal). Android
 * has no onDismiss and stacks dialogs fine, so `fn` runs right away there.
 */
export function useAfterModalDismiss() {
  const pending = useRef<(() => void) | null>(null);

  const after = useCallback((fn: () => void) => {
    if (Platform.OS === "ios") {
      pending.current = fn;
    } else {
      fn();
    }
  }, []);

  const onDismiss = useCallback(() => {
    const fn = pending.current;
    pending.current = null;
    fn?.();
  }, []);

  const cancel = useCallback(() => {
    pending.current = null;
  }, []);

  return useMemo(() => ({after, onDismiss, cancel}), [after, onDismiss, cancel]);
}
