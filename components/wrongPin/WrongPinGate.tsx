import OverlayModal from "@/components/modals/OverlayModal";
import WrongPinAskView from "@/components/wrongPin/WrongPinAskView";
import WrongPinRepinView from "@/components/wrongPin/WrongPinRepinView";
import {useBooking} from "@/queries/bookingQueries";
import {useAppStore} from "@/store/useAppStore";
import {useWrongPinPromptStore} from "@/store/useWrongPinPromptStore";
import {isOpenWrongPin, promptKey} from "@/utils/helpers/wrongPin";
import {useEffect} from "react";
import {Keyboard, Platform} from "react-native";

const LIVE_STATUSES = new Set(["active", "picked_up"]);

/**
 * The driver reported a wrong pin: shows the report and lets the client move
 * the pin or say it's correct. Opened by the `wrongPinUpdated` socket event
 * and the booking card. Rendered in the root layout outside the Stack (like
 * UpgradePromptGate) so it shows over any screen; an OverlayModal so it also
 * works while an iOS modal is open. Closes itself once the report needs
 * nothing more (decided, withdrawn, booking ended).
 */
export default function WrongPinGate() {
  const prompt = useWrongPinPromptStore((state) => state.prompt);
  const close = useWrongPinPromptStore((state) => state.close);
  const setStep = useWrongPinPromptStore((state) => state.setStep);
  const isLoggedIn = useAppStore((state) => !!state.token);
  // A forced update always wins.
  const forcedUpdate = useAppStore(
    (state) => !!state.updateRequired && !state.updateRequired.deferred,
  );
  const {data: booking, isError} = useBooking(prompt?.bookingId ?? "");

  const report = prompt && booking ? booking.wrongPin?.[prompt.stage] : null;
  const open =
    !!booking && LIVE_STATUSES.has(booking.status) && isOpenWrongPin(report);
  const visible = !!prompt && open && isLoggedIn && !forcedUpdate;

  // Nothing left to answer, or the booking couldn't be loaded.
  useEffect(() => {
    if (prompt && ((booking && !open) || isError)) close();
  }, [prompt, booking, open, isError, close]);

  useEffect(() => {
    if (Platform.OS === "ios" && visible) Keyboard.dismiss();
  }, [visible]);

  // Closing hides it until the report changes; the booking card keeps the actions.
  const dismiss = () => {
    if (prompt && report)
      close(promptKey(prompt.bookingId, prompt.stage, report));
    else close();
  };

  return (
    <OverlayModal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() =>
        prompt?.step === "map" ? setStep("ask") : dismiss()
      }
    >
      {visible && booking && report && prompt.step === "ask" && (
        <WrongPinAskView
          booking={booking}
          stage={prompt.stage}
          report={report}
          onMovePin={() => setStep("map")}
          onClose={dismiss}
        />
      )}
      {visible && booking && report && prompt.step === "map" && (
        <WrongPinRepinView
          booking={booking}
          stage={prompt.stage}
          onBack={() => setStep("ask")}
          onDone={() => close()}
        />
      )}
    </OverlayModal>
  );
}
