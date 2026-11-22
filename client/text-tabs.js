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
