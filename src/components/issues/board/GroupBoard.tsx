"use client";

/**
 * Board for issue sets that can span teams (a project's issues). The team board (Board.tsx) is
 * built from one team's workflow statuses and its manual order; here the columns are whatever
 * groups the page already built for its list (status category, priority, assignee, task type),
 * so switching layout never changes which issues show or how they are grouped.
 *
 * With `onMove`, a card dragged onto another column calls it with that column's key and the page
 * decides what the move means (a status in the issue's own team, a priority, an assignee...).
 * Without it, cards are plain links. A plain click still opens the issue: a drag only starts after
 * 4px of movement, and the click that follows a real drag is swallowed.
 */

import { useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { useStore } from "@/lib/data/DataProvider";
import type { IssueData, UUID } from "@/lib/data/types";
import { MyIssueCard } from "@/components/issues/MyIssuesView";
import styles from "./board.module.css";

export interface BoardGroup {
  key: string;
  label: string;
  icon: ReactNode;
  issues: IssueData[];
}

export const GroupBoard = observer(function GroupBoard({
  groups,
  workspace,
  onMove,
}: {
  groups: BoardGroup[];
  workspace: string;
  onMove?: (issue: IssueData, groupKey: string) => void;
}) {
  const store = useStore();
  const [activeId, setActiveId] = useState<UUID | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const suppressClickRef = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const draggable = onMove !== undefined;

  const groupOf = (issueId: UUID): string | undefined =>
    groups.find((group) => group.issues.some((issue) => issue.id === issueId))?.key;

  const handleDragStart = (event: DragStartEvent): void => {
    suppressClickRef.current = true;
    setActiveId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent): void => {
    setOverKey(event.over !== null ? String(event.over.id) : null);
  };

  const handleDragEnd = (event: DragEndEvent): void => {
    setActiveId(null);
    setOverKey(null);
    const issue = store.get("Issue", String(event.active.id));
    const target = event.over !== null ? String(event.over.id) : null;
    // Dropped outside a column, or back where it started: nothing changes.
    if (issue === undefined || target === null || target === groupOf(issue.id)) return;
    onMove?.(issue, target);
  };

  const handleDragCancel = (): void => {
    setActiveId(null);
    setOverKey(null);
  };

  const activeIssue = activeId !== null ? store.get("Issue", activeId) : undefined;

  return (
    <div
      className={styles.board}
      onClickCapture={(event) => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDownCapture={() => {
        suppressClickRef.current = false;
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {groups.map((group) => (
          <GroupColumn
            key={group.key}
            group={group}
            workspace={workspace}
            draggable={draggable}
            isDropTarget={activeId !== null && overKey === group.key && groupOf(activeId) !== group.key}
          />
        ))}
        <DragOverlay
          className={styles.overlay}
          dropAnimation={{ duration: 180, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)" }}
        >
          {activeIssue !== undefined ? (
            <div className={styles.cardLifted} style={{ borderRadius: "var(--radius-row)" }}>
              <MyIssueCard issue={activeIssue} workspace={workspace} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
});

const GroupColumn = observer(function GroupColumn({
  group,
  workspace,
  draggable,
  isDropTarget,
}: {
  group: BoardGroup;
  workspace: string;
  draggable: boolean;
  isDropTarget: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: group.key, disabled: !draggable });
  return (
    <section className={styles.column} aria-label={group.label}>
      <header className={styles.columnHeader}>
        {group.icon !== null ? <span className={styles.columnIcon}>{group.icon}</span> : null}
        <span className={styles.columnName}>{group.label}</span>
        <span className={styles.columnCount}>{group.issues.length}</span>
      </header>
      <div
        ref={setNodeRef}
        className={styles.columnBody}
        data-drop-target={isDropTarget ? "true" : undefined}
      >
        {group.issues.map((issue) => (
          <DraggableCard key={issue.id} issue={issue} workspace={workspace} draggable={draggable} />
        ))}
      </div>
    </section>
  );
});

function DraggableCard({
  issue,
  workspace,
  draggable,
}: {
  issue: IssueData;
  workspace: string;
  draggable: boolean;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: issue.id, disabled: !draggable });
  return (
    <div ref={setNodeRef} {...listeners} className={isDragging ? styles.cardDragging : undefined}>
      <MyIssueCard issue={issue} workspace={workspace} />
    </div>
  );
}
