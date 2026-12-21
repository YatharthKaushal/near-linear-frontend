"use client";

import { useState, type JSX } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useAuth } from "@/lib/auth/AuthContext";
import css from "@/components/projects/dialogs.module.css";

/** `projectCan("issue:create", projectId)`: holds the attribute workspace-wide or on that project. */
export function useProjectCan(): (attribute: string, projectId: string) => boolean {
  const { can, canInProject } = useAuth();
  return (attribute, projectId) => can(attribute) || canInProject(attribute, projectId);
}

export function useCurrentUserId(): string | undefined {
  return useAuth().user?.id;
}

interface ConfirmRequest {
  title: string;
  body: string;
  action: string;
  onConfirm: () => void;
}

/** A confirmation dialog for destructive actions: `confirm({...})` opens it, render `dialog` once. */
export function useConfirm(): { confirm: (request: ConfirmRequest) => void; dialog: JSX.Element } {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const dialog = (
    <Dialog open={request !== null} onOpenChange={(open) => !open && setRequest(null)} width={420} label={request?.title ?? "Confirm"}>
      <div className={css.dialog}>
        <div className={css.header}>
          <span className={css.title}>{request?.title}</span>
        </div>
        <div className={css.body}>{request?.body}</div>
        <div className={css.footer}>
          <Button variant="ghost" size={28} onClick={() => setRequest(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size={28}
            onClick={() => {
              request?.onConfirm();
              setRequest(null);
            }}
          >
            {request?.action}
          </Button>
        </div>
      </div>
    </Dialog>
  );
  return { confirm: setRequest, dialog };
}
