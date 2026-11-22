export type TabHome = "side" | "served";

/** A text file open on the page. `path` is the file's real path. */
export interface TextTab {
  path: string;
  home: TabHome;
  /** The Notebook a Served Directory tab was opened in. Absent for a Side Directory tab. */
  notebook?: string;
}

export function openTextTab(
  open: readonly TextTab[],
  notebook: string | undefined,
  path: string,
  home: TabHome,
): readonly TextTab[];

export function textTabsOnShow(
  open: readonly TextTab[],
  notebook: string | undefined,
): readonly string[];

export function closeTextTab(
  open: readonly TextTab[],
  notebook: string | undefined,
  path: string,
): readonly TextTab[];

export function renameTextTab(
  open: readonly TextTab[],
  from: string,
  to: string,
): readonly TextTab[];
