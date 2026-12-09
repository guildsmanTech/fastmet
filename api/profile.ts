import api from "@/lib/axios";
import type {MyRating} from "@/types/rating";

export type ActiveRejectionResponse = {
  success: boolean;
  adminNote: string;
};

export const getActiveRejection = async (): Promise<ActiveRejectionResponse> => {
  const res = await api.get<ActiveRejectionResponse>("/rejection");
  return res.data;
};

export const fetchMyRating = async (): Promise<MyRating> => {
  const res = await api.get<MyRating & {success: boolean}>("/profile/rating");
  return res.data;
};
