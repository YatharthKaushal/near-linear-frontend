/**
 * Stage helpers. Records store a `stageId`; everything a screen needs to know about where a record
 * is (its name, its colour, whether it is finished) comes from the stage row, so an admin renaming a
 * stage updates every pill at once.
 */

import type { SyncStore as Store } from "@/lib/data/store";
import type { Pipeline, StageCategory, StageData } from "@/lib/data/types";

export const PIPELINE_LABEL: Record<Pipeline, string> = { phase: "Project phases" };

export const CATEGORY_LABEL: Record<StageCategory, string> = {
  unstarted: "Not started",
  started: "In progress",
  completed: "Completed",
  canceled: "Canceled",
};

export const STAGE_CATEGORIES: StageCategory[] = ["unstarted", "started", "completed", "canceled"];

/** A pipeline's stages in board order. */
export function stagesFor(store: Store, pipeline: Pipeline): StageData[] {
  return store
    .all("Stage")
    .filter((stage) => stage.pipeline === pipeline)
    .sort((a, b) => a.position - b.position);
}

/** The stage a new record starts in: the first by position. `undefined` only for a pipeline with no stages. */
export function defaultStageId(store: Store, pipeline: Pipeline): string | undefined {
  return stagesFor(store, pipeline)[0]?.id;
}
