import {invalidateFees} from "@/queries/feeQueries";
import {Socket} from "socket.io-client";

/**
 * A fee of this client (or a linked account) changed: charged, proof sent,
 * approved, rejected or waived. Refetch so the fee screen, the booking block
 * and report cards show the new state.
 */
export const clientFeesChanged = (socket: Socket) => {
  const handler = () => invalidateFees();
  socket.on("clientFeesChanged", handler);
  return () => {
    socket.off("clientFeesChanged", handler);
  };
};
