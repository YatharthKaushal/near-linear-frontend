"use client";

/**
 * Shows a project file the way its type is best read (backend Phase 27): images zoomable on a
 * checkerboard, PDFs in the browser's own viewer, video and audio with native controls, CSV as a
 * table, code, SQL, DBML, Mermaid and other text as text, HTML as a static page with no scripts.
 * Anything else (Office files, Figma, archives) offers a download.
 *
 * Everything is read from the backend's content route, which decides the headers that make each of
 * these safe (modules/project-files/routes.ts); nothing here trusts the file.
 */

import { useEffect, useState, type JSX } from "react";
import { Database, File, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Network } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { ProjectFileData } from "@/lib/data/types";
import { TEXT_PREVIEW_MAX_BYTES, fileContentUrl, formatBytes, previewKindOf } from "@/lib/projects/files";
import styles from "./files.module.css";

export function FileKindIcon({ file, size = 16 }: { file: ProjectFileData; size?: number }): JSX.Element {
  const props = { size, "aria-hidden": true } as const;
  if (file.category === "erd") return <Database {...props} />;
  if (file.category === "architecture") return <Network {...props} />;
  switch (previewKindOf(file)) {
    case "image":
      return <FileImage {...props} />;
    case "video":
      return <FileVideo {...props} />;
    case "audio":
      return <FileAudio {...props} />;
    case "csv":
      return <FileSpreadsheet {...props} />;
    case "code":
    case "html":
      return <FileCode {...props} />;
    case "pdf":
    case "markdown":
      return <FileText {...props} />;
    default:
      return ["xls", "xlsx", "ods", "numbers"].includes(file.extension ?? "") ? <FileSpreadsheet {...props} /> : <File {...props} />;
  }
}

/** Minimal CSV/TSV reading: quoted fields, doubled quotes, and newlines inside quotes. */
function parseDelimited(text: string, delimiter: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if ((field !== "" || row.length > 0) && rows.length < maxRows) rows.push([...row, field]);
  return rows;
}

const CSV_MAX_ROWS = 1000;

function TextPreview({ file, kind }: { file: ProjectFileData; kind: "code" | "markdown" | "csv" }): JSX.Element {
  const [state, setState] = useState<{ text?: string; error?: string }>({});
  const tooBig = file.sizeBytes > TEXT_PREVIEW_MAX_BYTES;

  useEffect(() => {
    if (tooBig) return;
    const controller = new AbortController();
    fetch(fileContentUrl(file), { credentials: "include", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.status === 410 ? "This file's contents are no longer on the server." : `Couldn't load the file (HTTP ${res.status}).`);
        setState({ text: await res.text() });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setState({ error: err instanceof Error ? err.message : "Couldn't load the file." });
      });
    return () => controller.abort();
  }, [file, tooBig]);

  if (tooBig) return <NoPreview file={file} reason={`This file is ${formatBytes(file.sizeBytes)}, too large to show here.`} />;
  if (state.error !== undefined) return <NoPreview file={file} reason={state.error} />;
  if (state.text === undefined) return <div className={styles.noPreview}>Loading…</div>;

  if (kind === "csv") {
    const rows = parseDelimited(state.text, file.extension === "tsv" ? "\t" : ",", CSV_MAX_ROWS + 1);
    const [head = [], ...body] = rows;
    return (
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              {head.map((cell, index) => (
                <th key={index}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.slice(0, CSV_MAX_ROWS).map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, index) => (
                  <td key={index}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {body.length > CSV_MAX_ROWS ? <div className={styles.notice}>Showing the first {CSV_MAX_ROWS} rows. Download the file for the rest.</div> : null}
      </div>
    );
  }
  return (
    <pre className={styles.code} data-wrap={kind === "markdown"}>
      {state.text}
    </pre>
  );
}

function NoPreview({ file, reason }: { file: ProjectFileData; reason: string }): JSX.Element {
  return (
    <div className={styles.noPreview}>
      <FileKindIcon file={file} size={32} />
      <span>{reason}</span>
      <Button variant="primary" size={28} onClick={() => window.open(fileContentUrl(file, { download: true }), "_self")}>
        Download {formatBytes(file.sizeBytes)}
      </Button>
    </div>
  );
}

export function FilePreview({ file }: { file: ProjectFileData }): JSX.Element {
  const [zoomed, setZoomed] = useState(false);
  const kind = previewKindOf(file);
  const url = fileContentUrl(file);

  switch (kind) {
    case "image":
      return (
        <div className={`${styles.stage} ${styles.imageStage}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.image}
            data-zoomed={zoomed}
            src={url}
            alt={file.name}
            title={zoomed ? "Fit to screen" : "Actual size"}
            onClick={() => setZoomed((value) => !value)}
          />
        </div>
      );
    case "pdf":
      return (
        <div className={styles.stage}>
          <iframe className={styles.frame} src={url} title={file.name} />
        </div>
      );
    case "html":
      return (
        <div className={styles.stage}>
          {/* An empty sandbox: the page renders, its scripts, forms and links don't run. */}
          <iframe className={styles.frame} src={url} title={file.name} sandbox="" />
        </div>
      );
    case "video":
      return (
        <div className={styles.stage}>
          <video className={styles.media} src={url} controls preload="metadata" />
        </div>
      );
    case "audio":
      return (
        <div className={`${styles.stage} ${styles.audioStage}`}>
          <audio className={styles.audio} src={url} controls preload="metadata" />
        </div>
      );
    case "code":
    case "markdown":
    case "csv":
      return (
        <div className={styles.stage}>
          <TextPreview file={file} kind={kind} />
        </div>
      );
    default:
      return (
        <div className={styles.stage}>
          <NoPreview
            file={file}
            reason={
              file.extension !== undefined
                ? `There's no preview for .${file.extension} files in the browser. Download it to open it in its own app.`
                : "There's no preview for this type of file. Download it to open it."
            }
          />
        </div>
      );
  }
}
