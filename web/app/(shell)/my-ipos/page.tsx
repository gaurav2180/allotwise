import type { Metadata } from "next";
import { MyIpos } from "@/components/my-ipos";
import { AppFooter } from "@/components/app-footer";

export const metadata: Metadata = {
  title: "My IPOs — Allotwise",
};

export default function MyIposPage() {
  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">My IPOs</h1>
        <p className="mt-1 text-[13px] text-dim">
          The IPOs you applied to, from application to listing day.
        </p>
      </div>
      <MyIpos />
      <AppFooter />
    </>
  );
}
