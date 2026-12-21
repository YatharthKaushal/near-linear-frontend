"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import type { Query } from "./GatewayGate";
import s from "./ai.module.css";

/** Renders a loaded query, or a skeleton / error with retry. */
export function Loaded<T>({ q, children }: { q: Query<T>; children: (data: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) {
    return (
      <div role="alert" className={s.panel}>
        <span>{q.error.message}</span>
        <div className={s.buttons}><Button variant="secondary" onClick={() => void q.reload()}>Retry</Button></div>
      </div>
    );
  }
  return <div className={s.skeleton} role="status" aria-label="Loading" />;
}
