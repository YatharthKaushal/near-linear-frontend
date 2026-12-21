"use client";

/**
 * A project's Files tab (`/project/:slug/files`, backend Phase 27): every file uploaded to the
 * project (ERDs, architecture diagrams, designs, documents, recordings, anything) with upload by
 * button or by dropping files anywhere on the page, category filters and search. Each file opens
 * in the viewer at `/project/:slug/files/:fileSlug`.
 *
 * The list is the synced ProjectFile rows, so an upload by a colleague appears here live. Uploads in
 * progress are this tab's own state; leaving the page cancels them.
 */

import { useEffect, useRef, useState, type DragEvent, type JSX } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { observer } from "mobx-react-lite";
import { MoreHorizontal, Upload } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Menu } from "@/components/ui/Menu";
import { useStore, useSyncClient } from "@/lib/data/DataProvider";
import type { ProjectFileCategory, ProjectFileData } from "@/lib/data/types";
import {
  CATEGORY_LABEL,
  PROJECT_FILE_CATEGORIES,
  UploadError,
  fileContentUrl,
  filePageHref,
  formatBytes,
  previewKindOf,
  uploadProjectFile,
} from "@/lib/projects/files";
import { useConfirm, useCurrentUserId, useProjectCan } from "./helpers";
import { showToast } from "@/lib/toast";
import { FileKindIcon } from "./FilePreview";
import { ProjectFilesHeader, ProjectNotFound } from "./ProjectFilesShell";
import { UploadDialog, stageFiles, useEditFileDialog, type StagedFile } from "./fileDialogs";
import overviewStyles from "@/components/projects/overview.module.css";
import styles from "./files.module.css";

const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
const UPLOAD_CONCURRENCY = 2;

interface QueueItem {
  key: string;
  name: string;
  progress: number;
  state: "waiting" | "uploading" | "failed";
  error?: string;
}

/** Whether the viewer may delete this file: the uploader with `issue:delete:own`, or `issue:delete:any`. */
export function useCanDeleteFile(): (file: ProjectFileData) => boolean {
  const projectCan = useProjectCan();
  const me = useCurrentUserId();
  return (file) => projectCan("issue:delete:any", file.projectId) || (file.creatorId === me && projectCan("issue:delete:own", file.projectId));
}

