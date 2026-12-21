"use client";

/**
 * One project file (`/project/:slug/files/:fileSlug`, backend Phase 27): its details and a preview
 * that suits its type (FilePreview), with download, open-in-new-tab, edit and delete.
 */

import type { JSX } from "react";
import { useRouter } from "next/navigation";
import { observer } from "mobx-react-lite";
import { Download, ExternalLink } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useStore, useSyncClient } from "@/lib/data/DataProvider";
import { CATEGORY_LABEL, fileContentUrl, filePageHref, formatBytes } from "@/lib/projects/files";
import { useConfirm, useProjectCan } from "./helpers";
import { showToast } from "@/lib/toast";
import { FilePreview } from "./FilePreview";
import { ProjectFilesHeader, ProjectNotFound } from "./ProjectFilesShell";
import { useCanDeleteFile } from "./ProjectFilesView";
import { useEditFileDialog } from "./fileDialogs";
import overviewStyles from "@/components/projects/overview.module.css";
import styles from "./files.module.css";

const WHEN = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export const ProjectFileView = observer(function ProjectFileView({
  workspace,
  slug,
  fileSlug,
}: {
  workspace: string;
  slug: string;
  fileSlug: string;
}): JSX.Element {
  const client = useSyncClient();
  const store = useStore();
  const router = useRouter();
  const projectCan = useProjectCan();
  const canDelete = useCanDeleteFile();
  const editor = useEditFileDialog();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const project = store.projectBySlug(slug);
  const booting = client.status === "booting";
  const file = project === undefined ? undefined : store.all("ProjectFile").find((row) => row.projectId === project.id && row.slug === fileSlug);

  if (project === undefined) {
    return (
      <>
        <ProjectFilesHeader workspace={workspace} slug={slug} project={undefined} />
        <ProjectNotFound booting={booting} />
      </>
    );
  }

  if (file === undefined) {
    return (
      <>
        <ProjectFilesHeader workspace={workspace} slug={slug} project={project} current="File" />
        {booting ? null : (
          <div className={overviewStyles.notFound}>
            <div className={overviewStyles.notFoundTitle}>File not found</div>
            <div className={overviewStyles.notFoundBody}>It was deleted, or it belongs to another project.</div>
          </div>
        )}
      </>
    );
  }

  const uploader = store.get("User", file.creatorId);

  return (
    <>
      <ProjectFilesHeader workspace={workspace} slug={slug} project={project} current={file.name} />
      <div className={overviewStyles.scroller} tabIndex={0} data-scroll-container="true">
        <div className={styles.viewer}>
          <div className={styles.viewerHead}>
            <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <h1 className={styles.viewerTitle}>{file.name}</h1>
              <div className={styles.meta}>
                <span className={styles.badge} data-category={file.category}>
                  {CATEGORY_LABEL[file.category] ?? file.category}
                </span>
                <span>{formatBytes(file.sizeBytes)}</span>
                {file.extension !== undefined ? <span>.{file.extension}</span> : null}
                <span className={styles.person}>
                  <Avatar initials={uploader?.initials ?? "?"} color={uploader?.avatarColor} size={18} />
                  {uploader?.displayName ?? "Former member"} · {WHEN.format(new Date(file.createdAt))}
                </span>
              </div>
            </div>
            <div className={styles.toolbar}>
              <Button size={28} onClick={() => window.open(fileContentUrl(file), "_blank", "noopener")}>
                <ExternalLink size={14} aria-hidden="true" /> Open in new tab
              </Button>
              <Button variant="primary" size={28} onClick={() => window.open(fileContentUrl(file, { download: true }), "_self")}>
                <Download size={14} aria-hidden="true" /> Download
              </Button>
              {projectCan("issue:update", project.id) ? (
                <Button size={28} onClick={() => editor.open(file)}>
                  Edit details
                </Button>
              ) : null}
              {canDelete(file) ? (
                <Button
                  size={28}
                  onClick={() =>
                    confirm({
                      title: `Delete ${file.name}?`,
                      body: "The file is removed from the project and from the server. This can't be undone.",
                      action: "Delete file",
                      onConfirm: () => {
                        client.queue.enqueue("delete", "ProjectFile", file.id);
                        showToast(`Deleted ${file.name}`);
                        router.push(filePageHref(workspace, slug));
                      },
                    })
                  }
                >
                  Delete
                </Button>
              ) : null}
            </div>
          </div>
          {file.description !== undefined ? <p className={styles.description}>{file.description}</p> : null}
          <FilePreview key={file.id} file={file} />
        </div>
      </div>
      {editor.dialog}
      {confirmDialog}
    </>
  );
});
