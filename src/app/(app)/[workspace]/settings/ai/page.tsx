import type { Metadata } from "next";
import { AiAdmin } from "@/components/ai/AiAdmin";

export const metadata: Metadata = { title: "AI & Agents" };

export default function AiSettingsPage() {
  return <AiAdmin />;
}
