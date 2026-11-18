import {invalidateServiceAreas} from "@/utils/helpers/pickupArea";
import {Socket} from "socket.io-client";

/**
 * Admin changed the pickup service areas. Refetch the list; the selected-
 * pickup guard then re-checks the client's current pickup against it.
 */
export const serviceAreasUpdated = (socket: Socket) => {
  const handler = () => invalidateServiceAreas();
  socket.on("serviceAreasUpdated", handler);
  return () => {
    socket.off("serviceAreasUpdated", handler);
  };
};
