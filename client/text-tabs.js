// @ts-check

/**
 * @typedef {"side" | "served"} TabHome
 */

/**
 * A text file open on the page. `path` is the file's real path.
 * A Side Directory tab (`home` `"side"`) stays when the Notebook changes.
 * A Served Directory tab (`home` `"served"`) stays with `notebook`, the
 * Notebook that was open when it was opened.
 * @typedef {{ path: string, home: TabHome, notebook?: string }} TextTab
 */

/**
 * Opens `path` while `notebook` is on show. `home` is where it was opened.
 * A path already on show is the same tab.
 * @param {readonly TextTab[]} open
 * @param {string | undefined} notebook
 * @param {string} path
 * @param {TabHome} home
 * @returns {readonly TextTab[]}
 */
export function openTextTab(open, notebook, path, home) {
  if (textTabsOnShow(open, notebook).includes(path)) return open;
  /** @type {TextTab} */
  const tab =
    home === "served" && notebook !== undefined ? { path, home, notebook } : { path, home };
  return [...open, tab];
}

/**
 * The real paths to draw for the Notebook on show, in the order they were opened.
 * A Side Directory tab stays. A Served Directory tab stays with its Notebook.
 * One real path is drawn once.
 * @param {readonly TextTab[]} open
 * @param {string | undefined} notebook
 * @returns {readonly string[]}
 */
export function textTabsOnShow(open, notebook) {
  /** @type {string[]} */
  const shown = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const tab of open) {
    if (tab.home !== "side" && tab.notebook !== notebook) continue;
    if (seen.has(tab.path)) continue;
    seen.add(tab.path);
    shown.push(tab.path);
  }
  return shown;
}

/**
 * Closes the tab for `path` that is on show. A Side Directory tab is one for
 * the page. A Served Directory tab opened on another Notebook stays there.
 * @param {readonly TextTab[]} open
 * @param {string | undefined} notebook
 * @param {string} path
 * @returns {readonly TextTab[]}
 */
export function closeTextTab(open, notebook, path) {
  if (!textTabsOnShow(open, notebook).includes(path)) return open;
  return open.filter(
    (tab) => tab.path !== path || (tab.home !== "side" && tab.notebook !== notebook),
  );
}

/** The body shown when a file is not on disk. */
const FILE_NOT_THERE = "The file is not there.";

/**
 * One text tab as the page draws it. `marked` is a red line through the title.
 * `body` is what to show instead of the file. `draft` is unsaved text that stays.
 * @typedef {{ path: string, marked: boolean, body?: string, draft?: string }} DrawnTextTab
 */

/**
 * An open text file was deleted. The tab stays open. The path is missing, so
 * its title carries a red line. A path that is not an open text tab is left
 * alone, including the Notebook that is the open session.
 * @param {readonly TextTab[]} open
 * @param {readonly string[]} missing
 * @param {string} path
 * @returns {{ open: readonly TextTab[], missing: readonly string[] }}
 */
export function fileDeleted(open, missing, path) {
  if (!open.some((tab) => tab.path === path)) return { open, missing };
  if (missing.includes(path)) return { open, missing };
  return { open, missing: [...missing, path] };
}

/**
 * Whether `path` is `directory` or a file inside it. A neighbouring directory
 * that only shares a prefix is not inside.
 * @param {string} directory
 * @param {string} path
 * @returns {boolean}
 */
function pathInside(directory, path) {
  const root = directory.endsWith("/") ? directory.slice(0, -1) : directory;
  return path === root || path.startsWith(`${root}/`);
}

/**
 * The question asked before a folder in a Side Directory is deleted.
 * @param {string} name
 * @returns {string}
 */
export function folderDeleteConfirmation(name) {
  return `Delete “${name}”? The folder and everything inside it are removed.`;
}

/**
 * A folder in a Side Directory was deleted. An open file inside it is
 * missing, and draws the same red line as a deleted file. A file outside
 * that folder stays unmarked.
 * @param {readonly TextTab[]} open
 * @param {readonly string[]} missing
 * @param {string} directory
 * @returns {readonly string[]}
 */
export function folderDeleted(open, missing, directory) {
  return sideDirectoriesGone(open, missing, [directory]);
}

/**
 * Side Directory folders that are gone. An open file inside one is missing,
 * and draws the same red line as a file that was deleted. A directory the
 * user removed is not named here, so those tabs stay unmarked.
 * @param {readonly TextTab[]} open
 * @param {readonly string[]} missing
 * @param {readonly string[]} directories
 * @returns {readonly string[]}
 */
