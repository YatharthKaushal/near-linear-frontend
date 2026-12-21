"use client";

/**
 * Header for a project's Files tab and file viewer: the "Projects › {project} › Files" breadcrumb
 * and the project's tab strip, matching the Overview, Activity and Issues pages.
 */

import type { JSX, ReactNode } from "react";
import Link from "next/link";
import { Header } from "@/components/shell/Header";
import { projectIconFor } from "@/components/projects/glyphs";
import type { ProjectData } from "@/lib/data/types";
import shellStyles from "@/components/shell/shell.module.css";
import overviewStyles from "@/components/projects/overview.module.css";

export function ProjectFilesHeader({
  workspace,
  slug,
  project,
  current,
  right,
}: {
  workspace: string;
  slug: string;
  project: ProjectData | undefined;
  /** The file being viewed; absent on the Files list itself. */
  current?: string;
  right?: ReactNode;
}): JSX.Element {
  const base = `/${workspace}/project/${slug}`;
  const sep = (
    <span className={overviewStyles.crumbSep} aria-hidden="true">
      ›
    </span>
  );

  const breadcrumb = (
    <nav className={overviewStyles.crumbs} aria-label="Breadcrumb">
      <Link className={overviewStyles.crumb} href={`/${workspace}/projects/all`}>
        Projects
      </Link>
      {sep}
      {project !== undefined ? (
        <Link className={overviewStyles.crumb} href={`${base}/overview`} title={project.name}>
          <span className={overviewStyles.crumbProjectIcon} data-type="emoji" aria-hidden="true">
            {projectIconFor(project)}
          </span>
          {project.name}
        </Link>
      ) : (
        <span className={`${overviewStyles.skeleton} ${overviewStyles.crumbSkeleton}`} aria-hidden="true" />
      )}
      {sep}
      {current === undefined ? (
        <span className={overviewStyles.crumbCurrent}>Files</span>
      ) : (
        <>
          <Link className={overviewStyles.crumb} href={`${base}/files`}>
            Files
          </Link>
          {sep}
          <span className={overviewStyles.crumbCurrent} title={current}>
            {current}
          </span>
        </>
      )}
    </nav>
  );

  const tabs =
    project !== undefined ? (
      <>
        <div className={shellStyles.tabStrip}>
          <Link className={shellStyles.tab} href={`${base}/overview`}>
            Overview
          </Link>
          <Link className={shellStyles.tab} href={`${base}/activity`}>
            Activity
          </Link>
          <Link className={shellStyles.tab} href={`${base}/issues`}>
            Issues
          </Link>
          <Link className={shellStyles.tab} href={`${base}/files`} data-active="true">
            Files
          </Link>
        </div>
        <span className={shellStyles.headerSpacer} />
        {right}
      </>
    ) : undefined;

  return <Header left={breadcrumb} tabs={tabs} />;
}

export function ProjectNotFound({ booting }: { booting: boolean }): JSX.Element | null {
  if (booting) return null;
  return (
    <div className={overviewStyles.notFound}>
      <div className={overviewStyles.notFoundTitle}>Project not found</div>
      <div className={overviewStyles.notFoundBody}>This project doesn&rsquo;t exist or was deleted.</div>
    </div>
  );
}
