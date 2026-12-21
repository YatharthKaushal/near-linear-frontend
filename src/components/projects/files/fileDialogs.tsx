"use client";

/**
 * The two forms around project files (backend Phase 27): choosing categories for files about to be
 * uploaded, and editing a file's name, category and description afterwards.
 */

import { useState, type JSX } from "react";
import { FileText, X } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { FormDialog, type FormField, type FormValues } from "./FormDialog";
import { useSyncClient } from "@/lib/data/DataProvider";
import type { ProjectFileCategory, ProjectFileData } from "@/lib/data/types";
import { PROJECT_FILE_CATEGORIES, formatBytes, guessCategory } from "@/lib/projects/files";
import { showToast } from "@/lib/toast";
import styles from "./files.module.css";

const CATEGORY_OPTIONS = PROJECT_FILE_CATEGORIES.map((category) => ({ value: category.value, label: category.label }));

export interface StagedFile {
  key: string;
  file: File;
  category: ProjectFileCategory;
}

export function stageFiles(files: Iterable<File>): StagedFile[] {
  return [...files].map((file, index) => ({
    key: `${Date.now()}-${index}-${file.name}`,
    file,
    category: guessCategory(file.name, file.type),
  }));
}

/** Files picked or dropped, each with a category, before anything is sent. */
export function UploadDialog({
  staged,
  onChange,
  onCancel,
  onUpload,
  maxLabel,
}: {
  staged: StagedFile[];
  onChange: (next: StagedFile[]) => void;
  onCancel: () => void;
  onUpload: (files: StagedFile[], description: string) => void;
  maxLabel?: string;
}): JSX.Element {
  const [values, setValues] = useState<FormValues>({ description: "" });
  const fields: FormField[] = [{ kind: "textarea", key: "description", label: "Description (optional, for every file)" }];
  const total = staged.reduce((sum, item) => sum + item.file.size, 0);

  return (
    <FormDialog
      open={staged.length > 0}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      width={620}
      title={staged.length === 1 ? "Upload 1 file" : `Upload ${staged.length} files`}
      subtitle={`Any type of file. ${formatBytes(total)} in total${maxLabel ? `, up to ${maxLabel} each` : ""}. Pick what each one is so the project's files stay easy to filter.`}
      fields={fields}
      values={values}
      onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
      onSubmit={() => onUpload(staged, values.description ?? "")}
      submitLabel="Upload"
    >
      <div className={styles.stagingList}>
        {staged.map((item) => (
          <div key={item.key} className={styles.stagingRow}>
            <span className={styles.person} title={item.file.name}>
              <FileText size={14} aria-hidden="true" />
              {item.file.name}
            </span>
            <span className={styles.muted}>{formatBytes(item.file.size)}</span>
            <Select
              label={`Category for ${item.file.name}`}
              value={item.category}
              options={CATEGORY_OPTIONS}
              onValueChange={(value) =>
                onChange(staged.map((other) => (other.key === item.key ? { ...other, category: value as ProjectFileCategory } : other)))
              }
            />
            <button
              type="button"
              className={styles.iconButton}
              aria-label={`Remove ${item.file.name}`}
              onClick={() => onChange(staged.filter((other) => other.key !== item.key))}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </FormDialog>
  );
}

/** Rename, recategorise or describe a file. The bytes never change: upload a new file for a new version. */
export function useEditFileDialog() {
  const client = useSyncClient();
  const [file, setFile] = useState<ProjectFileData | null>(null);
  const [values, setValues] = useState<FormValues>({});

  const fields: FormField[] = [
    { kind: "text", key: "name", label: "Name", required: true },
    { kind: "select", key: "category", label: "Category", options: CATEGORY_OPTIONS, required: true },
    { kind: "textarea", key: "description", label: "Description" },
  ];

  const open = (target: ProjectFileData): void => {
    setFile(target);
    setValues({ name: target.name, category: target.category, description: target.description ?? "" });
  };

  const dialog = (
    <FormDialog
      open={file !== null}
      onOpenChange={(next) => {
        if (!next) setFile(null);
      }}
      title="Edit file details"
      subtitle="The file itself stays as uploaded. To replace it, upload the new version."
      fields={fields}
      values={values}
      onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
      onSubmit={() => {
        if (file === null) return;
        const description = (values.description ?? "").trim();
        client.queue.enqueue("update", "ProjectFile", file.id, {
          name: (values.name ?? "").trim() || file.name,
          category: values.category ?? file.category,
          description: description === "" ? null : description,
          updatedAt: new Date().toISOString(),
        });
        showToast("Saved file details");
        setFile(null);
      }}
      submitLabel="Save"
    />
  );

  return { open, dialog };
}
