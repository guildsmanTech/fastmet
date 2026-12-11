import ReportForm from "@/components/support/ReportForm";
import {router, useLocalSearchParams} from "expo-router";
import React from "react";

/** The report form opened from the live trip screen; Back returns to it. */
export default function ReportBookingScreen() {
  const {bookingId} = useLocalSearchParams<{bookingId?: string | string[]}>();
  return (
    <ReportForm
      bookingId={Array.isArray(bookingId) ? bookingId[0] : bookingId}
      onBack={() => router.back()}
    />
  );
}
