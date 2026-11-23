export type TabHome = "side" | "served";

/** A text file open on the page. `path` is the file's real path. */
export interface TextTab {
  path: string;
  home: TabHome;
  /** The Notebook a Served Directory tab was opened in. Absent for a Side Directory tab. */
  notebook?: string;
}

/** One text tab as the page draws it. `marked` is a red line through the title. */
export interface DrawnTextTab {
  path: string;
  marked: boolean;
  /** What to show instead of the file when it is not on disk. */
  body?: string;
  /** Unsaved text that stays, including after the file is gone. */
  draft?: string;
}

/** The draft Save writes, and only the parent directories of that file. */
export interface TextTabWrite {
  path: string;
  text: string;
  parents: readonly string[];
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

export function fileDeleted(
  open: readonly TextTab[],
  missing: readonly string[],
  path: string,
): { open: readonly TextTab[]; missing: readonly string[] };

export function folderDeleteConfirmation(name: string): string;

export function folderDeleted(
  open: readonly TextTab[],
  missing: readonly string[],
  directory: string,
): readonly string[];

export function sideDirectoriesGone(
  open: readonly TextTab[],
  missing: readonly string[],
  directories: readonly string[],
): readonly string[];

export function drawnTextTabs(
  open: readonly TextTab[],
  notebook: string | undefined,
  missing: readonly string[],
  drafts: ReadonlyMap<string, string>,
): readonly DrawnTextTab[];

export function fileReturned(
  missing: readonly string[],
  path: string,
  drafts?: ReadonlyMap<string, string>,
): readonly string[];

export function saveTextTab(
  open: readonly TextTab[],
  notebook: string | undefined,
  missing: readonly string[],
  drafts: ReadonlyMap<string, string>,
  path: string,
): {
  open: readonly TextTab[];
  missing: readonly string[];
  drafts: ReadonlyMap<string, string>;
  write?: TextTabWrite;
};

export function renameTextTab(
  open: readonly TextTab[],
  from: string,
  to: string,
): readonly TextTab[];
