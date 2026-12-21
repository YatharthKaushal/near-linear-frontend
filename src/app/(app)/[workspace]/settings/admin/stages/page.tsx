import type { Metadata } from "next";
import { StagesView } from "./StagesView";

export const metadata: Metadata = { title: "Project stages" };

export default function StagesPage() {
  return <StagesView />;
}
