import type { Metadata } from "next";
import { ProjectFileView } from "@/components/projects/files/ProjectFileView";

/** "orders-erd-v2-0f150687c354" → "Orders Erd V2" (strip the 12-hex short id).
 * Kept module-local: Next page modules only allow route-contract exports. */
function nameFromSlug(slug: string): string {
  const parts = slug.split("-").filter((part) => part !== "");
  const last = parts[parts.length - 1];
  if (parts.length > 1 && last !== undefined && /^[0-9a-f]{12}$/.test(last)) {
    parts.pop();
  }
  const name = parts.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
  return name === "" ? "File" : name;
}

export async function generateMetadata({ params }: { params: Promise<{ fileSlug: string }> }): Promise<Metadata> {
  const { fileSlug } = await params;
  return { title: `${nameFromSlug(fileSlug)} › Files` };
}

/** One uploaded project file and its preview (backend Phase 27). */
export default async function ProjectFilePage({ params }: { params: Promise<{ workspace: string; slug: string; fileSlug: string }> }) {
  const { workspace, slug, fileSlug } = await params;
  return <ProjectFileView workspace={workspace} slug={slug} fileSlug={fileSlug} />;
}
