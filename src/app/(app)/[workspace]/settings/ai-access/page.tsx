import type { Metadata } from "next";
import { AiAccess } from "@/components/ai/AiAccess";

export const metadata: Metadata = { title: "AI access" };

export default function AiAccessPage() {
  return <AiAccess />;
}
