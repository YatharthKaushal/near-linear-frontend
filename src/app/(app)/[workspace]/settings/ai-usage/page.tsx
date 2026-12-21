import type { Metadata } from "next";
import { AiUsage } from "@/components/ai/AiUsage";

export const metadata: Metadata = { title: "AI usage" };

export default function AiUsagePage() {
  return <AiUsage />;
}
