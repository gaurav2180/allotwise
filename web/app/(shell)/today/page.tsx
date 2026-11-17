import type { Metadata } from "next";
import { TodaysResults } from "@/components/todays-results";
import { AppFooter } from "@/components/app-footer";

export const metadata: Metadata = {
  title: "Today's results — Allotwise",
};

export default function TodayPage() {
  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">Today&rsquo;s results</h1>
        <p className="mt-1 text-[13px] text-dim">
          Every saved PAN against every IPO whose results came out in the last few days.
        </p>
      </div>
      <TodaysResults />
      <AppFooter />
    </>
  );
}
