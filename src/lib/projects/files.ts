/**
 * Project files (backend Phase 27): uploading, addresses and how each type is previewed.
 *
 * The rows arrive through sync like every other model (ProjectFile). The bytes don't: an upload is
 * a raw POST of the file to `/api/projects/:projectId/files`, and viewing reads
 * `/api/projects/:projectId/files/:id/content`. Uploads use XMLHttpRequest rather than fetch for
 * one reason, progress: fetch can't report how much of a request body has been sent.
 */

import { apiFetch } from "@/lib/auth/AuthContext";
import type { ProjectFileCategory, ProjectFileData } from "@/lib/data/types";

export const PROJECT_FILE_CATEGORIES: readonly { value: ProjectFileCategory; label: string; plural: string }[] = [
  { value: "erd", label: "ERD", plural: "ERDs" },
  { value: "architecture", label: "Architecture", plural: "Architecture" },
  { value: "design", label: "Design", plural: "Designs" },
  { value: "document", label: "Document", plural: "Documents" },
  { value: "media", label: "Media", plural: "Media" },
  { value: "other", label: "Other", plural: "Other" },
];

export const CATEGORY_LABEL: Record<ProjectFileCategory, string> = Object.fromEntries(
  PROJECT_FILE_CATEGORIES.map((category) => [category.value, category.label]),
) as Record<ProjectFileCategory, string>;

export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]{1,12})$/i.exec(name);
  return match === null ? "" : match[1]!.toLowerCase();
}

/** A sensible category from the file itself; the person can change it before or after uploading. */
export function guessCategory(name: string, mimeType: string): ProjectFileCategory {
  const lower = name.toLowerCase();
  const extension = extensionOf(name);
  if (/\berd\b|entity[-_ ]?relationship|data[-_ ]?model|schema/.test(lower) || ["dbml", "mwb", "erd", "prisma", "sql"].includes(extension)) return "erd";
  if (/architecture|diagram|infra|flow|sequence/.test(lower) || ["drawio", "dio", "puml", "plantuml", "mmd", "mermaid", "vsdx", "dot", "gv"].includes(extension)) return "architecture";
  if (["fig", "sketch", "xd", "psd", "ai", "afdesign", "indd"].includes(extension) || /mockup|wireframe|design|ui[-_ ]kit/.test(lower)) return "design";
  if (mimeType.startsWith("video/") || mimeType.startsWith("audio/")) return "media";
  if (mimeType.startsWith("image/")) return /screen|shot|photo/.test(lower) ? "media" : "design";
  if (
    ["pdf", "doc", "docx", "odt", "rtf", "txt", "md", "markdown", "xls", "xlsx", "ods", "csv", "tsv", "ppt", "pptx", "odp", "pages", "numbers", "key"].includes(extension)
  ) {
    return "document";
  }
  return "other";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function fileContentUrl(file: Pick<ProjectFileData, "id" | "projectId">, options: { download?: boolean } = {}): string {
  return `/api/projects/${encodeURIComponent(file.projectId)}/files/${encodeURIComponent(file.id)}/content${options.download ? "?download=1" : ""}`;
}

export function filePageHref(workspace: string, projectSlug: string, file?: Pick<ProjectFileData, "slug">): string {
  return `/${workspace}/project/${projectSlug}/files${file === undefined ? "" : `/${file.slug}`}`;
}

export type PreviewKind = "image" | "pdf" | "video" | "audio" | "csv" | "markdown" | "code" | "html" | "none";

const CODE_EXTENSIONS = new Set([
  "txt", "json", "yaml", "yml", "toml", "ini", "env", "log", "sql", "dbml", "prisma", "graphql", "gql", "mmd", "mermaid", "puml",
  "plantuml", "dot", "gv", "drawio", "xml", "css", "scss", "js", "jsx", "ts", "tsx", "mjs", "cjs", "py", "rb", "go", "rs", "java",
  "kt", "swift", "c", "h", "cpp", "hpp", "cs", "php", "sh", "bash", "zsh", "ps1", "dockerfile", "tf", "proto",
]);

/** How the viewer shows a file. Matches what the backend serves inline (modules/project-files/routes.ts). */
export function previewKindOf(file: Pick<ProjectFileData, "mimeType" | "extension">): PreviewKind {
  const { mimeType } = file;
  const extension = file.extension ?? "";
  if (mimeType === "application/pdf" || extension === "pdf") return "pdf";
  if (mimeType.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "svg"].includes(extension)) return "image";
  if (mimeType.startsWith("video/") || ["mp4", "webm", "mov", "ogv"].includes(extension)) return "video";
  if (mimeType.startsWith("audio/") || ["mp3", "m4a", "ogg", "wav", "aac", "flac", "oga"].includes(extension)) return "audio";
  if (extension === "csv" || extension === "tsv") return "csv";
  if (extension === "md" || extension === "markdown") return "markdown";
  if (extension === "html" || extension === "htm") return "html";
  if (CODE_EXTENSIONS.has(extension) || mimeType.startsWith("text/")) return "code";
  return "none";
}

/** Text previews stop here; anything bigger is downloaded to read. */
export const TEXT_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export interface UploadOptions {
  category: ProjectFileCategory;
  description?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

function sendOnce(projectId: string, file: File, options: UploadOptions): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const query = new URLSearchParams({ category: options.category });
    if (options.description !== undefined && options.description.trim() !== "") query.set("description", options.description.trim());
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/projects/${encodeURIComponent(projectId)}/files?${query.toString()}`);
    xhr.withCredentials = true;
    // The body is the file itself; its real type travels separately so no parser on the way guesses at it.
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      let body: any = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new UploadError("Couldn't reach the server. Check your connection and try again.", 0));
    xhr.onabort = () => reject(new UploadError("Upload canceled", 0));
    options.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/** Uploads one file to a project. The new row also arrives through sync; this returns it straight away. */
export async function uploadProjectFile(projectId: string, file: File, options: UploadOptions): Promise<ProjectFileData> {
  let result = await sendOnce(projectId, file, options);
  if (result.status === 401) {
    // The short-lived session cookie lapsed: any authenticated call through apiFetch renews it.
    await apiFetch("/auth/me").catch(() => undefined);
    options.onProgress?.(0);
    result = await sendOnce(projectId, file, options);
  }
  if (result.status < 200 || result.status >= 300 || result.body?.ok !== true) {
    const message =
      result.body?.error?.message ??
      (result.status === 413 ? "That file is larger than the server accepts" : `Upload failed (HTTP ${result.status})`);
    throw new UploadError(message, result.status);
  }
  return result.body.data as ProjectFileData;
}