export const ProjectFilesView = observer(function ProjectFilesView({ workspace, slug }: { workspace: string; slug: string }): JSX.Element {
  const client = useSyncClient();
  const store = useStore();
  const router = useRouter();
  const projectCan = useProjectCan();
  const canDelete = useCanDeleteFile();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const editor = useEditFileDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const aborts = useRef(new Set<AbortController>());

  const [category, setCategory] = useState<ProjectFileCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const project = store.projectBySlug(slug);
  const booting = project === undefined && client.status === "booting";
  const canUpload = project !== undefined && projectCan("issue:create", project.id);
  const canEdit = project !== undefined && projectCan("issue:update", project.id);

  useEffect(() => {
    const pending = aborts.current;
    return () => {
      for (const controller of pending) controller.abort();
    };
  }, []);

  if (project === undefined) {
    return (
      <>
        <ProjectFilesHeader workspace={workspace} slug={slug} project={undefined} />
        <ProjectNotFound booting={booting} />
      </>
    );
  }

  const files = store
    .all("ProjectFile")
    .filter((file) => file.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const needle = query.trim().toLowerCase();
  const visible = files.filter(
    (file) =>
      (category === "all" || file.category === category) &&
      (needle === "" || file.name.toLowerCase().includes(needle) || (file.description ?? "").toLowerCase().includes(needle)),
  );
  const countOf = (value: ProjectFileCategory) => files.filter((file) => file.category === value).length;

  const startUploads = (items: StagedFile[], description: string): void => {
    setStaged([]);
    setQueue((prev) => [...prev, ...items.map((item) => ({ key: item.key, name: item.file.name, progress: 0, state: "waiting" as const }))]);
    const patch = (key: string, change: Partial<QueueItem>) => setQueue((prev) => prev.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)));
    const remaining = [...items];
    let uploaded = 0;

    const worker = async (): Promise<void> => {
      for (let item = remaining.shift(); item !== undefined; item = remaining.shift()) {
        const controller = new AbortController();
        aborts.current.add(controller);
        patch(item.key, { state: "uploading" });
        try {
          await uploadProjectFile(project.id, item.file, {
            category: item.category,
            description,
            signal: controller.signal,
            onProgress: (fraction) => patch(item!.key, { progress: fraction }),
          });
          uploaded += 1;
          setQueue((prev) => prev.filter((entry) => entry.key !== item!.key));
        } catch (err) {
          patch(item.key, { state: "failed", error: err instanceof UploadError || err instanceof Error ? err.message : "Upload failed" });
        } finally {
          aborts.current.delete(controller);
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, items.length) }, worker)).then(() => {
      if (uploaded > 0) showToast(uploaded === 1 ? "Uploaded 1 file" : `Uploaded ${uploaded} files`);
    });
  };

  const pick = (list: FileList | null): void => {
    if (list === null || list.length === 0) return;
    setStaged(stageFiles(Array.from(list)));
  };

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes("Files");
  const dropHandlers = canUpload
    ? {
        onDragEnter: (event: DragEvent) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        },
        onDragOver: (event: DragEvent) => {
          if (hasFiles(event)) event.preventDefault();
        },
        onDragLeave: () => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        },
        onDrop: (event: DragEvent) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          pick(event.dataTransfer.files);
        },
      }
    : {};

  const remove = (file: ProjectFileData): void =>
    confirm({
      title: `Delete ${file.name}?`,
      body: "The file is removed from the project and from the server. This can't be undone.",
      action: "Delete file",
      onConfirm: () => {
        client.queue.enqueue("delete", "ProjectFile", file.id);
        showToast(`Deleted ${file.name}`);
      },
    });

  const uploadButton = canUpload ? (
    <Button variant="primary" size={28} onClick={() => inputRef.current?.click()}>
      <Upload size={14} aria-hidden="true" /> Upload files
    </Button>
  ) : null;

  return (
    <>
      <ProjectFilesHeader workspace={workspace} slug={slug} project={project} right={uploadButton} />
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = "";
        }}
      />
      <div className={overviewStyles.scroller} tabIndex={0} data-scroll-container="true" {...dropHandlers}>
        <div className={styles.page}>
          {dragging ? <div className={styles.dropOverlay}>Drop to upload to {project.name}</div> : null}

          <div className={styles.toolbar}>
            <div className={styles.chips} role="group" aria-label="Filter by category">
              <button type="button" className={styles.chip} data-active={category === "all"} onClick={() => setCategory("all")}>
                All <span className={styles.chipCount}>{files.length}</span>
              </button>
              {PROJECT_FILE_CATEGORIES.filter((option) => countOf(option.value) > 0 || option.value === "erd").map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={styles.chip}
                  data-active={category === option.value}
                  onClick={() => setCategory(option.value)}
                >
                  {option.plural} <span className={styles.chipCount}>{countOf(option.value)}</span>
                </button>
              ))}
            </div>
            <span className={styles.spacer} />
            <Input
              inputSize="sm"
              className={styles.search}
              placeholder="Search files"
              aria-label="Search files"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          {queue.length > 0 ? (
            <div className={styles.queue} aria-live="polite">
              {queue.map((item) => (
                <div key={item.key} className={styles.queueItem}>
                  <span className={styles.person} title={item.name}>
                    {item.name}
                  </span>
                  {item.state === "failed" ? (
                    <span className={styles.error}>{item.error}</span>
                  ) : (
                    <div className={styles.progress} aria-label={`${Math.round(item.progress * 100)}% uploaded`}>
                      <div className={styles.progressBar} style={{ width: `${Math.round(item.progress * 100)}%` }} />
                    </div>
                  )}
                  {item.state === "failed" ? (
                    <button type="button" className={styles.chip} onClick={() => setQueue((prev) => prev.filter((entry) => entry.key !== item.key))}>
                      Dismiss
                    </button>
                  ) : (
                    <span className={styles.muted}>{item.state === "waiting" ? "Waiting" : `${Math.round(item.progress * 100)}%`}</span>
                  )}
                </div>
              ))}
            </div>
          ) : null}

          {files.length === 0 ? (
            canUpload ? (
              <div className={styles.dropZone}>
                <span className={styles.dropZoneTitle}>No files yet</span>
                <span>Upload ERDs, architecture diagrams, designs, specs or anything else this project needs. Drop files here or</span>
                <Button size={28} onClick={() => inputRef.current?.click()}>
                  Choose files
                </Button>
              </div>
            ) : (
              <EmptyState heading="No files yet">
                Nobody has uploaded a file to this project.
              </EmptyState>
            )
          ) : visible.length === 0 ? (
            <EmptyState heading="No files match">Try another category or search.</EmptyState>
          ) : (
            <div className={styles.list} role="table" aria-label={`${project.name} files`}>
              <div className={`${styles.row} ${styles.headRow}`} role="row">
                <span role="columnheader" />
                <span role="columnheader">Name</span>
                <span role="columnheader" className={styles.hideNarrow}>
                  Category
                </span>
                <span role="columnheader">Size</span>
                <span role="columnheader" className={styles.hideNarrow}>
                  Uploaded by
                </span>
                <span role="columnheader" className={styles.hideNarrow}>
                  Date
                </span>
                <span role="columnheader" />
              </div>
              {visible.map((file) => {
                const uploader = store.get("User", file.creatorId);
                const href = filePageHref(workspace, slug, file);
                const items = [
                  { label: "Open", onSelect: () => router.push(href) },
                  { label: "Download", onSelect: () => window.open(fileContentUrl(file, { download: true }), "_self") },
                  ...(canEdit ? [{ label: "Edit details", onSelect: () => editor.open(file) }] : []),
                  ...(canDelete(file) ? [{ type: "separator" as const }, { label: "Delete", onSelect: () => remove(file) }] : []),
                ];
                return (
                  <div key={file.id} className={styles.row} role="row">
                    <span className={styles.thumb} role="cell">
                      {previewKindOf(file) === "image" && file.sizeBytes <= 15 * 1024 * 1024 ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={fileContentUrl(file)} alt="" loading="lazy" />
                      ) : (
                        <FileKindIcon file={file} size={18} />
                      )}
                    </span>
                    <span className={styles.nameCell} role="cell">
                      <Link className={styles.name} href={href} title={file.name}>
                        {file.name}
                      </Link>
                      {file.description !== undefined ? <span className={styles.sub}>{file.description}</span> : null}
                    </span>
                    <span role="cell" className={styles.hideNarrow}>
                      <span className={styles.badge} data-category={file.category}>
                        {CATEGORY_LABEL[file.category] ?? file.category}
                      </span>
                    </span>
                    <span role="cell" className={styles.muted}>
                      {formatBytes(file.sizeBytes)}
                    </span>
                    <span role="cell" className={`${styles.person} ${styles.hideNarrow}`}>
                      <Avatar initials={uploader?.initials ?? "?"} color={uploader?.avatarColor} size={18} />
                      {uploader?.displayName ?? "Former member"}
                    </span>
                    <span role="cell" className={`${styles.muted} ${styles.hideNarrow}`}>
                      {DATE.format(new Date(file.createdAt))}
                    </span>
                    <span role="cell">
                      <Menu
                        trigger={
                          <button type="button" className={styles.iconButton} aria-label={`Actions for ${file.name}`}>
                            <MoreHorizontal size={14} aria-hidden="true" />
                          </button>
                        }
                        items={items}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {files.length > 0 && canUpload ? (
            <p className={styles.notice}>
              <Upload size={12} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Drop files anywhere on this page to upload them.
            </p>
          ) : null}
        </div>
      </div>
      <UploadDialog staged={staged} onChange={setStaged} onCancel={() => setStaged([])} onUpload={startUploads} />
      {editor.dialog}
      {confirmDialog}
    </>
  );
});
