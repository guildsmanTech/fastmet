import ReportForm from "@/components/support/ReportForm";
import {useLocalSearchParams} from "expo-router";
import React from "react";

export default function FileReportScreen() {
  const {bookingId} = useLocalSearchParams<{bookingId?: string | string[]}>();
  return <ReportForm bookingId={Array.isArray(bookingId) ? bookingId[0] : bookingId} />;
}
