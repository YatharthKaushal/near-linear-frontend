"use client";

import type { FormEvent, JSX, ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import css from "@/components/projects/dialogs.module.css";

export type FormField =
  | { kind: "text"; key: string; label: string; required?: boolean }
  | { kind: "textarea"; key: string; label: string }
  | { kind: "select"; key: string; label: string; options: { value: string; label: string }[]; required?: boolean };

export type FormValues = Record<string, string | undefined>;

/** A small titled form in a dialog: a few labelled fields, optional extra content, Cancel and a submit button. */
export function FormDialog({
  open,
  onOpenChange,
  width = 460,
  title,
  subtitle,
  fields,
  values,
  onChange,
  onSubmit,
  submitLabel,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  width?: number;
  title: string;
  subtitle?: string;
  fields: FormField[];
  values: FormValues;
  onChange: (key: string, value: string) => void;
  onSubmit: () => void;
  submitLabel: string;
  children?: ReactNode;
}): JSX.Element {
  const missing = fields.some((f) => (f.kind === "text" || f.kind === "select") && f.required === true && (values[f.key] ?? "").trim() === "");
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!missing) onSubmit();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} width={width} label={title}>
      <form className={css.dialog} onSubmit={submit}>
        <div className={css.header}>
          <span className={css.title}>{title}</span>
        </div>
        <div className={css.body}>
          {subtitle !== undefined ? <div className={css.fieldLabel}>{subtitle}</div> : null}
          {fields.map((field) => (
            <label key={field.key} className={css.field}>
              <span className={css.fieldLabel}>{field.label}</span>
              {field.kind === "text" ? (
                <Input inputSize="sm" value={values[field.key] ?? ""} autoComplete="off" onChange={(e) => onChange(field.key, e.target.value)} />
              ) : field.kind === "textarea" ? (
                <textarea
                  className={css.textarea}
                  rows={3}
                  value={values[field.key] ?? ""}
                  onChange={(e) => onChange(field.key, e.target.value)}
                  style={{ width: "100%", resize: "vertical", font: "inherit" }}
                />
              ) : (
                <Select label={field.label} value={values[field.key] ?? ""} options={field.options} onValueChange={(v) => onChange(field.key, v)} />
              )}
            </label>
          ))}
          {children}
        </div>
        <div className={css.footer}>
          <Button variant="ghost" size={28} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size={28} type="submit" disabled={missing}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