export function sideDirectoriesGone(open, missing, directories) {
  /** @type {string[]} */
  const extra = [];
  for (const tab of open) {
    if (missing.includes(tab.path) || extra.includes(tab.path)) continue;
    if (directories.some((directory) => pathInside(directory, tab.path))) extra.push(tab.path);
  }
  return extra.length === 0 ? missing : [...missing, ...extra];
}

/**
 * The text tabs to draw for the Notebook on show. A missing file stays open.
 * Its title is marked. With no draft, its body says the file is not there.
 * @param {readonly TextTab[]} open
 * @param {string | undefined} notebook
 * @param {readonly string[]} missing
 * @param {ReadonlyMap<string, string>} drafts
 * @returns {readonly DrawnTextTab[]}
 */
export function drawnTextTabs(open, notebook, missing, drafts) {
  const gone = new Set(missing);
  return textTabsOnShow(open, notebook).map((path) => {
    const marked = gone.has(path);
    /** @type {DrawnTextTab} */
    const drawn = { path, marked };
    if (!marked) return drawn;
    const draft = drafts.get(path);
    if (draft !== undefined) drawn.draft = draft;
    drawn.body = FILE_NOT_THERE;
    return drawn;
  });
}

/**
 * Directories that contain `file`, outermost first. The file itself is not
 * one of them. A file sitting in the directory root has none.
 * @param {string} file
 * @returns {readonly string[]}
 */
function parentDirectories(file) {
  const parts = file.split("/");
  parts.pop();
  /** @type {string[]} */
  const parents = [];
  const absolute = file.startsWith("/");
  let acc = "";
  for (const part of parts) {
    if (part === "") continue;
    acc = absolute ? `${acc}/${part}` : acc === "" ? part : `${acc}/${part}`;
    parents.push(acc);
  }
  return parents;
}

/**
 * What Save writes for one tab: the draft, and only the parent directories
 * of that file. A Side Directory is not put back into the set.
 * @typedef {{ path: string, text: string, parents: readonly string[] }} TextTabWrite
 */

/**
 * The file at `path` is on disk again. With no draft, its line clears.
 * A draft keeps the line until Save. Another missing file stays marked.
 * The draft itself is left alone.
 * @param {readonly string[]} missing
 * @param {string} path
 * @param {ReadonlyMap<string, string>} [drafts]
 * @returns {readonly string[]}
 */
export function fileReturned(missing, path, drafts) {
  if (drafts !== undefined && drafts.has(path)) return missing;
  if (!missing.includes(path)) return missing;
  return missing.filter((item) => item !== path);
}

/**
 * Save of the tab `path`. A draft already held is written back to that path.
 * The draft is no longer held, and the file is no longer missing. With no
 * draft, nothing is written and the line stays until the file is on disk.
 * @param {readonly TextTab[]} open
 * @param {string | undefined} notebook
 * @param {readonly string[]} missing
 * @param {ReadonlyMap<string, string>} drafts
 * @param {string} path
 * @returns {{
 *   open: readonly TextTab[],
 *   missing: readonly string[],
 *   drafts: ReadonlyMap<string, string>,
 *   write?: TextTabWrite,
 * }}
 */
export function saveTextTab(open, notebook, missing, drafts, path) {
  const draft = drafts.get(path);
  if (draft === undefined || !textTabsOnShow(open, notebook).includes(path)) {
    return { open, missing, drafts };
  }
  const nextDrafts = new Map(drafts);
  nextDrafts.delete(path);
  return {
    open,
    missing: missing.filter((item) => item !== path),
    drafts: nextDrafts,
    write: { path, text: draft, parents: parentDirectories(path) },
  };
}

/**
 * The open tabs after the file at `from` is renamed to `to`. One real path
 * stays one tab.
 * @param {readonly TextTab[]} open
 * @param {string} from
 * @param {string} to
 * @returns {readonly TextTab[]}
 */
export function renameTextTab(open, from, to) {
  if (from === to || !open.some((tab) => tab.path === from)) return open;
  /** @type {TextTab[]} */
  const renamed = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const tab of open) {
    const next = tab.path === from ? { ...tab, path: to } : tab;
    const key = `${next.home}\0${next.notebook ?? ""}\0${next.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    renamed.push(next);
  }
  return renamed;
}
