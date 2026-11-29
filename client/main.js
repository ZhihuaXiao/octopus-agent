// @ts-check
import { diffHunks, diffLines } from "./diff.js";
import { adoptSnapshot, applyToolCall } from "./session-view.js";
import {
  closeTextTab,
  drawnTextTabs,
  fileDeleted,
  fileReturned,
  folderDeleteConfirmation,
  folderDeleted,
  openTextTab,
  renameTextTab,
  saveTextTab,
  sideDirectoriesGone,
  textTabsOnShow,
} from "./text-tabs.js";
import {
  closeProbePopup,
  noteProbePopupClosed,
  openProbePopup,
  probeReport,
  showProbePending,
  showProbeReport,
} from "./model-probe.js";
import { initTooltips, updateTooltip } from "./tooltip.js";
import {
  configuredChoice,
  contextTokens,
  localEndpoint,
  modelEnabled,
  modelsForProvider,
  providerEdits,
  providerIds,
  providerKeyed,
  validateProvider,
} from "./model-settings.js";

initTooltips();

/**
 * The client: lists the Notebooks the server can see, opens one into its
 * Notebook Session, and shows the Session as the Author View — the Notebook as
 * written, each Cell as the Notebook declares it, with what running it has
 * produced: its text as it is spoken, shown as plain text or as Markdown,
 * what it thought, each tool the agent invokes as it
 * invokes it, and the files it left — and a way to run one Cell or all of
 * them, or to stop. A Bash Cell that is still running, or that left a service
 * running, has Stop on it, which ends that service. A prompt cell, a bash
 * cell, or a block of prose starts collapsed, and can be expanded on its own
 * or all at once; the choice stays
 * while this notebook is open, and a saved edit keeps it. While editing, the
 * whole Notebook is a form —
 * frontmatter, Prose and Cells, to be changed, added, removed and reordered —
 * saved whole, based on the revision it was drawn from. Edit on a cell opens
 * that form with the cursor in the cell. Typing / in a Prompt
 * Cell lists the Skills installed for the user and for that Notebook's
 * Workspace; choosing one writes `/skill:name` and runs the Cell.
 *
 * Beside whichever is shown, the served directory is drawn as a tree of its
 * folders and the Notebooks in them, the one open marked, with a way to make
 * a new Notebook. A small menu on the directory, on a folder, or on a file
 * uploads into that folder, or edits, renames, downloads, or deletes a file.
 * Upload never writes over a file already there. A small arrow between the columns folds that column away
 * and brings it back; the choice stays in this browser. A text or source file in that
 * tree — plain text, Markdown
 * that is not a Notebook, data such as CSV or JSON, or code such as Python,
 * JavaScript, TypeScript, or Java — opens in a subtab of
 * the Notebook. A Run that creates or changes one of those files leaves it
 * under review: Accept keeps the new text, and Reject puts back what was
 * there, or removes a file that was new. A text file that is not a Notebook
 * is renamed from its own page, in the folder it is already in. An open
 * Notebook is renamed by double-clicking the filename at the top of the page. The list of Notebooks, and an open one, choose the mode it
 * runs in and the model it runs on; and under an open Notebook are the ways to add a Prompt
 * Cell or a Bash Cell to it, which begin the editing when it has not begun.
 *
 * The same Session is shown a second way, as the Run View: the Cells hidden,
 * the Notebook's declared Inputs as a form, one button, and, as it runs, how
 * far it has got and what each Cell thought, says, and leaves; a Run that could not
 * start or did not finish is explained in words that say whether running it
 * again will help or somebody has to be asked. For whoever is handed a
 * Notebook and not its prompts.
 *
 * The Session is the server's. This page asks it to run, to stop, to save, or
 * for an Export of a finished Run, over HTTP, and hears what happens over a
 * WebSocket; closing the page changes nothing about the work. The Notebook opened is kept in the URL's fragment —
 * `#run/` before it for the Run View — so a reload opens the same one again
 * and a link opens it the same way for whoever it is sent to. Every event is
 * numbered, and the page keeps the number of the last it heard: when the
 * socket drops — the network went, or the server was restarted — the page
 * reconnects and asks for everything since, so what happened while it was
 * away arrives as it would have, and nothing is drawn twice.
 *
 * Every request goes through `request`, which handles the one answer that is
 * about the page rather than what it asked: a `401`, meaning the browser has
 * no Connection — none yet, or one the server no longer knows, as after a
 * restart. The connect panel is shown and the request waits; the password, or
 * the token pasted from the URL the server printed, is presented to
 * `/api/connect`, which answers with the cookie every request from then on
 * carries, and the request is made again. The socket needs nothing of its own:
 * the browser sends the cookie with the upgrade, and a socket refused for want
 * of one closes and is reconnected through the same path.
 */

/**
 * @typedef {{ path: string, title: string, model?: string, mode?: string }} NotebookEntry
 * @typedef {{
 *   name: string,
 *   bare?: boolean,
 *   prompt?: string,
 *   model?: string,
 *   tools?: string[],
 *   skills?: string[],
 *   problems?: string[],
 * }} EditableMode
 * @typedef {{ modes: string[], own?: EditableMode[] }} ModeList
 * @typedef {{ directory: string, notebooks: NotebookEntry[] }} NotebookList
 * @typedef {{
 *   id: string,
 *   name?: string,
 *   firstMessage: string,
 *   messages: number,
 *   created: string,
 *   modified: string,
 * }} ChatEntry
 * @typedef {{
 *   type: "bash",
 *   command: string,
 *   output: string,
 *   exitCode: number | null,
 *   cancelled: boolean,
 * } | {
 *   type: "prompt",
 *   prompt: string,
 *   text: string,
 *   thinking?: string,
 *   toolCalls: ToolCall[],
 * }} ChatEntryDetail
 * @typedef {{
 *   id: string,
 *   name?: string,
 *   firstMessage: string,
 *   messages: number,
 *   created: string,
 *   modified: string,
 *   details: ChatEntryDetail[],
 * }} ChatDetails
 * @typedef {{ chats: ChatEntry[] }} ChatList
 * @typedef {{ name: string, input: unknown, id?: string, result?: string, isError?: boolean }} ToolCall
 * @typedef {"system" | "tools" | "rules" | "skills" | "conversation"} ContextPartName
 * @typedef {{ name: ContextPartName, tokens: number }} ContextPart
 * @typedef {{ tokens: number, window?: number, estimated: boolean, parts: ContextPart[] }} ContextUsage
 * @typedef {"idle" | "running" | "ok" | "error" | "timeout" | "interrupted" | "stale"} CellState
 * @typedef {(
 *   | { kind: "thinking", text: string }
 *   | { kind: "tool", id?: string, name: string, input: unknown, result?: string, isError?: boolean }
 *   | { kind: "text", text: string }
 * )} CellPart
 * @typedef {{
 *   id: string,
 *   type: "prompt" | "bash",
 *   body: string,
 *   uses: string[],
 *   isolated: boolean,
 *   approach?: "plan" | "ask",
 *   model?: string,
 *   thinkingLevel?: string,
 *   timeout?: number,
 *   status: CellState,
 *   text: string,
 *   thinking?: string,
 *   toolCalls: ToolCall[],
 *   parts?: CellPart[],
 *   artifacts: string[],
 *   run?: string,
 *   error?: string,
 *   context?: ContextUsage,
 *   service?: boolean,
 *   startedAt?: string,
 *   endedAt?: string,
 *   duration?: number,
 * }} CellView
 * @typedef {{ kind: "prose", text: string } | { kind: "cell", id: string }} SegmentView
 * @typedef {"string" | "number" | "boolean"} InputType
 * @typedef {{
 *   name: string,
 *   type: InputType,
 *   description?: string,
 *   default?: string | number | boolean,
 * }} InputView
 * @typedef {{
 *   id: string,
 *   notebook: string,
 *   title: string,
 *   model?: string,
 *   mode?: string,
 *   revision: string,
 *   frontmatter?: string,
 *   inputs: InputView[],
 *   segments: SegmentView[],
 *   running: boolean,
 *   run?: string,
 *   sequence: number,
 *   cells: CellView[],
 *   reviews?: TextReview[],
 * }} NotebookSessionState
 * @typedef {{ path: string, kind: "created" | "modified", before?: string }} TextReview
 * @typedef {"notebook" | "inputs" | "cells" | "workspace" | "agent" | "environment"} RefusalKind
 * @typedef {{ kind: RefusalKind, problems: string[] }} Refusal
 * @typedef {{
 *   id: string,
 *   type: "prompt" | "bash",
 *   status: "ok" | "error" | "timeout" | "interrupted",
 *   text?: string,
 *   thinking?: string,
 *   stdout?: string,
 *   toolCalls?: ToolCall[],
 *   artifacts: string[],
 *   error?: string,
 *   context?: ContextUsage,
 *   servicePids?: number[],
 *   startedAt?: string,
 *   endedAt?: string,
 * }} CellRecord
 * @typedef {{ sequence: number } & (
 *   | { type: "run-started", run: string, cells: string[] }
 *   | { type: "cell-started", cell: string }
 *   | { type: "cell-text", cell: string, text: string }
 *   | { type: "cell-thinking", cell: string, thinking: string }
 *   | { type: "cell-tool-call", cell: string, call: ToolCall }
 *   | { type: "cell-ended", record: CellRecord }
 *   | { type: "run-ended", record: { id: string, stale: string[] } }
 *   | { type: "run-refused", error: string, refusal?: Refusal }
 *   | { type: "notebook-changed", session: NotebookSessionState }
 *   | { type: "text-changed", reviews: TextReview[] }
 * )} NumberedEvent
 * @typedef {(
 *   | { type: "notebook-session", session: NotebookSessionState }
 *   | NumberedEvent
 * )} NotebookSessionEvent
 */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function element(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`The shell has no element with id "${id}"`);
  return found;
}

/**
 * @template {keyof HTMLElementTagNameMap} Tag
 * @param {Tag} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[Tag]}
 */
function make(tag, className, text) {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

/** @param {unknown} cause */
const describe = (cause) => (cause instanceof Error ? cause.message : String(cause));

/** @typedef {"token" | "password"} Method */

/** What the panel says for each way of authenticating: what to present, and where it comes from. */
const CONNECT_MESSAGES = {
  token:
    "This server takes the token it printed when it started. Open the URL it printed, or paste the token from that URL here.",
  password: "This server takes the password set with `octo password`.",
};

/**
 * The connect under way, when the panel is shown, so that every request refused
 * meanwhile waits on the one panel rather than each showing a panel of its own.
 * @type {Promise<void> | undefined}
 */
let asking;

/**
 * Shows the connect panel and resolves once a Connection has been opened.
 * @param {Method} method
 * @returns {Promise<void>}
 */
function askToConnect(method) {
  if (asking !== undefined) return asking;
  const panel = element("connect");
  const form = /** @type {HTMLFormElement} */ (element("connect-form"));
  const secret = /** @type {HTMLInputElement} */ (element("secret"));
  const status = element("connect-status");

  element("workspace").hidden = true;
  element("modes").hidden = true;
  element("models").hidden = true;
  closeProviderDrawer();
  closeAddProviderDialog();
  element("header-actions").hidden = true;
  if (watching !== undefined) {
    const toClose = watching.socket;
    watching = undefined;
    toClose.close();
  }
  draft = undefined;
  pendingNewCell = undefined;
  editingDraftCell = undefined;
  editingCellId = undefined;
  cellDrafts.clear();
  element("session-status").textContent = "";
  element("status").textContent = "";

  element("connect-message").textContent = CONNECT_MESSAGES[method];
  element("connect-label").textContent = method === "token" ? "Token" : "Password";
  secret.value = "";
  status.textContent = "";
  panel.hidden = false;
  secret.focus();

  asking = new Promise((connected) => {
    /** @param {SubmitEvent} event */
    const submit = async (event) => {
      event.preventDefault();
      status.textContent = "";
      /** @type {Response} */
      let response;
      try {
        response = await fetch("/api/connect", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ [method]: secret.value }),
        });
      } catch (cause) {
        status.textContent = `Could not reach the server: ${describe(cause)}`;
        return;
      }
      if (response.ok) {
        form.removeEventListener("submit", submit);
        panel.hidden = true;
        element("header-actions").hidden = false;
        element("workspace").hidden = false;
        asking = undefined;
        connected();
        const activeTab = sessionStorage.getItem("activeTab");
        if (activeTab === "modes") {
          void openModes();
        } else if (activeTab === "models") {
          void openModels();
        } else {
          route();
        }
        return;
      }
      status.textContent =
        response.status === 401
          ? `That is not the ${method}.`
          : (await response.text()).trim() || `The server answered ${response.status}`;
      secret.select();
    };
    form.addEventListener("submit", submit);
  });
  return asking;
}

/**
 * A request to the server, made again once a Connection has been opened
 * when the answer was that it must.
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
async function request(path, init) {
  for (;;) {
    const response = await fetch(path, init);
    if (response.status !== 401) return response;
    /** @type {{ authenticate?: Method }} */
    const told = await response.json().catch(() => ({}));
    await askToConnect(told.authenticate ?? "password");
  }
}

/**
 * @param {string} path
 * @param {unknown} [body]
 * @returns {Promise<Response>}
 */
async function post(path, body) {
  const response = await request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok)
    throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
  return response;
}

/** @returns {Promise<NotebookList>} */
async function fetchNotebooks() {
  const response = await request("/api/notebooks");
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

/**
 * @param {NotebookEntry} entry
 * @returns {HTMLLIElement}
 */
function renderEntry(entry) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = hashFor(entry.path, "author");
  const path = make("span", "path");
  path.append(entry.path, octoMark());
  link.append(make("span", "title", entry.title), path);
  // The other ways in, for whoever is here to run it or read it.
  const run = make("a", "run-link", "Run view");
  run.href = hashFor(entry.path, "run");
  const preview = make("a", "run-link", "Preview");
  preview.href = hashFor(entry.path, "preview");
  item.append(
    link,
    modeControl(entry.path, entry.mode),
    modelButton(entry.path, entry.model),
    run,
    preview,
  );
  return item;
}

/** The modes a notebook can be set to, once they have been loaded. */
/** @type {string[]} */
let knownModes = [];

/** The user's own modes, once they have been loaded for the Modes page. */
/** @type {EditableMode[]} */
let ownModes = [];

/**
 * @returns {Promise<ModeList>}
 */
async function fetchModes() {
  const response = await request("/api/modes");
  if (!response.ok) {
    throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
  }
  const page = /** @type {ModeList} */ (await response.json());
  knownModes = page.modes;
  ownModes = page.own ?? [];
  return page;
}

/**
 * The menu of modes for one notebook. An empty choice clears the mode, so the
 * notebook runs on pi's defaults.
 * @param {string} notebook
 * @param {string} [mode]
 * @returns {HTMLElement}
 */
function modeControl(notebook, mode) {
  const select = document.createElement("select");
  select.className = "notebook-mode";
  select.setAttribute("aria-label", "Mode");
  fillModeSelect(select, mode);
  select.disabled = draft !== undefined && watching?.state.notebook === notebook;
  select.title = select.disabled
    ? "Save or cancel the draft before choosing a mode."
    : "The mode this notebook runs in. Default uses pi's own settings.";
  select.addEventListener("click", (event) => event.stopPropagation());
  select.addEventListener("change", () => void chooseNotebookMode(notebook, select));
  const label = document.createElement("label");
  label.className = "mode-choice";
  label.append(select);
  return label;
}

/**
 * @param {HTMLSelectElement} select
 * @param {string} [mode]
 */
function fillModeSelect(select, mode) {
  const names = [...knownModes];
  if (mode !== undefined && mode !== "" && !names.includes(mode)) names.push(mode);
  const wanted = ["", ...names];
  const have = [...select.options].map((option) => option.value);
  const same =
    have.length === wanted.length && have.every((value, index) => value === wanted[index]);
  if (!same) {
    select.replaceChildren(
      ...wanted.map((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value === "" ? "Default" : value;
        return option;
      }),
    );
  }
  const chosen = mode ?? "";
  if (select.value !== chosen && document.activeElement !== select) select.value = chosen;
  select.dataset.mode = chosen;
}

/**
 * @param {string} notebook
 * @param {HTMLSelectElement} select
 */
async function chooseNotebookMode(notebook, select) {
  const mode = select.value;
  const previous = select.dataset.mode ?? "";
  if (mode === previous) return;
  const status = notebookStatus(notebook);
  if (draft !== undefined && watching?.state.notebook === notebook) {
    select.value = previous;
    status.textContent = "Save or cancel the draft before choosing a mode.";
    return;
  }
  status.textContent = "";
  try {
    const entry = /** @type {NotebookEntry} */ (
      await (await post("/api/notebooks/mode", { notebook, mode })).json()
    );
    if (watching?.state.notebook === entry.path) {
      if (entry.mode !== undefined) watching.state.mode = entry.mode;
      else delete watching.state.mode;
      renderSession();
    }
    if (!element("list").hidden) await showList();
    else await refreshTree();
  } catch (cause) {
    select.value = previous;
    status.textContent = `Could not set the mode: ${describe(cause)}`;
  }
}

/**
 * Where a problem choosing a mode is said, for the notebook it was chosen on.
 * @param {string} notebook
 */
function notebookStatus(notebook) {
  if (watching?.state.notebook === notebook && !element("session").hidden) {
    return element("session-status");
  }
  if (!element("list").hidden) return element("status");
  return element("tree-status");
}

/**
 * The button that chooses the model this Notebook runs on, from the models
 * the user can already call.
 * @param {string} notebook
 * @param {string} [model]
 */
function modelButton(notebook, model) {
  const button = make("button", "notebook-model", "Model");
  button.type = "button";
  button.title = model ?? "Choose a configured model for this notebook";
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (draft !== undefined && watching?.state.notebook === notebook) {
      element("session-status").textContent = "Save or cancel the draft before choosing a model.";
      return;
    }
    void openNotebookModel(notebook, model);
  });
  return button;
}

async function showList() {
  closeViewMenu();
  element("session").hidden = true;
  const list = element("list");
  list.hidden = false;
  const status = element("status");

  try {
    let modeProblem = "";
    const [found] = await Promise.all([
      fetchNotebooks(),
      fetchModes().catch((cause) => {
        modeProblem = `Could not list the modes: ${describe(cause)}`;
      }),
    ]);
    element("directory").textContent = found.directory;
    element("notebooks").replaceChildren(...found.notebooks.map(renderEntry));
    status.textContent =
      modeProblem !== ""
        ? modeProblem
        : found.notebooks.length === 0
          ? "No notebooks found in this directory. Press New notebook to begin one."
          : "";
  } catch (cause) {
    status.textContent = `Could not list the notebooks: ${describe(cause)}`;
    element("tree-status").textContent = status.textContent;
  }
  await refreshTree();
  await showChats();
}

/**
 * One entry of the served directory, as the sidebar lists it.
 * @typedef {{ name: string, path: string, kind: "directory", children: TreeNode[] }
 *   | { name: string, path: string, kind: "notebook", title: string, model?: string, mode?: string }
 *   | { name: string, path: string, kind: "text" }
 *   | { name: string, path: string, kind: "file" }} TreeNode
 * @typedef {{ directory: string, entries: TreeNode[] } | { directory: string, problem: string }} SideListing
 * @typedef {{ directory: string, entries: TreeNode[], sides?: SideListing[] }} FileTree
 */

/** The Notebooks last listed, so a new one can be offered a name none of them has. */
/** @type {NotebookEntry[]} */
let listed = [];

/** The folders the sidebar has open, by path ending in a slash, kept open each time it is drawn again. */
/** @type {Set<string>} */
const openFolders = new Set();

/** Whether the Served Directory's own listing is expanded. It starts collapsed. */
let servedExpanded = false;

/** Side Directory roots the reader has expanded, by real path. They start collapsed. */
/** @type {Set<string>} */
const openSideRoots = new Set();

/** The tree last drawn, so expanding a directory redraws without asking the server again. */
/** @type {FileTree | undefined} */
let drawnTree;

/** Actions for each directory menu button, so a right-click can open that same menu. */
/** @type {WeakMap<HTMLButtonElement, TreeAction[]>} */
const menuActions = new WeakMap();

/**
 * The Notebooks in a tree, for naming a new one that does not collide.
 * @param {TreeNode[]} nodes
 * @param {NotebookEntry[]} [into]
 * @returns {NotebookEntry[]}
 */
function notebooksIn(nodes, into = []) {
  for (const node of nodes) {
    if (node.kind === "notebook") into.push({ path: node.path, title: node.title });
    else if (node.kind === "directory") notebooksIn(node.children, into);
  }
  return into;
}

/**
 * What one folder holds: its folders, then its files. A Notebook opens as a
 * Notebook. A text file opens in a subtab. Any other file is only listed.
 * In a Side Directory, a Notebook file opens as text and does not become the
 * Notebook Session. A Markdown or HTML file previews in that same text tab.
 * A small menu on a folder uploads into it, and dropping a file on the folder
 * uses that same upload, in the Served Directory and in a Side Directory. The
 * same menu on a file edits it when it is text, renames it, downloads it, or
 * deletes it.
 * @param {TreeNode[]} nodes
 * @param {boolean} [hand] True when these nodes are a Side Directory.
 * @returns {HTMLLIElement[]}
 */
function renderNodes(nodes, hand = false) {
  return nodes.map((node) => {
    if (node.kind === "directory") {
      const path = `${node.path}/`;
      const item = make("li", "tree-folder");
      const details = document.createElement("details");
      details.open = openFolders.has(path);
      details.addEventListener("toggle", () => {
        if (details.open) openFolders.add(path);
        else openFolders.delete(path);
      });
      const contents = make("ul", "tree");
      contents.append(
        ...(node.children.length === 0
          ? [make("li", "tree-empty", "Empty")]
          : renderNodes(node.children, hand)),
      );
      const summary = document.createElement("summary");
      summary.dataset.row = node.path;
      const line = make("span", "tree-summary-line");
      line.append(make("span", "tree-folder-name", `${node.name}/`), folderMenu(node.path, hand));
      summary.append(line);
      details.append(summary, contents);
      attachFolderDrop(details, node.path, details);
      item.append(details);
      return item;
    }
    if (node.kind === "notebook" && !hand) {
      const item = make("li", "tree-notebook");
      const link = document.createElement("a");
      link.append(octoName(node.name));
      link.href = hashFor(node.path, "author");
      if (node.path === asked) link.setAttribute("aria-current", "page");
      item.append(treeRow(link, node.path, "notebook", "served"));
      return item;
    }
    if (node.kind === "text" || node.kind === "notebook") {
      const item = make("li", "tree-text");
      const button = make("button", "tree-open", node.name);
      button.type = "button";
      if (node.path === openPane) button.setAttribute("aria-current", "page");
      if (reviewsOf().some((review) => review.path === node.path)) button.classList.add("pending");
      button.addEventListener("click", () => openText(node.path, hand ? "side" : "served"));
      item.append(treeRow(button, node.path, "text", hand ? "side" : "served"));
      return item;
    }
    const name = make("span", "tree-file-name", node.name);
    const item = make("li", "tree-file");
    item.append(treeRow(name, node.path, "file", hand ? "side" : "served"));
    return item;
  });
}

/**
 * The name of one file, and the menu for it.
 * @param {HTMLElement} name
 * @param {string} path
 * @param {"notebook" | "text" | "file"} kind
 * @param {import("./text-tabs.js").TabHome} home
 * @returns {HTMLDivElement}
 */
function treeRow(name, path, kind, home) {
  const row = make("div", "tree-row");
  row.dataset.row = path;
  row.append(name, fileMenu(path, kind, home));
  return row;
}

/**
 * One action in the directory menu.
 * @typedef {{ label: string, run: () => void }} TreeAction
 */

/** The button whose menu is open, so opening it again closes it. */
/** @type {HTMLButtonElement | null} */
let menuOwner = null;

/** Closes the directory menu, if one is open. */
function closeTreeMenu() {
  const menu = element("tree-menu");
  menu.hidden = true;
  menu.replaceChildren();
  if (menuOwner !== null) menuOwner.setAttribute("aria-expanded", "false");
  menuOwner = null;
}

/**
 * Opens `actions` under `anchor`, or closes them when that menu is already open.
 * @param {HTMLButtonElement} anchor
 * @param {TreeAction[]} actions
 */
/**
 * @param {HTMLButtonElement} anchor
 * @param {TreeAction[]} actions
 * @param {{ x: number, y: number }} [point] Where a right-click opened the menu.
 */
function openTreeMenu(anchor, actions, point) {
  if (point === undefined && menuOwner === anchor) {
    closeTreeMenu();
    return;
  }
  closeTreeMenu();
  const menu = element("tree-menu");
  menu.replaceChildren(
    ...actions.map((action) => {
      const item = make("button", "tree-menu-item", action.label);
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeTreeMenu();
        action.run();
      });
      return item;
    }),
  );
  menu.hidden = false;
  const menuRect = menu.getBoundingClientRect();
  let left;
  let top;
  if (point !== undefined) {
    left = point.x;
    top = point.y;
    if (left + menuRect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuRect.width - 8);
    }
    if (top + menuRect.height > window.innerHeight - 8)
      top = Math.max(8, point.y - menuRect.height);
  } else {
    const rect = anchor.getBoundingClientRect();
    left = rect.right - menuRect.width;
    if (left < 8) left = 8;
    top = rect.bottom + 2;
    if (top + menuRect.height > window.innerHeight - 8)
      top = Math.max(8, rect.top - menuRect.height - 2);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  anchor.setAttribute("aria-expanded", "true");
  menuOwner = anchor;
}

/**
 * The small menu button for one directory entry.
 * @param {string} label
 * @param {TreeAction[]} actions
 * @returns {HTMLButtonElement}
 */
function treeMenuButton(label, actions) {
  const button = make("button", "tree-menu-button", "⋯");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  menuActions.set(button, actions);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTreeMenu(button, actions);
  });
  return button;
}

/**
 * Uploads into `folder`, from the menu on that folder.
 * @param {string} folder
 * @returns {HTMLButtonElement}
 */
function folderMenu(folder, hand = false) {
  /** @type {TreeAction[]} */
  const actions = [{ label: "Upload", run: () => chooseUpload(folder) }];
  if (hand) {
    actions.push(
      { label: "Delete", run: () => void deleteSideFolder(folder) },
      { label: "Open as Side Directory", run: () => void openAsSideDirectory(folder) },
    );
  }
  return treeMenuButton(`Actions for ${folder}`, actions);
}

/**
 * Edits, renames, downloads, or deletes the file at `path`. A file that is
 * not text has no Edit: there is nothing to open as text.
 * @param {string} path
 * @param {"notebook" | "text" | "file"} kind
 * @param {import("./text-tabs.js").TabHome} home
 * @returns {HTMLButtonElement}
 */
function fileMenu(path, kind, home) {
  /** @type {TreeAction[]} */
  const actions = [];
  if (kind !== "file") {
    actions.push({ label: "Edit", run: () => editTreeFile(path, kind, home) });
  }
  if (kind === "notebook") {
    actions.push(
      {
        label: "Preview document",
        run: () => {
          location.hash = hashFor(path, "preview");
        },
      },
      { label: "Export bundle", run: () => void exportTreeBundle(path) },
    );
  }
  if (kind !== "notebook" && isPreviewableFile(path)) {
    actions.push({ label: "Preview", run: () => openTextWithPreview(path, home) });
  }
  actions.push(
    { label: "Rename", run: () => void renameTreeFile(path, kind) },
    { label: "Download", run: () => void downloadTreeFile(path) },
    { label: "Delete", run: () => void deleteTreeFile(path) },
  );
  return treeMenuButton(path, actions);
}

/**
 * Opens `path` for editing. A Notebook becomes the author form. A text file
 * opens in its subtab with the editor focused.
 * @param {string} path
 * @param {"notebook" | "text"} kind
 * @param {import("./text-tabs.js").TabHome} home
 */
function editTreeFile(path, kind, home) {
  if (kind === "notebook") {
    if (watching?.state.notebook === path && view === "author" && !element("session").hidden) {
      openPane = "notebook";
      if (draft === undefined) beginEditing();
      else renderSession();
      return;
    }
    editOnOpen = path;
    const next = hashFor(path, "author");
    if (location.hash !== next) location.hash = next;
    else void showSession(path);
    return;
  }
  editFileOnOpen = path;
  openText(path, home);
}

/**
 * Asks for a new name for `path`. A Notebook can move to another folder. Any
 * other file stays in the folder it is already in.
 * @param {string} path
 * @param {"notebook" | "text" | "file"} kind
 */
function renameTreeFile(path, kind) {
  if (kind === "notebook") void renameTreeNotebook(path);
  else void renameOtherFile(path);
}

/** The folder the next chosen files are written into. Empty is the served directory itself. */
let uploadInto = "";

/**
 * Asks for files to put in `folder`.
 * @param {string} folder
 */
function chooseUpload(folder) {
  uploadInto = folder;
  const input = /** @type {HTMLInputElement} */ (element("tree-file-input"));
  input.value = "";
  input.click();
}

/**
 * A name that can be joined onto a folder. A slash would name a different
 * folder, which the file picker is not asked to choose.
 * @param {string} folder
 * @param {string} name
 * @returns {string | undefined}
 */
function uploadPath(folder, name) {
  if (name === "" || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
    return undefined;
  }
  return folder === "" ? name : `${folder}/${name}`;
}

/**
 * Puts `files` into `folder`. One that is already there is left as it is, and
 * the column says which. The directory is listed again afterwards.
 * @param {string} folder
 * @param {File[]} files
 */
async function uploadTreeFiles(folder, files) {
  const status = element("tree-status");
  /** @type {string[]} */
  const problems = [];
  let saved = 0;
  for (const file of files) {
    const path = uploadPath(folder, file.name);
    if (path === undefined) {
      problems.push(`${file.name === "" ? "A file" : file.name} is not a file name.`);
      continue;
    }
    try {
      const response = await request(`/api/files?path=${encodeURIComponent(path)}`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: file,
      });
      if (!response.ok) {
        const message = (await response.text()).trim() || `The server answered ${response.status}`;
        problems.push(message);
        continue;
      }
      saved += 1;
    } catch (cause) {
      problems.push(`${file.name}: ${describe(cause)}`);
    }
  }
  const listedAgain = await refreshTree();
  if (!element("list").hidden) await refreshOpenList();
  if (!listedAgain) return;
  const savedText = saved === 1 ? "Uploaded 1 file." : `Uploaded ${saved} files.`;
  status.textContent = problems.length === 0 ? savedText : `${savedText} ${problems.join(" ")}`;
}

/**
 * Whether a drag event carries files from the host file manager.
 * @param {DragEvent} event
 * @returns {boolean}
 */
function isFilesDrag(event) {
  if (event.dataTransfer === null) return false;
  const types = event.dataTransfer.types;
  return types !== undefined && Array.from(types).includes("Files");
}

/**
 * Enables dropping files from the host onto `element` to upload into `folder`.
 * @param {HTMLElement} element
 * @param {string} folder
 * @param {HTMLDetailsElement} [details]
 */
function attachFolderDrop(element, folder, details) {
  let depth = 0;
  const targetHeader = element.querySelector("summary") ?? element;

  element.addEventListener("dragenter", (event) => {
    if (!isFilesDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth += 1;
    targetHeader.classList.add("tree-drop-target");
  });

  element.addEventListener("dragover", (event) => {
    if (!isFilesDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer !== null) {
      event.dataTransfer.dropEffect = "copy";
    }
  });

  element.addEventListener("dragleave", (event) => {
    if (!isFilesDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth -= 1;
    if (depth <= 0) {
      depth = 0;
      targetHeader.classList.remove("tree-drop-target");
    }
  });

  element.addEventListener("drop", (event) => {
    if (!isFilesDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth = 0;
    targetHeader.classList.remove("tree-drop-target");
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    if (details !== undefined && !details.open) {
      details.open = true;
      openFolders.add(`${folder}/`);
    }
    void uploadTreeFiles(folder, files);
  });
}

/**
 * The notebook list, when it is what is open, so a notebook just uploaded
 * appears there too. An open notebook is left as it is.
 */
async function refreshOpenList() {
  try {
    const found = await fetchNotebooks();
    element("notebooks").replaceChildren(...found.notebooks.map(renderEntry));
    const listStatus = element("status");
    if (found.notebooks.length > 0 && listStatus.textContent.startsWith("No notebooks")) {
      listStatus.textContent = "";
    }
  } catch (cause) {
    element("status").textContent = `Could not list the notebooks: ${describe(cause)}`;
  }
}

/**
 * Saves the file at `path`. The server sends it as a download, never as a
 * page, so a file written in the directory cannot run in this origin.
 * @param {string} path
 */
async function downloadTreeFile(path) {
  const status = element("tree-status");
  try {
    const response = await request(`/api/files?path=${encodeURIComponent(path)}`);
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    saveDownload(
      await response.blob(),
      filenameOf(response) ?? path.split("/").pop() ?? "download",
    );
    status.textContent = "";
  } catch (cause) {
    status.textContent = `Could not download: ${describe(cause)}`;
  }
}

/**
 * Downloads a self-contained .octo.zip bundle of the notebook at `path`.
 * @param {string} path
 */
async function exportTreeBundle(path) {
  const status = element("tree-status");
  try {
    const response = await request(`/api/bundles/export?notebook=${encodeURIComponent(path)}`);
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    const stem = path.split("/").pop()?.replace(/\.md$/, "") ?? "notebook";
    saveDownload(await response.blob(), filenameOf(response) ?? `${stem}.octo.zip`);
    status.textContent = "";
  } catch (cause) {
    status.textContent = `Could not export bundle: ${describe(cause)}`;
  }
}

/**
 * Removes the file at `path`, after a confirmation. An open text tab stays,
 * with a red line through its title, in the Served Directory and in a Side
 * Directory. The Notebook that is the open session is left as before.
 * A notebook that is running is refused.
 * @param {string} path
 */
async function deleteTreeFile(path) {
  const name = path.split("/").pop() ?? path;
  if (!window.confirm(`Delete “${name}”? The file is removed.`)) return;
  const status = element("tree-status");
  const opened = watching?.state.notebook === path;
  try {
    const response = await request(`/api/files?path=${encodeURIComponent(path)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    if (opened) {
      if (shownTextTabs().includes(path)) closeText(path);
      location.hash = "";
    } else {
      const wasOpen = shownTextTabs().includes(path);
      const kept = fileDeleted(openTextTabs, missingTextPaths, path);
      openTextTabs = kept.open;
      missingTextPaths = [...kept.missing];
      const listedAgain = await refreshTree();
      if (!element("list").hidden) await refreshOpenList();
      if (listedAgain) status.textContent = `Deleted ${name}.`;
      if (wasOpen) redrawTextTabs();
    }
  } catch (cause) {
    status.textContent = `Could not delete: ${describe(cause)}`;
  }
}

/** @param {FileTree} found */
function drawTree(found) {
  closeTreeMenu();
  drawnTree = found;
  listed = notebooksIn(found.entries);
  element("directory").textContent = found.directory;
  const root = element("tree-root");
  const leaf = `${found.directory.split(/[\\/]/).filter(Boolean).at(-1) ?? found.directory}/`;
  root.textContent = leaf;
  root.title = found.directory;
  element("tree").replaceChildren(...renderNodes(found.entries));
  applyServedExpanded();
  element("side-directories").replaceChildren(...(found.sides ?? []).map(renderSide));
  const empty = found.entries.length === 0 && (found.sides ?? []).length === 0;
  element("tree-status").textContent = empty ? "This folder is empty." : "";
  if (syncMissingTextTabs(found)) redrawTextTabs();
}

/** Shows or hides the Served Directory listing. The header stays either way. */
function applyServedExpanded() {
  element("tree").hidden = !servedExpanded;
  const button = /** @type {HTMLButtonElement} */ (element("served-disclosure"));
  const name = element("tree-root").textContent ?? "directory";
  button.setAttribute("aria-expanded", servedExpanded ? "true" : "false");
  button.setAttribute("aria-label", `${servedExpanded ? "Collapse" : "Expand"} ${name}`);
}

/** Expands or collapses the Served Directory listing. */
function toggleServedExpanded() {
  servedExpanded = !servedExpanded;
  applyServedExpanded();
}

/**
 * Expands or collapses one Side Directory and draws the tree again from the last listing.
 * @param {string} directory
 */
function toggleSideRoot(directory) {
  if (openSideRoots.has(directory)) openSideRoots.delete(directory);
  else openSideRoots.add(directory);
  if (drawnTree !== undefined) drawTree(drawnTree);
}

/**
 * Adds `directory` as a Side Directory. The server then leaves that folder out of
 * the wider listing. The new Side Directory starts collapsed.
 * @param {string} directory
 */
async function openAsSideDirectory(directory) {
  const leaf = directory.split(/[\\/]/).filter(Boolean).at(-1) ?? directory;
  const status = element("tree-status");
  try {
    await post("/api/side-directories", { path: directory });
    openSideRoots.delete(directory);
    const listedAgain = await refreshTree();
    if (listedAgain) status.textContent = `Opened ${leaf}/ as a Side Directory.`;
    if (storedSidebarStyle() === "switch") setSidebarShow("side");
  } catch (cause) {
    status.textContent = describe(cause);
  }
}

/**
 * One Side Directory, drawn after the Served Directory. A text file opens in
 * the existing non-notebook tab, where a Markdown or HTML file previews.
 * A Notebook file opens as text. A directory that cannot be read shows that
 * failure instead of its entries. The menu uploads into this directory, and a
 * drop uses that same upload. Remove forgets the directory and leaves its
 * files, and does not close or mark an open tab.
 * @param {SideListing} side
 * @returns {HTMLElement}
 */
function renderSide(side) {
  const block = make("section", "side-directory");
  const header = make("div", "side-directory-header");
  header.dataset.row = side.directory;
  const title = make("div", "sidebar-title");
  const leaf = side.directory.split(/[\\/]/).filter(Boolean).at(-1) ?? side.directory;
  const open = openSideRoots.has(side.directory);
  const disclosure = make("button", "tree-disclosure");
  disclosure.setAttribute("type", "button");
  disclosure.setAttribute("aria-expanded", open ? "true" : "false");
  disclosure.setAttribute("aria-label", `${open ? "Collapse" : "Expand"} ${leaf}`);
  disclosure.append(disclosureChevron());
  disclosure.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleSideRoot(side.directory);
  });
  const heading = make("h2", "tree-root");
  heading.textContent = `${leaf}/`;
  heading.title = side.directory;
  heading.setAttribute("aria-label", `Side Directory ${leaf}`);
  heading.addEventListener("click", () => toggleSideRoot(side.directory));
  title.append(disclosure);
  if ("problem" in side) {
    const mark = make("span", "tree-problem-mark");
    mark.title = side.problem;
    mark.setAttribute("aria-label", side.problem);
    title.append(mark);
  }
  title.append(heading);
  header.append(
    title,
    treeMenuButton(`Actions for Side Directory ${leaf}`, [
      { label: "Upload", run: () => chooseUpload(side.directory) },
      { label: "Delete", run: () => void deleteSideFolder(side.directory) },
      { label: "Remove", run: () => void removeSideDirectory(side.directory) },
    ]),
  );
  block.append(header);
  if (open) {
    const list = make("ul", "tree");
    if ("problem" in side) {
      list.append(make("li", "tree-problem", side.problem));
    } else {
      const nodes = renderNodes(side.entries, true);
      list.append(...(nodes.length === 0 ? [make("li", "tree-empty", "Empty")] : nodes));
    }
    block.append(list);
  }
  attachFolderDrop(block, side.directory);
  return block;
}

/** The chevron on a directory that can expand and collapse. */
function disclosureChevron() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M4.2 2.2 L8.2 6 L4.2 9.8");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.6");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/**
 * Forgets `directory` as a Side Directory. The files stay on disk. Open text
 * tabs stay open and unmarked: this does not close one, and it does not draw
 * a line through a title.
 * @param {string} directory
 */
async function removeSideDirectory(directory) {
  const leaf = directory.split(/[\\/]/).filter(Boolean).at(-1) ?? directory;
  if (!window.confirm(`Remove “${leaf}” from the sidebar? The files stay on disk.`)) return;
  const status = element("tree-status");
  try {
    const response = await request("/api/side-directories", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: directory }),
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    removedSideDirectories.add(directory);
    const listedAgain = await refreshTree();
    if (listedAgain) status.textContent = `Removed ${leaf}.`;
  } catch (cause) {
    status.textContent = `Could not remove: ${describe(cause)}`;
  }
}

/**
 * Deletes `directory` and everything inside it. A confirmation names the
 * folder and says the contents go. An open file inside it keeps its tab,
 * with a red line through the title. A forgotten Side Directory is not
 * listed again.
 * @param {string} directory
 */
async function deleteSideFolder(directory) {
  const leaf = directory.split(/[\\/]/).filter(Boolean).at(-1) ?? directory;
  if (!window.confirm(folderDeleteConfirmation(leaf))) return;
  const status = element("tree-status");
  try {
    const response = await request(`/api/files?path=${encodeURIComponent(directory)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    missingTextPaths = [...folderDeleted(openTextTabs, missingTextPaths, directory)];
    const listedAgain = await refreshTree();
    if (listedAgain) status.textContent = `Deleted ${leaf}.`;
    redrawTextTabs();
  } catch (cause) {
    status.textContent = `Could not delete: ${describe(cause)}`;
  }
}

/**
 * Asks for a path on this machine and adds it as a Side Directory.
 */
async function nameSideDirectory() {
  const named = window.prompt("Name a directory outside the Served Directory:")?.trim();
  if (named === undefined || named === "") return;
  const status = element("tree-status");
  try {
    await post("/api/side-directories", { path: named });
    const listedAgain = await refreshTree();
    if (listedAgain) status.textContent = "";
  } catch (cause) {
    status.textContent = describe(cause);
  }
}

/** @returns {Promise<FileTree>} */
async function fetchTree() {
  const response = await request("/api/tree");
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

/** Whether the directory column is folded away. Kept in this browser. */
const FOLDERS_HIDDEN_KEY = "octo-folders-hidden";

/** @returns {boolean} */
function storedFoldersHidden() {
  try {
    return localStorage.getItem(FOLDERS_HIDDEN_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Shows or hides the directory column. The arrow between the columns stays,
 * pointing at the column it will open or close.
 * @param {boolean} hidden
 */
function applyFoldersHidden(hidden) {
  element("workspace").classList.toggle("folders-hidden", hidden);
  const button = /** @type {HTMLButtonElement} */ (element("sidebar-toggle"));
  button.setAttribute("aria-expanded", hidden ? "false" : "true");
  button.textContent = hidden ? ">" : "<";
  button.title = hidden ? "Show the directory" : "Hide the directory";
  button.setAttribute("aria-label", button.title);
}

/** @param {boolean} hidden */
function setFoldersHidden(hidden) {
  try {
    localStorage.setItem(FOLDERS_HIDDEN_KEY, hidden ? "true" : "false");
  } catch {
    // A browser that refuses storage still switches for this page.
  }
  applyFoldersHidden(hidden);
}

/**
 * Lists the directory again for the sidebar, as a folder may have gained a file since.
 * @returns {Promise<boolean>} whether the directory was listed
 */
async function refreshTree() {
  try {
    drawTree(await fetchTree());
    return true;
  } catch (cause) {
    element("tree-status").textContent = `Could not list the directory: ${describe(cause)}`;
    return false;
  }
}

/**
 * The file's new path: the name typed, in the same folder. A name with no
 * extension keeps the old one. A slash is a different folder, which this
 * rename does not do.
 * @param {string} current
 * @param {string} given
 * @returns {string | undefined}
 */
function renameTarget(current, given) {
  if (given.includes("/") || given.includes("\\") || given === "." || given === "..") {
    return undefined;
  }
  const parent = current.includes("/") ? current.slice(0, current.lastIndexOf("/") + 1) : "";
  const old = current.split("/").pop() ?? current;
  let name = given;
  if (!name.includes(".")) {
    const dot = old.lastIndexOf(".");
    if (dot > 0) name = `${name}${old.slice(dot)}`;
  }
  return `${parent}${name}`;
}

/**
 * The open file, and any subtab or review of it, follows a rename.
 * @param {string} from
 * @param {string} to
 */
function followRenamedFile(from, to) {
  openTextTabs = renameTextTab(openTextTabs, from, to);
  if (fileDrafts.has(from)) {
    const draft = fileDrafts.get(from);
    if (draft !== undefined) fileDrafts.set(to, draft);
    fileDrafts.delete(from);
  }
  if (watching?.state.reviews !== undefined) {
    watching.state.reviews = watching.state.reviews.map((review) =>
      review.path === from ? { ...review, path: to } : review,
    );
  }
  if (openPane !== from) {
    if (watching !== undefined) renderSession();
    else renderSubtabs();
    return;
  }
  openPane = to;
  if (watching === undefined) {
    showHeading(to.split("/").pop() ?? to, to);
    element("file-view").hidden = false;
    renderSubtabs();
    void showFile(to);
    return;
  }
  renderSession();
}

/**
 * Where a rename of `path` reports itself: the file on show, or the tree.
 * @param {string} path
 * @returns {HTMLElement}
 */
function renameStatus(path) {
  if (!element("file-view").hidden && openPane === path) return element("file-status");
  if (!element("session").hidden) return element("session-status");
  return element("tree-status");
}

/**
 * Gives the open file a new name in its own folder. The page follows it.
 * @param {string} from
 */
async function renameOtherFile(from) {
  const fileName = from.split("/").pop() ?? from;
  const given = window.prompt("Rename this file to:", fileName)?.trim();
  if (given === undefined || given === "") return;
  const status = renameStatus(from);
  const to = renameTarget(from, given);
  if (to === undefined) {
    status.textContent = "Type a new file name, without a folder.";
    return;
  }
  if (to === from) return;
  try {
    const made = /** @type {{ path: string }} */ (
      await (await post("/api/files/rename", { from, to })).json()
    );
    followRenamedFile(from, made.path);
    status.textContent = "";
    await refreshTree();
  } catch (cause) {
    status.textContent = `Could not rename: ${describe(cause)}`;
  }
}

/**
 * Gives the Notebook at `path` a new filename. The open session follows the
 * file when it is that Notebook. `.md` is added when it is left off, and a
 * path such as `notes/audit.md` moves it into that folder. `given`, when
 * passed, is a name already typed; otherwise the page asks for one.
 * @param {string} path
 * @param {string} [given]
 */
async function renameTreeNotebook(path, given) {
  const typed = (given ?? window.prompt("Rename this notebook to:", path))?.trim();
  if (typed === undefined || typed === "" || typed === path) return;
  const to = typed.endsWith(".md") ? typed : `${typed}.md`;
  const status =
    watching?.state.notebook === path && !element("session").hidden
      ? element("session-status")
      : element("tree-status");
  try {
    const made = /** @type {NotebookEntry} */ (
      await (await post("/api/notebooks/rename", { from: path, to })).json()
    );
    if (watching?.state.notebook === path) {
      watching.state.notebook = made.path;
      watching.state.title = made.title;
      const next = hashFor(made.path, view);
      if (location.hash !== next) location.hash = next;
      else renderSession();
    }
    status.textContent = "";
    await refreshTree();
    if (!element("list").hidden) await refreshOpenList();
  } catch (cause) {
    status.textContent = `Could not rename: ${describe(cause)}`;
  }
}

/**
 * The Notebook to begin editing once it is open: one just made, whose one
 * empty Cell is there to be written.
 * @type {string | undefined}
 */
let editOnOpen;

/**
 * The text file to begin editing once it has loaded: one chosen from the
 * directory menu, whose text is not on the page yet.
 * @type {string | undefined}
 */
let editFileOnOpen;

/** A name for a new Notebook that none of those listed has. */
function untitledName() {
  const taken = new Set(listed.map((entry) => entry.path));
  let name = "untitled.md";
  for (let count = 2; taken.has(name); count += 1) name = `untitled-${count}.md`;
  return name;
}

/**
 * Makes a new Notebook under a name the author gives — `.md` added when it is
 * left off — holding one empty Prompt Cell, and opens it to be written.
 * @param {HTMLElement} status where to say what went wrong
 */
async function newNotebook(status) {
  const given = window.prompt("Name the new notebook:", untitledName())?.trim();
  if (given === undefined || given === "") return;
  const to = given.endsWith(".md") ? given : `${given}.md`;
  try {
    const made = /** @type {NotebookEntry} */ (await (await post("/api/notebooks", { to })).json());
    status.textContent = "";
    editOnOpen = made.path;
    location.hash = hashFor(made.path, "author");
  } catch (cause) {
    status.textContent = `Could not make the notebook: ${describe(cause)}`;
  }
}

/**
 * The chats pi has had in this directory, each with a way to promote it.
 * Shown under the Notebooks and only when there are any: a directory pi has
 * never been run in has nothing to promote, and need not say so.
 */
async function showChats() {
  const section = element("chats-section");
  const status = element("chats-status");
  try {
    const found = await fetchChats();
    section.hidden = found.chats.length === 0;
    element("chats").replaceChildren(...found.chats.map(renderChat));
    status.textContent = "";
  } catch (cause) {
    section.hidden = false;
    status.textContent = `Could not list the chats: ${describe(cause)}`;
  }
}

/** @returns {Promise<ChatList>} */
async function fetchChats() {
  const response = await request("/api/chats");
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

/**
 * @param {ChatEntry} chat
 * @returns {HTMLLIElement}
 */
function renderChat(chat) {
  const item = document.createElement("li");
  const about = document.createElement("div");
  const messages = chat.messages === 1 ? "1 message" : `${chat.messages} messages`;
  const said = make("span", "said", chat.name ?? chat.firstMessage);
  said.style.cursor = "pointer";
  said.title = "View chat details";
  said.addEventListener("click", () => void showChatDetails(chat));
  about.append(
    said,
    make("span", "when", `${new Date(chat.modified).toLocaleString()} · ${messages}`),
  );
  const detailsButton = make("button", "", "Details");
  detailsButton.type = "button";
  detailsButton.addEventListener("click", () => void showChatDetails(chat));
  const promoteButton = make("button", "", "Promote");
  promoteButton.type = "button";
  promoteButton.addEventListener("click", () => void promote(chat, promoteButton));
  const deleteButton = make("button", "", "Delete");
  deleteButton.type = "button";
  deleteButton.addEventListener("click", () => void removeChat(chat, deleteButton));
  const actions = make("div", "chat-actions");
  actions.append(detailsButton, promoteButton, deleteButton);
  item.append(about, actions);
  return item;
}

/**
 * Shows the details of a chat in a modal dialog: executed commands, outputs,
 * prompt turns, thoughts, and tool calls.
 * @param {ChatEntry} chat
 */
async function showChatDetails(chat) {
  const dialog = /** @type {HTMLDialogElement} */ (element("chat-details-dialog"));
  element("chat-details-title").textContent = chat.name ?? chat.firstMessage;
  const body = element("chat-details-body");
  body.replaceChildren(make("p", "", "Loading…"));
  if (!dialog.open) dialog.showModal();

  try {
    const response = await request(`/api/chats/${encodeURIComponent(chat.id)}`);
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    /** @type {ChatDetails} */
    const found = await response.json();
    renderChatDetails(found);
  } catch (cause) {
    body.replaceChildren(make("p", "status", `Could not load chat details: ${describe(cause)}`));
  }
}

/**
 * @param {ChatDetails} chat
 */
function renderChatDetails(chat) {
  const body = element("chat-details-body");
  if (chat.details.length === 0) {
    body.replaceChildren(make("p", "", "(no commands or messages)"));
    return;
  }
  /** @type {Node[]} */
  const nodes = [];
  for (const item of chat.details) {
    if (item.type === "bash") {
      const block = make("section", "round");
      const heading = make("h3", "", "! " + item.command);
      if (item.cancelled) heading.append(make("span", "round-tool-name", " (interrupted)"));
      else if (item.exitCode !== null && item.exitCode !== 0) {
        heading.append(make("span", "round-tool-name", ` (exit ${item.exitCode})`));
      }
      block.append(heading);
      if (item.output !== "") {
        block.append(make("pre", "round-result", item.output));
      } else {
        block.append(make("p", "", "(no output)"));
      }
      nodes.push(block);
    } else {
      const block = make("section", "round");
      block.append(
        make("h3", "", "You"),
        make("p", "", item.prompt === "" ? "(empty)" : item.prompt),
      );
      if (item.thinking !== undefined && item.thinking !== "") {
        const thought = document.createElement("details");
        thought.className = "cell-thinking";
        thought.open = true;
        thought.append(
          make("summary", "", "Thinking"),
          make("pre", "round-thinking", item.thinking),
        );
        block.append(thought);
      }
      for (const call of item.toolCalls) {
        const tool = make("div", "round-tool");
        tool.append(
          make("p", "round-tool-name", call.isError === true ? `${call.name} failed` : call.name),
        );
        tool.append(make("pre", "", roundText(call.input)));
        if (call.result !== undefined) tool.append(make("pre", "round-result", call.result));
        block.append(tool);
      }
      if (item.text !== "") {
        const said = make("div", "cell-output markdown");
        said.append(...markdownBlocks(item.text));
        block.append(said);
      }
      nodes.push(block);
    }
  }

  const footer = make("div", "chat-actions");
  footer.style.marginTop = "1rem";
  footer.style.justifyContent = "flex-end";
  const promoteBtn = make("button", "", "Promote to notebook");
  promoteBtn.type = "button";
  promoteBtn.addEventListener("click", () => {
    /** @type {HTMLDialogElement} */ (element("chat-details-dialog")).close();
    void promote(chat, promoteBtn);
  });
  footer.append(promoteBtn);
  nodes.push(footer);

  body.replaceChildren(...nodes);
}

/**
 * Makes a Notebook of the chat under a name the reader gives, and opens it.
 * @param {ChatEntry} chat
 * @param {HTMLButtonElement} button
 */
async function promote(chat, button) {
  const suggested = `${(chat.name ?? chat.firstMessage)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)}.md`;
  const to = window.prompt("Save this chat as a notebook named:", suggested);
  if (to === null || to.trim() === "") return;
  button.disabled = true;
  try {
    const made = /** @type {NotebookEntry} */ (
      await (
        await post(`/api/chats/${encodeURIComponent(chat.id)}/promote`, { to: to.trim() })
      ).json()
    );
    location.hash = hashFor(made.path, "author");
  } catch (cause) {
    element("chats-status").textContent = `Could not promote: ${describe(cause)}`;
  } finally {
    button.disabled = false;
  }
}

/**
 * Removes the chat, after the reader confirms: pi's session file, not a
 * notebook already made from it.
 * @param {ChatEntry} chat
 * @param {HTMLButtonElement} button
 */
async function removeChat(chat, button) {
  const name = chat.name ?? chat.firstMessage;
  if (
    !window.confirm(
      `Delete “${name}”? Pi's session file is removed. A notebook already made from it is kept.`,
    )
  ) {
    return;
  }
  button.disabled = true;
  try {
    const response = await request(`/api/chats/${encodeURIComponent(chat.id)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    await showChats();
  } catch (cause) {
    element("chats-status").textContent = `Could not delete: ${describe(cause)}`;
    button.disabled = false;
  }
}

/**
 * What is being watched right now, so opening another Notebook lets go of it:
 * the state the events keep up to date, the socket they arrive on, the number
 * of the last event heard — what a reconnection asks for everything since —
 * and the Run in progress once it has named itself, which is what a Cell that
 * starts is running in — or, when the last Run asked for never started, why
 * not, for the Run View to explain until the next one starts.
 */
/**
 * @type {{
 *   state: NotebookSessionState,
 *   socket: WebSocket,
 *   sequence: number,
 *   run?: string,
 *   refused?: { error: string, refusal?: Refusal },
 * } | undefined}
 */
let watching;

/**
 * Which way the Notebook is shown: as its Cells, for whoever writes them, as
 * the Run View, or as a single readable document preview. Read off the URL, so a link says which.
 * @typedef {"author" | "run" | "preview"} View
 */
/** @type {View} */
let view = "author";

/**
 * Text files open on the page. A Side Directory tab stays when the Notebook
 * changes. A Served Directory tab stays with the Notebook it was opened in.
 * The same real path is one tab.
 * @type {readonly import("./text-tabs.js").TextTab[]}
 */
let openTextTabs = [];

/** Real paths that are not on disk. Their tabs stay open with a red line. */
/** @type {string[]} */
let missingTextPaths = [];

/**
 * Side Directories the last listing showed, so a folder that disappears can
 * mark the open files inside it.
 * @type {string[]}
 */
let listedSideDirectories = [];

/**
 * Side Directories the user removed. A folder that leaves the listing because
 * it was removed is still on disk, so its tabs stay unmarked.
 * @type {Set<string>}
 */
const removedSideDirectories = new Set();

/** The text tabs to draw, including which titles carry a red line. */
function drawnTabs() {
  return drawnTextTabs(openTextTabs, watching?.state.notebook, missingTextPaths, fileDrafts);
}

/** Real paths of the text tabs to draw for the Notebook on show. */
function shownTextTabs() {
  return drawnTabs().map((tab) => tab.path);
}

/**
 * Paths of files in a listing.
 * @param {TreeNode[]} nodes
 * @param {Set<string>} into
 */
function collectTreePaths(nodes, into) {
  for (const node of nodes) {
    if (node.kind === "directory") collectTreePaths(node.children, into);
    else into.add(node.path);
  }
}

/**
 * A Side Directory whose folder disappeared marks the open files inside it.
 * A file the listing shows again is no longer missing when its tab holds no
 * draft. A draft keeps the line until Save. Removing a Side Directory does
 * not mark its tabs.
 * @param {FileTree} found
 * @returns {boolean}
 */
function syncMissingTextTabs(found) {
  const current = (found.sides ?? []).map((side) => side.directory);
  for (const directory of current) removedSideDirectories.delete(directory);
  const gone = listedSideDirectories.filter(
    (directory) => !current.includes(directory) && !removedSideDirectories.has(directory),
  );
  listedSideDirectories = current;
  /** @type {Set<string>} */
  const present = new Set();
  collectTreePaths(found.entries, present);
  for (const side of found.sides ?? []) {
    if ("entries" in side) collectTreePaths(side.entries, present);
  }
  let missing = sideDirectoriesGone(openTextTabs, missingTextPaths, gone);
  for (const path of [...missing]) {
    if (present.has(path)) missing = fileReturned(missing, path, fileDrafts);
  }
  const changed =
    missing.length !== missingTextPaths.length ||
    missing.some((path, index) => path !== missingTextPaths[index]);
  missingTextPaths = [...missing];
  return changed;
}

/** Draws the open text tabs again after a file goes missing or comes back. */
function redrawTextTabs() {
  if (element("session").hidden) return;
  if (watching === undefined) {
    renderSubtabs();
    if (openPane !== "notebook" && shownTextTabs().includes(openPane)) void showFile(openPane);
    return;
  }
  renderSession();
}

/** The subtab on show: "notebook", or the path of a text file. */
/** @type {string} */
let openPane = "notebook";

/** Which load of the open text file is current, so a slower answer cannot replace a newer one. */
let fileLoad = 0;

/** The text last drawn for the file on show, before any diff marks. */
let fileSource = "";

/** The preview mode for open text files: "preview" or "source". */
/** @type {Map<string, "preview" | "source">} */
const filePreviewModes = new Map();

/**
 * @param {string} path
 */
function isMarkdownFile(path) {
  const ext = path.split(".").pop()?.toLowerCase();
  return ext === "md" || ext === "markdown";
}

/**
 * @param {string} path
 */
function isHtmlFile(path) {
  const ext = path.split(".").pop()?.toLowerCase();
  return ext === "html" || ext === "htm";
}

/**
 * @param {string} path
 */
function isPreviewableFile(path) {
  return isMarkdownFile(path) || isHtmlFile(path);
}

/**
 * @param {string} path
 * @param {import("./text-tabs.js").TabHome} home
 */
function openTextWithPreview(path, home) {
  filePreviewModes.set(path, "preview");
  openText(path, home);
}

/** Unsaved text of files being edited, by path, so changing subtab does not drop it. */
/** @type {Map<string, string>} */
const fileDrafts = new Map();

/** The cell currently being edited in-place in author view, when one is. */
/** @type {string | undefined} */
let editingCellId;

/** The draft of the cell currently being edited in-place in author view, when one is. */
/** @type {DraftCell | undefined} */
let editingDraftCell;

/** A newly added cell being edited in-place before it is saved, when one is. */
/** @type {{ id: string, type: "prompt" | "bash", afterCellId: string } | undefined} */
let pendingNewCell;

/** Unsaved text of a cell being edited in-place, by cell id. */
/** @type {Map<string, string>} */
const cellDrafts = new Map();

/** Whether the file editor breaks long lines. Kept while the page is open. */
let fileWrap = false;

/** @type {Record<string, string>} */
const TEXT_LABELS = {
  txt: "Text",
  text: "Text",
  log: "Text",
  md: "Markdown",
  markdown: "Markdown",
  csv: "CSV",
  tsv: "TSV",
  json: "JSON",
  jsonc: "JSON",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  xml: "XML",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  scss: "CSS",
  sql: "SQL",
  py: "Python",
  pyi: "Python",
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  jsx: "JavaScript",
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  java: "Java",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  hpp: "C++",
  cs: "C#",
  go: "Go",
  rs: "Rust",
  rb: "Ruby",
  php: "PHP",
  swift: "Swift",
  kt: "Kotlin",
  scala: "Scala",
  sh: "Shell",
  bash: "Shell",
  lua: "Lua",
  dart: "Dart",
  vue: "Vue",
  svelte: "Svelte",
};

/** What the fragment begins with when it names the Run View; a Notebook's own path is encoded, so it never does. */
const RUN_VIEW_PREFIX = "run/";
/** What the fragment begins with when it names the Preview View. */
const PREVIEW_VIEW_PREFIX = "preview/";

/**
 * The fragment that opens `notebook` in the view named.
 * @param {string} notebook
 * @param {View} shown
 */
const hashFor = (notebook, shown) =>
  `#${shown === "run" ? RUN_VIEW_PREFIX : shown === "preview" ? PREVIEW_VIEW_PREFIX : ""}${encodeURIComponent(notebook)}`;

/** A Timeout as an author would write it, when the milliseconds allow. */
/** @param {number} ms */
const formatDuration = (ms) =>
  ms % 60_000 === 0 ? `${ms / 60_000}m` : ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`;

/**
 * Formats an execution time duration in milliseconds into a concise readable string.
 * @param {number} ms
 * @returns {string}
 */
function formatCellDuration(ms) {
  if (ms < 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const seconds = Math.round((ms % 60_000) / 1000);
  const minutes = Math.floor(ms / 60_000);
  if (ms < 3_600_000) {
    return `${minutes}m ${seconds}s`;
  }
  const hours = Math.floor(ms / 3_600_000);
  const remMinutes = Math.floor((ms % 3_600_000) / 60_000);
  return `${hours}h ${remMinutes}m`;
}

/**
 * Returns the running time text and tooltip for a cell, or undefined if it has not run.
 * @param {CellView} cell
 * @returns {{ text: string, title: string } | undefined}
 */
function cellRunningTime(cell) {
  if (cell.status === "running") {
    const started = cell.startedAt !== undefined ? Date.parse(cell.startedAt) : NaN;
    if (!isNaN(started)) {
      const elapsed = Math.max(0, Date.now() - started);
      const text = formatCellDuration(elapsed);
      const title = `Running for ${text} (started at ${new Date(started).toLocaleTimeString()})`;
      return { text, title };
    }
    return { text: "running…", title: "Running" };
  }
  if (cell.duration !== undefined) {
    const text = formatCellDuration(cell.duration);
    let title = `Ran in ${text}`;
    if (cell.startedAt !== undefined && cell.endedAt !== undefined) {
      const startStr = new Date(cell.startedAt).toLocaleTimeString();
      const endStr = new Date(cell.endedAt).toLocaleTimeString();
      title = `Ran in ${text} (${startStr} – ${endStr})`;
    }
    return { text, title };
  }
  if (cell.startedAt !== undefined && cell.endedAt !== undefined) {
    const start = Date.parse(cell.startedAt);
    const end = Date.parse(cell.endedAt);
    if (!isNaN(start) && !isNaN(end)) {
      const ms = Math.max(0, end - start);
      const text = formatCellDuration(ms);
      const startStr = new Date(cell.startedAt).toLocaleTimeString();
      const endStr = new Date(cell.endedAt).toLocaleTimeString();
      return { text, title: `Ran in ${text} (${startStr} – ${endStr})` };
    }
  }
  return undefined;
}

/** The keys a tool's input is best summed up by, in order of preference. */
const GIST_KEYS = ["command", "path", "file_path", "filePath", "pattern", "query", "url"];
const GIST_LENGTH = 100;
/** As much of one string as a card's full input shows; a `write` call's whole file need not be here. */
const INPUT_STRING_LENGTH = 400;

/**
 * The one line a tool call is best summed up by: the command run, the path
 * read or written, or failing those the first string it was given.
 * @param {unknown} input
 */
function gistOf(input) {
  /** @type {string | undefined} */
  let gist;
  if (typeof input === "string") gist = input;
  else if (typeof input === "object" && input !== null) {
    const record = /** @type {Record<string, unknown>} */ (input);
    const preferred = GIST_KEYS.find((key) => typeof record[key] === "string");
    const first = Object.values(record).find((value) => typeof value === "string");
    const found = preferred !== undefined ? record[preferred] : first;
    if (typeof found === "string") gist = found;
  }
  if (gist === undefined) return "";
  const line = gist.split("\n")[0] ?? "";
  return line.length > GIST_LENGTH || line !== gist ? `${line.slice(0, GIST_LENGTH)}…` : line;
}

/**
 * A tool's input as JSON, its long strings cut short: what was invoked, not
 * the whole file a `write` call carried.
 * @param {unknown} input
 */
const abridged = (input) =>
  JSON.stringify(
    input,
    (_key, value) =>
      typeof value === "string" && value.length > INPUT_STRING_LENGTH
        ? `${value.slice(0, INPUT_STRING_LENGTH)}… (${value.length - INPUT_STRING_LENGTH} more characters)`
        : value,
    2,
  ) ?? "";

/**
 * One tool call as a card: collapsed, showing only the tool's name and a gist
 * of what it was given. A turn makes many, and the reply is what the reader is
 * here for; what each one carried is a click away.
 * @param {ToolCall} call
 * @returns {HTMLDetailsElement}
 */
function renderToolCall(call) {
  const details = document.createElement("details");
  details.className = "cell-part tool-call";
  if (call.id !== undefined) details.dataset.call = call.id;
  // No result yet: the tool has been invoked and has not returned. A read of a
  // file named in the prompt stays on screen while that file is being read.
  if (call.result === undefined && call.isError !== true) details.classList.add("pending");
  if (call.isError) details.classList.add("failed");
  const summary = document.createElement("summary");
  summary.append(
    make("span", "tool-name", call.name),
    make("span", "tool-gist", gistOf(call.input)),
  );
  details.append(summary, make("pre", "tool-input", abridged(call.input)));
  if (
    call.result !== undefined &&
    call.result !== "" &&
    call.name !== "read" &&
    call.name !== "write"
  ) {
    details.append(make("pre", "tool-result", call.result));
  }
  return details;
}

/**
 * What the model thought, in its place in the turn. Collapsed: a thought is
 * there for whoever wants it, and the reply is what the Cell is read for.
 * @param {string} thinking
 * @returns {HTMLDetailsElement}
 */
function renderThought(thinking) {
  const thought = document.createElement("details");
  thought.className = "cell-part cell-thinking";
  thought.append(make("summary", "", "Thinking"), make("pre", "round-thinking", thinking));
  return thought;
}

/**
 * One piece of a turn, by what it is, marked with its place among all the
 * turn's pieces — the Run View leaves the tool calls out, and a piece is still
 * to be found by where it sits in the turn rather than where it sits on the
 * page. A text piece is the cell's own output node, marked `.streamed`, since
 * that is what a fragment of the reply is appended to as it arrives.
 * @param {CellPart} part
 * @param {number} index
 * @param {OutputFormat} [format]
 * @returns {HTMLElement}
 */
function renderPart(part, index, format = "markdown") {
  /** @type {HTMLElement} */
  let node;
  if (part.kind === "thinking") node = renderThought(part.text);
  else if (part.kind === "tool") {
    node = renderToolCall({
      name: part.name,
      input: part.input,
      ...(part.id !== undefined ? { id: part.id } : {}),
      ...(part.result !== undefined ? { result: part.result } : {}),
      ...(part.isError ? { isError: true } : {}),
    });
  } else {
    node = make("div", "cell-part cell-output streamed");
    fillOutput(node, part.text, format);
  }
  node.dataset.part = String(index);
  return node;
}

/**
 * The pieces of a turn in the order they happened. A server that kept the
 * order says so with `parts`; one that did not — a result read back from a Run
 * Record, or a page talking to a server older than this one — is given the
 * grouped fields, which is the best order there is without it: what was
 * thought, then what was invoked, then what was said.
 * @param {CellView} cell
 * @returns {CellPart[]}
 */
function partsOf(cell) {
  if (cell.parts !== undefined) return cell.parts;
  /** @type {CellPart[]} */
  const parts = [];
  if (cell.thinking !== undefined && cell.thinking !== "") {
    parts.push({ kind: "thinking", text: cell.thinking });
  }
  for (const call of cell.toolCalls)
    parts.push({
      kind: "tool",
      ...(call.id !== undefined ? { id: call.id } : {}),
      name: call.name,
      input: call.input,
      ...(call.result !== undefined ? { result: call.result } : {}),
      ...(call.isError ? { isError: true } : {}),
    });
  if (cell.text !== "") parts.push({ kind: "text", text: cell.text });
  return parts;
}

/**
 * Draws a Cell's turn as the Rounds dialog reads it: each thought, tool call
 * and piece of the reply where it happened, rather than the thoughts together
 * and the calls together. The Run View leaves the tool calls out, which is
 * what that view is for.
 * @param {HTMLElement} node
 * @param {CellView} cell
 * @param {{ tools?: boolean }} [options]
 */
function fillStream(node, cell, options = {}) {
  const format = cellFormat(cell.id);
  const nodes = partsOf(cell)
    .map((part, index) => ({ part, index }))
    .filter(({ part }) => options.tools !== false || part.kind !== "tool")
    .map(({ part, index }) => renderPart(part, index, format));
  node.replaceChildren(...nodes);
}

/**
 * The turn in whichever view is drawn: the Author View's stream, or the Run
 * View's, which draws the same pieces with the tool calls left out.
 * @param {string} id
 * @returns {HTMLElement | null}
 */
function streamOf(id) {
  const found = cellItem(id)?.querySelector(".cell-stream, .run-step-stream");
  return found instanceof HTMLElement ? found : null;
}

/**
 * The last piece of the turn, when the page's last node is it. A fragment
 * arriving afterwards belongs there, and one arriving after anything else —
 * a thought, a tool call — begins a piece of its own.
 * @param {HTMLElement} stream
 * @param {number} index the last piece's place in the turn
 * @param {string} kind the class the piece would carry
 */
function continues(stream, index, kind) {
  const last = stream.lastElementChild;
  return (
    last !== null &&
    last.getAttribute("data-part") === String(index) &&
    last.classList.contains(kind)
  );
}

/**
 * Appends a fragment of the reply to the turn on the page: to the last piece
 * when that piece is the reply, and to a new one when something has happened
 * since.
 * @param {string} id
 * @param {string} text
 */
function appendText(id, text) {
  const stream = streamOf(id);
  if (stream === null) return;
  const format = cellFormat(id);
  const cell = cellNamed(id);
  const parts = cell?.parts;
  if (parts === undefined) {
    const last = stream.lastElementChild;
    if (last !== null && last.classList.contains("streamed")) {
      fillOutput(last, `${last.textContent ?? ""}${text}`, format);
      return;
    }
    const output = make("div", "cell-part cell-output streamed");
    fillOutput(output, text, format);
    stream.append(output);
    return;
  }
  const index = parts.length - 1;
  const last = parts[index];
  const said = last?.kind === "text" ? last.text : "";
  if (continues(stream, index, "streamed")) {
    fillOutput(/** @type {HTMLElement} */ (stream.lastElementChild), said, format);
    return;
  }
  stream.append(renderPart({ kind: "text", text: said }, index, format));
}

/**
 * Appends a fragment of the thought to the turn on the page, joining the last
 * piece when that piece is a thought.
 * @param {string} id
 * @param {string} thinking
 */
function appendThinking(id, thinking) {
  const stream = streamOf(id);
  if (stream === null) return;
  const parts = cellNamed(id)?.parts;
  if (parts === undefined) {
    const last = stream.lastElementChild;
    if (last !== null && last.classList.contains("cell-thinking")) {
      const pre = last.querySelector("pre");
      if (pre !== null) pre.textContent = `${pre.textContent ?? ""}${thinking}`;
      return;
    }
    stream.append(renderThought(thinking));
    return;
  }
  const index = parts.length - 1;
  const last = parts[index];
  if (last?.kind !== "thinking") return;
  if (continues(stream, index, "cell-thinking")) {
    const pre = stream.lastElementChild?.querySelector("pre") ?? null;
    if (pre !== null) pre.textContent = last.text;
    return;
  }
  stream.append(renderPart(last, index));
}

/**
 * Adds one tool call to the turn on the page, as the agent invokes it. The Run
 * View shows no tool calls, and has no place to put one.
 * @param {string} id
 * @param {ToolCall} call
 */
function appendToolCall(id, call) {
  const stream = cellItem(id)?.querySelector(".cell-stream");
  if (!(stream instanceof HTMLElement)) return;
  const parts = cellNamed(id)?.parts;
  stream.append(renderPart({ kind: "tool", ...call }, parts === undefined ? 0 : parts.length - 1));
}

/**
 * Replaces the card for a call that already started. `id` pairs the result
 * with that card; without one there is nothing to update and the call is drawn
 * as a new card.
 * @param {string} id
 * @param {ToolCall} call
 */
function updateToolCall(id, call) {
  const stream = cellItem(id)?.querySelector(".cell-stream");
  if (!(stream instanceof HTMLElement) || call.id === undefined) {
    appendToolCall(id, call);
    return;
  }
  const existing = stream.querySelector(`[data-call="${CSS.escape(call.id)}"]`);
  if (!(existing instanceof HTMLElement)) {
    appendToolCall(id, call);
    return;
  }
  const index = Number(existing.dataset.part ?? "0");
  existing.replaceWith(renderPart({ kind: "tool", ...call }, Number.isNaN(index) ? 0 : index));
}

/**
 * What the text pieces of a turn say in total, in order, with nothing between.
 * @param {readonly CellPart[]} parts
 */
function textOfParts(parts) {
  return parts.map((part) => (part.kind === "text" ? part.text : "")).join("");
}

/**
 * The Cell's element in whichever view is drawn, or nothing when it is not.
 * @param {string} id
 */
function cellItem(id) {
  const listName = view === "author" ? "segments" : "run-steps";
  return (
    document.getElementById(listName)?.querySelector(`[data-cell="${CSS.escape(id)}"]`) ?? null
  );
}

/** Whether the window view automatically tracks and scrolls to the latest information from the running agent. */
let autoFollowAgent = true;

/** Counter of pending programmatic scrolls so programmatic scrolls are not confused with user manual scrolling. */
let programmaticScrollCount = 0;

/** Animation frame request ID for throttling scrolling to the latest output. */
let followRafId = 0;

/** ID of the currently running cell being tracked. */
let currentRunningCellId = "";

/**
 * Focuses the window view on the running prompt cell when it starts.
 * @param {string} cellId
 */
function focusRunningPrompt(cellId) {
  if (followRafId !== 0) {
    cancelAnimationFrame(followRafId);
    followRafId = 0;
  }
  currentRunningCellId = cellId;
  autoFollowAgent = true;
  const item = cellItem(cellId);
  if (item === null) return;
  const rect = item.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) {
    programmaticScrollCount++;
    const topOffset = Math.max(0, window.scrollY + rect.top - 24);
    window.scrollTo({ top: topOffset, behavior: "auto" });
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (programmaticScrollCount > 0) programmaticScrollCount--;
      }, 50);
    });
  }
}

/**
 * Keeps the window view focused on the latest information from the running AI agent.
 * Throttled via requestAnimationFrame.
 * @param {string} cellId
 */
function followLatestAgent(cellId) {
  if (!autoFollowAgent) return;
  currentRunningCellId = cellId;
  if (followRafId !== 0) return;
  followRafId = requestAnimationFrame(() => {
    followRafId = 0;
    if (!autoFollowAgent) return;
    const item = cellItem(cellId);
    if (item === null) return;
    const stream = item.querySelector(".cell-stream, .run-step-stream");
    const target = stream?.lastElementChild instanceof HTMLElement ? stream.lastElementChild : item;
    const rect = target.getBoundingClientRect();
    const overflow = rect.bottom - window.innerHeight + 24;
    if (overflow > 0) {
      programmaticScrollCount++;
      window.scrollBy({ top: overflow, behavior: "auto" });
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (programmaticScrollCount > 0) programmaticScrollCount--;
        }, 50);
      });
    }
  });
}

/**
 * Checks whether the user has scrolled away from the latest running output or scrolled back to it.
 */
function handleUserScroll() {
  if (currentRunningCellId === "") return;
  const item = cellItem(currentRunningCellId);
  if (item === null) return;
  const stream = item.querySelector(".cell-stream, .run-step-stream");
  const target = stream?.lastElementChild instanceof HTMLElement ? stream.lastElementChild : item;
  const rect = target.getBoundingClientRect();

  const atPageBottom =
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 60;
  const targetInView = rect.top < window.innerHeight && rect.bottom >= 0;
  const targetNearBottom = rect.bottom <= window.innerHeight + 60;

  if (atPageBottom || (targetInView && targetNearBottom)) {
    autoFollowAgent = true;
  } else {
    autoFollowAgent = false;
  }
}

/** The files the server serves as pictures, which the page draws rather than links. */
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/**
 * Where the browser fetches a file a Run left: under the Run's directory, by
 * the path the record names it with.
 * @param {string} session
 * @param {string} run
 * @param {string} path
 */
const artifactUrl = (session, run, path) =>
  `/api/sessions/${encodeURIComponent(session)}/runs/${encodeURIComponent(run)}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

/**
 * @param {string} session
 * @param {string} run
 * @param {string} path
 * @returns {HTMLLIElement}
 */
function renderArtifact(session, run, path) {
  const url = artifactUrl(session, run, path);
  const name = path.split("/").at(-1) ?? path;
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  if (IMAGE.test(name)) {
    const item = make("li", "artifact image");
    const image = document.createElement("img");
    image.src = url;
    image.alt = name;
    image.loading = "lazy";
    link.append(image);
    item.append(link, make("span", "artifact-name", name));
    return item;
  }
  const item = make("li", "artifact");
  link.textContent = name;
  item.append(link);
  return item;
}

/** How a Cell's content is drawn. Default preference kept in this browser. */
const OUTPUT_FORMAT_KEY = "octo-output-format";

/** @typedef {"plain" | "markdown"} OutputFormat */

/** @returns {OutputFormat} */
function storedOutputFormat() {
  try {
    return localStorage.getItem(OUTPUT_FORMAT_KEY) === "plain" ? "plain" : "markdown";
  } catch {
    return "markdown";
  }
}

/** Per-cell format overrides: cellId -> "plain" | "markdown" */
/** @type {Map<string, OutputFormat>} */
const cellFormats = new Map();

/**
 * @param {string} cellId
 * @returns {OutputFormat}
 */
function cellFormat(cellId) {
  return cellFormats.get(cellId) ?? storedOutputFormat();
}

/**
 * @param {string} cellId
 * @param {OutputFormat} format
 */
function setCellFormat(cellId, format) {
  cellFormats.set(cellId, format);
  try {
    localStorage.setItem(OUTPUT_FORMAT_KEY, format);
  } catch {
    // A browser that refuses storage still switches for this page.
  }
}

/**
 * @param {HTMLButtonElement} button
 * @param {OutputFormat} format
 */
function updateFormatButtonElement(button, format) {
  const isMarkdown = format === "markdown";
  button.setAttribute("aria-pressed", isMarkdown ? "true" : "false");
  const title = isMarkdown
    ? "Markdown format (click to show as plain text)"
    : "Plain text format (click to render as Markdown)";
  button.title = title;
  button.dataset.tooltip = title;
  button.setAttribute("aria-label", title);
  button.replaceChildren(isMarkdown ? markdownIcon() : plainIcon());
}

/**
 * @param {Element} container
 * @param {OutputFormat} format
 */
function syncCellFormatButton(container, format) {
  const btn = container.querySelector(".cell-format");
  if (btn instanceof HTMLButtonElement) {
    updateFormatButtonElement(btn, format);
  }
}

/**
 * Button to toggle a cell's content format between Plain and Markdown.
 * @param {string} cellId
 * @returns {HTMLButtonElement}
 */
function formatButton(cellId) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "symbol-button cell-format";
  button.dataset.cellFormat = cellId;
  updateFormatButtonElement(button, cellFormat(cellId));
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const next = cellFormat(cellId) === "markdown" ? "plain" : "markdown";
    setCellFormat(cellId, next);
    updateCellFormatting(cellId);
  });
  return button;
}

/**
 * Updates rendered format of prompt body and reply stream for a specific cell.
 * @param {string} cellId
 */
function updateCellFormatting(cellId) {
  const cell = cellNamed(cellId);
  if (cell === undefined) return;
  const format = cellFormat(cellId);

  // Author view
  const authorItem = document
    .getElementById("segments")
    ?.querySelector(`[data-cell="${CSS.escape(cellId)}"]`);
  if (authorItem instanceof HTMLElement) {
    const key = cellFoldKey(cellId);
    if (authorItem.classList.contains("folded")) {
      const foldBtn = authorItem.querySelector("button.fold");
      if (foldBtn instanceof HTMLButtonElement) {
        setFolded(authorItem, key, false, foldBtn, `this ${cell.type} cell`);
      }
    }
    syncCellFormatButton(authorItem, format);
    if (cell.id !== editingCellId) {
      const oldBody = authorItem.querySelector(".cell-body, .cell-body-with-images");
      if (oldBody !== null) {
        oldBody.replaceWith(renderCellBodyView(cell));
      }
    }
    const stream = authorItem.querySelector(".cell-stream");
    if (stream instanceof HTMLElement) {
      partsOf(cell).forEach((part, index) => {
        if (part.kind !== "text") return;
        const node = stream.querySelector(`[data-part="${index}"]`);
        if (node !== null) fillOutput(node, part.text, format);
      });
    }
  }

  // Run view
  const runItem = document
    .getElementById("run-steps")
    ?.querySelector(`[data-cell="${CSS.escape(cellId)}"]`);
  if (runItem instanceof HTMLElement) {
    syncCellFormatButton(runItem, format);
    const stream = runItem.querySelector(".run-step-stream");
    if (stream instanceof HTMLElement) {
      partsOf(cell).forEach((part, index) => {
        if (part.kind !== "text") return;
        const node = stream.querySelector(`[data-part="${index}"]`);
        if (node !== null) fillOutput(node, part.text, format);
      });
    }
  }

  // Preview view
  const previewItem = document
    .getElementById("preview-view")
    ?.querySelector(`[data-cell="${CSS.escape(cellId)}"]`);
  if (previewItem instanceof HTMLElement) {
    syncCellFormatButton(previewItem, format);
    const promptBlock = previewItem.querySelector(".preview-prompt");
    if (promptBlock !== null) {
      if (format === "markdown") {
        promptBlock.replaceChildren(...markdownBlocks(cell.body));
      } else {
        promptBlock.replaceChildren(make("pre", "preview-prompt-plain", cell.body));
      }
    }
    const replyBlock = previewItem.querySelector(".preview-reply, .preview-bash-output");
    if (replyBlock !== null) {
      if (format === "markdown") {
        replyBlock.className = "preview-reply markdown";
        replyBlock.replaceChildren(...markdownBlocks(cell.text));
      } else {
        replyBlock.className = cell.type === "bash" ? "preview-bash-output" : "preview-reply-plain";
        replyBlock.textContent = cell.text;
      }
    }
  }
}

/**
 * An address a reply may link to. Anything else — a script, or a name that is
 * not an address — stays text, so a reply cannot navigate the page.
 * @param {string} url
 * @returns {string | undefined}
 */
function linkable(url) {
  if (url.startsWith("/") || url.startsWith("#") || url.startsWith("./") || url.startsWith("../")) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    ) {
      return url;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Commands a reply is likely to write inside `$...$`, drawn as the character
 * instead of the command. A command that is not here is left as written.
 * @type {Readonly<Record<string, string>>}
 */
const LATEX_SYMBOLS = {
  rightarrow: "→",
  leftarrow: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  to: "→",
  times: "×",
  cdot: "·",
  ldots: "…",
  cdots: "⋯",
  dots: "…",
  pm: "±",
  leq: "≤",
  geq: "≥",
  neq: "≠",
  approx: "≈",
  infty: "∞",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  theta: "θ",
  lambda: "λ",
  pi: "π",
  sigma: "σ",
  omega: "ω",
  Delta: "Δ",
  Sigma: "Σ",
  Omega: "Ω",
};

/** @param {string} source the inside of a `$...$`, which contains a command */
function latexText(source) {
  return source.replace(/\\+([a-zA-Z]+)/g, (whole, name) => {
    const symbol = typeof name === "string" ? LATEX_SYMBOLS[name] : undefined;
    return symbol ?? whole;
  });
}

/**
 * Inline marks in one line: code, emphasis, links, and `$...$` that names a
 * symbol. The text itself is never parsed as HTML.
 * @param {string} text
 * @returns {Node[]}
 */
function inlineNodes(text) {
  const pattern =
    /(`+)([^`]+)\1|\*\*([^*]+)\*\*|__([^_]+)__|(?<![A-Za-z0-9*])\*([^*\n]+)\*(?!\*)|(?<![A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])|\[([^\]\n]+)\]\(([^)\s]+)\)|\$([^$\n]*\\[^$\n]*)\$/g;
  /** @type {Node[]} */
  const nodes = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(document.createTextNode(text.slice(last, index)));
    const [whole, , code, stars, underscores, italic, underItalic, label, href, math] = match;
    if (code !== undefined) {
      const marked = document.createElement("code");
      marked.textContent = code;
      nodes.push(marked);
    } else if (stars !== undefined || underscores !== undefined) {
      const strong = document.createElement("strong");
      strong.append(...inlineNodes(stars ?? underscores ?? ""));
      nodes.push(strong);
    } else if (italic !== undefined || underItalic !== undefined) {
      const em = document.createElement("em");
      em.append(...inlineNodes(italic ?? underItalic ?? ""));
      nodes.push(em);
    } else if (label !== undefined && href !== undefined) {
      const safe = linkable(href);
      if (safe === undefined) nodes.push(document.createTextNode(whole));
      else {
        const link = document.createElement("a");
        link.href = safe;
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.append(...inlineNodes(label));
        nodes.push(link);
      }
    } else if (math !== undefined) {
      nodes.push(document.createTextNode(latexText(math)));
    }
    last = index + whole.length;
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

/** @param {string} line */
const listItem = (line) => /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(line);

/** @param {string} line */
function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|")) row = row.slice(0, -1);
  return row.split("|").map((cell) => cell.trim());
}

/** @param {string} line */
function rowLike(line) {
  return line.includes("|") && splitRow(line).length >= 2;
}

/** @param {string} line */
function separatorRow(line) {
  if (!line.includes("|")) return false;
  const cells = splitRow(line);
  return cells.length >= 2 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/**
 * @param {string[]} lines
 * @param {number} at
 */
function tableStart(lines, at) {
  const header = lines[at] ?? "";
  const rule = lines[at + 1] ?? "";
  return rowLike(header) && separatorRow(rule) && splitRow(header).length === splitRow(rule).length;
}

/** @param {string} cell `:---`, `---:`, or `:---:` */
function columnAlign(cell) {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  return "left";
}

/**
 * @param {HTMLElement} cell
 * @param {string} align
 */
function alignCell(cell, align) {
  if (align === "center" || align === "right") cell.style.textAlign = align;
}

/**
 * A pipe table, from its header through the last row. `at` is the header line.
 * @param {string[]} lines
 * @param {number} at
 * @returns {{ node: HTMLTableElement, at: number }}
 */
function readTable(lines, at) {
  const align = splitRow(lines[at + 1] ?? "").map(columnAlign);
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  splitRow(lines[at] ?? "").forEach((cell, index) => {
    const th = document.createElement("th");
    alignCell(th, align[index] ?? "left");
    th.append(...inlineNodes(cell));
    headRow.append(th);
  });
  head.append(headRow);
  table.append(head);
  const body = document.createElement("tbody");
  at += 2;
  while (at < lines.length && rowLike(lines[at] ?? "") && !separatorRow(lines[at] ?? "")) {
    const tr = document.createElement("tr");
    const cells = splitRow(lines[at] ?? "");
    for (let index = 0; index < align.length; index += 1) {
      const td = document.createElement("td");
      alignCell(td, align[index] ?? "left");
      td.append(...inlineNodes(cells[index] ?? ""));
      tr.append(td);
    }
    body.append(tr);
    at += 1;
  }
  table.append(body);
  return { node: table, at };
}

/**
 * One list, including items nested under its entries and blank lines between
 * items. A following item of the same kind stays in this list, so `1.` written
 * on every item still counts 1, 2, 3.
 * @param {string[]} lines
 * @param {number} at
 * @param {number} indent
 * @returns {{ node: HTMLOListElement | HTMLUListElement, at: number }}
 */
function readList(lines, at, indent) {
  const first = listItem(lines[at] ?? "");
  const ordered = /^\d+\.$/.test(first?.[2] ?? "");
  const list = ordered ? document.createElement("ol") : document.createElement("ul");
  if (list instanceof HTMLOListElement) {
    const start = Number.parseInt(first?.[2] ?? "1", 10);
    if (start > 1) list.start = start;
  }
  while (at < lines.length) {
    let look = at;
    while (look < lines.length && (lines[look] ?? "").trim() === "") look += 1;
    const item = listItem(lines[look] ?? "");
    if (item === null) break;
    const itemIndent = (item[1] ?? "").length;
    if (itemIndent !== indent) break;
    if (/^\d+\.$/.test(item[2] ?? "") !== ordered) break;
    at = look + 1;
    const row = document.createElement("li");
    row.append(...inlineNodes(item[3] ?? ""));
    while (at < lines.length) {
      const next = lines[at] ?? "";
      if (next.trim() === "") {
        let peek = at + 1;
        while (peek < lines.length && (lines[peek] ?? "").trim() === "") peek += 1;
        const peeked = listItem(lines[peek] ?? "");
        const peekedIndent = (peeked?.[1] ?? "").length;
        if (peeked === null || peekedIndent <= indent) break;
        at = peek;
        const nested = readList(lines, at, peekedIndent);
        row.append(nested.node);
        at = nested.at;
        continue;
      }
      const nestedItem = listItem(next);
      if (nestedItem !== null) {
        const nestedIndent = (nestedItem[1] ?? "").length;
        if (nestedIndent <= indent) break;
        const nested = readList(lines, at, nestedIndent);
        row.append(nested.node);
        at = nested.at;
        continue;
      }
      const continued = next.match(/^\s*/)?.[0].length ?? 0;
      if (continued > indent && next.trim() !== "") {
        row.append(document.createElement("br"), ...inlineNodes(next.trim()));
        at += 1;
        continue;
      }
      break;
    }
    list.append(row);
  }
  return { node: list, at };
}

/**
 * A reply as Markdown: blocks of the lines, and the marks inside them. What
 * is not a mark stays text.
 * @param {string} text
 * @returns {Node[]}
 */
function markdownBlocks(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  /** @type {Node[]} */
  const blocks = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] ?? "";
    if (line.trim() === "") {
      at += 1;
      continue;
    }
    const fence = /^```(.*)$/.exec(line);
    if (fence !== null) {
      /** @type {string[]} */
      const code = [];
      at += 1;
      while (at < lines.length && !/^```/.test(lines[at] ?? "")) {
        code.push(lines[at] ?? "");
        at += 1;
      }
      if (at < lines.length) at += 1;
      const pre = document.createElement("pre");
      const body = document.createElement("code");
      body.textContent = code.join("\n");
      pre.append(body);
      blocks.push(pre);
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push(document.createElement("hr"));
      at += 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading !== null) {
      const marks = heading[1] ?? "#";
      const title = document.createElement(
        marks.length <= 1 ? "h2" : marks.length === 2 ? "h3" : marks.length === 3 ? "h4" : "h5",
      );
      title.append(...inlineNodes(heading[2] ?? ""));
      blocks.push(title);
      at += 1;
      continue;
    }
    if (tableStart(lines, at)) {
      const table = readTable(lines, at);
      blocks.push(table.node);
      at = table.at;
      continue;
    }
    if (/^>\s?/.test(line)) {
      /** @type {string[]} */
      const quoted = [];
      while (at < lines.length && /^>\s?/.test(lines[at] ?? "")) {
        quoted.push((lines[at] ?? "").replace(/^>\s?/, ""));
        at += 1;
      }
      const quote = document.createElement("blockquote");
      quote.append(...markdownBlocks(quoted.join("\n")));
      blocks.push(quote);
      continue;
    }
    const listed = listItem(line);
    if (listed !== null) {
      const list = readList(lines, at, (listed[1] ?? "").length);
      blocks.push(list.node);
      at = list.at;
      continue;
    }
    /** @type {string[]} */
    const paragraph = [];
    while (at < lines.length) {
      const next = lines[at] ?? "";
      if (
        next.trim() === "" ||
        /^```/.test(next) ||
        /^#{1,6}\s+/.test(next) ||
        /^>\s?/.test(next) ||
        listItem(next) !== null ||
        tableStart(lines, at) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next.trim())
      ) {
        break;
      }
      paragraph.push(next);
      at += 1;
    }
    const block = document.createElement("p");
    paragraph.forEach((row, index) => {
      if (index > 0) block.append(document.createElement("br"));
      block.append(...inlineNodes(row));
    });
    blocks.push(block);
  }
  return blocks;
}

/** Which part of a prompt cell's turn a button opens. */
/** @typedef {"rounds" | "system" | "prompts" | "tools"} TurnView */

/**
 * Shown once a prompt cell has run. Each opens one part of that turn.
 * @param {CellView} cell
 * @returns {HTMLButtonElement[]}
 */
function turnButtons(cell) {
  if (cell.type !== "prompt" || cell.run === undefined) return [];
  if (cell.status === "idle" || cell.status === "running") return [];
  return [
    turnButton(cell, "rounds", "Rounds: each reply, and the tool result between replies"),
    turnButton(cell, "system", "System: the system prompt this cell's turn was given"),
    turnButton(cell, "prompts", "Prompts: what was asked, other than the system prompt"),
    turnButton(cell, "tools", "Tools: the tool calls of this cell's turn"),
  ];
}

/**
 * A small line symbol. `marks` are path data, drawn in the current text color.
 * @param {readonly string[]} marks
 * @param {boolean} [filled]
 */
function symbolIcon(marks, filled = false) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  for (const d of marks) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    if (filled) path.setAttribute("class", "symbol-fill");
    svg.append(path);
  }
  return svg;
}

/**
 * A header button that shows a symbol and keeps its name for hover and for a
 * screen reader.
 * @param {string} className
 * @param {string} title
 * @param {SVGSVGElement | string} icon
 */
function symbolButton(className, title, icon) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `symbol-button ${className}`;
  button.title = title;
  button.dataset.tooltip = title;
  button.setAttribute("aria-label", title);
  button.append(icon);
  return button;
}

/** @param {TurnView} view */
function turnIcon(view) {
  if (view === "rounds") return symbolIcon(["M3 4.5h10", "M3 8h10", "M3 11.5h10"]);
  if (view === "system") {
    return symbolIcon(["M4 2.5h5.5L12 5v8.5H4z", "M9.5 2.5V5H12", "M6 8h4.5", "M6 10.5h3"]);
  }
  if (view === "prompts") return symbolIcon(["M3 3.5h10v6.5H7.5L5 12.2V10H3z"]);
  return symbolIcon([
    "M6.2 9.2 10.6 4.8",
    "M10.2 4.2a1.6 1.6 0 1 1 2.2 2.2",
    "M9.4 3.4 11.2 1.6",
    "M12.2 6.2 14 4.4",
    "M5.2 10.2 2.6 12.8",
  ]);
}

/** A stem that splits into two arrows: a branch. */
function branchIcon() {
  return symbolIcon([
    "M8 14V8",
    "M8 8 3.5 3.2",
    "M8 8 12.5 3.2",
    "M3.5 3.2V5.7",
    "M3.5 3.2H6",
    "M12.5 3.2V5.7",
    "M12.5 3.2H10",
  ]);
}

/** A triangle pointing right: run. */
function runIcon() {
  return symbolIcon(["M6 3.5 12.5 8 6 12.5z"], true);
}

/**
 * An open chevron: pointing right when the piece is folded, so the click
 * expands it, and pointing down when it is open, so the click collapses it.
 * @param {boolean} folded
 */
function foldIcon(folded) {
  return symbolIcon(folded ? ["M6 4.5 9.5 8 6 11.5"] : ["M4.5 6 8 9.5 11.5 6"], false);
}

/** A small square: stop. */
function stopIcon() {
  return symbolIcon(["M4.5 4.5h7v7h-7z"], true);
}

/** Two pages: copy. */
function copyIcon() {
  return symbolIcon(["M6 2.5h7.2v8.2H6z", "M2.8 5.3v8.2h7.2"]);
}

/** A stylized "M" with a down arrow: Markdown format. */
function markdownIcon() {
  return symbolIcon(["M2.5 11.5V4.5l3 3.5 3-3.5v7", "M12.5 4.5v7", "M10.2 9.2l2.3 2.3 2.3-2.3"]);
}

/** A capital T: Plain text format. */
function plainIcon() {
  return symbolIcon(["M3 4.5h10", "M8 4.5v7.5", "M5.5 12h5"]);
}

/** A plus sign: add. */
function plusIcon() {
  return symbolIcon(["M8 3v10", "M3 8h10"]);
}

/** An "x" mark: remove. */
function removeIcon() {
  return symbolIcon(["M4 4L12 12", "M12 4L4 12"]);
}

/**
 * Puts `text` on the clipboard and says so on the button for a moment.
 * @param {string} text
 * @param {HTMLButtonElement} button
 */
async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  const title = button.dataset.tooltip || button.title;
  const label = button.querySelector("svg") === null ? button.textContent : undefined;
  updateTooltip(button, "Copied");
  if (label !== undefined && label !== "") button.textContent = "Copied";
  window.setTimeout(() => {
    updateTooltip(button, title);
    if (label !== undefined && label !== "") button.textContent = label;
  }, 1200);
}

/**
 * What was written, and what came back after it ran. A cell that has not run
 * yet has no reply, so only its own words are copied.
 * @param {string} written
 * @param {string} reply
 */
function cellCopy(written, reply) {
  const body = written.replace(/\r?\n$/, "");
  const answer = reply.replace(/\r?\n$/, "").trim();
  if (answer === "") return body;
  return `${body}\n\n${answer}`;
}

/**
 * Copies a cell: the prompt or command, then the reply or output when there
 * is one. A symbol in a header, the word Copy among the draft's other words.
 * @param {() => string} text
 * @param {boolean} symbol
 */
function copyButton(text, symbol) {
  const button = symbol
    ? symbolButton("cell-copy", "Copy this cell and its reply", copyIcon())
    : make("button", "", "Copy");
  if (!symbol) {
    button.type = "button";
    button.title = "Copy this cell and its reply";
    button.dataset.tooltip = "Copy this cell and its reply";
  }
  button.addEventListener("click", () => void copyText(text(), button));
  return button;
}

/**
 * Opens inline editing for this cell.
 * @param {CellView} cell
 */
function cellEditButton(cell) {
  const button = symbolButton("cell-edit", `Edit ${cell.id}`, "✎");
  button.disabled = cell.status === "running";
  button.addEventListener("click", () => editCell(cell.id));
  return button;
}

/**
 * A "+" button with a dropdown menu to add a prompt or bash cell below `cell`.
 * @param {CellView} cell
 * @param {boolean} running
 */
function cellAddMenu(cell, running) {
  const menu = make("div", "cell-add-menu");
  const button = symbolButton("cell-add", `Add cell below ${cell.id}`, plusIcon());
  button.disabled = cell.status === "running" || running;
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");

  const list = make("div", "cell-add-list");
  list.setAttribute("role", "menu");
  list.hidden = true;

  const promptOption = make("button", "", "Prompt cell");
  promptOption.type = "button";
  promptOption.setAttribute("role", "menuitem");
  promptOption.addEventListener("click", (event) => {
    event.stopPropagation();
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
    void insertCellBelow(cell.id, "prompt");
  });

  const bashOption = make("button", "", "Bash cell");
  bashOption.type = "button";
  bashOption.setAttribute("role", "menuitem");
  bashOption.addEventListener("click", (event) => {
    event.stopPropagation();
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
    void insertCellBelow(cell.id, "bash");
  });

  list.append(promptOption, bashOption);

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const opening = list.hidden;
    closeCellAddMenus();
    if (opening) {
      list.hidden = false;
      button.setAttribute("aria-expanded", "true");
    }
  });

  menu.append(button, list);
  return menu;
}

/**
 * A remove ("x") button to delete `cell` from the notebook.
 * @param {CellView} cell
 * @param {boolean} running
 */
function cellRemoveButton(cell, running) {
  const button = symbolButton("cell-remove cell-delete", `Remove ${cell.id}`, removeIcon());
  button.disabled = cell.status === "running" || running;
  button.dataset.cell = cell.id;
  button.dataset.action = "remove";
  button.addEventListener("click", () => void removeNotebookCell(cell.id));
  return button;
}

/**
 * @param {CellView} cell
 * @param {TurnView} view
 * @param {string} title
 * @returns {HTMLButtonElement}
 */
function turnButton(cell, view, title) {
  const button = symbolButton("cell-turn", title, turnIcon(view));
  button.addEventListener("click", () => {
    if (view === "system") void showSystemPrompt(cell.id);
    else if (view === "prompts") void showPrompts(cell.id);
    else if (view === "tools") void showToolCalls(cell.id);
    else void showRounds(cell.id);
  });
  return button;
}

/** @param {unknown} value */
function roundText(value) {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/**
 * @param {{
 *   query: string,
 *   prompts?: string[],
 *   systemPrompt?: string,
 *   toolCalls?: { name: string, input: unknown, result?: string, isError?: boolean }[],
 *   roundsProblem?: string,
 *   rounds: {
 *     kind: "model" | "you",
 *     text: string,
 *     thinking?: string,
 *     model?: string,
 *     inputTokens?: number,
 *     outputTokens?: number,
 *     toolCalls: { name: string, input: unknown, result?: string, isError?: boolean }[],
 *   }[],
 * }} value
 */
function renderRounds(value) {
  const body = element("cell-rounds-body");
  const query = make("section", "round");
  query.append(make("h3", "", "You"), make("p", "", value.query === "" ? "(empty)" : value.query));
  /** @type {Node[]} */
  const nodes = [query];
  // Said either way: a turn whose session is gone still has a reply to show,
  // and the reader is owed the reason it is one round rather than the several
  // the session would have given.
  if (value.rounds.length === 0) {
    nodes.push(make("p", "", value.roundsProblem ?? "The model did not answer."));
  } else if (value.roundsProblem !== undefined) {
    nodes.push(make("p", "rounds-problem", value.roundsProblem));
  }
  let count = 0;
  for (const round of value.rounds) {
    const block = make("section", "round");
    if (round.kind === "you") {
      block.append(make("h3", "", "You"), make("p", "", round.text));
      nodes.push(block);
      continue;
    }
    count += 1;
    const heading = make("h3", "", `Round ${count}`);
    if (round.model !== undefined) heading.append(make("span", "round-model", round.model));
    block.append(heading);
    const spent = [round.inputTokens, round.outputTokens].filter((n) => n !== undefined);
    if (spent.length === 2) {
      block.append(make("p", "round-usage", `${round.inputTokens} in, ${round.outputTokens} out`));
    }
    if (round.thinking !== undefined && round.thinking !== "") {
      const thought = document.createElement("details");
      thought.className = "cell-thinking";
      thought.open = true;
      thought.append(
        make("summary", "", "Thinking"),
        make("pre", "round-thinking", round.thinking),
      );
      block.append(thought);
    }
    const said = make("div", "cell-output markdown");
    said.append(...markdownBlocks(round.text === "" ? "" : round.text));
    if (round.text === "") said.append(make("p", "", "(no text)"));
    block.append(said);
    for (const call of round.toolCalls) {
      const tool = make("div", "round-tool");
      tool.append(
        make("p", "round-tool-name", call.isError === true ? `${call.name} failed` : call.name),
      );
      tool.append(make("pre", "", roundText(call.input)));
      if (call.result !== undefined) tool.append(make("pre", "round-result", call.result));
      block.append(tool);
    }
    nodes.push(block);
  }
  body.replaceChildren(...nodes);
}

/**
 * The prompts other than the system prompt, in the order they were sent.
 * @param {{ query: string, prompts?: string[] }} value
 */
function promptsOf(value) {
  if (value.prompts !== undefined) return value.prompts;
  return value.query === "" ? [] : [value.query];
}

/**
 * @param {{
 *   toolCalls?: { name: string, input: unknown, result?: string, isError?: boolean }[],
 *   rounds: { toolCalls: { name: string, input: unknown, result?: string, isError?: boolean }[] }[],
 * }} value
 */
function toolCallsOf(value) {
  if (value.toolCalls !== undefined) return value.toolCalls;
  return value.rounds.flatMap((round) => round.toolCalls);
}

/** @param {string} text */
function promptBlock(text) {
  const block = make("section", "round");
  const { text: cleanText, images } = parsePromptAndImages(text);
  block.append(make("pre", "prompt-text", cleanText === "" ? "(empty)" : cleanText));
  if (images.length > 0) {
    const gallery = make("div", "cell-prompt-images");
    for (const img of images) {
      const card = make("div", "cell-prompt-image-card");
      const imgEl = document.createElement("img");
      imgEl.src = img.dataUrl;
      imgEl.alt = img.alt || "Graph";
      imgEl.className = "cell-prompt-image";
      imgEl.loading = "lazy";
      imgEl.title = "Click to enlarge";
      imgEl.addEventListener("click", () => showImagePreview(img.dataUrl, img.alt || "Graph"));
      card.append(imgEl, make("span", "cell-prompt-image-caption", img.alt || "Graph"));
      gallery.append(card);
    }
    block.append(gallery);
  }
  return block;
}

/**
 * @param {{ systemPrompt?: string }} value
 */
function renderSystemPrompt(value) {
  const text = value.systemPrompt;
  element("cell-rounds-body").replaceChildren(
    text === undefined || text === ""
      ? make("p", "", "This cell recorded no system prompt.")
      : promptBlock(text),
  );
}

/**
 * @param {{ query: string, prompts?: string[] }} value
 */
function renderPrompts(value) {
  const prompts = promptsOf(value);
  element("cell-rounds-body").replaceChildren(
    ...(prompts.length === 0
      ? [make("p", "", "This turn sent no other prompt.")]
      : prompts.map(promptBlock)),
  );
}

/**
 * @param {{
 *   rounds: { toolCalls: { name: string, input: unknown, result?: string, isError?: boolean }[] }[],
 * }} value
 */
function renderToolCalls(value) {
  const calls = toolCallsOf(value);
  if (calls.length === 0) {
    element("cell-rounds-body").replaceChildren(make("p", "", "This turn called no tools."));
    return;
  }
  const block = make("section", "round");
  for (const call of calls) {
    const tool = make("div", "round-tool");
    tool.append(
      make("p", "round-tool-name", call.isError === true ? `${call.name} failed` : call.name),
    );
    tool.append(make("pre", "", roundText(call.input)));
    if (call.result !== undefined) tool.append(make("pre", "round-result", call.result));
    block.append(tool);
  }
  element("cell-rounds-body").replaceChildren(block);
}

/**
 * Opens one part of a prompt cell's turn.
 * @param {string} cell
 * @param {TurnView} view
 */
async function showTurn(cell, view) {
  if (watching === undefined) return;
  const dialog = /** @type {HTMLDialogElement} */ (element("cell-rounds-dialog"));
  const titles = { rounds: "Rounds", system: "System", prompts: "Prompts", tools: "Tools" };
  element("cell-rounds-title").textContent = `${titles[view]} · ${cell}`;
  element("cell-rounds-body").replaceChildren(make("p", "", "Loading…"));
  if (!dialog.open) dialog.showModal();
  try {
    const response = await request(
      `/api/sessions/${encodeURIComponent(watching.state.id)}/cells/${encodeURIComponent(cell)}/rounds`,
    );
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    const value = await response.json();
    if (view === "system") renderSystemPrompt(value);
    else if (view === "prompts") renderPrompts(value);
    else if (view === "tools") renderToolCalls(value);
    else renderRounds(value);
  } catch (cause) {
    element("cell-rounds-body").replaceChildren(make("p", "", describe(cause)));
  }
}

/** @param {string} cell */
const showRounds = (cell) => showTurn(cell, "rounds");

/** @param {string} cell */
const showSystemPrompt = (cell) => showTurn(cell, "system");

/** @param {string} cell */
const showPrompts = (cell) => showTurn(cell, "prompts");

/** @param {string} cell */
const showToolCalls = (cell) => showTurn(cell, "tools");

/**
 * The Context button, on every prompt cell. The other turn buttons wait until
 * the cell has run; this one is how that measurement is found either way.
 * @param {CellView} cell
 * @returns {HTMLButtonElement | undefined}
 */
const SVG_NS = "http://www.w3.org/2000/svg";

/** Tokens, when a turn recorded no window and the reader has not chosen one. */
const DEFAULT_CONTEXT_WINDOW = 200_000;

/** This browser's window for a turn that recorded none. */
const CONTEXT_WINDOW_KEY = "octo.context-window";

/** @returns {number} */
function rememberedContextWindow() {
  try {
    const stored = Number(localStorage.getItem(CONTEXT_WINDOW_KEY));
    if (Number.isSafeInteger(stored) && stored > 0) return stored;
  } catch {
    // The page can still draw the ring against the default.
  }
  return DEFAULT_CONTEXT_WINDOW;
}

/**
 * @param {number} tokens
 */
function rememberContextWindow(tokens) {
  try {
    localStorage.setItem(CONTEXT_WINDOW_KEY, String(tokens));
  } catch {
    // The number still applies until the page is closed.
  }
}

/**
 * The window a reading is drawn against: the one the turn recorded, or the
 * reader's, which starts at 200,000.
 * @param {ContextUsage} usage
 */
function windowTokens(usage) {
  if (usage.window !== undefined && usage.window > 0) return usage.window;
  return rememberedContextWindow();
}

/**
 * How full `usage` is, as a percent of the window.
 * Undefined when the cell has not run, so the ring stays empty.
 * @param {ContextUsage | undefined} usage
 * @returns {number | undefined}
 */
function contextPercent(usage) {
  if (usage === undefined) return undefined;
  const tokens = windowTokens(usage);
  if (tokens <= 0) return undefined;
  return Math.max(0, Math.min(100, Math.round((100 * usage.tokens) / tokens)));
}

/**
 * A ring whose bright arc is the used share of the window. No arc when that
 * share is not known yet.
 * @param {number | undefined} percent
 */
function contextRing(percent) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const track = document.createElementNS(SVG_NS, "circle");
  track.setAttribute("class", "context-ring-track");
  track.setAttribute("cx", "8");
  track.setAttribute("cy", "8");
  track.setAttribute("r", "5.25");
  const arc = document.createElementNS(SVG_NS, "circle");
  arc.setAttribute("class", "context-ring-arc");
  arc.setAttribute("cx", "8");
  arc.setAttribute("cy", "8");
  arc.setAttribute("r", "5.25");
  arc.setAttribute("transform", "rotate(-90 8 8)");
  const circumference = 2 * Math.PI * 5.25;
  const used = percent === undefined ? 0 : (percent / 100) * circumference;
  svg.append(track);
  if (used > 0) {
    arc.setAttribute("stroke-dasharray", `${used} ${Math.max(0, circumference - used)}`);
    svg.append(arc);
  }
  return svg;
}

/**
 * The context control, on every prompt cell: a small ring at the end of the
 * header. The arc is how full the window was. The other turn buttons stay
 * words, and wait until the cell has run.
 * @param {CellView} cell
 * @returns {HTMLButtonElement | undefined}
 */
function contextButton(cell) {
  if (cell.type !== "prompt") return undefined;
  const percent = contextPercent(cell.context);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "symbol-button context-ring";
  const label = percent === undefined ? "Context usage" : `Context ${percent}% full`;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(contextRing(percent));
  button.addEventListener("click", () => void showContext(cell));
  return button;
}

/**
 * A context reading from a turn the server already stored, when the run itself
 * recorded none. The system prompt and the messages are what that turn kept.
 * @param {{
 *   query?: string,
 *   prompts?: string[],
 *   systemPrompt?: string,
 *   context?: ContextUsage,
 *   rounds?: {
 *     text?: string,
 *     thinking?: string,
 *     toolCalls?: { input: unknown, result?: string }[],
 *   }[],
 * }} value
 * @returns {ContextUsage | undefined}
 */
function contextFromTurn(value) {
  if (value.context !== undefined && value.context.parts.length > 0) return value.context;
  const systemPrompt = value.systemPrompt ?? "";
  const rules = cutMarked(systemPrompt, "<project_context>", "</project_context>");
  const skills = cutMarked(
    rules.rest,
    "The following skills provide specialized instructions",
    "</available_skills>",
  );
  const conversation = [
    ...(value.prompts ?? (value.query !== undefined && value.query !== "" ? [value.query] : [])),
    ...(value.rounds ?? []).flatMap((round) => [
      round.text ?? "",
      round.thinking ?? "",
      ...(round.toolCalls ?? []).flatMap((call) => [roundText(call.input), call.result ?? ""]),
    ]),
  ].join("\n");
  /** @type {ContextPart[]} */
  const measured = [
    { name: "system", tokens: estimatedTokens(skills.rest) },
    { name: "rules", tokens: estimatedTokens(rules.piece) },
    { name: "skills", tokens: estimatedTokens(skills.piece) },
    { name: "conversation", tokens: estimatedTokens(conversation) },
  ];
  const parts = measured.filter((part) => part.tokens > 0);
  if (parts.length === 0) return undefined;
  return {
    tokens: parts.reduce((sum, part) => sum + part.tokens, 0),
    estimated: true,
    parts,
  };
}

/**
 * @param {string} text
 * @param {string} startMark
 * @param {string} endMark
 */
function cutMarked(text, startMark, endMark) {
  const start = text.indexOf(startMark);
  const end = start < 0 ? -1 : text.indexOf(endMark, start + startMark.length);
  if (start < 0 || end < 0) return { piece: "", rest: text };
  const to = end + endMark.length;
  return { piece: text.slice(start, to), rest: text.slice(0, start) + text.slice(to) };
}

/** @param {string} text */
const estimatedTokens = (text) => (text.length <= 0 ? 0 : Math.ceil(text.length / 4));

/**
 * @param {CellView} cell
 */
async function showContext(cell) {
  if (watching === undefined) return;
  const dialog = /** @type {HTMLDialogElement} */ (element("cell-rounds-dialog"));
  element("cell-rounds-title").textContent = `Context usage · ${cell.id}`;
  if (!dialog.open) dialog.showModal();
  if (cell.context !== undefined && cell.context.parts.length > 0) {
    element("cell-rounds-body").replaceChildren(contextPanel(cell.context));
    return;
  }
  if (cell.run === undefined || cell.status === "idle") {
    element("cell-rounds-body").replaceChildren(
      make("p", "", "This cell has not run, so there is no context to measure."),
    );
    return;
  }
  element("cell-rounds-body").replaceChildren(make("p", "", "Loading…"));
  try {
    const response = await request(
      `/api/sessions/${encodeURIComponent(watching.state.id)}/cells/${encodeURIComponent(cell.id)}/rounds`,
    );
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    const usage = contextFromTurn(await response.json());
    element("cell-rounds-body").replaceChildren(
      usage === undefined
        ? make("p", "", "This cell's turn recorded nothing to measure.")
        : contextPanel(usage),
    );
  } catch (cause) {
    element("cell-rounds-body").replaceChildren(make("p", "", describe(cause)));
  }
}

/**
 * The open context panel: how full the window is, then each part of the request.
 * @param {ContextUsage} usage
 */
function contextPanel(usage) {
  const panel = make("div", "context-usage");
  const recorded = usage.window !== undefined && usage.window > 0;
  const size = windowTokens(usage);
  const percent = contextPercent(usage);
  const meta = make("div", "context-meta");
  meta.append(
    make("span", "context-percent", percent === undefined ? "This turn" : `${percent}% full`),
  );
  const total = `${formatTokens(usage.tokens)} / ${formatTokens(size)} tokens`;
  meta.append(make("span", "context-total", usage.estimated ? `~${total}` : total));
  meta.title = usage.estimated
    ? "Estimated from the size of each part of the request."
    : "The total is what the provider counted. The rows split it by the size of each part.";
  const bar = make("span", "context-bar");
  for (const part of usage.parts) {
    const segment = make("span", `context-seg ${part.name}`);
    segment.style.width = size > 0 ? `${(100 * part.tokens) / size}%` : "0";
    bar.append(segment);
  }
  bar.role = "img";
  bar.setAttribute(
    "aria-label",
    percent === undefined ? `Context ${total}` : `Context ${percent}% full, ${total}`,
  );
  panel.append(meta, bar, contextList(usage));
  if (!recorded) panel.append(contextWindowField(usage));
  return panel;
}

/**
 * The window used when a turn recorded none. Changing it redraws the rings.
 * @param {ContextUsage} usage
 */
function contextWindowField(usage) {
  const label = document.createElement("label");
  label.className = "context-window";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "1";
  input.step = "1000";
  input.value = String(rememberedContextWindow());
  input.title = "Tokens. The default is 200,000. This browser remembers a change.";
  input.addEventListener("change", () => {
    const parsed = Number(input.value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      input.value = String(rememberedContextWindow());
      return;
    }
    rememberContextWindow(parsed);
    element("cell-rounds-body").replaceChildren(contextPanel(usage));
    syncContextRings();
  });
  label.append("Maximum context window", input);
  return label;
}

/** Redraws each prompt cell's ring from the window it is measured against. */
function syncContextRings() {
  if (watching === undefined) return;
  for (const listName of ["segments", "run-steps"]) {
    const root = document.getElementById(listName);
    if (root === null) continue;
    for (const cell of watching.state.cells) {
      if (cell.type !== "prompt") continue;
      const button = root.querySelector(`[data-cell="${CSS.escape(cell.id)}"] button.context-ring`);
      if (!(button instanceof HTMLButtonElement)) continue;
      const percent = contextPercent(cell.context);
      const label = percent === undefined ? "Context usage" : `Context ${percent}% full`;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.replaceChildren(contextRing(percent));
    }
  }
}

/** @param {ContextUsage} usage */
function contextList(usage) {
  const list = make("ul", "context-parts");
  for (const part of usage.parts) {
    const row = document.createElement("li");
    row.append(
      make("span", `context-swatch ${part.name}`),
      make("span", "context-part-name", CONTEXT_LABELS[part.name] ?? part.name),
      make("span", "context-part-tokens", formatTokens(part.tokens)),
    );
    list.append(row);
  }
  return list;
}

/**
 * Puts a Cell's reply into `node`: the characters as written, or Markdown.
 * @param {Element} node
 * @param {string} text
 * @param {OutputFormat} [format]
 */
function fillOutput(node, text, format = "markdown") {
  const markdown = format === "markdown" && text.trim() !== "";
  node.classList.toggle("markdown", markdown);
  if (!markdown) {
    node.textContent = text;
    return;
  }
  node.replaceChildren(...markdownBlocks(text));
}

/**
 * Pieces of a notebook the reader has expanded. A cell is remembered by its
 * id (`cell:<id>`). Prose has no id, so it is remembered by its place
 * (`prose:<index>`). Anything absent is collapsed, which is how a notebook
 * opens. The choice lasts while this page has the notebook open, and a redraw
 * puts it back. While editing, the draft piece remembers it, and a save
 * writes that back here.
 * @type {Map<string, Set<string>>}
 */
const openedPieces = new Map();

/** @returns {Set<string>} */
function openedForNotebook() {
  const notebook = watching?.state.notebook ?? "";
  let found = openedPieces.get(notebook);
  if (found === undefined) {
    found = new Set();
    openedPieces.set(notebook, found);
  }
  return found;
}

/** @param {string} id */
function cellFoldKey(id) {
  return `cell:${id}`;
}

/** @param {number} index */
function proseFoldKey(index) {
  return `prose:${index}`;
}

/** @param {string} key */
function isFolded(key) {
  return !openedForNotebook().has(key);
}

/**
 * Keys of the pieces that fold: each cell, and each block of prose that is
 * not a blank line.
 * @param {NotebookSessionState} state
 * @returns {string[]}
 */
function foldKeys(state) {
  /** @type {string[]} */
  const keys = [];
  state.segments.forEach((segment, index) => {
    if (segment.kind === "prose") {
      if (segment.text.replace(/\r?\n$/, "").trim() !== "") keys.push(proseFoldKey(index));
      return;
    }
    keys.push(cellFoldKey(segment.id));
  });
  return keys;
}

/** Whether every prompt cell, bash cell, and block of prose is expanded. */
function allExpanded() {
  if (draft !== undefined) return draft.segments.every((segment) => !segment.folded);
  if (watching === undefined) return false;
  const opened = openedForNotebook();
  return foldKeys(watching.state).every((key) => opened.has(key));
}

/** Brings Expand all / Collapse all into line with the pieces on the page. */
function syncFoldAllButton() {
  const button = /** @type {HTMLButtonElement} */ (element("fold-all"));
  const collapse = allExpanded();
  button.textContent = collapse ? "Collapse all" : "Expand all";
  button.title = collapse
    ? "Collapse every prompt cell, bash cell, and block of prose"
    : "Expand every prompt cell, bash cell, and block of prose";
  button.setAttribute("aria-label", button.title);
}

/**
 * Collapses or expands every prompt cell, bash cell, and block of prose.
 * @param {boolean} folded
 */
function setAllFolded(folded) {
  if (draft !== undefined) {
    for (const segment of draft.segments) segment.folded = folded;
    renderEditor();
    return;
  }
  const opened = openedForNotebook();
  opened.clear();
  if (!folded && watching !== undefined) {
    for (const key of foldKeys(watching.state)) opened.add(key);
  }
  if (watching !== undefined) renderSession();
}

/**
 * The first line of a folded piece, so it can be told from the next.
 * @param {string} text
 */
function foldPreview(text) {
  const line = text
    .replace(/\r?\n$/, "")
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part !== "");
  if (line === undefined) return "";
  if (line.startsWith("![") && line.includes("data:image/")) {
    const match = /!\[([^\]]*)\]/.exec(line);
    return match?.[1] ? `[${match[1]}]` : "[Graph]";
  }
  return line.length > 96 ? `${line.slice(0, 95)}…` : line;
}

/**
 * Collapses or expands one prompt cell, bash cell, or prose block.
 * @param {HTMLElement} item the piece on the page
 * @param {string} key how that piece is remembered for this notebook
 * @param {boolean} folded
 * @param {HTMLButtonElement} button
 * @param {string} name what the button calls it, such as "this bash cell"
 */
function setFolded(item, key, folded, button, name) {
  item.classList.toggle("folded", folded);
  const opened = openedForNotebook();
  if (folded) opened.delete(key);
  else opened.add(key);
  button.replaceChildren(foldIcon(folded));
  button.setAttribute("aria-expanded", folded ? "false" : "true");
  button.title = `${folded ? "Expand" : "Collapse"} ${name}`;
  button.setAttribute("aria-label", button.title);
  const sidebar = item.querySelector(".cell-sidebar");
  if (sidebar instanceof HTMLElement) {
    sidebar.title = `Double-click to ${folded ? "expand" : "collapse"} ${name}`;
  }
  syncFoldAllButton();
}

/**
 * The left sidebar/column bar of a cell. Double-clicking it collapses or expands the cell.
 * @param {HTMLElement} item
 * @param {string} key
 * @param {string} name
 * @param {boolean} folded
 */
function cellSidebar(item, key, name, folded) {
  const bar = make("div", "cell-sidebar");
  bar.title = `Double-click to ${folded ? "expand" : "collapse"} ${name}`;
  bar.setAttribute("aria-hidden", "true");
  bar.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const button = item.querySelector("button.fold");
    if (button instanceof HTMLButtonElement) {
      setFolded(item, key, !item.classList.contains("folded"), button, name);
    }
  });
  return bar;
}

/**
 * The button that collapses and expands `item`.
 * @param {HTMLElement} item
 * @param {string} key
 * @param {string} name
 * @param {boolean} folded
 */
function foldButton(item, key, name, folded) {
  const button = symbolButton(
    "fold",
    `${folded ? "Expand" : "Collapse"} ${name}`,
    foldIcon(folded),
  );
  button.setAttribute("aria-expanded", folded ? "false" : "true");
  button.addEventListener("click", () => {
    setFolded(item, key, !item.classList.contains("folded"), button, name);
  });
  return button;
}

/** The names the context panel uses, in the order the bar draws them. */
/** @type {Record<ContextPartName, string>} */
const CONTEXT_LABELS = {
  system: "System prompt",
  tools: "Tool definitions",
  rules: "Rules",
  skills: "Skills",
  conversation: "Conversation",
};

/**
 * A token count the way the panel reads it: 1.7K, 155.0K.
 * @param {number} tokens
 */
function formatTokens(tokens) {
  if (tokens < 1000) return String(tokens);
  return `${(tokens / 1000).toFixed(1)}K`;
}

/**
 * @param {CellView} cell
 * @param {string} session
 * @param {boolean} running
 * @returns {HTMLLIElement}
 */
function renderCell(cell, session, running) {
  const isEditing = cell.id === editingCellId;
  const item = make("li", `cell ${cell.type} ${cell.status}${isEditing ? " editing" : ""}`);
  item.dataset.cell = cell.id;
  const key = cellFoldKey(cell.id);
  const folded = isFolded(key);
  if (folded && !isEditing) item.classList.add("folded");

  const sidebar = cellSidebar(item, key, `this ${cell.type} cell`, folded);
  item.addEventListener("dblclick", (event) => {
    if (event.target === sidebar) return;
    if (
      event.target instanceof HTMLElement &&
      event.target.closest("button, input, textarea, select, a, .artifacts, .cell-thinking")
    ) {
      return;
    }
    const rect = item.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x >= -4 && x <= 16) {
      event.preventDefault();
      const button = item.querySelector("button.fold");
      if (button instanceof HTMLButtonElement) {
        setFolded(item, key, !item.classList.contains("folded"), button, `this ${cell.type} cell`);
      }
    }
  });

  const heading = make("div", "cell-header");
  heading.append(foldButton(item, key, `this ${cell.type} cell`, folded));
  heading.append(make("span", "cell-id", cell.id), make("span", "cell-type", cell.type));
  if (cell.isolated) heading.append(make("span", "cell-attribute", "isolated"));
  if (cell.type === "prompt") {
    const approach = cell.approach === "plan" ? "Plan" : cell.approach === "ask" ? "Ask" : "Agent";
    heading.append(make("span", "cell-attribute", approach));
  }
  if (cell.uses.length > 0)
    heading.append(make("span", "cell-attribute", `uses ${cell.uses.join(", ")}`));
  if (cell.model !== undefined) heading.append(make("span", "cell-attribute", cell.model));
  if (cell.thinkingLevel !== undefined && cell.thinkingLevel !== "")
    heading.append(make("span", "cell-attribute", `thinking ${cell.thinkingLevel}`));
  if (cell.timeout !== undefined)
    heading.append(make("span", "cell-attribute", `timeout ${formatDuration(cell.timeout)}`));
  heading.append(make("span", "cell-status", cell.status));
  const time = cellRunningTime(cell);
  if (time !== undefined) {
    const durationSpan = make("span", "cell-duration", time.text);
    durationSpan.title = time.title;
    heading.append(durationSpan);
  }
  heading.append(...turnButtons(cell));
  heading.append(branchButton(cell));
  if (cell.service === true && cell.status !== "running")
    heading.append(make("span", "cell-attribute", "service"));
  if (cell.service === true && cell.status !== "running")
    heading.append(serviceStopButton(cell.id));
  const isThisCellRunning = cell.status === "running";
  const runOrStop = isThisCellRunning
    ? symbolButton("cell-stop", `Stop ${cell.id}`, stopIcon())
    : symbolButton("cell-run", `Run ${cell.id} (execute cell alone)`, runIcon());
  if (isThisCellRunning) {
    runOrStop.addEventListener("click", () => {
      runOrStop.disabled = true;
      void stopCell(cell.id);
    });
  } else {
    runOrStop.disabled = running;
    runOrStop.addEventListener("click", () => void startRun([cell.id]));
  }
  const editBtn = cellEditButton(cell);
  const addBtn = cellAddMenu(cell, running);
  const removeBtn = cellRemoveButton(cell, running);
  if (isEditing) {
    editBtn.hidden = true;
    addBtn.hidden = true;
    removeBtn.hidden = true;
    runOrStop.hidden = true;
  }
  heading.append(editBtn, addBtn, removeBtn, runOrStop);
  heading.append(copyButton(() => cellCopy(cell.body, cell.text), true));
  heading.append(formatButton(cell.id));
  const usageButton = contextButton(cell);
  if (usageButton !== undefined) heading.append(usageButton);
  heading.append(make("span", "cell-preview", foldPreview(cell.body)));

  const body = isEditing ? renderInlineCellEditor(cell) : renderCellBodyView(cell);
  // The turn as it happened: each thought, call and piece of the reply where
  // it sits, as the Rounds dialog reads it. A Cell that has not run has none.
  const stream = make("div", "cell-stream");
  fillStream(stream, cell);

  item.append(sidebar, heading, body, stream);
  askForThinking(cell);
  if (cell.error !== undefined) item.append(make("p", "cell-error", cell.error));
  if (cell.artifacts.length > 0 && cell.run !== undefined) {
    const run = cell.run;
    const artifacts = make("ul", "artifacts");
    artifacts.append(...cell.artifacts.map((path) => renderArtifact(session, run, path)));
    item.append(artifacts);
  }
  return item;
}

/**
 * @typedef {{ alt: string, dataUrl: string }} PromptImage
 */

/** Matches Markdown image syntax with data:image/... URIs */
const MARKDOWN_IMAGE_URI =
  /!\[([^\]]*)\]\((data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+))\)/g;

/**
 * Splits a prompt cell body into text and embedded image attachments.
 * @param {string} body
 * @returns {{ text: string, images: PromptImage[] }}
 */
function parsePromptAndImages(body) {
  /** @type {PromptImage[]} */
  const images = [];
  const text = body.replace(MARKDOWN_IMAGE_URI, (_match, alt, fullDataUri) => {
    images.push({
      alt: (alt || "").trim() || "Graph",
      dataUrl: fullDataUri.replace(/\s+/g, ""),
    });
    return "";
  });
  return {
    text: text.replace(/\n{3,}/g, "\n\n").trim(),
    images,
  };
}

/**
 * Combines prompt text and image attachments back into Markdown format.
 * @param {string} text
 * @param {PromptImage[]} images
 * @returns {string}
 */
function combinePromptAndImages(text, images) {
  const clean = text.trim();
  if (images.length === 0) return clean;
  const imageTags = images
    .map((img) => `![${img.alt.trim() || "Graph"}](${img.dataUrl})`)
    .join("\n\n");
  return clean ? `${clean}\n\n${imageTags}` : imageTags;
}

/**
 * Opens the image preview dialog showing the full image.
 * @param {string} src
 * @param {string} title
 */
function showImagePreview(src, title) {
  const dialog = /** @type {HTMLDialogElement} */ (element("image-preview-dialog"));
  /** @type {HTMLImageElement} */ (element("image-preview-img")).src = src;
  element("image-preview-title").textContent = title || "Image preview";
  if (!dialog.open) dialog.showModal();
}

/**
 * Reads a File/Blob as a data URL.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
function readFileAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read image as data URL"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Read error"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Scales down large screenshots or slides if they exceed maxDimension or size.
 * Keeps quality sharp while ensuring fast saves and reasonable file sizes.
 * @param {string} dataUrl
 * @param {number} [maxDimension]
 * @returns {Promise<string>}
 */
function optimizeImageDataUrl(dataUrl, maxDimension = 1920) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width <= maxDimension && height <= maxDimension && dataUrl.length <= 1.5 * 1024 * 1024) {
        resolve(dataUrl);
        return;
      }
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const pngUrl = canvas.toDataURL("image/png");
      if (pngUrl.length <= 1.5 * 1024 * 1024) {
        resolve(pngUrl);
      } else {
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Attaches image paste handling and an image thumbnail strip to a prompt cell's field.
 * Allows pasting screenshots, graphs, or PPT slides directly into the prompt area.
 * @param {HTMLTextAreaElement} field
 * @param {DraftCell} cell
 * @param {HTMLElement} wrap
 * @param {PromptImage[]} initialImages
 * @param {(images: PromptImage[]) => void} onImagesChange
 * @returns {{ updateImages: (newImages: PromptImage[]) => void }}
 */
function attachImagePaste(field, cell, wrap, initialImages, onImagesChange) {
  let images = [...initialImages];

  const strip = make("div", "prompt-images-strip");
  strip.hidden = images.length === 0;

  const renderStrip = () => {
    strip.replaceChildren();
    if (images.length === 0) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      if (img === undefined) continue;
      const card = make("div", "prompt-image-card");

      const thumb = document.createElement("img");
      thumb.className = "prompt-image-thumb";
      thumb.src = img.dataUrl;
      thumb.alt = img.alt || "Graph";
      thumb.title = "Click to enlarge";
      thumb.addEventListener("click", () => showImagePreview(img.dataUrl, img.alt || "Graph"));

      const badge = make("span", "prompt-image-badge", img.alt || "Graph");

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "prompt-image-remove";
      removeBtn.title = "Remove this image";
      removeBtn.setAttribute("aria-label", "Remove image");
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        images.splice(i, 1);
        renderStrip();
        onImagesChange(images);
      });

      card.append(thumb, badge, removeBtn);
      strip.append(card);
    }
  };

  renderStrip();
  wrap.append(strip);

  field.addEventListener("paste", async (event) => {
    if (cell.type !== "prompt") return;
    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    /** @type {File[]} */
    const imageFiles = [];
    if (clipboardData.items) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item && item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
    }

    if (imageFiles.length > 0) {
      event.preventDefault();
      for (const file of imageFiles) {
        try {
          const rawDataUrl = await readFileAsDataUrl(file);
          const dataUrl = await optimizeImageDataUrl(rawDataUrl);
          const label = "Graph";
          images.push({ alt: label, dataUrl });
        } catch {
          // ignore failed read
        }
      }
      renderStrip();
      onImagesChange(images);
      return;
    }

    // Fallback: Check if HTML contains an image tag (e.g. from Web PPT / Google Slides)
    const html = clipboardData.getData("text/html");
    if (html && html.includes("<img")) {
      const match = /<img[^>]+src=["'](data:image\/[^"']+)["']/i.exec(html);
      if (match && match[1]) {
        event.preventDefault();
        try {
          const dataUrl = await optimizeImageDataUrl(match[1]);
          images.push({ alt: "Graph", dataUrl });
          renderStrip();
          onImagesChange(images);
        } catch {
          // ignore
        }
      }
    }
  });

  return {
    updateImages: (newImages) => {
      images = [...newImages];
      renderStrip();
    },
  };
}

/**
 * Formats a prompt body as Markdown or plain preformatted text.
 * @param {string} text
 * @param {OutputFormat} format
 * @returns {HTMLElement}
 */
function formatPromptBody(text, format) {
  const clean = text.replace(/\r?\n$/, "");
  if (format === "markdown" && clean.trim() !== "") {
    const el = make("div", "cell-body markdown");
    el.append(...markdownBlocks(clean));
    return el;
  }
  return make("pre", "cell-body", clean);
}

/**
 * Renders a cell's body when not editing.
 * For prompt cells with images, shows the clean text and image preview cards.
 * @param {CellView} cell
 * @returns {HTMLElement}
 */
function renderCellBodyView(cell) {
  const format = cellFormat(cell.id);
  if (cell.type !== "prompt") {
    return make("pre", "cell-body", cell.body.replace(/\r?\n$/, ""));
  }
  const { text, images } = parsePromptAndImages(cell.body);
  if (images.length === 0) {
    return formatPromptBody(text, format);
  }
  const container = make("div", "cell-body-with-images");
  if (text !== "") {
    container.append(formatPromptBody(text, format));
  }
  const gallery = make("div", "cell-prompt-images");
  for (const img of images) {
    const card = make("div", "cell-prompt-image-card");
    const imgEl = document.createElement("img");
    imgEl.src = img.dataUrl;
    imgEl.alt = img.alt || "Graph";
    imgEl.className = "cell-prompt-image";
    imgEl.loading = "lazy";
    imgEl.title = "Click to enlarge";
    imgEl.addEventListener("click", () => showImagePreview(img.dataUrl, img.alt || "Graph"));
    const caption = make("span", "cell-prompt-image-caption", img.alt || "Graph");
    card.append(imgEl, caption);
    gallery.append(card);
  }
  container.append(gallery);
  return container;
}

/**
 * @param {CellView} cell
 * @returns {DraftCell}
 */
function draftCellOf(cell) {
  const draftText = cellDrafts.get(cell.id) ?? cell.body.replace(/\r?\n$/, "");
  return {
    kind: "cell",
    id: cell.id,
    type: cell.type,
    body: draftText,
    uses: cell.uses.join(", "),
    isolated: cell.isolated,
    approach: cell.approach === "plan" || cell.approach === "ask" ? cell.approach : "agent",
    model: cell.model ?? "",
    thinking: cell.thinkingLevel ?? "",
    timeout: cell.timeout === undefined ? "" : formatDuration(cell.timeout),
    folded: false,
  };
}

/**
 * An inline editor for this cell's declaration and body in author view.
 * @param {CellView} cell
 * @returns {HTMLDivElement}
 */
function renderInlineCellEditor(cell) {
  const editor = make("div", "cell-inline-editor");
  if (
    editingDraftCell === undefined ||
    (editingDraftCell.id !== cell.id && pendingNewCell?.id !== editingDraftCell.id)
  ) {
    editingDraftCell = draftCellOf(cell);
  }
  const draftCell = editingDraftCell;

  const { text: initialText, images: initialImages } = parsePromptAndImages(draftCell.body);
  let currentImages = [...initialImages];

  const field = textarea(
    draftCell.type === "bash" ? draftCell.body : initialText,
    (value) => {
      draftCell.body =
        draftCell.type === "prompt" ? combinePromptAndImages(value, currentImages) : value;
      cellDrafts.set(cell.id, draftCell.body);
    },
    draftCell.type === "bash" ? "A shell command" : PROMPT_PLACEHOLDER,
  );
  const wrap = make("div", "skill-field");
  wrap.append(field);

  field.addEventListener("input", () => {
    draftCell.body =
      draftCell.type === "prompt"
        ? combinePromptAndImages(field.value, currentImages)
        : field.value;
    cellDrafts.set(cell.id, draftCell.body);
  });
  attachSkillMenu(field, draftCell);
  attachFileMenu(field, draftCell);
  const imagePaste = attachImagePaste(field, draftCell, wrap, currentImages, (newImages) => {
    currentImages = newImages;
    draftCell.body = combinePromptAndImages(field.value, currentImages);
    cellDrafts.set(cell.id, draftCell.body);
  });

  const declaration = renderCellDeclaration(draftCell, () => {
    field.placeholder = draftCell.type === "bash" ? "A shell command" : PROMPT_PLACEHOLDER;
    const cellItem = editor.closest(".cell");
    if (cellItem) {
      cellItem.className = `cell ${draftCell.type} ${cell.status} editing`;
    }
    imagePaste.updateImages(draftCell.type === "prompt" ? currentImages : []);
  });

  const actions = make("div", "cell-inline-actions");
  const saveBtn = make("button", "cell-save", "Save");
  saveBtn.type = "button";
  saveBtn.title = "Save changes to this cell";
  const runBtn = make("button", "cell-run", "Run");
  runBtn.type = "button";
  runBtn.title = "Save changes and run this cell";
  if (cell.status === "running" || watching?.state.running === true) runBtn.disabled = true;
  const cancelBtn = make("button", "cell-cancel", "Cancel");
  cancelBtn.type = "button";
  cancelBtn.title = "Cancel editing without saving";
  const status = make("span", "cell-inline-status");

  const actionButtons = [saveBtn, cancelBtn, runBtn];
  const onSave = () => saveCellEdit(cell, status, actionButtons);
  const onRun = async () => {
    if (watching?.state.running === true) return;
    const savedId = await onSave();
    if (savedId !== undefined) {
      void startRun([savedId]);
    }
  };

  saveBtn.addEventListener("click", () => void onSave());
  cancelBtn.addEventListener("click", () => cancelCellEdit(cell.id));
  runBtn.addEventListener("click", () => void onRun());

  declaration.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelCellEdit(cell.id);
    } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void onSave();
    }
  });

  field.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const openMenu = wrap.querySelector(".skill-menu:not([hidden])");
      if (openMenu !== null) return;
      event.preventDefault();
      cancelCellEdit(cell.id);
    } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void onSave();
    }
  });

  actions.append(saveBtn, cancelBtn, runBtn, status);
  editor.append(declaration, wrap, actions);

  queueMicrotask(() => {
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });

  return editor;
}

/**
 * @param {CellView} cell
 * @param {string} body
 */
function cellDeclaration(cell, body) {
  return {
    kind: "cell",
    id: cell.id,
    type: cell.type,
    body: body.replace(/\r?\n$/, ""),
    uses: [...cell.uses],
    isolated: cell.isolated,
    ...(cell.type === "prompt" && cell.approach !== undefined ? { approach: cell.approach } : {}),
    ...(cell.model !== undefined && cell.model !== "" ? { model: cell.model } : {}),
    ...(cell.type === "prompt" && cell.thinkingLevel !== undefined && cell.thinkingLevel !== ""
      ? { thinking: cell.thinkingLevel }
      : {}),
    ...(cell.timeout !== undefined ? { timeout: formatDuration(cell.timeout) } : {}),
  };
}

/**
 * Saves changes made to a cell's declaration and body in author view.
 * @param {CellView} cell
 * @param {HTMLSpanElement} status
 * @param {HTMLButtonElement | HTMLButtonElement[]} [buttons]
 * @returns {Promise<string | undefined>}
 */
async function saveCellEdit(cell, status, buttons) {
  if (watching === undefined || editingDraftCell === undefined) return;
  const { state } = watching;
  const draftCell = editingDraftCell;
  const newId = draftCell.id.trim();
  if (newId === "") {
    status.textContent = "Give this cell an id before saving it.";
    return;
  }
  const btnList = buttons === undefined ? [] : Array.isArray(buttons) ? buttons : [buttons];
  for (const b of btnList) b.disabled = true;
  status.textContent = "Saving…";
  try {
    const isPending = pendingNewCell !== undefined && pendingNewCell.id === cell.id;
    const editedCell = {
      kind: "cell",
      id: newId,
      type: draftCell.type,
      body: draftCell.body.replace(/\r?\n$/, ""),
      uses: usesNames(draftCell.uses),
      isolated: draftCell.isolated,
      ...(draftCell.type === "prompt" && draftCell.approach !== "agent"
        ? { approach: draftCell.approach }
        : {}),
      ...(draftCell.model !== "" ? { model: draftCell.model } : {}),
      ...(draftCell.type === "prompt" && draftCell.thinking !== ""
        ? { thinking: draftCell.thinking }
        : {}),
      ...(draftCell.timeout.trim() !== "" ? { timeout: draftCell.timeout.trim() } : {}),
    };

    const segments = [];
    for (const segment of state.segments) {
      if (segment.kind === "prose") {
        segments.push({ kind: "prose", text: segment.text });
        continue;
      }
      if (segment.id === cell.id) {
        segments.push(editedCell);
      } else {
        const candidate = state.cells.find((c) => c.id === segment.id);
        if (candidate !== undefined) {
          segments.push(cellDeclaration(candidate, candidate.body));
        } else {
          segments.push({
            kind: "cell",
            id: segment.id,
            type: "prompt",
            body: "",
            uses: [],
            isolated: false,
          });
        }
      }
      if (isPending && pendingNewCell !== undefined && segment.id === pendingNewCell.afterCellId) {
        segments.push({ kind: "prose", text: "\n" });
        segments.push(editedCell);
        const currentIndex = state.segments.indexOf(segment);
        const next = state.segments[currentIndex + 1];
        if (next?.kind === "cell") {
          segments.push({ kind: "prose", text: "\n" });
        }
      }
    }
    if (
      isPending &&
      pendingNewCell !== undefined &&
      !segments.some((s) => s.kind === "cell" && s.id === editedCell.id)
    ) {
      segments.push({ kind: "prose", text: "\n" });
      segments.push(editedCell);
    }
    const response = await request(`/api/sessions/${state.id}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        base: state.revision,
        segments,
        ...(state.frontmatter !== undefined && state.frontmatter !== ""
          ? { frontmatter: state.frontmatter }
          : {}),
      }),
    });
    if (!response.ok) {
      const problem = (await response.text()).trim() || `The server answered ${response.status}`;
      if (response.status === 409) {
        const now = await request(`/api/sessions/${state.id}`);
        if (now.ok) {
          watching.state = adoptSnapshot(
            watching.state,
            /** @type {NotebookSessionState} */ (await now.json()),
          );
        }
        status.textContent = `${problem}\nSave again to write over it, or cancel to see what it holds now.`;
      } else {
        status.textContent = problem;
      }
      for (const b of btnList) b.disabled = false;
      return;
    }
    cellDrafts.delete(cell.id);
    if (newId !== cell.id) {
      cellDrafts.delete(newId);
      openedForNotebook().delete(cellFoldKey(cell.id));
      openedForNotebook().add(cellFoldKey(newId));
    }
    pendingNewCell = undefined;
    editingDraftCell = undefined;
    editingCellId = undefined;
    watching.state = adoptSnapshot(
      watching.state,
      /** @type {NotebookSessionState} */ (await response.json()),
    );
    renderSession();
    return newId;
  } catch (cause) {
    status.textContent = `Could not save: ${describe(cause)}`;
    for (const b of btnList) b.disabled = false;
    return;
  }
}

/**
 * @param {string} id
 */
function cancelCellEdit(id) {
  cellDrafts.delete(id);
  if (editingDraftCell !== undefined) {
    cellDrafts.delete(editingDraftCell.id);
    editingDraftCell = undefined;
  }
  if (pendingNewCell?.id === id) {
    pendingNewCell = undefined;
  }
  if (editingCellId === id) {
    editingCellId = undefined;
    renderSession();
  }
}

/**
 * Inserts a new cell below `cellId` and puts it into in-place editing mode.
 * @param {string} cellId
 * @param {"prompt" | "bash"} type
 */
function insertCellBelow(cellId, type) {
  if (watching === undefined) return;
  if (editingCellId !== undefined) {
    cancelCellEdit(editingCellId);
  }
  const newId = freshId();
  pendingNewCell = { id: newId, type, afterCellId: cellId };
  editingCellId = newId;
  editingDraftCell = {
    kind: "cell",
    id: newId,
    type,
    body: "",
    uses: "",
    isolated: false,
    approach: "agent",
    model: "",
    thinking: "",
    timeout: "",
    folded: false,
  };
  cellDrafts.set(newId, "");
  openedForNotebook().add(cellFoldKey(newId));
  if (cellModels === undefined) {
    void loadCellModels(++cellModelLoad);
  }
  renderSession();
}

/**
 * Prompts the user to confirm deleting a cell via a modal dialog centered on the webpage.
 * @param {string} cellId
 * @returns {Promise<boolean>}
 */
function confirmCellDeletion(cellId) {
  const dialog = /** @type {HTMLDialogElement} */ (element("cell-delete-dialog"));
  element("cell-delete-message").textContent = `Delete cell “${cellId}”?`;
  return new Promise((resolve) => {
    let settled = false;
    const confirmBtn = element("cell-delete-confirm");
    const cancelBtn = element("cell-delete-cancel");
    const closeBtn = element("cell-delete-close");

    const cleanup = () => {
      dialog.removeEventListener("close", onClose);
      dialog.removeEventListener("click", onBackdrop);
      confirmBtn.removeEventListener("click", onConfirm);
      cancelBtn.removeEventListener("click", onCancel);
      closeBtn.removeEventListener("click", onCancel);
    };

    /** @param {boolean} confirmed */
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (dialog.open) dialog.close();
      resolve(confirmed);
    };

    const onConfirm = () => finish(true);
    const onCancel = () => finish(false);
    const onClose = () => finish(false);
    /** @param {MouseEvent} event */
    const onBackdrop = (event) => {
      if (event.target === dialog) finish(false);
    };

    confirmBtn.addEventListener("click", onConfirm);
    cancelBtn.addEventListener("click", onCancel);
    closeBtn.addEventListener("click", onCancel);
    dialog.addEventListener("close", onClose);
    dialog.addEventListener("click", onBackdrop);

    if (!dialog.open) dialog.showModal();
    confirmBtn.focus();
  });
}

/**
 * Removes a cell from the notebook and saves the notebook.
 * @param {string} cellId
 */
async function removeNotebookCell(cellId) {
  if (watching === undefined) return;
  const { state } = watching;
  if (state.running) return;

  const remainingCells = state.cells.filter((c) => c.id !== cellId);
  const status = element("session-status");
  if (remainingCells.length === 0) {
    status.textContent = "A notebook must have at least one cell.";
    return;
  }

  const confirmed = await confirmCellDeletion(cellId);
  if (!confirmed) return;

  if (editingCellId !== undefined) {
    cancelCellEdit(editingCellId);
  }
  if (pendingNewCell !== undefined) {
    cancelCellEdit(pendingNewCell.id);
  }

  const keptCellIds = new Set(remainingCells.map((c) => c.id));
  const segments = [];
  for (const segment of state.segments) {
    if (segment.kind === "prose") {
      segments.push({ kind: "prose", text: segment.text });
      continue;
    }
    if (segment.id === cellId) {
      continue;
    }
    const candidate = state.cells.find((c) => c.id === segment.id);
    if (candidate !== undefined) {
      const uses = candidate.uses.filter((name) => keptCellIds.has(name));
      segments.push({
        ...cellDeclaration(candidate, candidate.body),
        uses,
      });
    } else {
      segments.push({
        kind: "cell",
        id: segment.id,
        type: "prompt",
        body: "",
        uses: [],
        isolated: false,
      });
    }
  }

  status.textContent = "Saving…";
  try {
    const response = await request(`/api/sessions/${state.id}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        base: state.revision,
        segments,
        ...(state.mode !== undefined ? { mode: state.mode } : {}),
        ...(state.model !== undefined ? { model: state.model } : {}),
        frontmatter: state.frontmatter,
      }),
    });
    if (response.status === 409) {
      const now = await request(`/api/sessions/${state.id}`);
      if (now.ok) {
        watching.state = adoptSnapshot(
          watching.state,
          /** @type {NotebookSessionState} */ (await now.json()),
        );
      }
      status.textContent = "The notebook changed on disk. Remove again to save over it.";
      renderSession();
      return;
    }
    if (!response.ok) {
      const problem = (await response.text()).trim() || `The server answered ${response.status}`;
      status.textContent = `Could not remove cell: ${problem}`;
      return;
    }
    cellDrafts.delete(cellId);
    openedForNotebook().delete(cellFoldKey(cellId));
    status.textContent = "";
    watching.state = adoptSnapshot(
      watching.state,
      /** @type {NotebookSessionState} */ (await response.json()),
    );
    renderSession();
  } catch (cause) {
    status.textContent = `Could not remove cell: ${describe(cause)}`;
  }
}

/**
 * Prose as written. A blank line between cells stays blank, with nothing to fold.
 * @param {string} text
 * @param {number} index its place in the notebook, which is the only name it has
 */
function renderProse(text, index) {
  const body = text.replace(/\r?\n$/, "");
  if (body.trim() === "") return make("li", "prose");
  const item = make("li", "prose");
  const key = proseFoldKey(index);
  const folded = isFolded(key);
  if (folded) item.classList.add("folded");
  item.append(foldButton(item, key, "this prose", folded), make("div", "prose-text", body));
  return item;
}

/**
 * The Notebook in order: its Prose as written, and each Cell where it sits.
 * @param {NotebookSessionState} state
 */
function renderSegments(state) {
  const items = [];
  let proseIndex = 0;
  for (const segment of state.segments) {
    if (segment.kind === "prose") {
      items.push(renderProse(segment.text, proseIndex++));
      continue;
    }
    const cell = state.cells.find((candidate) => candidate.id === segment.id);
    if (cell !== undefined) {
      items.push(renderCell(cell, state.id, state.running));
    } else {
      items.push(make("li", "prose", ""));
    }
    if (pendingNewCell !== undefined && segment.id === pendingNewCell.afterCellId) {
      /** @type {CellView} */
      const syntheticCell = {
        id: pendingNewCell.id,
        type: pendingNewCell.type,
        status: "idle",
        body: "",
        uses: [],
        isolated: false,
        text: "",
        toolCalls: [],
        artifacts: [],
      };
      items.push(renderCell(syntheticCell, state.id, state.running));
    }
  }
  return items;
}

/** Reviews still open on the Notebook in view. */
function reviewsOf() {
  return watching?.state.reviews ?? [];
}

/**
 * @param {string} path
 * @returns {string}
 */
function textLabel(path) {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return TEXT_LABELS[extension] ?? "Text";
}

/** The subtab bar: the Notebook, then each open text file. */
function renderSubtabs() {
  const bar = element("subtabs");
  /** @type {HTMLElement[]} */
  const tabs = [];
  if (watching !== undefined) {
    const count = reviewsOf().length;
    const notebookTab = make("button", "subtab", count > 0 ? `Notebook (${count})` : "Notebook");
    notebookTab.type = "button";
    notebookTab.setAttribute("role", "tab");
    notebookTab.title = count > 0 ? `${count} files to accept or reject` : "The notebook";
    if (openPane === "notebook") notebookTab.setAttribute("aria-current", "page");
    notebookTab.addEventListener("click", () => {
      openPane = "notebook";
      renderSession();
    });
    tabs.push(notebookTab);
  }
  for (const tab of drawnTabs()) {
    const path = tab.path;
    const wrap = make("span", "subtab-wrap");
    wrap.setAttribute("role", "tab");
    const pending = reviewsOf().some((review) => review.path === path);
    if (pending) wrap.classList.add("pending");
    if (tab.marked) wrap.classList.add("missing");
    if (openPane === path) wrap.setAttribute("aria-current", "page");
    const button = make("button", "subtab", path.split("/").pop() ?? path);
    if (tab.marked) button.classList.add("missing");
    button.type = "button";
    button.title = path;
    button.addEventListener("click", () => openText(path));
    const close = make("button", "subtab-close", "×");
    close.type = "button";
    close.title = `Close ${path}`;
    close.setAttribute("aria-label", `Close ${path}`);
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      closeText(path);
    });
    wrap.append(button, close);
    tabs.push(wrap);
  }
  bar.replaceChildren(...tabs);
}

/**
 * Opens `path` in a subtab. With a Notebook open, the subtab sits beside it;
 * otherwise the file is the page until it is closed. A file from a Side
 * Directory stays when the Notebook changes. A file from the Served Directory
 * stays with the Notebook that is open. The same real path is one tab.
 * @param {string} path
 * @param {import("./text-tabs.js").TabHome} [home]
 */
function openText(path, home = "served") {
  if (editFileOnOpen !== undefined && editFileOnOpen !== path) editFileOnOpen = undefined;
  openTextTabs = openTextTab(openTextTabs, watching?.state.notebook, path, home);
  openPane = path;
  if (watching === undefined) {
    element("list").hidden = true;
    element("session").hidden = false;
    element("author-controls").hidden = true;
    element("run-controls").hidden = true;
    element("preview-controls").hidden = true;
    element("view-controls").hidden = true;
    element("segments").hidden = true;
    element("editor").hidden = true;
    element("add-cells").hidden = true;
    element("run-view").hidden = true;
    showHeading(path.split("/").pop() ?? path, path);
    element("session-status").textContent = "";
    element("file-view").hidden = false;
    renderSubtabs();
    void showFile(path);
    return;
  }
  if (element("session").hidden) {
    element("list").hidden = true;
    element("session").hidden = false;
  }
  renderSession();
}

/**
 * Closes the subtab for `path` and leaves the others open. The review, if
 * there is one, stays until it is decided. The file that was beside the one
 * closed is what is shown next; the view itself closes only when no file
 * subtab remains and no Notebook is open.
 * @param {string} path
 */
function closeText(path) {
  const shown = shownTextTabs();
  const index = shown.indexOf(path);
  openTextTabs = closeTextTab(openTextTabs, watching?.state.notebook, path);
  fileDrafts.delete(path);
  if (openPane === path) {
    const still = shownTextTabs();
    const neighbor = still[Math.min(Math.max(index, 0), still.length - 1)];
    openPane = neighbor ?? "notebook";
  }
  if (watching === undefined) {
    if (openPane === "notebook") {
      element("session").hidden = true;
      element("list").hidden = false;
      element("file-view").hidden = true;
      return;
    }
    showHeading(openPane.split("/").pop() ?? openPane, openPane);
    element("file-view").hidden = false;
    renderSubtabs();
    void showFile(openPane);
    return;
  }
  renderSession();
}

/**
 * Diff line indices currently selected by the reader for partial accept or reject.
 * @type {Set<number>}
 */
const selectedDiffLines = new Set();

/** Updates the toolbar buttons that operate on selected diff lines. */
function updateDiffSelectionControls() {
  const count = selectedDiffLines.size;
  const acceptSelected = element("file-accept-selected");
  const rejectSelected = element("file-reject-selected");
  const hasSelection = count > 0;
  acceptSelected.hidden = !hasSelection;
  rejectSelected.hidden = !hasSelection;
  if (hasSelection) {
    const label = count === 1 ? "1 line" : `${count} lines`;
    acceptSelected.textContent = `Accept (${label})`;
    rejectSelected.textContent = `Reject (${label})`;
  }
}

/**
 * Draws the interactive diff view for a modified file review, allowing accept
 * or reject per line, per hunk, or across selected lines.
 * @param {string} text
 * @param {TextReview | undefined} review
 */
function renderFileBody(text, review) {
  const body = element("file-body");
  const canPreview = isPreviewableFile(openPane);
  const previewing = canPreview && filePreviewModes.get(openPane) === "preview";
  if (previewing) {
    if (isMarkdownFile(openPane)) {
      element("file-preview-markdown").replaceChildren(...markdownBlocks(text));
    } else if (isHtmlFile(openPane)) {
      /** @type {HTMLIFrameElement} */ (element("file-preview-html")).srcdoc = text;
    }
  }
  if (review === undefined || review.kind !== "modified" || review.before === undefined) {
    body.classList.remove("diff");
    body.textContent = text;
    selectedDiffLines.clear();
    updateDiffSelectionControls();
    return;
  }
  body.classList.add("diff");
  const rows = diffLines(review.before, text);
  const hunks = diffHunks(rows);

  const keep = new Set();
  if (rows.length > 400) {
    rows.forEach((row, index) => {
      if (row.kind === "same") return;
      for (let at = Math.max(0, index - 3); at <= Math.min(rows.length - 1, index + 3); at += 1) {
        keep.add(at);
      }
    });
  }

  /** @type {Map<number, import("./diff.js").DiffHunk>} */
  const hunkByFirstLine = new Map();
  for (const hunk of hunks) {
    const first = hunk.lineIndices[0];
    if (first !== undefined) hunkByFirstLine.set(first, hunk);
  }

  /** @type {HTMLElement[]} */
  const children = [];
  let skipped = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row === undefined) continue;

    if (rows.length > 400 && !keep.has(i)) {
      if (!skipped) {
        skipped = true;
        children.push(make("div", "diff-line skip", "…"));
      }
      continue;
    }
    skipped = false;

    const hunk = hunkByFirstLine.get(row.index);
    if (hunk !== undefined && hunks.length > 0) {
      const hunkHeader = make("div", "diff-hunk-header");
      const hunkTitle = make(
        "span",
        "diff-hunk-title",
        `Lines ${hunk.newStart}–${hunk.newStart + Math.max(0, hunk.newCount - 1)}`,
      );
      const hunkActions = make("span", "diff-hunk-actions");
      const hunkAccept = make("button", "diff-hunk-btn diff-hunk-accept", "Accept Hunk");
      hunkAccept.type = "button";
      hunkAccept.title = "Accept this group of changes";
      hunkAccept.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("accept", hunk.lineIndices);
      });

      const hunkReject = make("button", "diff-hunk-btn diff-hunk-reject", "Reject Hunk");
      hunkReject.type = "button";
      hunkReject.title = "Reject this group of changes";
      hunkReject.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("reject", hunk.lineIndices);
      });

      hunkActions.append(hunkAccept, hunkReject);
      hunkHeader.append(hunkTitle, hunkActions);
      children.push(hunkHeader);
    }

    if (row.kind === "same") {
      const lineDiv = make("div", "diff-line same");
      const gutter = make("span", "diff-gutter");
      const lineNum = make("span", "diff-num", String(row.newLine ?? row.oldLine ?? ""));
      gutter.append(lineNum);
      const textSpan = make("span", "diff-text", `  ${row.text}`);
      lineDiv.append(gutter, textSpan);
      children.push(lineDiv);
    } else if (row.kind === "add") {
      const lineDiv = make("div", "diff-line add");
      const gutter = make("span", "diff-gutter");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "diff-select";
      checkbox.title = "Select line for accept or reject";
      checkbox.checked = selectedDiffLines.has(row.index);
      checkbox.addEventListener("change", (e) => {
        e.stopPropagation();
        if (checkbox.checked) {
          selectedDiffLines.add(row.index);
        } else {
          selectedDiffLines.delete(row.index);
        }
        updateDiffSelectionControls();
      });

      const lineNum = make("span", "diff-num", String(row.newLine ?? ""));

      const actions = make("span", "diff-actions");
      const acceptBtn = make("button", "diff-btn diff-btn-accept", "✓");
      acceptBtn.type = "button";
      acceptBtn.title = "Accept this line";
      acceptBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("accept", [row.index]);
      });

      const rejectBtn = make("button", "diff-btn diff-btn-reject", "✕");
      rejectBtn.type = "button";
      rejectBtn.title = "Reject this line";
      rejectBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("reject", [row.index]);
      });

      actions.append(acceptBtn, rejectBtn);
      gutter.append(checkbox, lineNum, actions);
      const textSpan = make("span", "diff-text", `+ ${row.text}`);
      lineDiv.append(gutter, textSpan);
      children.push(lineDiv);
    } else if (row.kind === "del") {
      const lineDiv = make("div", "diff-line del");
      const gutter = make("span", "diff-gutter");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "diff-select";
      checkbox.title = "Select line for accept or reject";
      checkbox.checked = selectedDiffLines.has(row.index);
      checkbox.addEventListener("change", (e) => {
        e.stopPropagation();
        if (checkbox.checked) {
          selectedDiffLines.add(row.index);
        } else {
          selectedDiffLines.delete(row.index);
        }
        updateDiffSelectionControls();
      });

      const lineNum = make("span", "diff-num", String(row.oldLine ?? ""));

      const actions = make("span", "diff-actions");
      const acceptBtn = make("button", "diff-btn diff-btn-accept", "✓");
      acceptBtn.type = "button";
      acceptBtn.title = "Accept this deletion";
      acceptBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("accept", [row.index]);
      });

      const rejectBtn = make("button", "diff-btn diff-btn-reject", "✕");
      rejectBtn.type = "button";
      rejectBtn.title = "Reject this deletion (restore line)";
      rejectBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void decideOpenFile("reject", [row.index]);
      });

      actions.append(acceptBtn, rejectBtn);
      gutter.append(checkbox, lineNum, actions);
      const textSpan = make("span", "diff-text", `- ${row.text}`);
      lineDiv.append(gutter, textSpan);
      children.push(lineDiv);
    }
  }

  body.replaceChildren(...children);
  updateDiffSelectionControls();
}

/** @returns {HTMLTextAreaElement} */
function fileEditor() {
  const found = element("file-editor");
  if (!(found instanceof HTMLTextAreaElement))
    throw new Error("The file editor is not a text field.");
  return found;
}

/**
 * The subtab already names a file in this directory. The path line is kept
 * only when it says which folder the file is in.
 * @param {string} path
 */
function showFileName(path) {
  const named = element("file-path");
  const file = path.split("/").pop() ?? path;
  named.hidden = path === file;
  named.textContent = path;
}

/**
 * Shows Edit, or Save and Cancel, and Accept and Reject only while reading a review.
 * @param {string} path
 * @param {boolean} editing
 * @param {TextReview | undefined} review
 */
function showFileChrome(path, editing, review) {
  showFileName(path);
  element("file-kind").textContent = editing
    ? textLabel(path)
    : review === undefined
      ? textLabel(path)
      : review.kind === "created"
        ? "New file"
        : "Modified";
  const canPreview = isPreviewableFile(path);
  const previewing = canPreview && !editing && filePreviewModes.get(path) === "preview";
  element("file-preview-toggle").hidden = !canPreview || editing;
  element("file-preview-toggle").textContent = previewing ? "Source" : "Preview";
  element("file-edit").hidden = editing || previewing;
  element("file-wrap").hidden = !editing;
  element("file-save").hidden = !editing;
  element("file-cancel-edit").hidden = !editing;
  const reviewing = !editing && review !== undefined && watching !== undefined;
  element("file-accept").hidden = !reviewing;
  element("file-reject").hidden = !reviewing;
  element("file-accept").textContent = review?.kind === "modified" ? "Accept All" : "Accept";
  element("file-reject").textContent = review?.kind === "modified" ? "Reject All" : "Reject";
  updateDiffSelectionControls();
  element("file-body").hidden = editing || previewing;
  element("file-editor").hidden = !editing;
  element("file-preview-markdown").hidden = !previewing || !isMarkdownFile(path);
  element("file-preview-html").hidden = !previewing || !isHtmlFile(path);
}

/**
 * Puts the unsaved text of `path` in the editor.
 * @param {string} path
 */
function presentFileEditor(path) {
  const editor = fileEditor();
  const draft = fileDrafts.get(path) ?? "";
  if (editor.value !== draft) editor.value = draft;
  applyFileWrap();
  showFileChrome(
    path,
    true,
    reviewsOf().find((item) => item.path === path),
  );
  element("file-status").textContent = "";
}

/** Breaks long lines in the editor, or leaves each one on its own row. */
function applyFileWrap() {
  const editor = fileEditor();
  editor.classList.toggle("wrap", fileWrap);
  editor.wrap = fileWrap ? "soft" : "off";
  element("file-wrap").setAttribute("aria-pressed", fileWrap ? "true" : "false");
}

function toggleFileWrap() {
  fileWrap = !fileWrap;
  applyFileWrap();
}

/** Starts editing the file on show, from the text that was loaded. */
function beginFileEdit() {
  if (openPane === "notebook" || element("file-view").hidden) return;
  fileDrafts.set(openPane, fileSource);
  presentFileEditor(openPane);
  fileEditor().focus();
}

/** Drops the unsaved text and shows the file as it is on disk. */
function cancelFileEdit() {
  if (openPane === "notebook") return;
  fileDrafts.delete(openPane);
  void showFile(openPane);
}

/** Writes the editor's text over the file on show. */
async function saveFileEdit() {
  if (openPane === "notebook") return;
  const path = openPane;
  const text = fileEditor().value;
  fileDrafts.set(path, text);
  const plan = saveTextTab(
    openTextTabs,
    watching?.state.notebook,
    missingTextPaths,
    fileDrafts,
    path,
  );
  if (plan.write === undefined) return;
  const status = element("file-status");
  status.textContent = "Saving…";
  try {
    await post("/api/text", { path: plan.write.path, text: plan.write.text });
    fileDrafts.clear();
    for (const [key, value] of plan.drafts) fileDrafts.set(key, value);
    missingTextPaths = [...plan.missing];
    openTextTabs = plan.open;
    if (openPane !== path) return;
    fileSource = plan.write.text;
    status.textContent = "";
    void showFile(path);
    void refreshTree();
  } catch (cause) {
    if (openPane === path) status.textContent = `Could not save: ${describe(cause)}`;
  }
}

/**
 * The body of a tab whose file is not on disk. The words come from the tab module.
 * @param {string} path
 * @param {string} message
 */
function showMissingFile(path, message) {
  showFileName(path);
  const body = element("file-body");
  body.hidden = false;
  body.classList.remove("diff");
  body.textContent = message;
  element("file-editor").hidden = true;
  element("file-edit").hidden = true;
  element("file-wrap").hidden = true;
  element("file-save").hidden = true;
  element("file-cancel-edit").hidden = true;
  element("file-preview-markdown").hidden = true;
  element("file-preview-html").hidden = true;
  element("file-accept").hidden = true;
  element("file-reject").hidden = true;
  element("file-kind").textContent = textLabel(path);
  element("file-status").textContent = "";
  selectedDiffLines.clear();
  updateDiffSelectionControls();
}

/**
 * Draws the text file `path`, and Accept and Reject when a Run left it under review.
 * An edit in progress is left as the reader has it. A file that is not on disk
 * shows the tab module's body instead of stale contents.
 * @param {string} path
 */
async function showFile(path) {
  if (fileDrafts.has(path)) {
    presentFileEditor(path);
    const drawn = drawnTabs().find((tab) => tab.path === path);
    if (drawn?.marked && drawn.body !== undefined) element("file-status").textContent = drawn.body;
    if (editFileOnOpen === path) {
      editFileOnOpen = undefined;
      fileEditor().focus();
    }
    return;
  }
  const marked = drawnTabs().find((tab) => tab.path === path);
  if (marked?.marked === true && marked.body !== undefined) showMissingFile(path, marked.body);
  const load = ++fileLoad;
  const status = element("file-status");
  const review = reviewsOf().find((item) => item.path === path);
  const showingMissing = marked?.marked === true && marked.body !== undefined;
  if (!showingMissing) {
    showFileName(path);
    element("file-body").hidden = false;
    element("file-editor").hidden = true;
    element("file-edit").hidden = true;
    element("file-wrap").hidden = true;
    element("file-save").hidden = true;
    element("file-cancel-edit").hidden = true;
    element("file-preview-markdown").hidden = true;
    element("file-preview-html").hidden = true;
    element("file-kind").textContent =
      review === undefined ? textLabel(path) : review.kind === "created" ? "New file" : "Modified";
    element("file-accept").hidden = review === undefined || watching === undefined;
    element("file-reject").hidden = review === undefined || watching === undefined;
    element("file-accept").textContent = review?.kind === "modified" ? "Accept All" : "Accept";
    element("file-reject").textContent = review?.kind === "modified" ? "Reject All" : "Reject";
    selectedDiffLines.clear();
    updateDiffSelectionControls();
    status.textContent = "Loading…";
  }
  try {
    const response = await request(`/api/text?${new URLSearchParams({ path })}`);
    if (load !== fileLoad || openPane !== path || fileDrafts.has(path)) return;
    if (!response.ok) {
      if (editFileOnOpen === path) editFileOnOpen = undefined;
      if (response.status === 404) {
        const kept = fileDeleted(openTextTabs, missingTextPaths, path);
        if (kept.missing !== missingTextPaths) {
          openTextTabs = kept.open;
          missingTextPaths = [...kept.missing];
          renderSubtabs();
        }
        const again = drawnTextTabs(
          openTextTabs,
          watching?.state.notebook,
          missingTextPaths,
          fileDrafts,
        ).find((tab) => tab.path === path);
        showMissingFile(path, again?.body ?? "The file is not there.");
        return;
      }
      element("file-body").replaceChildren();
      element("file-edit").hidden = true;
      status.textContent = (await response.text()).trim();
      return;
    }
    const body = /** @type {{ path: string, text: string }} */ (await response.json());
    if (load !== fileLoad || openPane !== path || fileDrafts.has(path)) return;
    const returned = fileReturned(missingTextPaths, path, fileDrafts);
    if (returned !== missingTextPaths) {
      missingTextPaths = [...returned];
      renderSubtabs();
    }
    fileSource = body.text;
    status.textContent = "";
    if (editFileOnOpen === path) {
      editFileOnOpen = undefined;
      beginFileEdit();
      return;
    }
    if (!filePreviewModes.has(path) && isPreviewableFile(path)) {
      filePreviewModes.set(path, review?.kind === "modified" ? "source" : "preview");
    }
    showFileChrome(path, false, review);
    renderFileBody(body.text, review);
  } catch (cause) {
    if (load !== fileLoad) return;
    if (editFileOnOpen === path) editFileOnOpen = undefined;
    element("file-edit").hidden = true;
    status.textContent = describe(cause);
  }
}

/**
 * Keeps or puts back the text file on show, wholly or for specific lines.
 * @param {"accept" | "reject"} decision
 * @param {readonly number[]} [lines]
 */
async function decideOpenFile(decision, lines) {
  if (watching === undefined || openPane === "notebook") return;
  const path = openPane;
  const review = reviewsOf().find((item) => item.path === path);
  const status = element("file-status");
  status.textContent = "";
  try {
    const payload = lines !== undefined ? { path, decision, lines } : { path, decision };
    const response = await post(`/api/sessions/${watching.state.id}/text`, payload);
    const state = /** @type {NotebookSessionState} */ (await response.json());
    if (watching !== undefined && state.sequence >= watching.sequence) {
      watching.state = state;
      watching.sequence = state.sequence;
    }
    selectedDiffLines.clear();
    updateDiffSelectionControls();
    if (decision === "reject" && review?.kind === "created" && lines === undefined) {
      closeText(path);
    } else {
      renderSession();
      if (openPane === path) {
        void showFile(path);
      }
    }
    void refreshTree();
  } catch (cause) {
    status.textContent = `Could not ${decision} this file: ${describe(cause)}`;
  }
}

/**
 * The notebook path whose filename is being typed at the top of the page, so a
 * redraw leaves that field in place.
 * @type {string | undefined}
 */
let headingName;

/**
 * The path already names the file. A title that is only that name, with or
 * without its extension, is the same name twice, so only the path is shown.
 * The open notebook's filename is a control: double-clicking it edits the name.
 * @param {string} title
 * @param {string} path
 */
function showHeading(title, path) {
  const file = path.split("/").pop() ?? path;
  const stem = file.replace(/\.[^.]+$/, "");
  const folded = title.toLowerCase();
  const same =
    folded === file.toLowerCase() || folded === stem.toLowerCase() || folded === path.toLowerCase();
  const heading = element("title");
  heading.hidden = same;
  heading.textContent = same ? "" : title;
  const named = element("notebook");
  named.classList.toggle("sole", same && path !== "");
  if (headingName === path && named.querySelector("input.name-edit") !== null) return;
  if (headingName !== undefined && headingName !== path) {
    const pending = named.querySelector("input.name-edit");
    if (pending instanceof HTMLInputElement) pending.dataset.discard = "true";
    headingName = undefined;
  }
  named.replaceChildren(path === "" ? "" : notebookHeadingName(path));
}

/**
 * The filename at the top of an open notebook. Double-clicking it edits that name.
 * Any other path is only shown.
 * @param {string} path
 * @returns {HTMLElement}
 */
function notebookHeadingName(path) {
  if (watching?.state.notebook !== path) return octoName(path);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "name-edit";
  button.title = "Double-click to give this file a new name";
  button.append(octoName(path));
  button.addEventListener("dblclick", () => beginNotebookNameEdit());
  return button;
}

/**
 * Turns the open notebook's filename into a field. Enter, or leaving the
 * field, keeps the typed name. Escape leaves the old one.
 */
function beginNotebookNameEdit() {
  if (watching === undefined || headingName !== undefined) return;
  const path = watching.state.notebook;
  const title = watching.state.title;
  headingName = path;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "name-edit";
  input.value = path;
  input.spellcheck = false;
  input.setAttribute("aria-label", "File name");
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      input.dataset.discard = "true";
      input.blur();
    }
  });
  input.addEventListener("blur", () => {
    if (input.dataset.settled === "true") return;
    input.dataset.settled = "true";
    const discard = input.dataset.discard === "true";
    const given = input.value;
    // A redraw that already replaced this field set discard and cleared
    // `headingName` first, and it is still drawing. Restoring again from here
    // would run that redraw twice.
    const mine = headingName === path;
    if (mine) headingName = undefined;
    if (discard && !mine) return;
    if (watching !== undefined) showHeading(watching.state.title, watching.state.notebook);
    else showHeading(title, path);
    if (!discard) void renameTreeNotebook(path, given);
  });
  element("notebook").replaceChildren(input);
  input.focus();
  input.select();
}

/**
 * A star at the upper right of a Markdown name that is an octo notebook.
 * A normal Markdown file is drawn without one.
 * @returns {HTMLSpanElement}
 */
function octoMark() {
  const star = make("span", "octo-mark", "*");
  star.setAttribute("aria-hidden", "true");
  return star;
}

/**
 * `name`, with the notebook star at its upper right.
 * @param {string} name
 * @returns {HTMLSpanElement}
 */
function octoName(name) {
  const shown = make("span", "octo-name");
  shown.append(name, octoMark());
  return shown;
}

/** Timer updating running cell durations in real time. */
/** @type {ReturnType<typeof setInterval> | undefined} */
let runningCellTimer;

function syncRunningTimer() {
  const hasRunning = watching?.state.cells.some((c) => c.status === "running") ?? false;
  if (hasRunning && runningCellTimer === undefined) {
    runningCellTimer = setInterval(updateRunningDurations, 500);
  } else if (!hasRunning && runningCellTimer !== undefined) {
    clearInterval(runningCellTimer);
    runningCellTimer = undefined;
  }
}

function stopRunningTimer() {
  if (runningCellTimer !== undefined) {
    clearInterval(runningCellTimer);
    runningCellTimer = undefined;
  }
}

function updateRunningDurations() {
  if (watching === undefined) {
    stopRunningTimer();
    return;
  }
  for (const cell of watching.state.cells) {
    if (cell.status !== "running") continue;
    const time = cellRunningTime(cell);
    if (time === undefined) continue;

    // Update in author view
    const item = element("segments")?.querySelector(`[data-cell="${cell.id}"]`);
    if (item instanceof HTMLElement) {
      let durationSpan = item.querySelector(".cell-duration");
      if (durationSpan === null) {
        durationSpan = make("span", "cell-duration", time.text);
        const statusSpan = item.querySelector(".cell-status");
        if (statusSpan !== null) statusSpan.after(durationSpan);
      } else {
        durationSpan.textContent = time.text;
      }
      if (durationSpan instanceof HTMLElement) durationSpan.title = time.title;
    }

    // Update in run view
    const step = element("run-steps")?.querySelector(`[data-cell="${cell.id}"]`);
    if (step instanceof HTMLElement) {
      let durationSpan = step.querySelector(".run-step-duration");
      if (durationSpan === null) {
        durationSpan = make("span", "run-step-duration", time.text);
        const stateSpan = step.querySelector(".run-step-state");
        if (stateSpan !== null) stateSpan.after(durationSpan);
      } else {
        durationSpan.textContent = time.text;
      }
      if (durationSpan instanceof HTMLElement) durationSpan.title = time.title;
    }
  }
}

function renderSession() {
  if (watching === undefined) return;
  const { state } = watching;
  showHeading(state.title, state.notebook);
  const authoring = view === "author";
  const running = view === "run";
  const previewing = view === "preview";
  element("author-controls").hidden = !authoring || openPane !== "notebook";
  element("run-controls").hidden = !running;
  element("preview-controls").hidden = !previewing;
  element("view-controls").hidden = openPane !== "notebook";
  /** @type {HTMLAnchorElement} */ (element("to-run-view")).href = hashFor(state.notebook, "run");
  /** @type {HTMLAnchorElement} */ (element("to-preview-view")).href = hashFor(
    state.notebook,
    "preview",
  );
  /** @type {HTMLAnchorElement} */ (element("to-author-view")).href = hashFor(
    state.notebook,
    "author",
  );
  if (authoring) element("to-author-view").setAttribute("aria-current", "page");
  else element("to-author-view").removeAttribute("aria-current");
  if (running) element("to-run-view").setAttribute("aria-current", "page");
  else element("to-run-view").removeAttribute("aria-current");
  if (previewing) element("to-preview-view").setAttribute("aria-current", "page");
  else element("to-preview-view").removeAttribute("aria-current");
  element("run-view").hidden = !running || openPane !== "notebook";
  element("preview-view").hidden = !previewing || openPane !== "notebook";
  // While editing, Insert below on each cell adds the next one, so the pair
  // under the draft would repeat those two buttons.
  element("add-cells").hidden = !authoring || openPane !== "notebook" || draft !== undefined;
  element("file-view").hidden = openPane === "notebook";
  renderSubtabs();
  syncFoldAllButton();
  if (openPane !== "notebook") {
    element("segments").hidden = true;
    element("editor").hidden = true;
    element("run-view").hidden = true;
    element("preview-view").hidden = true;
    void showFile(openPane);
    return;
  }
  if (previewing) {
    element("segments").hidden = true;
    element("editor").hidden = true;
    renderNotebookPreview(state);
    return;
  }
  if (!authoring) {
    element("segments").hidden = true;
    element("editor").hidden = true;
    renderRunView(state);
    return;
  }
  /** @type {HTMLButtonElement} */ (element("run-all")).disabled = state.running;
  /** @type {HTMLButtonElement} */ (element("interrupt")).disabled = !state.running;
  const mode = /** @type {HTMLSelectElement} */ (element("notebook-mode"));
  fillModeSelect(mode, state.mode);
  mode.disabled = draft !== undefined;
  mode.title =
    draft !== undefined
      ? "Save or cancel the draft before choosing a mode."
      : "The mode this notebook runs in. Default uses pi's own settings.";
  const chosen = /** @type {HTMLButtonElement} */ (element("notebook-model"));
  chosen.textContent = "Model";
  chosen.title =
    draft !== undefined
      ? "Save or cancel the draft before choosing a model."
      : (state.model ?? "Choose a configured model for this notebook");
  chosen.disabled = draft !== undefined;
  element("edit").hidden = draft !== undefined;
  element("segments").hidden = draft !== undefined;
  element("editor").hidden = draft === undefined;
  // While the Notebook is being edited the draft is what is on the page; the
  // Cells are drawn again from the state once the editing is over.
  if (draft === undefined) element("segments").replaceChildren(...renderSegments(state));
  syncRunningTimer();
}

/**
 * Renders the notebook as a clean, single readable document.
 * @param {NotebookSessionState} state
 */
function renderNotebookPreview(state) {
  const container = element("preview-view");
  container.replaceChildren();

  const header = document.createElement("header");
  header.className = "preview-doc-header";
  const h1 = document.createElement("h1");
  h1.textContent = state.title;
  header.append(h1);

  if (state.model || state.mode) {
    const meta = document.createElement("p");
    meta.className = "preview-doc-meta hint";
    const parts = [];
    if (state.mode) parts.push(`Mode: ${state.mode}`);
    if (state.model) parts.push(`Model: ${state.model}`);
    meta.textContent = parts.join(" · ");
    header.append(meta);
  }
  container.append(header);

  for (const segment of state.segments) {
    if (segment.kind === "prose") {
      if (segment.text.trim() === "") continue;
      const proseDiv = make("div", "preview-prose");
      proseDiv.append(...markdownBlocks(segment.text));
      container.append(proseDiv);
      continue;
    }

    const cell = state.cells.find((c) => c.id === segment.id);
    if (cell === undefined) continue;

    const section = make("section", `preview-cell preview-cell-${cell.type}`);
    section.dataset.cell = cell.id;

    const cellHeader = make("div", "preview-cell-header");
    cellHeader.append(make("span", "preview-cell-id", cell.id), formatButton(cell.id));
    section.append(cellHeader);

    const format = cellFormat(cell.id);

    if (cell.type === "prompt") {
      if (cell.body.trim()) {
        const promptBlock = make("div", "preview-prompt");
        if (format === "markdown") {
          promptBlock.append(...markdownBlocks(cell.body));
        } else {
          promptBlock.append(make("pre", "preview-prompt-plain", cell.body));
        }
        section.append(promptBlock);
      }
      if (cell.thinking && cell.thinking.trim()) {
        const details = document.createElement("details");
        details.className = "preview-thinking";
        const summary = document.createElement("summary");
        summary.textContent = "Thought";
        details.append(summary);
        const thinkBody = make("div", "preview-thinking-body");
        thinkBody.textContent = cell.thinking;
        details.append(thinkBody);
        section.append(details);
      }
      if (cell.toolCalls && cell.toolCalls.length > 0) {
        const toolsContainer = make("div", "preview-tools");
        for (const call of cell.toolCalls) {
          const details = document.createElement("details");
          details.className = "cell-part tool-call" + (call.isError ? " failed" : "");
          const summary = document.createElement("summary");
          const nameSpan = make("span", "tool-name", call.name);
          summary.append(nameSpan);
          details.append(summary);
          if (call.input !== undefined && call.input !== null) {
            const preIn = make(
              "pre",
              "tool-input",
              typeof call.input === "string" ? call.input : JSON.stringify(call.input, null, 2),
            );
            details.append(preIn);
          }
          if (call.result !== undefined && call.result !== "") {
            const preOut = make("pre", "tool-result", call.result);
            details.append(preOut);
          }
          toolsContainer.append(details);
        }
        section.append(toolsContainer);
      }
      if (cell.text && cell.text.trim()) {
        const replyBlock = make("div", "preview-reply");
        if (format === "markdown") {
          replyBlock.append(...markdownBlocks(cell.text));
        } else {
          replyBlock.append(make("pre", "preview-reply-plain", cell.text));
        }
        section.append(replyBlock);
      }
      if (cell.artifacts && cell.artifacts.length > 0) {
        const artList = make("ul", "preview-artifacts");
        for (const art of cell.artifacts) {
          const li = document.createElement("li");
          const name = art.split("/").pop() ?? art;
          const ext = name.split(".").pop()?.toLowerCase();
          const artUrl = `/api/sessions/${encodeURIComponent(state.id)}/runs/${cell.run ?? "latest"}/${encodeURIComponent(art)}`;
          if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext ?? "")) {
            const img = document.createElement("img");
            img.src = artUrl;
            img.alt = name;
            li.append(img);
          } else {
            const a = document.createElement("a");
            a.href = artUrl;
            a.textContent = name;
            a.download = name;
            li.append(a);
          }
          artList.append(li);
        }
        section.append(artList);
      }
    } else if (cell.type === "bash") {
      const bashCmd = make("pre", "preview-bash", `$ ${cell.body.trim()}`);
      section.append(bashCmd);
      if (cell.text && cell.text.trim()) {
        if (format === "markdown") {
          const replyBlock = make("div", "preview-reply");
          replyBlock.append(...markdownBlocks(cell.text));
          section.append(replyBlock);
        } else {
          const out = make("pre", "preview-bash-output", cell.text);
          section.append(out);
        }
      }
      if (cell.error) {
        const err = make("pre", "preview-bash-error status error", cell.error);
        section.append(err);
      }
    }

    container.append(section);
  }
}

/**
 * Puts `cell`'s thought into the cell on the page, leaving a thought the
 * reader has collapsed closed. A thought read back from a Run Record — the
 * record keeps it apart from the reply — goes where the turn begins, since
 * that is where a turn's first thought sits.
 * @param {CellView} cell
 */
function showThinking(cell) {
  if (cell.thinking === undefined || cell.thinking === "") return;
  const stream = streamOf(cell.id);
  if (stream === null) return;
  const block = stream.querySelector(".cell-thinking");
  if (!(block instanceof HTMLDetailsElement)) {
    // The thought was not part of what the Cell began with, so it has no place
    // among the pieces on the page: it goes first, and every piece after it is
    // drawn again at the place it now holds.
    if (cell.parts === undefined) cell.parts = partsOf(cell);
    else if (!cell.parts.some((part) => part.kind === "thinking")) {
      cell.parts.unshift({ kind: "thinking", text: cell.thinking });
    }
    fillStream(stream, cell, { tools: stream.classList.contains("cell-stream") });
    return;
  }
  const pre = block.querySelector("pre");
  if (pre !== null) pre.textContent = cell.thinking;
}

/**
 * Cells whose session was asked for a thought the record did not keep. One
 * ask per cell per run, so a redraw does not ask again.
 * @type {Set<string>}
 */
const thinkingAsked = new Set();

/**
 * A finished prompt cell may have thought something its record did not keep.
 * Rounds reads that from the agent session; ask once and show the same text.
 * @param {CellView} cell
 */
function askForThinking(cell) {
  if (watching === undefined || cell.type !== "prompt" || cell.run === undefined) return;
  if (cell.status === "idle" || cell.status === "running") return;
  if (cell.thinking !== undefined && cell.thinking !== "") return;
  const session = watching.state.id;
  const run = cell.run;
  const key = `${session}\n${run}\n${cell.id}`;
  if (thinkingAsked.has(key)) return;
  thinkingAsked.add(key);
  void (async () => {
    try {
      const response = await request(
        `/api/sessions/${encodeURIComponent(session)}/cells/${encodeURIComponent(cell.id)}/rounds`,
      );
      if (!response.ok || watching === undefined || watching.state.id !== session) return;
      const value = /** @type {unknown} */ (await response.json());
      if (value === null || typeof value !== "object" || !("rounds" in value)) return;
      const rounds = Array.isArray(value.rounds) ? value.rounds : [];
      const thinking = rounds
        .map((round) => {
          if (round === null || typeof round !== "object") return "";
          if (!("thinking" in round) || typeof round.thinking !== "string") return "";
          if ("kind" in round && round.kind === "you") return "";
          return round.thinking;
        })
        .filter((text) => text !== "")
        .join("\n\n");
      if (thinking === "") return;
      const current = cellNamed(cell.id);
      if (current === undefined || current.run !== run || current.status === "running") return;
      if (current.thinking !== undefined && current.thinking !== "") return;
      current.thinking = thinking;
      showThinking(current);
    } catch {
      // The reply is already on the cell. Rounds remains the other way to read the thought.
    }
  })();
}

/**
 * Adds a fragment to the Cell's last piece of the turn when that piece is of
 * the same kind, and begins a new one otherwise: a reply that comes back after
 * a tool call was invoked is a piece of its own, and where it sits is the point.
 * @param {CellView} cell
 * @param {"text" | "thinking"} kind
 * @param {string} fragment
 */
function pushPart(cell, kind, fragment) {
  if (cell.parts === undefined) return;
  const last = cell.parts.at(-1);
  if (last !== undefined && last.kind === kind) last.text += fragment;
  else cell.parts.push({ kind, text: fragment });
}

/**
 * @param {string} id
 * @returns {CellView | undefined}
 */
const cellNamed = (id) => watching?.state.cells.find((cell) => cell.id === id);

/** @param {NotebookSessionEvent} event */
function apply(event) {
  if (watching === undefined) return;
  const { state } = watching;
  const status = element("session-status");
  // Where the page now stands, for the next reconnection to pick up from.
  watching.sequence = "sequence" in event ? event.sequence : event.session.sequence;

  switch (event.type) {
    case "notebook-session": {
      watching.state = event.session;
      const running = event.session.cells.find((cell) => cell.status === "running");
      if (running?.run !== undefined) watching.run = running.run;
      else delete watching.run;
      renderSession();
      if (running !== undefined) focusRunningPrompt(running.id);
      return;
    }
    case "run-started":
      state.running = true;
      watching.run = event.run;
      delete watching.refused;
      status.textContent = "";
      autoFollowAgent = true;
      renderSession();
      return;
    case "cell-started": {
      const cell = cellNamed(event.cell);
      if (cell !== undefined) {
        Object.assign(cell, {
          status: "running",
          text: "",
          toolCalls: [],
          parts: [],
          artifacts: [],
          startedAt: new Date().toISOString(),
        });
        delete cell.thinking;
        delete cell.error;
        delete cell.context;
        delete cell.duration;
        delete cell.endedAt;
        if (cell.type === "bash") cell.service = true;
        else delete cell.service;
        if (watching.run !== undefined) cell.run = watching.run;
      }
      renderSession();
      focusRunningPrompt(event.cell);
      return;
    }
    case "cell-text": {
      const cell = cellNamed(event.cell);
      if (cell !== undefined) {
        cell.text += event.text;
        pushPart(cell, "text", event.text);
      }
      appendText(event.cell, event.text);
      followLatestAgent(event.cell);
      return;
    }
    case "cell-thinking": {
      const cell = cellNamed(event.cell);
      if (cell !== undefined) {
        cell.thinking = `${cell.thinking ?? ""}${event.thinking}`;
        pushPart(cell, "thinking", event.thinking);
      }
      appendThinking(event.cell, event.thinking);
      followLatestAgent(event.cell);
      return;
    }
    case "cell-tool-call": {
      const cell = cellNamed(event.cell);
      if (cell !== undefined) applyToolCall(cell, event.call);
      if (event.call.id !== undefined) updateToolCall(event.cell, event.call);
      else appendToolCall(event.cell, event.call);
      followLatestAgent(event.cell);
      return;
    }
    case "cell-ended": {
      const cell = cellNamed(event.record.id);
      if (cell !== undefined) {
        cell.status = event.record.status;
        if (event.record.startedAt !== undefined) cell.startedAt = event.record.startedAt;
        else delete cell.startedAt;
        if (event.record.endedAt !== undefined) cell.endedAt = event.record.endedAt;
        else delete cell.endedAt;
        if (event.record.startedAt !== undefined && event.record.endedAt !== undefined) {
          cell.duration = Math.max(
            0,
            new Date(event.record.endedAt).getTime() - new Date(event.record.startedAt).getTime(),
          );
        } else {
          delete cell.duration;
        }
        cell.text = event.record.text ?? event.record.stdout ?? "";
        if (event.record.thinking !== undefined && event.record.thinking !== "")
          cell.thinking = event.record.thinking;
        else delete cell.thinking;
        cell.toolCalls = event.record.toolCalls ?? [];
        // A turn whose record kept none of what was streamed — an interrupted
        // one, whose half-reply is not kept — must not be drawn with it either.
        if (event.record.type === "bash") {
          cell.parts = cell.text === "" ? [] : [{ kind: "text", text: cell.text }];
        } else if (textOfParts(cell.parts ?? []) !== cell.text) {
          delete cell.parts;
        }
        cell.artifacts = event.record.artifacts;
        if (event.record.context !== undefined) cell.context = event.record.context;
        else delete cell.context;
        if (event.record.error !== undefined) cell.error = event.record.error;
        else delete cell.error;
        if (cell.type === "bash" && (event.record.servicePids?.length ?? 0) > 0)
          cell.service = true;
        else delete cell.service;
      }
      renderSession();
      if (event.record.id === currentRunningCellId) {
        followLatestAgent(event.record.id);
        currentRunningCellId = "";
      }
      return;
    }
    case "run-ended":
      state.running = false;
      delete watching.run;
      if (followRafId !== 0) {
        cancelAnimationFrame(followRafId);
        followRafId = 0;
      }
      currentRunningCellId = "";
      for (const id of event.record.stale) {
        const cell = cellNamed(id);
        if (cell !== undefined) cell.status = "stale";
      }
      // The files this Run created or changed are there to be accepted or
      // rejected, once the Run is over and the Notebook is what was on show.
      const firstReview = state.reviews?.[0];
      if (openPane === "notebook" && firstReview !== undefined) {
        openText(firstReview.path);
        void refreshTree();
        return;
      }
      renderSession();
      void refreshTree();
      return;
    case "text-changed":
      if (event.reviews.length === 0) delete state.reviews;
      else state.reviews = event.reviews;
      renderSession();
      void refreshTree();
      return;
    case "run-refused":
      state.running = false;
      delete watching.run;
      if (followRafId !== 0) {
        cancelAnimationFrame(followRafId);
        followRafId = 0;
      }
      currentRunningCellId = "";
      // The Author View shows the runner's words as they are; the Run View
      // says what they mean, and keeps them until the next Run starts.
      watching.refused = {
        error: event.error,
        ...(event.refusal !== undefined ? { refusal: event.refusal } : {}),
      };
      status.textContent = view === "author" ? event.error : "";
      renderSession();
      return;
    case "notebook-changed": {
      // Saved from here or elsewhere, or found changed on disk: what the
      // session holds now, which is what the next save is based on. A draft
      // on the page is left alone, since it is the author's work in progress.
      // A rename is the same event with a new path, and the address follows it.
      const moved = event.session.notebook !== asked;
      // An older snapshot must not wipe tool rows the page has already heard.
      // A snapshot that is current is the session the server sent.
      watching.state = adoptSnapshot(state, event.session);
      if (draft !== undefined && !draft.saving && draft.base !== event.session.revision) {
        element("editor-status").textContent =
          `${event.session.notebook} has changed since this draft was begun. Save to write over it, or cancel to see what it holds now.`;
      }
      renderSession();
      if (moved) {
        asked = event.session.notebook;
        const next = hashFor(event.session.notebook, view);
        if (location.hash !== next) location.hash = next;
        void refreshTree();
      }
      return;
    }
  }
}

/**
 * Stops the service a Bash Cell is running, or left running.
 * @param {string} cell
 * @returns {Promise<boolean>} whether the server accepted the stop
 */
async function stopCell(cell) {
  if (watching === undefined) return false;
  try {
    await post(
      `/api/sessions/${encodeURIComponent(watching.state.id)}/cells/${encodeURIComponent(cell)}/stop`,
    );
    return true;
  } catch (cause) {
    element("session-status").textContent = `Could not stop: ${describe(cause)}`;
    return false;
  }
}

/**
 * The button that stops a Cell's turn or a Bash Cell's service. `id` is the Cell's id.
 * @param {string} id
 * @returns {HTMLButtonElement}
 */
function serviceStopButton(id) {
  const cell = cellNamed(id);
  const isRunning = cell?.status === "running";
  const title = isRunning ? `Stop ${id}` : `Stop the service ${id} is running`;
  const button = symbolButton("cell-stop", title, stopIcon());
  button.addEventListener("click", () => {
    button.disabled = true;
    void stopCell(id).then((stopped) => {
      // The notebook view is drawn again from the session. The editor is not,
      // so the button leaves once the stop has been accepted.
      if (stopped) button.remove();
      else button.disabled = false;
    });
  });
  return button;
}

/**
 * Runs the Cells named, or the whole Notebook when none are; either carries on
 * from the Run before. The session says it is running as soon as it has taken
 * the request, and the page says so with it: the Run names itself over the
 * socket only once the agent is set up, which with a real one is a moment.
 * The answer and the socket are two connections, though, and a Run short
 * enough may have begun and ended over the socket before the answer arrives;
 * the answer says which event the session stood at, and is taken at its word
 * only when the page has heard nothing since. The Inputs' values are given as
 * typed; the server reads them, and refuses the Run with what is wrong with
 * them when something is.
 * @param {string[]} [cells]
 * @param {Record<string, string>} [inputs]
 */
async function startRun(cells, inputs) {
  if (watching === undefined) return;
  autoFollowAgent = true;
  const { state } = watching;
  try {
    const answered = /** @type {NotebookSessionState} */ (
      await (
        await post(`/api/sessions/${state.id}/run`, {
          ...(cells !== undefined ? { cells } : {}),
          ...(inputs !== undefined ? { inputs } : {}),
        })
      ).json()
    );
    if (watching?.state === state && watching.sequence === answered.sequence) {
      state.running = answered.running;
      renderSession();
    }
  } catch (cause) {
    element("session-status").textContent = `Could not run: ${describe(cause)}`;
  }
}

async function interrupt() {
  if (watching === undefined) return;
  try {
    await post(`/api/sessions/${watching.state.id}/interrupt`);
  } catch (cause) {
    element("session-status").textContent = `Could not interrupt: ${describe(cause)}`;
  }
}

/**
 * The Notebook as it is being edited: each field as typed, so a half-written
 * `uses` or timeout is kept as text until the save, when the server reads it
 * and says what it makes of it. A body is content, without the line ending
 * that closes it, which is the fence's to supply.
 * @typedef {{
 *   kind: "cell",
 *   id: string,
 *   type: "prompt" | "bash",
 *   body: string,
 *   uses: string,
 *   isolated: boolean,
 *   approach: "agent" | "plan" | "ask",
 *   model: string,
 *   thinking: string,
 *   timeout: string,
 *   folded: boolean,
 * }} DraftCell
 * @typedef {{ kind: "prose", text: string, folded: boolean }} DraftProse
 * @typedef {DraftCell | DraftProse} DraftSegment
 * @typedef {{
 *   base: string,
 *   frontmatter: string,
 *   segments: DraftSegment[],
 *   saving: boolean,
 * }} Draft
 */

/** The draft being edited, when the page is in its edit mode. */
/** @type {Draft | undefined} */
let draft;

/**
 * Configured models (`provider/id`) for the cell model list, once loaded for
 * the draft that is open. Undefined until that load finishes.
 * @type {string[] | undefined}
 */
let cellModels;

/** Which load of that list is current, so a slower answer cannot replace a newer one. */
let cellModelLoad = 0;

/**
 * A draft of the Notebook as the session holds it.
 * @param {NotebookSessionState} state
 * @returns {Draft}
 */
function draftOf(state) {
  return {
    base: state.revision,
    frontmatter: state.frontmatter ?? "",
    segments: draftSegments(state),
    saving: false,
  };
}

/**
 * The notebook's pieces as the form edits them. Each starts collapsed, and
 * is open when the reader had expanded it.
 * @param {NotebookSessionState} state
 * @returns {DraftSegment[]}
 */
function draftSegments(state) {
  /** @type {DraftSegment[]} */
  const segments = [];
  for (const segment of state.segments) {
    if (segment.kind === "prose") {
      segments.push({
        kind: "prose",
        text: segment.text,
        folded: isFolded(proseFoldKey(segments.length)),
      });
      continue;
    }
    const cell = state.cells.find((candidate) => candidate.id === segment.id);
    if (cell === undefined) continue;
    segments.push({
      kind: "cell",
      id: cell.id,
      type: cell.type,
      body: cell.body.replace(/\r?\n$/, ""),
      uses: cell.uses.join(", "),
      isolated: cell.isolated,
      approach: cell.approach === "plan" || cell.approach === "ask" ? cell.approach : "agent",
      model: cell.model ?? "",
      thinking: cell.thinkingLevel ?? "",
      timeout: cell.timeout === undefined ? "" : formatDuration(cell.timeout),
      folded: isFolded(cellFoldKey(cell.id)),
    });
  }
  return segments;
}

/**
 * Writes the draft's expanded pieces back onto the open notebook, in the
 * order the draft will save them. A collapsed piece is remembered by being
 * left out. A cell with no id yet has nothing to remember it by until it is
 * given one, so it stays collapsed.
 */
function syncDraftFolds() {
  if (draft === undefined) return;
  const opened = openedForNotebook();
  opened.clear();
  draft.segments.forEach((segment, index) => {
    if (segment.folded) return;
    if (segment.kind === "prose") opened.add(proseFoldKey(index));
    else if (segment.id.trim() !== "") opened.add(cellFoldKey(segment.id.trim()));
  });
}

/**
 * Collapses or expands a prompt cell, bash cell, or prose block in the draft.
 * The piece remembers it, so a later redraw of the form keeps it.
 * @param {DraftSegment} segment
 */
function draftFoldButton(segment) {
  const name = () => (segment.kind === "cell" ? `this ${segment.type} cell` : "this prose");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "fold-toggle";
  const retitle = () => {
    // A right arrow while folded, a down arrow while open: the same weight as
    // the move buttons beside it, so the mark is not a pale speck.
    button.textContent = segment.folded ? "▸" : "▾";
    button.setAttribute("aria-expanded", segment.folded ? "false" : "true");
    button.title = `${segment.folded ? "Expand" : "Collapse"} ${name()}`;
    button.setAttribute("aria-label", button.title);
  };
  retitle();
  button.addEventListener("click", () => {
    segment.folded = !segment.folded;
    const card = button.closest(".draft-segment");
    if (card instanceof HTMLElement) {
      card.classList.toggle("folded", segment.folded);
      const preview = card.querySelector(".fold-preview");
      if (preview !== null) {
        preview.textContent = foldPreview(segment.kind === "cell" ? segment.body : segment.text);
      }
      const sidebar = card.querySelector(".cell-sidebar");
      if (sidebar instanceof HTMLElement) {
        sidebar.title = `Double-click to ${segment.folded ? "expand" : "collapse"} ${name()}`;
      }
    }
    retitle();
    syncFoldAllButton();
  });
  return button;
}

/**
 * The draft as the server takes it: the fields as the format spells them, an
 * empty one left out rather than sent as empty — the frontmatter among them,
 * so clearing its field is how it is removed.
 * @param {Draft} edited
 */
function saveRequestOf(edited) {
  return {
    base: edited.base,
    ...(edited.frontmatter === "" ? {} : { frontmatter: edited.frontmatter }),
    segments: edited.segments.map((segment) => {
      if (segment.kind === "prose") return { kind: "prose", text: segment.text };
      const model = segment.model.trim();
      const timeout = segment.timeout.trim();
      return {
        kind: "cell",
        id: segment.id.trim(),
        type: segment.type,
        body: segment.body,
        uses: segment.uses
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name !== ""),
        isolated: segment.isolated,
        ...(segment.type === "prompt" && segment.approach !== "agent"
          ? { approach: segment.approach }
          : {}),
        ...(model === "" ? {} : { model }),
        ...(segment.type === "prompt" && segment.thinking !== undefined && segment.thinking !== ""
          ? { thinking: segment.thinking }
          : {}),
        ...(timeout === "" ? {} : { timeout }),
      };
    }),
  };
}

/**
 * A text field sized to what it holds, bound to one string of the draft.
 * @param {string} value
 * @param {(value: string) => void} set
 * @param {string} [placeholder]
 */
function textarea(value, set, placeholder) {
  const field = document.createElement("textarea");
  field.value = value;
  field.rows = Math.max(3, value.split("\n").length + 1);
  if (placeholder !== undefined) field.placeholder = placeholder;
  field.addEventListener("input", () => {
    set(field.value);
    field.rows = Math.max(3, field.value.split("\n").length + 1);
  });
  return field;
}

/** @typedef {{ name: string, description: string, scope: "global" | "local" }} InstalledSkill */

/** How many skill menus this page has drawn, so each has its own id. */
let skillMenus = 0;

/**
 * The `/command` the caret is inside, when one is being typed. The token
 * begins at the start of the text or after whitespace, and runs to the next
 * whitespace, caret or not.
 * @param {HTMLTextAreaElement} field
 * @returns {{ start: number, end: number, query: string } | undefined}
 */
function slashToken(field) {
  if (field.selectionStart !== field.selectionEnd) return undefined;
  const caret = field.selectionStart;
  const value = field.value;
  const upTo = value.slice(0, caret);
  const matched = /(?:^|\s)(\/[^\s]*)$/.exec(upTo);
  const token = matched?.[1];
  if (token === undefined) return undefined;
  const start = upTo.length - token.length;
  const tail = /^[^\s]*/.exec(value.slice(caret))?.[0] ?? "";
  return { start, end: caret + tail.length, query: value.slice(start + 1, caret + tail.length) };
}

/**
 * Whether `body` is the skill command, with nothing before it. Pi expands
 * `/skill:name` only then, so a slash typed into a longer prompt is filled in
 * and left for the author to run.
 * @param {string} body
 * @param {string} command
 */
function invokesSkill(body, command) {
  const trimmed = body.trim();
  return (
    trimmed === command || trimmed.startsWith(`${command} `) || trimmed.startsWith(`${command}\n`)
  );
}

/**
 * Skills installed for the user and for the Notebook open now.
 * @returns {Promise<InstalledSkill[]>}
 */
async function fetchInstalledSkills() {
  const notebook = watching?.state.notebook;
  const path =
    notebook === undefined ? "/api/skills" : `/api/skills?notebook=${encodeURIComponent(notebook)}`;
  const response = await request(path);
  if (!response.ok) {
    throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
  }
  const listed = /** @type {{ skills: InstalledSkill[] }} */ (await response.json());
  return listed.skills;
}

/**
 * The prompt's body, with a menu of installed Skills that opens when `/` is
 * typed. Choosing one writes `/skill:name` over the token, and runs the Cell
 * when that command is the whole prompt.
 * @param {HTMLTextAreaElement} field
 * @param {DraftCell} cell
 */
function attachSkillMenu(field, cell) {
  const wrap = field.parentElement;
  if (wrap === null) return;
  const menu = make("ul", "skill-menu");
  menu.id = `skill-menu-${(skillMenus += 1)}`;
  menu.hidden = true;
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "Installed skills");
  field.setAttribute("aria-autocomplete", "list");
  field.setAttribute("aria-controls", menu.id);
  field.setAttribute("aria-expanded", "false");
  wrap.append(menu);
  // A press in the menu must not move focus out of the prompt, or the menu
  // would close before the choice was taken.
  menu.addEventListener("mousedown", (event) => event.preventDefault());

  let writing = false;
  let fetching = false;
  let generation = 0;
  /** @type {InstalledSkill[] | undefined} */
  let loaded;
  let query = "";
  let highlighted = 0;

  const choices = () =>
    [...menu.querySelectorAll("button.skill-choice")].filter(
      (button) => button instanceof HTMLButtonElement,
    );

  /** @param {number} index */
  const mark = (index) => {
    const buttons = choices();
    if (buttons.length === 0) return;
    highlighted = (index + buttons.length) % buttons.length;
    buttons.forEach((button, at) => {
      const on = at === highlighted;
      button.setAttribute("aria-selected", on ? "true" : "false");
      if (on) button.scrollIntoView({ block: "nearest" });
    });
  };

  const close = () => {
    generation += 1;
    fetching = false;
    loaded = undefined;
    menu.hidden = true;
    menu.replaceChildren();
    if (!wrap.querySelector(".skill-menu:not([hidden])")) wrap.classList.remove("open");
    field.setAttribute("aria-expanded", "false");
  };

  /**
   * @param {InstalledSkill} skill
   */
  const choose = (skill) => {
    const token = slashToken(field);
    if (token === undefined) return;
    const command = `/skill:${skill.name}`;
    const next = `${field.value.slice(0, token.start)}${command}${field.value.slice(token.end)}`;
    writing = true;
    field.value = next;
    const caret = token.start + command.length;
    field.selectionStart = caret;
    field.selectionEnd = caret;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    writing = false;
    close();
    if (cell.type === "prompt" && invokesSkill(next, command)) void runDraftCell(cell);
  };

  /**
   * @param {string} [status]
   */
  const draw = (status) => {
    menu.replaceChildren();
    field.setAttribute("aria-expanded", "true");
    wrap.classList.add("open");
    menu.hidden = false;
    if (status !== undefined) {
      menu.append(make("li", "skill-status", status));
      return;
    }
    const needle = query.replace(/^skill:/i, "").toLowerCase();
    const matched = (loaded ?? []).filter(
      (skill) =>
        needle === "" ||
        skill.name.toLowerCase().includes(needle) ||
        skill.description.toLowerCase().includes(needle),
    );
    if (matched.length === 0) {
      menu.append(
        make(
          "li",
          "skill-status",
          loaded === undefined ? "Looking for skills…" : "No skill matches.",
        ),
      );
      return;
    }
    /**
     * @param {string} label
     * @param {InstalledSkill[]} skills
     */
    const group = (label, skills) => {
      if (skills.length === 0) return;
      menu.append(make("li", "skill-scope", label));
      for (const skill of skills) {
        const item = make("li", "skill-item");
        const button = make("button", "skill-choice");
        button.type = "button";
        button.setAttribute("role", "option");
        button.dataset.skill = skill.name;
        button.title = skill.description;
        button.append(
          make("span", "skill-name", skill.name),
          make("span", "skill-description", skill.description),
        );
        button.addEventListener("mousedown", (event) => {
          event.preventDefault();
          choose(skill);
        });
        item.append(button);
        menu.append(item);
      }
    };
    group(
      "Local",
      matched.filter((skill) => skill.scope === "local"),
    );
    group(
      "Global",
      matched.filter((skill) => skill.scope === "global"),
    );
    mark(0);
  };

  const refresh = () => {
    if (writing) return;
    const token = slashToken(field);
    if (token === undefined || cell.type !== "prompt") {
      if (!menu.hidden) close();
      return;
    }
    query = token.query;
    if (loaded !== undefined) {
      draw();
      return;
    }
    if (fetching) return;
    fetching = true;
    const ticket = generation;
    draw("Looking for skills…");
    void fetchInstalledSkills()
      .then((skills) => {
        if (ticket !== generation) return;
        loaded = skills;
        draw();
      })
      .catch((cause) => {
        if (ticket !== generation) return;
        draw(describe(cause));
      })
      .finally(() => {
        if (ticket === generation) fetching = false;
      });
  };

  field.addEventListener("input", refresh);
  field.addEventListener("keydown", (event) => {
    if (menu.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    const buttons = choices();
    if (buttons.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      mark(highlighted + (event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
      event.preventDefault();
      const button = buttons[highlighted];
      const skill = (loaded ?? []).find((candidate) => candidate.name === button?.dataset.skill);
      if (skill !== undefined) choose(skill);
    }
  });
  field.addEventListener("blur", () => {
    if (!menu.hidden) close();
  });
}

/** What an empty prompt says before anything is typed. */
const PROMPT_PLACEHOLDER = "/ for a skill, @ for a file, or paste a graph/screenshot/slide.";

/**
 * The `@file` the caret is inside, when one is being typed. The token begins
 * at the start of the text or after whitespace, the same way a `/skill` does.
 * @param {HTMLTextAreaElement} field
 * @returns {{ start: number, end: number, query: string } | undefined}
 */
function atToken(field) {
  if (field.selectionStart !== field.selectionEnd) return undefined;
  const caret = field.selectionStart;
  const value = field.value;
  const upTo = value.slice(0, caret);
  const matched = /(?:^|\s)(@[^\s]*)$/.exec(upTo);
  const token = matched?.[1];
  if (token === undefined) return undefined;
  const start = upTo.length - token.length;
  const tail = /^[^\s]*/.exec(value.slice(caret))?.[0] ?? "";
  return { start, end: caret + tail.length, query: value.slice(start + 1, caret + tail.length) };
}

/**
 * Every file under the served directory, folders omitted. The tree is the same
 * one the sidebar draws, so a skipped directory is skipped here too.
 * @param {TreeNode[]} nodes
 * @param {TreeNode[]} found
 * @returns {TreeNode[]}
 */
function filesIn(nodes, found = []) {
  for (const node of nodes) {
    if (node.kind === "directory") filesIn(node.children, found);
    else found.push(node);
  }
  return found;
}

/**
 * How a chosen file is written into the prompt. A path with a space is quoted,
 * so the mention stays one token.
 * @param {string} path
 */
function fileMention(path) {
  return path.includes(" ") ? `@"${path}"` : `@${path}`;
}

/**
 * The prompt's body, with a menu of files that opens when `@` is typed.
 * Choosing one writes that file's path over the token.
 * @param {HTMLTextAreaElement} field
 * @param {DraftCell} cell
 */
function attachFileMenu(field, cell) {
  const wrap = field.parentElement;
  if (wrap === null) return;
  const menu = make("ul", "skill-menu");
  menu.id = `file-menu-${(skillMenus += 1)}`;
  menu.hidden = true;
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "Files");
  field.setAttribute(
    "aria-controls",
    `${field.getAttribute("aria-controls") ?? ""} ${menu.id}`.trim(),
  );
  wrap.append(menu);
  menu.addEventListener("mousedown", (event) => event.preventDefault());

  let writing = false;
  let fetching = false;
  let generation = 0;
  /** @type {TreeNode[] | undefined} */
  let loaded;
  let query = "";
  let highlighted = 0;

  const choices = () =>
    [...menu.querySelectorAll("button.skill-choice")].filter(
      (button) => button instanceof HTMLButtonElement,
    );

  /** @param {number} index */
  const mark = (index) => {
    const buttons = choices();
    if (buttons.length === 0) return;
    highlighted = (index + buttons.length) % buttons.length;
    buttons.forEach((button, at) => {
      const on = at === highlighted;
      button.setAttribute("aria-selected", on ? "true" : "false");
      if (on) button.scrollIntoView({ block: "nearest" });
    });
  };

  const close = () => {
    generation += 1;
    fetching = false;
    loaded = undefined;
    menu.hidden = true;
    menu.replaceChildren();
    if (!wrap.querySelector(".skill-menu:not([hidden])")) wrap.classList.remove("open");
    const other = wrap.querySelector(".skill-menu:not([hidden])");
    field.setAttribute("aria-expanded", other === null ? "false" : "true");
  };

  /** @param {TreeNode} file */
  const choose = (file) => {
    const token = atToken(field);
    if (token === undefined) return;
    const mention = fileMention(file.path);
    const next = `${field.value.slice(0, token.start)}${mention} ${field.value.slice(token.end)}`;
    writing = true;
    field.value = next;
    const caret = token.start + mention.length + 1;
    field.selectionStart = caret;
    field.selectionEnd = caret;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    writing = false;
    close();
  };

  /** @param {string} [status] */
  const draw = (status) => {
    menu.replaceChildren();
    field.setAttribute("aria-expanded", "true");
    wrap.classList.add("open");
    menu.hidden = false;
    if (status !== undefined) {
      menu.append(make("li", "skill-status", status));
      return;
    }
    const needle = query.toLowerCase();
    const matched = (loaded ?? []).filter(
      (file) =>
        needle === "" ||
        file.name.toLowerCase().includes(needle) ||
        file.path.toLowerCase().includes(needle),
    );
    if (matched.length === 0) {
      menu.append(
        make(
          "li",
          "skill-status",
          loaded === undefined ? "Looking for files…" : "No file matches.",
        ),
      );
      return;
    }
    const shown = matched.slice(0, 40);
    for (const file of shown) {
      const item = make("li", "skill-item");
      const button = make("button", "skill-choice");
      button.type = "button";
      button.setAttribute("role", "option");
      button.dataset.file = file.path;
      button.title = file.path;
      button.append(make("span", "skill-name", file.path));
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        choose(file);
      });
      item.append(button);
      menu.append(item);
    }
    if (matched.length > shown.length) {
      menu.append(make("li", "skill-status", "Keep typing to narrow the list."));
    }
    mark(0);
  };

  const refresh = () => {
    if (writing) return;
    const token = atToken(field);
    if (token === undefined || cell.type !== "prompt") {
      if (!menu.hidden) close();
      return;
    }
    query = token.query;
    if (loaded !== undefined) {
      draw();
      return;
    }
    if (fetching) return;
    fetching = true;
    const ticket = generation;
    draw("Looking for files…");
    void fetchTree()
      .then((tree) => {
        if (ticket !== generation) return;
        loaded = filesIn(tree.entries);
        draw();
      })
      .catch((cause) => {
        if (ticket !== generation) return;
        draw(describe(cause));
      })
      .finally(() => {
        if (ticket === generation) fetching = false;
      });
  };

  field.addEventListener("input", refresh);
  field.addEventListener("keydown", (event) => {
    if (menu.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    const buttons = choices();
    if (buttons.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      mark(highlighted + (event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
      event.preventDefault();
      const button = buttons[highlighted];
      const file = (loaded ?? []).find((candidate) => candidate.path === button?.dataset.file);
      if (file !== undefined) choose(file);
    }
  });
  field.addEventListener("blur", () => {
    if (!menu.hidden) close();
  });
}

/**
 * A Cell's body. A Prompt Cell offers installed skills when `/` is typed, and
 * the directory's files when `@` is typed.
 * @param {DraftCell} cell
 */
function cellBody(cell) {
  const { text: initialText, images: initialImages } = parsePromptAndImages(cell.body);
  let currentImages = [...initialImages];

  const field = textarea(
    cell.type === "bash" ? cell.body : initialText,
    (value) => {
      cell.body = cell.type === "prompt" ? combinePromptAndImages(value, currentImages) : value;
    },
    cell.type === "bash" ? "A shell command" : PROMPT_PLACEHOLDER,
  );
  const wrap = make("div", "skill-field");
  wrap.append(field);
  attachSkillMenu(field, cell);
  attachFileMenu(field, cell);
  attachImagePaste(field, cell, wrap, currentImages, (newImages) => {
    currentImages = newImages;
    cell.body = combinePromptAndImages(field.value, currentImages);
  });
  return wrap;
}

/**
 * A one-line field bound to one string of the draft.
 * @param {string} label
 * @param {string} value
 * @param {(value: string) => void} set
 * @param {string} [className]
 */
function field(label, value, set, className) {
  const wrapper = document.createElement("label");
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  if (className !== undefined) input.className = className;
  input.addEventListener("input", () => set(input.value));
  wrapper.append(label, input);
  return wrapper;
}

/** A Cell id no Cell of the draft has yet. */
function freshId() {
  const segments = draft?.segments ?? watching?.state.segments ?? [];
  const cells = watching?.state.cells ?? [];
  const taken = new Set([
    ...segments.flatMap((segment) => (segment.kind === "cell" ? [segment.id] : [])),
    ...cells.map((c) => c.id),
    ...(pendingNewCell !== undefined ? [pendingNewCell.id] : []),
  ]);
  let count = taken.size + 1;
  while (taken.has(`cell-${count}`)) count += 1;
  return `cell-${count}`;
}

/**
 * A Cell with nothing in it yet, to go after `before`, with a blank line ahead
 * of it when that is another Cell, so the two fences do not abut.
 * @param {"prompt" | "bash"} type
 * @param {DraftSegment | undefined} before
 * @returns {DraftSegment[]}
 */
function blankCell(type, before) {
  /** @type {DraftCell} */
  const cell = {
    kind: "cell",
    id: freshId(),
    type,
    body: "",
    uses: "",
    isolated: false,
    approach: "agent",
    model: "",
    thinking: "",
    timeout: "",
    folded: false,
  };
  return before?.kind === "cell" ? [{ kind: "prose", text: "\n", folded: true }, cell] : [cell];
}

/**
 * Adds an empty Cell at the end of the Notebook, beginning the editing when it
 * has not begun, and puts the cursor in it.
 * @param {"prompt" | "bash"} type
 */
function addCell(type) {
  if (watching === undefined) return;
  if (draft === undefined) beginEditing();
  const segments = draft?.segments;
  if (segments === undefined) return;
  segments.push(...blankCell(type, segments.at(-1)));
  renderEditor();
  focusSegment(segments.length - 1);
}

/**
 * Puts the cursor in the text of the draft's segment at `at`, and brings it into view.
 * @param {number} at
 */
function focusSegment(at) {
  const body = element("draft").querySelector(".segments")?.children[at]?.querySelector("textarea");
  if (body === null || body === undefined) return;
  body.focus();
  body.scrollIntoView({ block: "center" });
}

/**
 * The row that adds a segment after position `at` — before everything when
 * `at` is -1 — and the ways to move and remove the segment it is under.
 * @param {number} at
 */
function actionsFor(at) {
  const actions = make("div", "draft-actions");
  const segments = draft?.segments ?? [];

  /**
   * @param {string} label
   * @param {() => void} act
   * @param {boolean} [disabled]
   */
  const button = (label, act, disabled = false) => {
    const made = make("button", "", label);
    made.type = "button";
    made.disabled = disabled;
    made.addEventListener("click", () => {
      act();
      renderEditor();
    });
    return made;
  };

  if (at >= 0) {
    const segment = segments[at];
    if (segment !== undefined) actions.append(draftFoldButton(segment));
    actions.append(
      button("↑", () => swap(at, at - 1), at === 0),
      button("↓", () => swap(at, at + 1), at === segments.length - 1),
      button("Remove", () => segments.splice(at, 1)),
    );
    // The same Run a Cell has when it is not being edited. The draft is saved
    // first, so the command just typed is what runs.
    if (segment?.kind === "cell") {
      const cell = segment;
      const live = watching?.state.cells.find((item) => item.id === cell.id.trim());
      if (live?.service === true || live?.status === "running")
        actions.append(serviceStopButton(live.id));
      actions.append(
        button(
          "Run",
          () => void runDraftCell(cell),
          watching?.state.running === true || draft?.saving === true,
        ),
      );
      actions.append(
        copyButton(() => {
          const replied = watching?.state.cells.find((item) => item.id === cell.id.trim());
          return cellCopy(cell.body, replied?.text ?? "");
        }, false),
      );
    }
  }

  /** @param {DraftSegment[]} added */
  const insert = (added) => segments.splice(at + 1, 0, ...added);
  const inserts = make("span", "draft-insert", at >= 0 ? "Insert below:" : "Insert at the top:");
  inserts.append(
    button("prompt cell", () => insert(blankCell("prompt", segments[at]))),
    button("bash cell", () => insert(blankCell("bash", segments[at]))),
    button("prose", () => insert([{ kind: "prose", text: "\n", folded: false }])),
  );
  actions.append(inserts);
  return actions;
}

/**
 * Trades the segments at two positions, when both are there.
 * @param {number} from
 * @param {number} to
 */
function swap(from, to) {
  const segments = draft?.segments;
  if (segments === undefined || to < 0 || to >= segments.length) return;
  const a = segments[from];
  const b = segments[to];
  if (a === undefined || b === undefined) return;
  segments[from] = b;
  segments[to] = a;
}

/**
 * Editable declaration controls for a cell (type, approach, id, uses, isolated, model, timeout).
 * @param {DraftCell} cell
 * @param {() => void} [onTypeChange]
 * @returns {HTMLDivElement}
 */
function renderCellDeclaration(cell, onTypeChange) {
  const declaration = make("div", "draft-declaration");

  const type = document.createElement("select");
  for (const option of ["prompt", "bash"]) {
    const choice = document.createElement("option");
    choice.value = option;
    choice.textContent = option;
    choice.selected = cell.type === option;
    type.append(choice);
  }

  const modeLabel = document.createElement("label");
  const mode = document.createElement("select");
  mode.className = "draft-mode";
  mode.title =
    "How this prompt cell takes its turn. Agent uses the notebook's tools. Plan reads and replies with a plan. Ask answers without tools. None of these is a sandbox.";
  /** @type {readonly (readonly [string, string])[]} */
  const modes = [
    ["agent", "Agent"],
    ["plan", "Plan"],
    ["ask", "Ask"],
  ];
  for (const [value, label] of modes) {
    const choice = document.createElement("option");
    choice.value = value;
    choice.textContent = label;
    choice.selected = cell.approach === value;
    mode.append(choice);
  }
  mode.addEventListener("change", () => {
    cell.approach = mode.value === "plan" || mode.value === "ask" ? mode.value : "agent";
  });
  modeLabel.append("approach", mode);
  modeLabel.hidden = cell.type !== "prompt";

  const thinkingLabel = document.createElement("label");
  const thinking = document.createElement("select");
  thinking.className = "draft-thinking";
  thinking.title =
    "The thinking level for this prompt cell. The default inherits the notebook's or pi's setting.";
  /** @type {readonly (readonly [string, string])[]} */
  const thinkingChoices = [
    ["", "default"],
    ["off", "off"],
    ["minimal", "minimal"],
    ["low", "low"],
    ["medium", "medium"],
    ["high", "high"],
    ["xhigh", "xhigh"],
    ["max", "max"],
  ];
  for (const [val, lbl] of thinkingChoices) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = lbl;
    opt.selected = (cell.thinking ?? "") === val;
    thinking.append(opt);
  }
  thinking.addEventListener("change", () => {
    cell.thinking = thinking.value;
  });
  thinkingLabel.append("thinking", thinking);
  thinkingLabel.hidden = cell.type !== "prompt";

  type.addEventListener("change", () => {
    cell.type = type.value === "bash" ? "bash" : "prompt";
    modeLabel.hidden = cell.type !== "prompt";
    thinkingLabel.hidden = cell.type !== "prompt";
    if (onTypeChange) onTypeChange();
  });

  const isolated = document.createElement("label");
  const flag = document.createElement("input");
  flag.type = "checkbox";
  flag.checked = cell.isolated;
  flag.addEventListener("change", () => (cell.isolated = flag.checked));
  isolated.append(flag, "isolated");

  declaration.append(
    type,
    modeLabel,
    field(
      "id",
      cell.id,
      (value) => {
        cell.id = value;
        fillUsesSelects();
      },
      "draft-id",
    ),
    usesSelect(cell),
    isolated,
    modelSelect(cell.model, (value) => (cell.model = value)),
    thinkingLabel,
    field("timeout", cell.timeout, (value) => (cell.timeout = value)),
  );
  return declaration;
}

/**
 * The left sidebar/column bar of a draft cell. Double-clicking it collapses or expands the cell.
 * @param {HTMLElement} card
 * @param {DraftCell} cell
 */
function draftCellSidebar(card, cell) {
  const bar = make("div", "cell-sidebar");
  bar.title = `Double-click to ${cell.folded ? "expand" : "collapse"} this ${cell.type} cell`;
  bar.setAttribute("aria-hidden", "true");
  bar.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const fold = card.querySelector("button.fold-toggle");
    if (fold instanceof HTMLButtonElement) {
      fold.click();
    }
  });
  return bar;
}

/**
 * @param {DraftCell} cell
 * @param {number} at
 */
function renderDraftCell(cell, at) {
  const card = make("li", `draft-segment cell ${cell.type}${cell.folded ? " folded" : ""}`);
  const sidebar = draftCellSidebar(card, cell);
  const declaration = renderCellDeclaration(cell, () => {
    card.className = `draft-segment cell ${cell.type}${cell.folded ? " folded" : ""}`;
    const fold = card.querySelector("button.fold, button.fold-toggle");
    if (fold instanceof HTMLButtonElement) {
      fold.title = `${cell.folded ? "Expand" : "Collapse"} this ${cell.type} cell`;
      fold.setAttribute("aria-label", fold.title);
    }
    sidebar.title = `Double-click to ${cell.folded ? "expand" : "collapse"} this ${cell.type} cell`;
    const body = card.querySelector("textarea");
    if (body instanceof HTMLTextAreaElement) {
      body.placeholder = cell.type === "bash" ? "A shell command" : PROMPT_PLACEHOLDER;
      body.dispatchEvent(new Event("input"));
    }
  });
  card.addEventListener("dblclick", (event) => {
    if (event.target === sidebar) return;
    if (
      event.target instanceof HTMLElement &&
      event.target.closest("button, input, textarea, select, a")
    ) {
      return;
    }
    const rect = card.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x >= -4 && x <= 16) {
      event.preventDefault();
      const fold = card.querySelector("button.fold-toggle");
      if (fold instanceof HTMLButtonElement) {
        fold.click();
      }
    }
  });
  card.append(
    sidebar,
    declaration,
    make("p", "fold-preview", foldPreview(cell.body)),
    cellBody(cell),
    actionsFor(at),
  );
  return card;
}

/**
 * @param {DraftProse} prose
 * @param {number} at
 */
function renderDraftProse(prose, at) {
  const card = make("li", `draft-segment prose${prose.folded ? " folded" : ""}`);
  card.append(
    make("span", "draft-label", "Prose"),
    make("p", "fold-preview", foldPreview(prose.text)),
    textarea(prose.text, (value) => (prose.text = value), "Markdown between the cells"),
    actionsFor(at),
  );
  return card;
}

/** Draws the draft as a form, whole: after a segment is added, moved or removed. */
function renderEditor() {
  if (draft === undefined) return;
  const edited = draft;
  const frontmatter = make("div", "draft-frontmatter");
  frontmatter.append(
    make("span", "draft-label", "Frontmatter"),
    textarea(
      edited.frontmatter,
      (value) => (edited.frontmatter = value),
      "title, mode, workspace, model, inputs…",
    ),
    actionsFor(-1),
  );
  const list = make("ol", "segments");
  list.append(
    ...edited.segments.map((segment, at) =>
      segment.kind === "cell" ? renderDraftCell(segment, at) : renderDraftProse(segment, at),
    ),
  );
  element("draft").replaceChildren(frontmatter, list);
  syncFoldAllButton();
}

function beginEditing() {
  if (watching === undefined || draft !== undefined) return;
  pendingNewCell = undefined;
  editingDraftCell = undefined;
  editingCellId = undefined;
  cellDrafts.clear();
  openPane = "notebook";
  draft = draftOf(watching.state);
  element("editor-status").textContent = "";
  cellModels = undefined;
  renderEditor();
  renderSession();
  const load = ++cellModelLoad;
  void loadCellModels(load);
}

/**
 * Opens inline editing on the cell `id`.
 * @param {string} id
 */
function editCell(id) {
  if (watching === undefined) return;
  if (draft !== undefined) {
    const at = draft.segments.findIndex((segment) => segment.kind === "cell" && segment.id === id);
    if (at >= 0) {
      const segment = draft.segments[at];
      if (segment !== undefined) segment.folded = false;
      renderEditor();
      focusSegment(at);
    }
    return;
  }
  if (pendingNewCell !== undefined) {
    cellDrafts.delete(pendingNewCell.id);
    pendingNewCell = undefined;
  }
  if (editingCellId !== undefined && editingCellId !== id) {
    cellDrafts.delete(editingCellId);
    if (editingDraftCell !== undefined) {
      cellDrafts.delete(editingDraftCell.id);
      editingDraftCell = undefined;
    }
  }
  const cell = watching.state.cells.find((c) => c.id === id);
  if (cell !== undefined) {
    editingDraftCell = draftCellOf(cell);
  }
  editingCellId = id;
  openedForNotebook().add(cellFoldKey(id));
  if (cellModels === undefined) {
    void loadCellModels(++cellModelLoad);
  }
  renderSession();
}

/** @param {string} value */
function usesNames(value) {
  return value
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

/** Ids of the cells in the draft, in the order they are written. */
function draftCellIds() {
  const segments = draft?.segments ?? watching?.state.segments ?? [];
  return segments.flatMap((segment) =>
    segment.kind === "cell" && segment.id.trim() !== "" ? [segment.id.trim()] : [],
  );
}

/**
 * The cells this one waits for, chosen from the other cells in the notebook.
 * Click an id to select or clear it. A name already stored that is not a cell
 * stays in the list, so editing does not drop it.
 * @param {DraftCell} cell
 */
function usesSelect(cell) {
  const wrapper = document.createElement("label");
  wrapper.className = "draft-uses-label";
  const select = document.createElement("select");
  select.multiple = true;
  select.className = "draft-uses";
  select.title = "Cells that must finish before this one. Click an id to choose or clear it.";
  fillUsesSelect(select, cell.id, cell.uses);
  // A click toggles one id. The list otherwise replaces the whole choice unless a modifier is held.
  select.addEventListener("mousedown", (event) => {
    if (!(event.target instanceof HTMLOptionElement) || event.target.disabled) return;
    event.preventDefault();
    event.target.selected = !event.target.selected;
    select.dispatchEvent(new Event("change"));
  });
  select.addEventListener("change", () => {
    cell.uses = [...select.selectedOptions]
      .map((option) => option.value)
      .filter((name) => name !== "")
      .join(", ");
  });
  wrapper.append("uses", select);
  return wrapper;
}

/**
 * @param {HTMLSelectElement} select
 * @param {string} self
 * @param {string} value
 */
function fillUsesSelect(select, self, value) {
  const chosen = new Set(usesNames(value));
  const others = draftCellIds().filter((id) => id !== self.trim());
  const missing = [...chosen].filter((id) => !others.includes(id));
  const names = [...others, ...missing];
  select.replaceChildren(
    ...names.map((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = missing.includes(name) ? `${name} (not a cell)` : name;
      option.selected = chosen.has(name);
      return option;
    }),
  );
  select.size = Math.min(Math.max(names.length, 1), 4);
  if (names.length === 0) {
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "no other cell";
    none.disabled = true;
    select.append(none);
  }
}

/** Refills every uses list from the cells as they stand, keeping each choice. */
function fillUsesSelects() {
  if (draft !== undefined) {
    const cells = (draft?.segments ?? []).flatMap((segment) =>
      segment.kind === "cell" ? [segment] : [],
    );
    const selects = [...element("draft").querySelectorAll("select.draft-uses")];
    selects.forEach((select, at) => {
      if (!(select instanceof HTMLSelectElement)) return;
      const cell = cells[at];
      if (cell === undefined) return;
      fillUsesSelect(select, cell.id, cell.uses);
    });
  } else if (editingDraftCell !== undefined) {
    const select = document.querySelector(".cell-inline-editor select.draft-uses");
    if (select instanceof HTMLSelectElement) {
      fillUsesSelect(select, editingDraftCell.id, editingDraftCell.uses);
    }
  }
}

/**
 * The model list on a cell: the configured models, plus whatever this cell
 * already names when that is not among them, so editing does not drop it.
 * An empty choice leaves the cell on the notebook's model, or pi's default.
 * @param {string} value
 * @param {(value: string) => void} set
 */
function modelSelect(value, set) {
  const wrapper = document.createElement("label");
  const select = document.createElement("select");
  select.className = "draft-model";
  select.title =
    "A configured model for this cell. The default uses the notebook's model, or pi's when the notebook names none.";
  fillModelSelect(select, value);
  select.addEventListener("change", () => set(select.value));
  wrapper.append("model", select);
  return wrapper;
}

/**
 * @param {HTMLSelectElement} select
 * @param {string} value
 */
function fillModelSelect(select, value) {
  const names = cellModels ?? [];
  /** @type {string[]} */
  const options = [""];
  if (value !== "" && !names.includes(value)) options.push(value);
  options.push(...names);
  select.replaceChildren(
    ...options.map((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name === "" ? "default" : name;
      option.selected = name === value;
      return option;
    }),
  );
}

/** Fills every cell's model list from `cellModels`, keeping the choice already made. */
function fillModelSelects() {
  for (const select of document.querySelectorAll("select.draft-model")) {
    if (!(select instanceof HTMLSelectElement)) continue;
    fillModelSelect(select, select.value);
  }
}

/**
 * Loads the configured models for the cell lists. `load` is the edit that asked,
 * so an answer for an edit that was cancelled is ignored.
 * @param {number} load
 */
async function loadCellModels(load) {
  try {
    const page = await fetchModels();
    if ((draft === undefined && editingCellId === undefined) || load !== cellModelLoad) return;
    cellModels = configuredModelsOf(page).map((model) => `${model.provider}/${model.id}`);
    fillModelSelects();
  } catch (cause) {
    if ((draft === undefined && editingCellId === undefined) || load !== cellModelLoad) return;
    const status = element("editor-status");
    if (status.textContent === "")
      status.textContent = `Could not load the models: ${describe(cause)}`;
  }
}

function stopEditing() {
  draft = undefined;
  pendingNewCell = undefined;
  editingDraftCell = undefined;
  editingCellId = undefined;
  cellDrafts.clear();
  element("draft").replaceChildren();
  const status = element("session-status");
  if (status.textContent === "Save or cancel the draft before choosing a model.")
    status.textContent = "";
  renderSession();
}

/**
 * Saves the draft, based on the revision the session held when it was begun
 * or last found changed. A save the server would not take is explained where
 * the draft is, and the draft stays for the author to act on: change it, save
 * over what changed on disk, or cancel. Resolves true when the file was written.
 * @returns {Promise<boolean>}
 */
async function saveDraft() {
  if (watching === undefined || draft === undefined) return false;
  const { state } = watching;
  const edited = draft;
  const status = element("editor-status");
  edited.saving = true;
  /** @type {HTMLButtonElement} */ (element("save")).disabled = true;
  try {
    const response = await request(`/api/sessions/${state.id}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(saveRequestOf(edited)),
    });
    if (draft !== edited || watching?.state.id !== state.id) return false;
    if (response.ok) {
      syncDraftFolds();
      watching.state = adoptSnapshot(
        watching.state,
        /** @type {NotebookSessionState} */ (await response.json()),
      );
      stopEditing();
      element("session-status").textContent = "";
      return true;
    }
    const problem = (await response.text()).trim() || `The server answered ${response.status}`;
    if (response.status === 409) {
      // The session holds something newer; the next save is based on that,
      // so saving again is a choice to write over it, made knowingly.
      const now = await request(`/api/sessions/${state.id}`);
      if (now.ok && draft === edited) {
        watching.state = adoptSnapshot(
          watching.state,
          /** @type {NotebookSessionState} */ (await now.json()),
        );
        edited.base = watching.state.revision;
      }
      status.textContent = `${problem}\nSave again to write over it, or cancel to see what it holds now.`;
    } else status.textContent = problem;
    return false;
  } catch (cause) {
    status.textContent = `Could not save: ${describe(cause)}`;
    return false;
  } finally {
    edited.saving = false;
    /** @type {HTMLButtonElement} */ (element("save")).disabled = false;
  }
}

/**
 * Saves the draft, then runs the Cell it names. What was typed is what runs,
 * and the Cell is shown with its output once the editing is over.
 * @param {DraftCell} cell
 */
async function runDraftCell(cell) {
  if (draft === undefined || draft.saving || watching?.state.running) return;
  const id = cell.id.trim();
  if (id === "") {
    element("editor-status").textContent = "Give this cell an id before running it.";
    return;
  }
  if (await saveDraft()) await startRun([id]);
}

/**
 * The filename a download was offered under, read off Content-Disposition —
 * `filename*` when it is there, else `filename`. Nothing when the header names
 * none, which is the caller's to fill in.
 * @param {Response} response
 */
function filenameOf(response) {
  const header = response.headers.get("content-disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(header);
  if (encoded?.[1] !== undefined) return decodeURIComponent(encoded[1]);
  const quoted = /filename="([^"]+)"/.exec(header);
  return quoted?.[1];
}

/**
 * Offers `blob` as a file the browser saves under `filename`.
 * @param {Blob} blob
 * @param {string} filename
 */
function saveDownload(blob, filename) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: some browsers are still reading the blob when `click` returns.
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/**
 * Downloads the export of the notebook and its latest finished run, the same
 * document `octo export` writes. HTML or Markdown. A notebook that has never
 * been run has nothing to export, and the server says so.
 * @param {"html" | "markdown"} format
 */
async function exportRun(format) {
  if (watching === undefined) return;
  const { id } = watching.state;
  const status = element("session-status");
  const query = format === "markdown" ? "?format=markdown" : "";
  try {
    const response = await request(`/api/sessions/${encodeURIComponent(id)}/export${query}`);
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    saveDownload(
      await response.blob(),
      filenameOf(response) ?? (format === "markdown" ? "notebook.md" : "notebook.html"),
    );
    status.textContent = "";
  } catch (cause) {
    status.textContent = `Could not export: ${describe(cause)}`;
  }
}

/**
 * Downloads a self-contained .octo.zip bundle of the current notebook and its runs.
 */
async function exportCurrentBundle() {
  if (watching === undefined) return;
  const notebook = watching.state.notebook;
  const status = element("session-status");
  try {
    const response = await request(`/api/bundles/export?notebook=${encodeURIComponent(notebook)}`);
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    const stem = notebook.split("/").pop()?.replace(/\.md$/, "") ?? "notebook";
    saveDownload(await response.blob(), filenameOf(response) ?? `${stem}.octo.zip`);
    status.textContent = "";
  } catch (cause) {
    status.textContent = `Could not export bundle: ${describe(cause)}`;
  }
}

/**
 * A button that forks a new notebook from this cell and opens it in a new
 * browser tab. The notebook on this page stays where it is.
 * @param {CellView} cell
 * @returns {HTMLButtonElement}
 */
function branchButton(cell) {
  const button = symbolButton(
    "cell-branch",
    `Branch: fork a new notebook from ${cell.id} and open it in a new tab`,
    branchIcon(),
  );
  button.addEventListener("click", () => void branchFrom(cell.id));
  return button;
}

/**
 * The name offered for a branch taken at `cell`: this notebook's name with
 * the cell's id before `.md`.
 * @param {string} notebook
 * @param {string} cell
 */
function branchName(notebook, cell) {
  return notebook.replace(/(\.md)?$/, `-${cell}.md`);
}

/**
 * Opens `href` in a new browser tab. Called with a window `window.open`
 * already returned, when the browser handed one back; otherwise by clicking
 * a link, which is what a browser does when it opens the tab and does not
 * hand it back.
 * @param {string} href
 * @param {Window | null} opened
 */
function showInNewTab(href, opened) {
  if (opened !== null) {
    opened.location.href = href;
    return;
  }
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

/**
 * Writes a new notebook that keeps this one through `cell`, and opens that
 * notebook in a new browser tab.
 * @param {string} cell
 */
async function branchFrom(cell) {
  if (watching === undefined) return;
  const { notebook } = watching.state;
  const to = window.prompt("Save a branch of this notebook as:", branchName(notebook, cell));
  if (to === null || to.trim() === "") return;
  // Still inside the click, before anything is awaited, so the browser will
  // allow the new tab. The address is set once the branch exists.
  const opened = window.open("about:blank", "_blank");
  const status = element("session-status");
  try {
    const made = /** @type {NotebookEntry} */ (
      await (await post("/api/notebooks/branch", { from: notebook, cell, to: to.trim() })).json()
    );
    const url = new URL(location.href);
    url.hash = hashFor(made.path, "author");
    showInNewTab(url.href, opened);
    status.textContent = "";
    void refreshTree();
  } catch (cause) {
    opened?.close();
    status.textContent = `Could not branch: ${describe(cause)}`;
  }
}

/** Copies the Notebook under a name the author gives, and opens the copy. */
async function duplicate() {
  if (watching === undefined) return;
  const { notebook } = watching.state;
  const suggested = notebook.replace(/(\.md)?$/, "-copy.md");
  const to = window.prompt("Save a copy of this notebook as:", suggested);
  if (to === null || to.trim() === "") return;
  try {
    const made = /** @type {NotebookEntry} */ (
      await (await post("/api/notebooks", { from: notebook, to: to.trim() })).json()
    );
    location.hash = hashFor(made.path, "author");
  } catch (cause) {
    element("session-status").textContent = `Could not duplicate: ${describe(cause)}`;
  }
}

/*
 * The Run View: the Notebook for whoever is handed it and not its prompts.
 * The Inputs are a form and the Cells are a list of names with how each is
 * getting on; what a Cell says and leaves is shown under its name, and a Run
 * that could not start or did not finish is explained in plain words that say
 * whether to try again or to ask somebody.
 *
 * The values typed here reach a Cell's body as they are typed, a Bash Cell's
 * command included. That is not a boundary being crossed: there is one account
 * (ADR-0006), the Run View is opened with the same credential the Author View
 * is, and whoever is at this form could edit the Cells with a click. The form
 * is for people who do not write prompts, not for people who may not.
 */

/**
 * The declared Inputs the form on the page was drawn for, and for which
 * session. The form is drawn again only when they change: everything else on
 * the page is redrawn as events arrive, and a redraw would empty the fields
 * while somebody is typing into them.
 * @type {string | undefined}
 */
let formDrawnFor;

/**
 * One Input as a field: a text field for a string, a number field for a
 * number, a choice of yes or no for a boolean; the default filled in where
 * there is one, and the field required where there is not, or where an empty
 * field could not be read as the Input's type.
 * @param {InputView} input
 */
function renderInputField(input) {
  const wrapper = make("label", `run-input ${input.type}`);
  wrapper.append(make("span", "run-input-name", input.name));
  if (input.description !== undefined) {
    wrapper.append(make("span", "run-input-description", input.description));
  }

  /** @type {HTMLInputElement | HTMLSelectElement} */
  let field;
  if (input.type === "boolean") {
    const select = document.createElement("select");
    // A blank choice first when there is no default, so that not choosing is
    // not mistaken for choosing whichever came first.
    const choices = [
      ...(input.default === undefined ? [{ value: "", label: "Choose…" }] : []),
      { value: "true", label: "yes" },
      { value: "false", label: "no" },
    ];
    for (const { value, label } of choices) {
      const choice = document.createElement("option");
      choice.value = value;
      choice.textContent = label;
      choice.selected = input.default !== undefined && value === String(input.default);
      select.append(choice);
    }
    field = select;
  } else {
    const typed = document.createElement("input");
    typed.type = input.type === "number" ? "number" : "text";
    if (input.type === "number") typed.step = "any";
    if (input.default !== undefined) typed.value = String(input.default);
    field = typed;
  }
  field.name = input.name;
  // Nothing typed is a string, and is not a number or a yes or no.
  field.required = input.default === undefined || input.type !== "string";
  wrapper.append(field);
  return wrapper;
}

/**
 * Draws the form for the Inputs the Notebook declares, when it is not already
 * drawn for them.
 * @param {NotebookSessionState} state
 */
function renderRunForm(state) {
  const declared = `${state.id}\n${JSON.stringify(state.inputs)}`;
  if (formDrawnFor === declared) return;
  formDrawnFor = declared;
  element("run-inputs").replaceChildren(
    ...(state.inputs.length === 0
      ? [make("p", "run-no-inputs", "This notebook needs nothing filled in.")]
      : state.inputs.map(renderInputField)),
  );
}

/** The values in the form, each as typed, by the Input's name. */
function valuesTyped() {
  /** @type {Record<string, string>} */
  const values = {};
  for (const field of Array.from(/** @type {HTMLFormElement} */ (element("run-form")).elements)) {
    if (
      (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) &&
      field.name !== ""
    ) {
      values[field.name] = field.value;
    }
  }
  return values;
}

/** What each state of a Cell is called where nobody is reading the Cells. */
/** @type {Record<CellState, string>} */
const STATE_WORDS = {
  idle: "not run yet",
  running: "running…",
  ok: "done",
  error: "failed",
  timeout: "took too long",
  interrupted: "stopped",
  stale: "needs running again",
};

/**
 * One Cell as the Run View shows it: its name and how it is getting on, what
 * it thought and what it has said, and the files it left. Its body, and what
 * the agent invoked to do it, are what this view is for hiding.
 * @param {CellView} cell
 * @param {string} session
 * @param {boolean} running
 */
function renderStep(cell, session, running) {
  const item = make("li", `run-step ${cell.type} ${cell.status}`);
  item.dataset.cell = cell.id;
  const heading = make("div", "run-step-header");
  heading.append(
    make("span", "run-step-name", cell.id),
    make("span", "run-step-state", STATE_WORDS[cell.status]),
  );
  const time = cellRunningTime(cell);
  if (time !== undefined) {
    const durationSpan = make("span", "run-step-duration", time.text);
    durationSpan.title = time.title;
    heading.append(durationSpan);
  }
  heading.append(...turnButtons(cell));
  if (cell.service === true || cell.status === "running")
    heading.append(serviceStopButton(cell.id));
  heading.append(cellRemoveButton(cell, running));
  heading.append(copyButton(() => cellCopy(cell.body, cell.text), true));
  heading.append(formatButton(cell.id));
  const usageButton = contextButton(cell);
  if (usageButton !== undefined) heading.append(usageButton);
  const stream = make("div", "run-step-stream");
  fillStream(stream, cell, { tools: false });
  item.append(heading, stream);
  askForThinking(cell);
  if (cell.artifacts.length > 0 && cell.run !== undefined) {
    const run = cell.run;
    const artifacts = make("ul", "artifacts");
    artifacts.append(...cell.artifacts.map((path) => renderArtifact(session, run, path)));
    item.append(artifacts);
  }
  return item;
}

/**
 * What the Run View says of a Run that is over or never began: what happened,
 * in a sentence; the details as the server gave them, for passing on; and
 * what to do — try again, or ask somebody, since one of those is always the
 * answer and the difference is the one thing the reader needs to know.
 * A Run somebody stopped has its own tone, as an Interrupted Cell has its own
 * colour: nothing about it wants putting right.
 * @typedef {{
 *   tone: "done" | "failed" | "stopped",
 *   heading: string,
 *   details: string[],
 *   advice: string,
 * }} Outcome
 */

const ASK_WHO_SET_UP = "ask whoever set this notebook up on this computer.";
const ASK_WHO_WROTE = "ask whoever wrote this notebook";
const PASS_ON = "and pass on what it says here.";

/**
 * Why nothing ran, by what the runner said was wrong. The values are the
 * reader's own to put right; everything else is somebody else's, and running
 * again will not change it.
 * @type {Record<RefusalKind, { heading: string, advice: string }>}
 */
const REFUSALS = {
  inputs: {
    heading: "The run could not start because of the values given.",
    advice: "Correct them and press Run again.",
  },
  environment: {
    heading: "This computer is missing something the notebook needs, so nothing was run.",
    advice: `Running again will not help until it is installed: ${ASK_WHO_SET_UP}`,
  },
  workspace: {
    heading: "The folder this notebook works on is not on this computer, so nothing was run.",
    advice: `Running again will not help: ${ASK_WHO_SET_UP}`,
  },
  notebook: {
    heading: "The notebook itself could not be read, so nothing was run.",
    advice: `Running again will not help: ${ASK_WHO_WROTE} to look at it.`,
  },
  agent: {
    heading: "The agent could not be started, so nothing was run.",
    advice: `Try once more. If it fails again, ${ASK_WHO_SET_UP}`,
  },
  cells: {
    heading: "The run asked for a part of the notebook that is not there, so nothing was run.",
    advice: `Running again will not help: ${ASK_WHO_WROTE} to look at it.`,
  },
};

/**
 * @param {{ error: string, refusal?: Refusal }} refused
 * @returns {Outcome}
 */
function refusalOutcome(refused) {
  if (refused.refusal === undefined) {
    return {
      tone: "failed",
      heading: "Something went wrong before the run could start.",
      details: [refused.error],
      advice: `Try once more. If it fails again, ask for help ${PASS_ON}`,
    };
  }
  const { kind, problems } = refused.refusal;
  return { tone: "failed", ...REFUSALS[kind], details: problems };
}

/**
 * Why the Run stopped, from the Cells that did not succeed: the first says
 * what happened, since the Run halts at the first, and every one is listed.
 * @param {CellView[]} failed
 * @returns {Outcome}
 */
function failureOutcome(failed) {
  const [first] = failed;
  const details = failed.map((cell) => `${cell.id}: ${cell.error ?? STATE_WORDS[cell.status]}`);
  if (first === undefined) throw new Error("No cell failed");
  const name = `"${first.id}"`;
  switch (first.status) {
    case "timeout":
      return {
        tone: "failed",
        heading: `${name} took longer than the notebook allows, so the run stopped there.`,
        details,
        advice: `Try running it again. If it happens again, ${ASK_WHO_WROTE}.`,
      };
    case "interrupted":
      return {
        tone: "stopped",
        heading: `The run was stopped at ${name} before it finished.`,
        details,
        advice: "Press Run to start it again when you are ready.",
      };
    default:
      // A command does the same thing each time it is run, so failing twice the
      // same way is the notebook's to fix; a turn with the model fails for
      // reasons that pass, and a second try is worth making first.
      return first.type === "bash"
        ? {
            tone: "failed",
            heading: `${name} failed, so the run stopped there.`,
            details,
            advice: `Try once more. If it fails the same way, running again will not fix it: ${ASK_WHO_WROTE} ${PASS_ON}`,
          }
        : {
            tone: "failed",
            heading: `The agent could not finish ${name}, so the run stopped there.`,
            details,
            advice: `This is often a passing problem reaching the model. Try again in a minute; if it keeps failing, ask for help ${PASS_ON}`,
          };
  }
}

/**
 * What to say of the Notebook as it stands: nothing while it runs, or before
 * anything has; why it did not run, or where it stopped; or that it finished.
 * @param {NotebookSessionState} state
 * @param {{ error: string, refusal?: Refusal } | undefined} refused
 * @returns {Outcome | undefined}
 */
function outcomeOf(state, refused) {
  if (state.running) return undefined;
  if (refused !== undefined) return refusalOutcome(refused);
  const failed = state.cells.filter(
    (cell) => cell.status === "error" || cell.status === "timeout" || cell.status === "interrupted",
  );
  if (failed.length > 0) return failureOutcome(failed);
  if (state.cells.length > 0 && state.cells.every((cell) => cell.status === "ok")) {
    return {
      tone: "done",
      heading: "Finished.",
      details: [],
      advice: "Everything ran; what it produced is below.",
    };
  }
  return undefined;
}

/**
 * How far the Run has got, while it runs: the Cells done of those there are,
 * counted against the Run in progress once it has named itself.
 * @param {NotebookSessionState} state
 * @param {string | undefined} run
 */
function progressOf(state, run) {
  if (!state.running) return "";
  if (run === undefined) return "Starting…";
  const done = state.cells.filter((cell) => cell.run === run && cell.status !== "running").length;
  return `Running… ${done} of ${state.cells.length} done`;
}

/** Empties the Run View, for a Notebook that could not be opened to be shown with nothing of the last one's. */
function clearRunView() {
  formDrawnFor = undefined;
  element("run-inputs").replaceChildren();
  element("run-steps").replaceChildren();
  element("run-outcome").hidden = true;
  element("run-progress").textContent = "";
}

/** @param {NotebookSessionState} state */
function renderRunView(state) {
  if (watching === undefined) return;
  renderRunForm(state);
  /** @type {HTMLButtonElement} */ (element("run-start")).disabled = state.running;
  element("run-stop").hidden = !state.running;
  element("run-progress").textContent = progressOf(state, watching.run);

  const panel = element("run-outcome");
  const outcome = outcomeOf(state, watching.refused);
  panel.hidden = outcome === undefined;
  panel.replaceChildren();
  if (outcome !== undefined) {
    panel.className = `run-outcome ${outcome.tone}`;
    panel.append(make("p", "run-outcome-heading", outcome.heading));
    if (outcome.details.length > 0) {
      panel.append(make("pre", "run-outcome-details", outcome.details.join("\n")));
    }
    panel.append(make("p", "run-outcome-advice", outcome.advice));
  }

  element("run-steps").replaceChildren(
    ...state.cells.map((cell) => renderStep(cell, state.id, state.running)),
  );
  syncRunningTimer();
}

/**
 * The Notebook the URL most recently asked for. Opening one takes a round trip,
 * and the URL may have moved on by the time it is back; the answer to an
 * earlier request is then dropped rather than shown over the later one.
 */
let asked = "";

/** @param {string} notebook */
async function showSession(notebook) {
  stopRunningTimer();
  // A text tab the module still draws — a Side Directory file, or this
  // Notebook's own — stays on show. Anything else gives way to the Notebook.
  const notebookChanged = watching?.state.notebook !== notebook;
  const paneStays =
    watching !== undefined && textTabsOnShow(openTextTabs, notebook).includes(openPane);
  if (notebookChanged && !paneStays) openPane = "notebook";
  const editing = editOnOpen === notebook && view === "author";
  editOnOpen = undefined;
  draft = undefined;
  element("draft").replaceChildren();
  element("editor").hidden = true;
  closeViewMenu();
  // The file on show stays put, so the Notebook's own chrome waits until that
  // pane is the one drawn.
  if (!paneStays) {
    element("segments").hidden = view !== "author";
    element("add-cells").hidden = view !== "author";
    element("author-controls").hidden = view !== "author";
    element("run-controls").hidden = view !== "run";
    element("preview-controls").hidden = view !== "preview";
    element("view-controls").hidden = false;
    element("preview-view").hidden = view !== "preview";
    // Drawn once the Notebook is open; a Run button with no form yet says nothing.
    element("run-view").hidden = true;
  }
  element("list").hidden = true;
  element("session").hidden = false;
  const status = element("session-status");
  // The same Notebook shown the other way: the session is the one being
  // watched, and only the page changes.
  if (watching?.state.notebook === notebook) {
    status.textContent = "";
    renderSession();
    if (editing) {
      beginEditing();
      focusSegment(0);
    }
    return;
  }
  watching?.socket.close();
  watching = undefined;
  pendingNewCell = undefined;
  editingDraftCell = undefined;
  editingCellId = undefined;
  cellDrafts.clear();
  status.textContent = `Opening ${notebook}…`;

  /** @type {NotebookSessionState} */
  let state;
  try {
    const opened = post("/api/sessions", { notebook }).then((response) => response.json());
    const modes = fetchModes().catch(() => undefined);
    state = await opened;
    await modes;
  } catch (cause) {
    if (asked !== notebook) return;
    element("title").textContent = notebook;
    element("notebook").textContent = "";
    element("segments").replaceChildren();
    element("add-cells").hidden = true;
    clearRunView();
    status.textContent = `Could not open the notebook: ${describe(cause)}`;
    return;
  }
  if (asked !== notebook) return;

  watching = { state, socket: connect(state.id), sequence: state.sequence };
  status.textContent = "";
  renderSession();
  if (editing) {
    beginEditing();
    focusSegment(0);
  }
}

/**
 * Opens the socket a session's events arrive on: fresh, to be told the state
 * as it stands; or, given `since`, to be told everything after that event,
 * which is how the page catches up after a connection was lost.
 * @param {string} id
 * @param {number} [since]
 */
function connect(id, since) {
  const url = new URL(`/api/sessions/${id}/events`, location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (since !== undefined) url.searchParams.set("since", String(since));
  const socket = new WebSocket(url);
  let opened = false;

  socket.addEventListener("open", () => (opened = true));
  socket.addEventListener("message", (message) => {
    if (watching?.socket !== socket) return;
    apply(/** @type {NotebookSessionEvent} */ (JSON.parse(String(message.data))));
  });
  socket.addEventListener("close", () => {
    if (watching?.socket !== socket) return;
    element("session-status").textContent = "Lost the connection to the server. Reconnecting…";
    // A socket that never opened is a server that answers requests but not
    // sockets — a proxy in the way, say — and is not to be asked every second.
    void reconnect(socket, opened ? RECONNECT_AFTER : RECONNECT_AT_MOST);
  });
  return socket;
}

/** How long to wait before the first try at reconnecting, and the longest. */
const RECONNECT_AFTER = 1000;
const RECONNECT_AT_MOST = 10_000;

/**
 * Gets the session's events back after `lost` dropped, trying until the
 * server answers: a server being restarted is back in seconds, so the wait
 * begins short, and grows so that one that is down for longer is not
 * hammered. The session is asked for by the Notebook's path, as on opening,
 * which is answered with the same session when the server kept it — as one
 * restarted does — and the page then asks for everything since the last
 * event it heard; a different session is one the page has to draw afresh.
 * @param {WebSocket} lost
 * @param {number} wait how long to wait before the first try
 */
async function reconnect(lost, wait) {
  for (;;) {
    await new Promise((tick) => setTimeout(tick, wait));
    // Moved on meanwhile — another Notebook opened, or the list shown.
    if (watching?.socket !== lost) return;
    const { notebook } = watching.state;

    /** @type {Response} */
    let response;
    try {
      // A server restarted may no longer know this browser's Connection, in
      // which case this waits on the connect panel before it asks again.
      response = await request("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notebook }),
      });
    } catch {
      wait = Math.min(wait * 2, RECONNECT_AT_MOST);
      continue; // The server is not answering yet.
    }
    if (watching?.socket !== lost) return;
    if (!response.ok) {
      // Answering, and saying no: the Notebook is gone, or no longer opens.
      const problem = (await response.text()).trim() || `The server answered ${response.status}`;
      element("session-status").textContent = `Could not reopen the notebook: ${problem}`;
      return;
    }

    const state = /** @type {NotebookSessionState} */ (await response.json());
    if (watching?.socket !== lost) return;
    if (state.id === watching.state.id) {
      watching.socket = connect(state.id, watching.sequence);
    } else {
      watching = { state, socket: connect(state.id), sequence: state.sequence };
      renderSession();
    }
    element("session-status").textContent = "";
    return;
  }
}

function route() {
  if (asking !== undefined) return;
  const activeTab = sessionStorage.getItem("activeTab");
  if (activeTab === "models") {
    void openModels();
    return;
  }
  if (activeTab === "modes") {
    void openModes();
    return;
  }
  const hash = location.hash.slice(1);
  view = hash.startsWith(RUN_VIEW_PREFIX)
    ? "run"
    : hash.startsWith(PREVIEW_VIEW_PREFIX)
      ? "preview"
      : "author";
  asked = decodeURIComponent(
    view === "run"
      ? hash.slice(RUN_VIEW_PREFIX.length)
      : view === "preview"
        ? hash.slice(PREVIEW_VIEW_PREFIX.length)
        : hash,
  );
  if (asked === "") {
    stopRunningTimer();
    openPane = "notebook";
    watching?.socket.close();
    watching = undefined;
    pendingNewCell = undefined;
    editingDraftCell = undefined;
    editingCellId = undefined;
    cellDrafts.clear();
    void showList();
  } else {
    void refreshTree();
    void showSession(asked);
  }
}

/**
 * Pi's model settings: provider credentials and models, and the default a Run
 * uses when no notebook, cell, or mode names its own model.
 * @typedef {import("./model-settings.js").ModelChoice} ModelChoice
 * @typedef {import("./model-settings.js").ModelPage} ModelPage
 */

/** @type {ModelPage | undefined} */
let modelPage;

/** The system default last loaded from pi's settings. */
/** @type {{ provider: string, id: string } | undefined} */
let chosenModel;

/** @param {ModelChoice} model @param {string} needle */
function rank(model, needle) {
  if (needle === "") return 0;
  const label = `${model.provider}/${model.id}`.toLowerCase();
  if (label.startsWith(needle)) return 0;
  if (model.id.toLowerCase().startsWith(needle)) return 1;
  if (model.provider.toLowerCase().startsWith(needle)) return 2;
  return 3;
}

/** @param {ModelChoice} model */
const modelLabel = (model) =>
  model.name !== model.id
    ? `${model.provider}/${model.id} — ${model.name}`
    : `${model.provider}/${model.id}`;

/**
 * Whether `model` belongs to any provider (original or custom) that has an API key configured.
 * @param {ModelChoice} model
 * @param {ModelPage | undefined} page
 */
function isModelWithApiKey(model, page) {
  return providerKeyed(page, model.provider);
}

/**
 * Whether `model` is from a custom provider.
 * @param {ModelChoice} model
 * @param {ModelPage | undefined} page
 */
function isCustomModel(model, page) {
  return page?.providers.some((provider) => provider.id === model.provider) === true;
}

/**
 * Priority for model list ordering:
 * 0: Custom models with API keys (top)
 * 1: Original models with API keys (also on top, ahead of unkeyed models)
 * 2: Custom models without API keys
 * 3: Original models without API keys
 * @param {ModelChoice} model
 * @param {ModelPage | undefined} page
 */
function modelSortPriority(model, page) {
  const keyed = isModelWithApiKey(model, page);
  const custom = isCustomModel(model, page);
  if (custom && keyed) return 0;
  if (keyed) return 1;
  if (custom) return 2;
  return 3;
}

/**
 * Whether `model` is explicitly selected for the model lists. The page's own
 * preference wins over legacy custom selections; unset models stay off.
 * @param {ModelChoice} model
 * @param {ModelPage | undefined} page
 */
function isModelToggleEnabled(model, page) {
  return modelEnabled(model, page);
}

/**
 * A notebook model choice, with a model-specific diagnostic probe.
 * @param {ModelChoice} model
 * @param {ModelPage | undefined} page
 * @param {{ current: boolean, onChoose?: () => void }} choice
 */
function modelChoiceItem(model, page, choice) {
  const item = make("li", "model-row");
  const label = modelLabel(model);
  const button = make("button", "", label);
  button.type = "button";
  button.title = label;
  if (choice.current) button.setAttribute("aria-current", "true");
  if (choice.onChoose) button.addEventListener("click", choice.onChoose);
  item.append(button);
  if (page && configuredChoice(model, page)) {
    const actions = make("div", "model-row-actions");
    const test = make("button", "model-test", "Test");
    test.type = "button";
    test.title = "Ask this model for one token, to see whether it answers";
    const status = make("span", "model-test-status");
    status.setAttribute("aria-live", "polite");
    test.addEventListener("click", () => void testConfiguredModel(model, test, status));
    actions.append(test);
    item.append(actions, status);
  }
  return item;
}

/**
 * The switch that turns one model on or off in the model lists. It is only
 * offered for a model whose provider has a key.
 * @param {ModelChoice} model
 * @param {ModelPage} page
 */
function modelToggleSwitch(model, page) {
  const enabled = isModelToggleEnabled(model, page);
  const label = document.createElement("label");
  label.className = "model-toggle-switch";
  label.title = enabled
    ? "Enabled. Click to hide this model from the lists."
    : "Disabled. Click to show this model in the lists.";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = enabled;
  checkbox.setAttribute("aria-label", `Show ${model.provider}/${model.id} in model pickers`);
  checkbox.addEventListener("change", () => {
    // The page's data is refreshed by the save; read the state before that.
    const wanted = checkbox.checked;
    label.title = wanted
      ? "Enabled. Click to hide this model from the lists."
      : "Disabled. Click to show this model in the lists.";
    void setModelEnabled(model, wanted, checkbox);
  });

  const slider = make("span", "model-toggle-slider", "");
  label.append(checkbox, slider);
  return label;
}

/**
 * Saves one model's on/off state, then redraws the page so the cell model
 * lists agree with it.
 * @param {ModelChoice} model
 * @param {boolean} enabled
 * @param {HTMLInputElement} checkbox
 */
async function setModelEnabled(model, enabled, checkbox) {
  if (
    !(await saveModelSettings(
      () => post("/api/models/enabled", { provider: model.provider, model: model.id, enabled }),
      `${enabled ? "Enabled" : "Disabled"} ${model.provider}/${model.id}.`,
    ))
  )
    checkbox.checked = !enabled;
}

/**
 * @param {ModelChoice} model
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} status
 */
async function testConfiguredModel(model, button, status) {
  button.disabled = true;
  closeProbePopup(modelTestPopup());
  showProbePending(status);
  const started = performance.now();
  try {
    /** @type {{ available: boolean, problem?: string, inputTokens: number, outputTokens: number }} */
    const result = await (
      await post("/api/models/test", { provider: model.provider, model: model.id })
    ).json();
    const report = probeReport(result);
    const elapsed = `${Math.round(performance.now() - started)} ms`;
    report.brief += ` · ${elapsed}`;
    report.details.unshift(
      { label: "Model", value: `${model.provider}/${model.id}` },
      { label: "Round trip", value: elapsed },
    );
    showModelProbe(status, report);
  } catch (cause) {
    showModelProbe(
      status,
      probeReport({ available: false, problem: describe(cause), inputTokens: 0, outputTokens: 0 }),
    );
  } finally {
    button.disabled = false;
  }
}

/** @param {HTMLElement} status @param {import("./model-probe.js").ProbeReport} report */
function showModelProbe(status, report) {
  showProbeReport(status, report, (anchor) => {
    const popup = modelTestPopup();
    closeProbePopup(popup);
    // A popover outside a native modal is inert; keep its controls in the dialog.
    (anchor.closest("dialog") ?? document.body).append(popup);
    openProbePopup(popup, anchor, report);
  });
}

function modelTestPopup() {
  return element("model-test-popup");
}

/** The provider currently open in the drawer. */
/** @type {string | null} */
let currentDrawerProviderId = null;
let modelSettingsSaving = false;

/** @type {Record<string, { name: string, icon: string, desc: string, protocol?: string }>} */
const KNOWN_PROVIDERS = {
  anthropic: {
    name: "Anthropic",
    icon: "A",
    desc: "Claude models",
    protocol: "anthropic-messages",
  },
  openai: { name: "OpenAI", icon: "O", desc: "GPT and reasoning models" },
  google: {
    name: "Google Gemini",
    icon: "G",
    desc: "Gemini models",
    protocol: "google-generative-ai",
  },
  ollama: {
    name: "Ollama",
    icon: "🦙",
    desc: "Local model server",
    protocol: "openai-completions",
  },
  lmstudio: {
    name: "LM Studio",
    icon: "L",
    desc: "Local model server",
    protocol: "openai-completions",
  },
  openrouter: { name: "OpenRouter", icon: "R", desc: "Multi-provider model router" },
  groq: { name: "Groq", icon: "G", desc: "Groq Cloud models", protocol: "openai-completions" },
};

/** @param {string} id */
function providerDisplayName(id) {
  return KNOWN_PROVIDERS[id]?.name ?? id;
}

function modelSettingsStatus() {
  if (/** @type {HTMLDialogElement} */ (element("add-provider-dialog")).open)
    return element("add-provider-status");
  if (/** @type {HTMLDialogElement} */ (element("provider-drawer-overlay")).open)
    return element("drawer-status");
  return element("models-status");
}

/**
 * Serialize immediate saves, without mutating the loaded page before success.
 * A failed save leaves the form open and the persisted state intact.
 * @param {() => Promise<unknown>} save
 * @param {string} message
 */
async function saveModelSettings(save, message) {
  if (modelSettingsSaving) return false;
  modelSettingsSaving = true;
  const status = modelSettingsStatus();
  status.textContent = "Saving…";
  const controls = [...element("models").querySelectorAll("button, input, select")].map(
    (control) => /** @type {HTMLButtonElement | HTMLInputElement | HTMLSelectElement} */ (control),
  );
  const previouslyDisabled = controls.map((control) => control.disabled);
  for (const control of controls) control.disabled = true;
  let saved = false;
  try {
    await save();
    try {
      renderModelPage(await fetchModels());
      saved = true;
      status.textContent = message;
    } catch (cause) {
      status.textContent = `${message} Could not refresh the models: ${describe(cause)}. Reopen Models to reload.`;
    }
  } catch (cause) {
    status.textContent = `Could not save: ${describe(cause)}`;
  } finally {
    controls.forEach((control, index) => {
      control.disabled = previouslyDisabled[index] === true;
    });
    modelSettingsSaving = false;
    if (modelPage) renderHeroBanner(modelPage);
  }
  return saved;
}

/** @param {ModelPage} page */
function renderHeroBanner(page) {
  chosenModel =
    page.defaultProvider !== undefined && page.defaultModel !== undefined
      ? { provider: page.defaultProvider, id: page.defaultModel }
      : undefined;
  element("hero-model-name").textContent = chosenModel
    ? `${chosenModel.provider}/${chosenModel.id}`
    : "No default model set yet.";
  element("hero-provider-name").textContent = chosenModel
    ? providerDisplayName(chosenModel.provider)
    : "—";
  const key = element("hero-key-status");
  const stored = chosenModel && providerKeyed(page, chosenModel.provider);
  const custom = page.providers.find((provider) => provider.id === chosenModel?.provider);
  key.textContent = stored
    ? "● Credential stored"
    : custom
      ? "○ Custom endpoint"
      : "○ No stored credential";
  key.className = `status-pill ${stored ? "configured" : "unconfigured"}`;
  const available = page.models.some(
    (model) => model.provider === chosenModel?.provider && model.id === chosenModel.id,
  );
  /** @type {HTMLButtonElement} */ (element("hero-test-btn")).disabled =
    !available || !chosenModel || !configuredChoice(chosenModel, page);
  const thinking = /** @type {HTMLSelectElement} */ (element("hero-thinking-select"));
  thinking.replaceChildren(
    ...page.thinkingLevels.map((level) => {
      const option = make("option", "", level);
      option.value = level;
      return option;
    }),
  );
  thinking.value = page.defaultThinking ?? "medium";
  thinking.disabled = !available;
  element("hero-default-hint").textContent =
    chosenModel && !available
      ? "This saved default is no longer in the catalog. Choose another model in a provider's drawer."
      : "Used when a notebook, cell, or mode does not name its own model. Tests do not change the default.";
}

/** @param {string} [query] */
function renderProviderGrid(query) {
  if (!modelPage) return;
  const page = modelPage;
  const needle = (query ?? "").trim().toLowerCase();
  const ids = providerIds(page).sort((a, b) => {
    const priority = (/** @type {string} */ id) =>
      id === page.defaultProvider
        ? 0
        : providerKeyed(page, id)
          ? 1
          : page.providers.some((p) => p.id === id)
            ? 2
            : 3;
    return (
      priority(a) - priority(b) || providerDisplayName(a).localeCompare(providerDisplayName(b))
    );
  });
  const cards = [];
  for (const id of ids) {
    const name = providerDisplayName(id);
    const models = modelsForProvider(page, id);
    const custom = page.providers.find((provider) => provider.id === id);
    if (
      needle &&
      !`${id} ${name}`.toLowerCase().includes(needle) &&
      !models.some((model) => modelLabel(model).toLowerCase().includes(needle))
    )
      continue;
    const stored = providerKeyed(page, id);
    const local = custom && localEndpoint(custom.baseUrl);
    const card = make(
      "article",
      `provider-card ${stored ? "configured-card" : local ? "local-card" : "unconfigured-card"}${id === page.defaultProvider ? " default-provider" : ""}`,
    );
    const head = make("div", "provider-head");
    const brand = make("div", "provider-brand");
    const icon = make(
      "div",
      "provider-icon",
      KNOWN_PROVIDERS[id]?.icon ?? id[0]?.toUpperCase() ?? "P",
    );
    icon.setAttribute("aria-hidden", "true");
    const titles = make("div", "provider-titles");
    const desc = custom?.baseUrl ?? KNOWN_PROVIDERS[id]?.desc ?? id;
    const description = make("p", "", desc);
    description.title = desc;
    titles.append(make("h3", "", name), description);
    brand.append(icon, titles);
    const pill = make(
      "span",
      `status-pill ${stored ? "configured" : local ? "local" : "unconfigured"}`,
      stored
        ? "● Credential stored"
        : local
          ? "○ Local endpoint"
          : custom
            ? "○ Custom endpoint"
            : "○ Needs setup",
    );
    head.append(brand, pill);
    const meta = make("div", "provider-meta");
    const count = models.filter((model) => modelEnabled(model, page)).length;
    for (const [label, value] of [
      [
        "Credentials",
        custom?.apiKeyFromCommand
          ? "Command-managed"
          : stored
            ? "Stored locally"
            : "No stored credential",
      ],
      ["Models", `${count} of ${models.length} enabled`],
      ["Protocol", custom?.api || KNOWN_PROVIDERS[id]?.protocol || "Built-in catalog"],
    ]) {
      const row = make("div", "meta-row");
      row.append(make("span", "", label), make("span", "meta-value", value));
      meta.append(row);
    }
    const actions = make("div", "provider-actions");
    const configure = make(
      "button",
      "btn btn-sm btn-primary",
      stored || custom ? "Configure Models" : "Set Up Provider",
    );
    configure.type = "button";
    configure.setAttribute("aria-label", `${configure.textContent}: ${name}`);
    configure.addEventListener("click", () => openProviderDrawer(id));
    const test = make("button", "btn btn-sm btn-ghost", "Probe");
    test.type = "button";
    const model =
      models.find((model) => id === chosenModel?.provider && model.id === chosenModel.id) ??
      models[0];
    test.disabled = !model || !configuredChoice(model, page);
    test.title = model
      ? `Test ${model.provider}/${model.id} with one token`
      : "Add a model before testing";
    const status = make("div", "provider-probe-status");
    status.setAttribute("aria-live", "polite");
    test.addEventListener("click", () => {
      if (model) void testConfiguredModel(model, test, status);
    });
    actions.append(configure, test);
    card.append(head, meta, actions, status);
    cards.push(card);
  }
  element("models-provider-grid").replaceChildren(
    ...(cards.length
      ? cards
      : [
          make(
            "p",
            "models-none",
            needle
              ? "No matching providers or models."
              : "No providers found. Add a custom provider to get started.",
          ),
        ]),
  );
}

/** @param {string} id */
function openProviderDrawer(id) {
  if (!modelPage) return;
  currentDrawerProviderId = id;
  closeProbePopup(modelTestPopup());
  element("drawer-title").textContent = `${providerDisplayName(id)} Models`;
  element("drawer-status").textContent = "";
  element("drawer-add-model-row").hidden = true;
  renderDrawerContent(id, true);
  const dialog = /** @type {HTMLDialogElement} */ (element("provider-drawer-overlay"));
  if (!dialog.open) dialog.showModal();
}

function closeProviderDrawer() {
  /** @type {HTMLDialogElement} */ (element("provider-drawer-overlay")).close();
  currentDrawerProviderId = null;
  closeProbePopup(modelTestPopup());
  /** @type {HTMLInputElement} */ (element("drawer-key-input")).value = "";
  element("drawer-add-model-row").hidden = true;
}

/** @param {string} id @param {boolean} [resetFields] */
function renderDrawerContent(id, resetFields = false) {
  if (!modelPage) return;
  const page = modelPage;
  const custom = page.providers.find((provider) => provider.id === id);
  const stored = providerKeyed(page, id);
  const pill = element("drawer-cred-pill");
  pill.textContent = custom?.apiKeyFromCommand
    ? "● Command-managed"
    : stored
      ? "● Credential stored"
      : "○ No stored credential";
  pill.className = `status-pill ${stored ? "configured" : "unconfigured"}`;
  const input = /** @type {HTMLInputElement} */ (element("drawer-key-input"));
  if (resetFields) input.value = "";
  input.placeholder = custom?.apiKeyFromCommand
    ? "Enter a key to replace the configured key"
    : stored
      ? "New API key (blank keeps current credential)"
      : "API key or $ENV_VAR";
  element("drawer-clear-key-btn").hidden = !stored;
  element("drawer-key-reset-confirm").hidden = true;
  element("drawer-cred-hint").textContent = custom?.apiKeyFromCommand
    ? "A command supplies this credential. Stored command configuration is preserved unless explicitly replaced."
    : `Credentials apply to all models from this provider. ${custom ? "Custom keys are saved in models.json." : "Keys are saved in auth.json; OAuth credentials may already be present."}`;
  element("drawer-url-box").hidden = !custom;
  element("drawer-add-model-btn").hidden = !custom;
  if (custom && resetFields) {
    /** @type {HTMLInputElement} */ (element("drawer-url-input")).value = custom.baseUrl;
    fillProtocolSelect("drawer-api-select", custom.api);
  }
  const list = element("drawer-models-list");
  const rows = modelsForProvider(page, id).map((model) => {
    const isDefault = chosenModel?.provider === id && chosenModel.id === model.id;
    const customModel = custom?.models.find((entry) => entry.id === model.id);
    const item = make("div", `model-item${isDefault ? " is-default" : ""}`);
    const info = make("div", "model-item-info");
    const title = make("span", "model-item-title", model.id);
    title.title = modelLabel(model);
    const meta = make(
      "div",
      "model-item-meta",
      model.name !== model.id ? model.name : providerDisplayName(id),
    );
    if (isDefault) meta.append(make("span", "default-model-badge", "★ Default"));
    info.append(title, meta);
    const actions = make("div", "model-item-actions");
    if (customModel && custom) {
      const label = make("label", "model-context-label", "Context tokens");
      const tokens = make("input", "model-item-tokens");
      tokens.type = "number";
      tokens.min = "1";
      tokens.step = "1";
      tokens.value = String(customModel.contextWindow ?? DEFAULT_CONTEXT_WINDOW);
      tokens.setAttribute("aria-label", `Context window tokens for ${model.id}`);
      tokens.addEventListener("change", async () => {
        try {
          const value = contextTokens(tokens.value, DEFAULT_CONTEXT_WINDOW);
          const edits = providerEdits(page.providers);
          const edit = edits
            .find((provider) => provider.id === id)
            ?.models.find((entry) => entry.id === model.id);
          if (!edit) return;
          edit.contextWindow = value;
          if (!(await saveModelProviders(edits, `Saved context window for ${model.id}.`)))
            tokens.value = String(customModel.contextWindow ?? DEFAULT_CONTEXT_WINDOW);
        } catch (cause) {
          tokens.value = String(customModel.contextWindow ?? DEFAULT_CONTEXT_WINDOW);
          modelSettingsStatus().textContent = describe(cause);
        }
      });
      label.append(tokens);
      actions.append(label);
    }
    const defaultButton = make("button", "btn btn-sm", isDefault ? "★ Default" : "Set Default");
    defaultButton.type = "button";
    defaultButton.disabled = isDefault;
    defaultButton.addEventListener(
      "click",
      () =>
        void saveModelSettings(
          () => post("/api/models/default", { provider: id, model: model.id }),
          `Set ${model.provider}/${model.id} as the default.`,
        ),
    );
    const test = make("button", "btn btn-sm btn-ghost", "Test");
    test.type = "button";
    test.disabled = !configuredChoice(model, page);
    test.title = `Ask ${model.provider}/${model.id} for one token`;
    const status = make("div", "drawer-probe-status");
    status.setAttribute("aria-live", "polite");
    test.addEventListener("click", () => void testConfiguredModel(model, test, status));
    const toggle = modelToggleSwitch(model, page);
    /** @type {HTMLInputElement} */ (toggle.querySelector("input")).disabled = !configuredChoice(
      model,
      page,
    );
    actions.append(defaultButton, test, toggle);
    if (customModel && custom) {
      const remove = make("button", "btn btn-sm btn-ghost", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${model.id}`);
      remove.disabled = custom.models.length === 1;
      remove.title = remove.disabled
        ? "A provider needs at least one model. Remove the provider instead."
        : `Remove ${model.id}`;
      const confirmation = make("span", "model-remove-confirm");
      confirmation.hidden = true;
      const confirm = make("button", "btn btn-sm btn-danger", "Confirm");
      confirm.type = "button";
      const cancel = make("button", "btn btn-sm", "Cancel");
      cancel.type = "button";
      remove.addEventListener("click", () => {
        remove.hidden = true;
        confirmation.hidden = false;
      });
      cancel.addEventListener("click", () => {
        confirmation.hidden = true;
        remove.hidden = false;
      });
      confirm.addEventListener("click", () => {
        const edits = providerEdits(page.providers);
        const provider = edits.find((entry) => entry.id === id);
        if (!provider) return;
        provider.models = provider.models.filter((entry) => entry.id !== model.id);
        void saveModelProviders(
          edits,
          `Removed custom model ${model.id}. Saved defaults are unchanged.`,
        );
      });
      confirmation.append(make("span", "", "Remove model?"), confirm, cancel);
      actions.append(remove, confirmation);
    }
    item.append(info, actions, status);
    return item;
  });
  list.replaceChildren(
    ...(rows.length ? rows : [make("p", "models-none", "No models found for this provider.")]),
  );
  element("drawer-provider-actions").hidden = !custom;
  element("drawer-remove-provider-btn").hidden = false;
  element("drawer-remove-confirm").hidden = true;
}

/** @param {string} id @param {string} value */
function fillProtocolSelect(id, value) {
  const select = /** @type {HTMLSelectElement} */ (element(id));
  select.replaceChildren(
    ...(modelPage?.apis ?? []).map((api) => {
      const option = make("option", "", api);
      option.value = api;
      return option;
    }),
  );
  select.value = value;
}

async function saveDrawerKey() {
  const id = currentDrawerProviderId;
  if (!id || !modelPage) return;
  const input = /** @type {HTMLInputElement} */ (element("drawer-key-input"));
  const key = input.value.trim();
  if (!key) {
    input.focus();
    return;
  }
  if (key.startsWith("!")) {
    modelSettingsStatus().textContent = "A key cannot be a shell command from this page.";
    return;
  }
  const edits = providerEdits(modelPage.providers);
  const custom = edits.find((provider) => provider.id === id);
  if (custom) custom.apiKey = key;
  const message = `Saved API key for ${providerDisplayName(id)}.`;
  const saved = custom
    ? await saveModelProviders(edits, message)
    : await saveModelSettings(
        () => post("/api/models/key", { provider: id, apiKey: key }),
        message,
      );
  if (saved) input.value = "";
}

async function clearDrawerKey() {
  const id = currentDrawerProviderId;
  if (!id) return;
  if (
    await saveModelSettings(
      () => post("/api/models/key", { provider: id, clearApiKey: true }),
      `Removed stored API key for ${providerDisplayName(id)}.`,
    )
  ) {
    element("drawer-key-reset-confirm").hidden = true;
    /** @type {HTMLInputElement} */ (element("drawer-key-input")).value = "";
  }
}

async function saveDrawerUrl() {
  if (!modelPage || !currentDrawerProviderId) return;
  const edits = providerEdits(modelPage.providers);
  const provider = edits.find((entry) => entry.id === currentDrawerProviderId);
  if (!provider) return;
  provider.baseUrl = /** @type {HTMLInputElement} */ (element("drawer-url-input")).value.trim();
  provider.api = /** @type {HTMLSelectElement} */ (element("drawer-api-select")).value;
  await saveModelProviders(edits, `Saved endpoint for ${providerDisplayName(provider.id)}.`);
}

function toggleDrawerAddModel() {
  const row = element("drawer-add-model-row");
  row.hidden = !row.hidden;
  if (!row.hidden) {
    /** @type {HTMLInputElement} */ (element("drawer-new-model-id")).value = "";
    /** @type {HTMLInputElement} */ (element("drawer-new-model-tokens")).value =
      String(DEFAULT_CONTEXT_WINDOW);
    element("drawer-new-model-id").focus();
  }
}

async function submitDrawerNewModel() {
  if (!modelPage || !currentDrawerProviderId) return;
  const idInput = /** @type {HTMLInputElement} */ (element("drawer-new-model-id"));
  const id = idInput.value.trim();
  if (!id) {
    idInput.focus();
    modelSettingsStatus().textContent = "Enter a model ID.";
    return;
  }
  const edits = providerEdits(modelPage.providers);
  const provider = edits.find((entry) => entry.id === currentDrawerProviderId);
  if (!provider) return;
  if (modelsForProvider(modelPage, provider.id).some((model) => model.id === id)) {
    modelSettingsStatus().textContent = "This model is already listed for this provider.";
    return;
  }
  try {
    const tokens = contextTokens(
      /** @type {HTMLInputElement} */ (element("drawer-new-model-tokens")).value,
      DEFAULT_CONTEXT_WINDOW,
    );
    provider.models.push({ id, contextWindow: tokens, enabled: false });
    if (await saveModelProviders(edits, `Added ${id}.`)) {
      idInput.value = "";
      element("drawer-add-model-row").hidden = true;
    }
  } catch (cause) {
    modelSettingsStatus().textContent = describe(cause);
  }
}

async function removeDrawerProvider() {
  const id = currentDrawerProviderId;
  if (!modelPage || !id) return;
  const message = `Removed custom configuration for ${providerDisplayName(id)}. Stored credentials and defaults are unchanged.`;
  if (
    await saveModelProviders(
      providerEdits(modelPage.providers.filter((provider) => provider.id !== id)),
      message,
    )
  ) {
    closeProviderDrawer();
    element("models-status").textContent = message;
  }
}

function openAddProviderDialog() {
  if (!modelPage) return;
  for (const id of ["add-prov-id", "add-prov-url", "add-prov-model", "add-prov-key"]) {
    /** @type {HTMLInputElement} */ (element(id)).value = "";
  }
  /** @type {HTMLInputElement} */ (element("add-prov-tokens")).value =
    String(DEFAULT_CONTEXT_WINDOW);
  fillProtocolSelect("add-prov-api", "openai-completions");
  element("add-provider-status").textContent = "";
  /** @type {HTMLDialogElement} */ (element("add-provider-dialog")).showModal();
}

function closeAddProviderDialog() {
  /** @type {HTMLDialogElement} */ (element("add-provider-dialog")).close();
  /** @type {HTMLInputElement} */ (element("add-prov-key")).value = "";
}

async function saveNewProvider() {
  if (!modelPage) return;
  const value = (/** @type {string} */ id) =>
    /** @type {HTMLInputElement} */ (element(id)).value.trim();
  try {
    const id = value("add-prov-id");
    if (modelPage.providers.some((provider) => provider.id === id)) {
      throw new Error(
        "This provider already exists. Edit it in Configure Models, or choose a different identifier.",
      );
    }
    const provider = {
      id,
      baseUrl: value("add-prov-url"),
      api: value("add-prov-api"),
      models: [
        {
          id: value("add-prov-model"),
          contextWindow: contextTokens(value("add-prov-tokens"), DEFAULT_CONTEXT_WINDOW),
          enabled: false,
        },
      ],
      ...(value("add-prov-key") ? { apiKey: value("add-prov-key") } : {}),
    };
    if (provider.apiKey?.startsWith("!"))
      throw new Error("A key cannot be a shell command from this page.");
    const message = `Created provider ${providerDisplayName(id)}.`;
    if (await saveModelProviders([...providerEdits(modelPage.providers), provider], message)) {
      closeAddProviderDialog();
      element("models-status").textContent = message;
      if (modelPage.providers.some((entry) => entry.id === id)) openProviderDrawer(id);
    }
  } catch (cause) {
    modelSettingsStatus().textContent = describe(cause);
  }
}

async function testDefaultModel() {
  if (!chosenModel) return;
  await testConfiguredModel(
    { ...chosenModel, name: chosenModel.id },
    /** @type {HTMLButtonElement} */ (element("hero-test-btn")),
    element("hero-probe-status"),
  );
}

async function changeDefaultThinking() {
  if (!chosenModel) return;
  const select = /** @type {HTMLSelectElement} */ (element("hero-thinking-select"));
  const thinking = select.value;
  const before = modelPage?.defaultThinking ?? "medium";
  if (
    !(await saveModelSettings(
      () =>
        post("/api/models/default", {
          provider: chosenModel?.provider,
          model: chosenModel?.id,
          thinking,
        }),
      `Set default thinking level to ${thinking}.`,
    ))
  )
    select.value = before;
}

/** @param {ModelPage} page */
function renderModelPage(page) {
  modelPage = page;
  closeProbePopup(modelTestPopup());
  renderHeroBanner(page);
  renderProviderGrid(/** @type {HTMLInputElement} */ (element("models-search")).value);
  if (
    currentDrawerProviderId !== null &&
    /** @type {HTMLDialogElement} */ (element("provider-drawer-overlay")).open
  )
    renderDrawerContent(currentDrawerProviderId);
  cellModels = configuredModelsOf(page).map((model) => `${model.provider}/${model.id}`);
  fillModelSelects();
}

/** The notebook the model dialog is choosing for, and the model it names now. */
let modelTarget = "";
/** @type {string | undefined} */
let modelCurrent;
/** The model page the dialog last loaded, so a search filters that and not the Models tab. */
/** @type {ModelPage | undefined} */
let notebookModels;

/**
 * Models explicitly enabled in Settings → Models whose provider has a stored
 * key, or whose custom provider was added.
 * @param {ModelPage} page
 * @returns {ModelChoice[]}
 */
function configuredModelsOf(page) {
  const ids = new Set(page.keyed ?? []);
  for (const provider of page.providers ?? []) {
    if (provider.id !== "") ids.add(provider.id);
  }
  return page.models
    .filter((model) => ids.has(model.provider))
    .filter((model) => isModelToggleEnabled(model, page));
}

/**
 * Opens the list of configured models for `notebook`. `current` is the one it
 * names now, when it names one.
 * @param {string} notebook
 * @param {string} [current]
 */
async function openNotebookModel(notebook, current) {
  modelTarget = notebook;
  modelCurrent = current;
  const dialog = /** @type {HTMLDialogElement} */ (element("notebook-model-dialog"));
  element("notebook-model-title").textContent = notebook;
  const status = element("notebook-model-status");
  status.textContent = "Loading…";
  element("notebook-model-list").replaceChildren();
  element("notebook-model-chosen").textContent =
    current === undefined ? "No model chosen yet." : current;
  /** @type {HTMLInputElement} */ (element("notebook-model-search")).value = "";
  if (!dialog.open) dialog.showModal();
  try {
    notebookModels = await fetchModels();
    renderNotebookModelChoices(
      configuredModelsOf(notebookModels),
      /** @type {HTMLInputElement} */ (element("notebook-model-search")).value,
    );
    status.textContent = "";
    /** @type {HTMLInputElement} */ (element("notebook-model-search")).focus();
  } catch (cause) {
    status.textContent = `Could not load the models: ${describe(cause)}`;
  }
}

/**
 * @param {ModelChoice[]} models
 * @param {string} query
 */
function renderNotebookModelChoices(models, query) {
  closeProbePopup(modelTestPopup());
  const list = element("notebook-model-list");
  const needle = query.trim().toLowerCase();
  const matched = models
    .filter((model) => needle === "" || modelLabel(model).toLowerCase().includes(needle))
    .sort((a, b) => {
      const aCurrent = `${a.provider}/${a.id}` === modelCurrent;
      const bCurrent = `${b.provider}/${b.id}` === modelCurrent;
      if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;
      const pA = modelSortPriority(a, notebookModels);
      const pB = modelSortPriority(b, notebookModels);
      if (pA !== pB) return pA - pB;
      const rankDiff = rank(a, needle) - rank(b, needle);
      if (rankDiff !== 0) return rankDiff;
      return modelLabel(a).localeCompare(modelLabel(b));
    });

  const clear = make("button", "", "Use the default");
  clear.type = "button";
  if (modelCurrent === undefined) clear.setAttribute("aria-current", "true");
  clear.addEventListener("click", () => void chooseNotebookModel(""));
  const none = document.createElement("li");
  none.append(clear);

  list.replaceChildren(
    none,
    ...matched.map((model) =>
      modelChoiceItem(model, notebookModels, {
        current: `${model.provider}/${model.id}` === modelCurrent,
        onChoose: () => void chooseNotebookModel(`${model.provider}/${model.id}`),
      }),
    ),
  );
  if (matched.length === 0) {
    list.append(
      make(
        "li",
        "models-none",
        needle === ""
          ? "No models enabled. Select models in Settings → Models after configuring a provider."
          : "No matching enabled model.",
      ),
    );
  }
}

/** @param {string} model an empty string clears the notebook's model */
async function chooseNotebookModel(model) {
  const notebook = modelTarget;
  const wanted = model === "" ? undefined : model;
  const dialog = /** @type {HTMLDialogElement} */ (element("notebook-model-dialog"));
  if (wanted === modelCurrent) {
    dialog.close();
    return;
  }
  const status = element("notebook-model-status");
  status.textContent = "";
  try {
    const entry = /** @type {NotebookEntry} */ (
      await (await post("/api/notebooks/model", { notebook, model })).json()
    );
    dialog.close();
    if (watching?.state.notebook === entry.path) {
      if (entry.model !== undefined) watching.state.model = entry.model;
      else delete watching.state.model;
      renderSession();
    }
    if (!element("list").hidden) await showList();
    else await refreshTree();
  } catch (cause) {
    status.textContent = `Could not set the model: ${describe(cause)}`;
  }
}

/** @returns {Promise<ModelPage>} */
async function fetchModels() {
  const response = await request("/api/models");
  if (!response.ok) {
    throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
  }
  return response.json();
}

async function openModels() {
  closeSettingsMenu();
  sessionStorage.setItem("activeTab", "models");
  element("workspace").hidden = true;
  element("modes").hidden = true;
  element("models").hidden = false;
  element("menu-modes").removeAttribute("aria-current");
  element("menu-models").setAttribute("aria-current", "page");
  const status = element("models-status");
  status.textContent = "Loading…";
  try {
    renderModelPage(await fetchModels());
    status.textContent = "";
    /** @type {HTMLInputElement} */ (element("models-search")).focus();
  } catch (cause) {
    status.textContent = `Could not load the models: ${describe(cause)}`;
  }
}

/** The notebook page: the directory and whichever notebook or list is open. */
function showNotebook() {
  closeSettingsMenu();
  sessionStorage.setItem("activeTab", "notebook");
  closeProbePopup(modelTestPopup());
  closeProviderDrawer();
  closeAddProviderDialog();
  element("models").hidden = true;
  element("modes").hidden = true;
  element("workspace").hidden = false;
  element("menu-models").removeAttribute("aria-current");
  element("menu-modes").removeAttribute("aria-current");
  if (!element("list").hidden) void showList();
  else if (watching !== undefined) renderSession();
}

async function openModes() {
  closeSettingsMenu();
  closeProviderDrawer();
  closeAddProviderDialog();
  sessionStorage.setItem("activeTab", "modes");
  closeProbePopup(modelTestPopup());
  element("workspace").hidden = true;
  element("models").hidden = true;
  element("modes").hidden = false;
  element("menu-models").removeAttribute("aria-current");
  element("menu-modes").setAttribute("aria-current", "page");
  element("mode-editor").hidden = true;
  const status = element("modes-status");
  status.textContent = "Loading…";
  try {
    await fetchModes();
    renderOwnModes();
    status.textContent = ownModes.length === 0 ? "No modes of your own yet." : "";
  } catch (cause) {
    status.textContent = `Could not load the modes: ${describe(cause)}`;
  }
}

/** Draws the user's modes, each with a way to change it or remove it. */
function renderOwnModes() {
  element("modes-list").replaceChildren(
    ...ownModes.map((mode) => {
      const item = document.createElement("li");
      const text = document.createElement("div");
      text.append(make("span", "title", mode.name));
      if (mode.problems !== undefined) text.append(make("p", "status", mode.problems.join("\n")));
      const actions = make("div", "modes-actions");
      if (mode.problems === undefined) {
        const edit = make("button", "", "Edit");
        edit.type = "button";
        edit.addEventListener("click", () => openModeEditor(mode));
        actions.append(edit);
      }
      const remove = make("button", "", "Delete");
      remove.type = "button";
      remove.addEventListener("click", () => void deleteMode(mode.name));
      actions.append(remove);
      item.append(text, actions);
      return item;
    }),
  );
}

/**
 * The form for a new mode, or for `mode` when one is being changed.
 * @param {EditableMode} [mode]
 */
function openModeEditor(mode) {
  element("mode-editor").hidden = false;
  element("mode-editor-title").textContent = mode === undefined ? "New mode" : mode.name;
  /** @type {HTMLInputElement} */ (element("mode-name")).value = mode?.name ?? "";
  /** @type {HTMLInputElement} */ (element("mode-model")).value = mode?.model ?? "";
  const limitTools = /** @type {HTMLInputElement} */ (element("mode-limit-tools"));
  limitTools.checked = mode?.tools !== undefined;
  /** @type {HTMLTextAreaElement} */ (element("mode-tools")).value = (mode?.tools ?? []).join("\n");
  const limitSkills = /** @type {HTMLInputElement} */ (element("mode-limit-skills"));
  limitSkills.checked = mode?.skills !== undefined;
  /** @type {HTMLTextAreaElement} */ (element("mode-skills")).value = (mode?.skills ?? []).join(
    "\n",
  );
  /** @type {HTMLTextAreaElement} */ (element("mode-prompt")).value = mode?.prompt ?? "";
  /** @type {HTMLInputElement} */ (element("mode-bare")).checked = mode?.bare === true;
  /** @type {HTMLInputElement} */ (element("mode-name")).dataset.original = mode?.name ?? "";
  showModeLists();
  showModePrompt();
  /** @type {HTMLInputElement} */ (element("mode-name")).focus();
}

/** Hides the system prompt while the mode sends none. */
function showModePrompt() {
  const bare = /** @type {HTMLInputElement} */ (element("mode-bare")).checked;
  const prompt = element("mode-prompt");
  if (prompt.parentElement instanceof HTMLElement) prompt.parentElement.hidden = bare;
}

/** Shows the tool and skill lists only when the mode restricts them. */
function showModeLists() {
  element("mode-tools").hidden = !(
    /** @type {HTMLInputElement} */ (element("mode-limit-tools")).checked
  );
  element("mode-skills").hidden = !(
    /** @type {HTMLInputElement} */ (element("mode-limit-skills")).checked
  );
}

/** @param {string} text */
function linesOf(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** The mode the form describes. */
function modeFromForm() {
  const limitTools = /** @type {HTMLInputElement} */ (element("mode-limit-tools")).checked;
  const limitSkills = /** @type {HTMLInputElement} */ (element("mode-limit-skills")).checked;
  const bare = /** @type {HTMLInputElement} */ (element("mode-bare")).checked;
  return {
    name: /** @type {HTMLInputElement} */ (element("mode-name")).value.trim(),
    bare,
    prompt: bare ? "" : /** @type {HTMLTextAreaElement} */ (element("mode-prompt")).value,
    model: /** @type {HTMLInputElement} */ (element("mode-model")).value.trim(),
    tools: limitTools
      ? linesOf(/** @type {HTMLTextAreaElement} */ (element("mode-tools")).value)
      : null,
    skills: limitSkills
      ? linesOf(/** @type {HTMLTextAreaElement} */ (element("mode-skills")).value)
      : null,
  };
}

/** @param {Event} event */
async function saveMode(event) {
  event.preventDefault();
  if (element("mode-editor").hidden) return;
  const status = element("modes-status");
  const body = modeFromForm();
  if (body.name === "") {
    status.textContent = "Name the mode.";
    return;
  }
  const original = /** @type {HTMLInputElement} */ (element("mode-name")).dataset.original ?? "";
  status.textContent = "";
  try {
    await post(original === "" ? "/api/modes" : `/api/modes/${encodeURIComponent(original)}`, body);
    element("mode-editor").hidden = true;
    await fetchModes();
    renderOwnModes();
    status.textContent = `Saved ${body.name}.`;
  } catch (cause) {
    status.textContent = `Could not save the mode: ${describe(cause)}`;
  }
}

/** @param {string} name */
async function deleteMode(name) {
  if (!window.confirm(`Delete the mode ${name}? A notebook that names it will no longer run.`)) {
    return;
  }
  const status = element("modes-status");
  status.textContent = "";
  try {
    const response = await request(`/api/modes/${encodeURIComponent(name)}`, { method: "DELETE" });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    if (/** @type {HTMLInputElement} */ (element("mode-name")).dataset.original === name) {
      element("mode-editor").hidden = true;
    }
    await fetchModes();
    renderOwnModes();
    status.textContent = ownModes.length === 0 ? "No modes of your own yet." : `Deleted ${name}.`;
  } catch (cause) {
    status.textContent = `Could not delete the mode: ${describe(cause)}`;
  }
}

/** @param {import("./model-settings.js").ProviderEdit[]} providers @param {string} message */
async function saveModelProviders(providers, message) {
  try {
    for (const provider of providers) validateProvider(provider, modelPage?.apis ?? []);
  } catch (cause) {
    modelSettingsStatus().textContent = describe(cause);
    return false;
  }
  return saveModelSettings(() => post("/api/models/providers", { providers }), message);
}

/**
 * Disconnects the current browser session from the server, clearing credentials
 * and presenting the connect form.
 */
async function disconnect() {
  closeSettingsMenu();
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    /** @type {HTMLDialogElement} */ (dialog).close();
  }
  try {
    const response = await fetch("/api/disconnect", { method: "POST" });
    /** @type {{ authenticate?: Method }} */
    const told = await response.json().catch(() => ({}));
    void askToConnect(told.authenticate ?? "password");
  } catch {
    void askToConnect("password");
  }
}

const THEMES = /** @type {const} */ ([
  "original",
  "minimalist",
  "terminal",
  "editorial",
  "bento",
  "monochrome",
  "warm-paper",
  "operator",
  "espresso",
  "cybernetic",
]);
/** @typedef {(typeof THEMES)[number]} UITheme */

const THEME_STORAGE_KEY = "octo-ui-theme";
const MODE_STORAGE_KEY = "octo-ui-mode";

/**
 * Default color mode for a theme.
 * @param {UITheme} theme
 * @returns {"dark" | "light"}
 */
function defaultModeForTheme(theme) {
  return theme === "minimalist" ||
    theme === "terminal" ||
    theme === "espresso" ||
    theme === "cybernetic"
    ? "dark"
    : "light";
}

/**
 * Sets the active UI mode (dark or light).
 * @param {"dark" | "light"} mode
 */
function setUIMode(mode) {
  document.documentElement.setAttribute("data-mode", mode);
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Local storage might be blocked in restricted iframe environments.
  }
  updateModeDisplays(mode);
}

/**
 * Toggles between dark and light mode.
 */
function toggleUIMode() {
  const current = document.documentElement.getAttribute("data-mode") === "light" ? "light" : "dark";
  const next = current === "dark" ? "light" : "dark";
  setUIMode(next);
}

/**
 * Updates UI mode toggle buttons/labels.
 * @param {"dark" | "light"} mode
 */
function updateModeDisplays(mode) {
  const icon = document.getElementById("mode-icon");
  const label = document.getElementById("mode-label");
  if (icon instanceof HTMLElement) {
    icon.textContent = mode === "dark" ? "🌙" : "☀️";
  }
  if (label instanceof HTMLElement) {
    label.textContent = mode === "dark" ? "Dark" : "Light";
  }
}

/**
 * Sets the active UI theme, updating the DOM dataset, localStorage, and menu state.
 * @param {UITheme} theme
 */
function setUITheme(theme) {
  if (theme === "original") {
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-mode");
  } else {
    document.documentElement.setAttribute("data-theme", theme);
    let savedMode = "";
    try {
      savedMode = localStorage.getItem(MODE_STORAGE_KEY) ?? "";
    } catch {
      // Ignore storage errors.
    }
    const mode =
      savedMode === "dark" || savedMode === "light"
        ? /** @type {"dark" | "light"} */ (savedMode)
        : defaultModeForTheme(theme);
    setUIMode(mode);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Local storage might be blocked in restricted iframe environments.
  }
  updateThemeMenuItems(theme);
}

/**
 * Updates aria-checked on theme radio buttons.
 * @param {UITheme} activeTheme
 */
function updateThemeMenuItems(activeTheme) {
  for (const t of THEMES) {
    const btn = document.getElementById(`theme-${t}`);
    if (btn instanceof HTMLElement) {
      btn.setAttribute("aria-checked", t === activeTheme ? "true" : "false");
    }
  }
}

/**
 * Initializes the UI theme switcher and binds click handlers to settings menu items.
 */
function initUITheme() {
  let saved = "";
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY) ?? "";
  } catch {
    // Ignore storage errors.
  }
  const theme = THEMES.includes(/** @type {UITheme} */ (saved))
    ? /** @type {UITheme} */ (saved)
    : "original";
  setUITheme(theme);

  const toggleBtn = document.getElementById("theme-mode-toggle");
  if (toggleBtn instanceof HTMLElement) {
    toggleBtn.addEventListener("click", () => toggleUIMode());
  }

  const uiSubmenu = document.getElementById("menu-ui-style-submenu");
  const uiStyleBtn = document.getElementById("menu-ui-style");
  if (uiSubmenu && uiStyleBtn) {
    uiStyleBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const list = document.getElementById("ui-styles-list");
      if (list && list.hidden) {
        openUISubmenu();
      } else {
        closeUISubmenu();
      }
    });

    uiSubmenu.addEventListener("mouseenter", () => {
      openUISubmenu();
    });
    uiSubmenu.addEventListener("mouseleave", () => {
      closeUISubmenu();
    });
  }

  for (const t of THEMES) {
    const btn = document.getElementById(`theme-${t}`);
    if (btn instanceof HTMLElement) {
      btn.addEventListener("click", () => {
        setUITheme(t);
        closeSettingsMenu();
      });
    }
  }
}

element("settings-button").addEventListener("click", () => {
  const list = element("settings-list");
  const opening = list.hidden;
  list.hidden = !opening;
  element("settings-button").setAttribute("aria-expanded", opening ? "true" : "false");
  if (!opening) {
    closeUISubmenu();
    closeSidebarSubmenu();
  }
});
element("disconnect-button").addEventListener("click", () => void disconnect());
element("menu-modes").addEventListener("click", () => void openModes());
element("menu-models").addEventListener("click", () => void openModels());
initUITheme();
initSidebarStyle();
element("home").addEventListener("click", () => {
  if (location.hash === "" || location.hash === "#") {
    showNotebook();
  }
});
element("modes-close").addEventListener("click", showNotebook);
element("models-close").addEventListener("click", showNotebook);
element("modes-new").addEventListener("click", () => openModeEditor());
element("modes-form").addEventListener("submit", (event) => void saveMode(event));
element("mode-cancel").addEventListener("click", () => {
  element("mode-editor").hidden = true;
});
element("mode-limit-tools").addEventListener("change", showModeLists);
element("mode-bare").addEventListener("change", showModePrompt);
element("mode-limit-skills").addEventListener("change", showModeLists);
element("notebook-mode").addEventListener("change", () => {
  if (watching === undefined) return;
  void chooseNotebookMode(
    watching.state.notebook,
    /** @type {HTMLSelectElement} */ (element("notebook-mode")),
  );
});
element("notebook-model").addEventListener("click", () => {
  if (watching === undefined) return;
  void openNotebookModel(watching.state.notebook, watching.state.model);
});
element("cell-rounds-close").addEventListener("click", () => {
  /** @type {HTMLDialogElement} */ (element("cell-rounds-dialog")).close();
});
element("chat-details-close").addEventListener("click", () => {
  /** @type {HTMLDialogElement} */ (element("chat-details-dialog")).close();
});
element("notebook-model-cancel").addEventListener("click", () => {
  /** @type {HTMLDialogElement} */ (element("notebook-model-dialog")).close();
});
element("notebook-model-close").addEventListener("click", () => {
  /** @type {HTMLDialogElement} */ (element("notebook-model-dialog")).close();
});
element("image-preview-close").addEventListener("click", () => {
  /** @type {HTMLDialogElement} */ (element("image-preview-dialog")).close();
});
element("image-preview-dialog").addEventListener("click", (event) => {
  if (event.target === element("image-preview-dialog")) {
    /** @type {HTMLDialogElement} */ (element("image-preview-dialog")).close();
  }
});
element("notebook-model-search").addEventListener("input", () => {
  if (notebookModels === undefined) return;
  renderNotebookModelChoices(
    configuredModelsOf(notebookModels),
    /** @type {HTMLInputElement} */ (element("notebook-model-search")).value,
  );
});
element("models-search").addEventListener("input", () => {
  renderProviderGrid(/** @type {HTMLInputElement} */ (element("models-search")).value);
});
element("models-add-custom-btn").addEventListener("click", openAddProviderDialog);
element("add-provider-close").addEventListener("click", closeAddProviderDialog);
element("add-provider-cancel").addEventListener("click", closeAddProviderDialog);
element("add-provider-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void saveNewProvider();
});

/** @type {Record<string, string>} */
const PROVIDER_PRESET_URLS = {
  ollama: "http://localhost:11434/v1",
  lmstudio: "http://localhost:1234/v1",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
};
for (const button of document.querySelectorAll(".preset-chip[data-preset]")) {
  button.addEventListener("click", () => {
    const preset = button.getAttribute("data-preset");
    const url = preset && PROVIDER_PRESET_URLS[preset];
    if (!preset || !url) return;
    /** @type {HTMLInputElement} */ (element("add-prov-id")).value = preset;
    /** @type {HTMLInputElement} */ (element("add-prov-url")).value = url;
    /** @type {HTMLSelectElement} */ (element("add-prov-api")).value = "openai-completions";
    // Installed models and their limits vary; presets must not invent them.
    /** @type {HTMLInputElement} */ (element("add-prov-model")).value = "";
    /** @type {HTMLInputElement} */ (element("add-prov-tokens")).value =
      String(DEFAULT_CONTEXT_WINDOW);
    element("add-prov-model").focus();
  });
}

element("drawer-close").addEventListener("click", closeProviderDrawer);
element("provider-drawer-overlay").addEventListener("click", (event) => {
  if (event.target === element("provider-drawer-overlay")) {
    closeProviderDrawer();
  }
});
element("add-provider-dialog").addEventListener("click", (event) => {
  if (event.target === element("add-provider-dialog")) {
    closeAddProviderDialog();
  }
});

element("drawer-save-key-btn").addEventListener("click", () => void saveDrawerKey());
element("drawer-clear-key-btn").addEventListener("click", () => {
  element("drawer-key-reset-confirm").hidden = false;
});
element("drawer-confirm-reset-key").addEventListener("click", () => void clearDrawerKey());
element("drawer-cancel-reset-key").addEventListener("click", () => {
  element("drawer-key-reset-confirm").hidden = true;
});
element("drawer-remove-provider-btn").addEventListener("click", () => {
  element("drawer-remove-provider-btn").hidden = true;
  element("drawer-remove-confirm").hidden = false;
});
element("drawer-cancel-remove-btn").addEventListener("click", () => {
  element("drawer-remove-provider-btn").hidden = false;
  element("drawer-remove-confirm").hidden = true;
});
element("drawer-confirm-remove-btn").addEventListener("click", () => void removeDrawerProvider());
element("provider-drawer-overlay").addEventListener("cancel", (event) => {
  event.preventDefault();
  closeProviderDrawer();
});
element("add-provider-dialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  closeAddProviderDialog();
});
element("drawer-key-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    void saveDrawerKey();
  }
});
for (const id of ["drawer-new-model-id", "drawer-new-model-tokens"]) {
  element(id).addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void submitDrawerNewModel();
    }
  });
}
element("drawer-save-url-btn").addEventListener("click", () => void saveDrawerUrl());
element("drawer-add-model-btn").addEventListener("click", toggleDrawerAddModel);
element("drawer-cancel-new-model").addEventListener("click", () => {
  element("drawer-add-model-row").hidden = true;
});
element("drawer-submit-new-model").addEventListener("click", () => void submitDrawerNewModel());

element("hero-test-btn").addEventListener("click", () => void testDefaultModel());
element("hero-thinking-select").addEventListener("change", () => void changeDefaultThinking());

element("fold-all").addEventListener("click", () => setAllFolded(allExpanded()));
element("run-all").addEventListener("click", () => void startRun());
element("interrupt").addEventListener("click", () => void interrupt());
element("run-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void startRun(undefined, valuesTyped());
});
element("run-stop").addEventListener("click", () => void interrupt());
element("edit").addEventListener("click", () => beginEditing());
element("file-accept").addEventListener("click", () => void decideOpenFile("accept"));
element("file-reject").addEventListener("click", () => void decideOpenFile("reject"));
element("file-accept-selected").addEventListener("click", () => {
  if (selectedDiffLines.size > 0) {
    void decideOpenFile("accept", Array.from(selectedDiffLines));
  }
});
element("file-reject-selected").addEventListener("click", () => {
  if (selectedDiffLines.size > 0) {
    void decideOpenFile("reject", Array.from(selectedDiffLines));
  }
});
element("file-preview-toggle").addEventListener("click", () => {
  if (openPane === "notebook") return;
  const current = filePreviewModes.get(openPane) === "preview" ? "source" : "preview";
  filePreviewModes.set(openPane, current);
  const review = reviewsOf().find((item) => item.path === openPane);
  showFileChrome(openPane, false, review);
  renderFileBody(fileSource, review);
});
element("file-edit").addEventListener("click", beginFileEdit);
element("file-rename").addEventListener("click", () => {
  if (openPane !== "notebook" && !element("file-view").hidden) void renameOtherFile(openPane);
});
element("file-wrap").addEventListener("click", toggleFileWrap);
element("file-save").addEventListener("click", () => void saveFileEdit());
element("file-cancel-edit").addEventListener("click", cancelFileEdit);
element("file-editor").addEventListener("input", () => {
  if (openPane !== "notebook") fileDrafts.set(openPane, fileEditor().value);
});
element("file-close").addEventListener("click", () => {
  if (openPane !== "notebook") closeText(openPane);
});
element("duplicate").addEventListener("click", () => void duplicate());
element("export").addEventListener("click", () => {
  const list = element("export-list");
  const opening = list.hidden;
  list.hidden = !opening;
  element("export").setAttribute("aria-expanded", opening ? "true" : "false");
});
element("export-html").addEventListener("click", () => {
  closeExportMenu();
  void exportRun("html");
});
element("export-markdown").addEventListener("click", () => {
  closeExportMenu();
  void exportRun("markdown");
});
element("export-bundle").addEventListener("click", () => {
  closeExportMenu();
  void exportCurrentBundle();
});
element("view-button").addEventListener("click", () => {
  const list = element("view-list");
  const opening = list.hidden;
  list.hidden = !opening;
  element("view-button").setAttribute("aria-expanded", opening ? "true" : "false");
});
element("to-author-view").addEventListener("click", closeViewMenu);
element("to-run-view").addEventListener("click", closeViewMenu);
element("to-preview-view").addEventListener("click", closeViewMenu);
element("cancel").addEventListener("click", stopEditing);
element("add-prompt").addEventListener("click", () => addCell("prompt"));
element("add-bash").addEventListener("click", () => addCell("bash"));
applyFoldersHidden(storedFoldersHidden());
element("sidebar-toggle").addEventListener("click", () => {
  setFoldersHidden(!element("workspace").classList.contains("folders-hidden"));
});
/** @type {TreeAction[]} */
const servedRootActions = [
  { label: "Upload", run: () => chooseUpload("") },
  { label: "Add a Side Directory", run: () => void nameSideDirectory() },
];
menuActions.set(/** @type {HTMLButtonElement} */ (element("tree-upload")), servedRootActions);
element("tree-upload").addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  openTreeMenu(/** @type {HTMLButtonElement} */ (element("tree-upload")), servedRootActions);
});
element("served-disclosure").addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  toggleServedExpanded();
});
element("tree-root").addEventListener("click", () => toggleServedExpanded());
element("add-side-directory").addEventListener("click", () => void nameSideDirectory());
element("sidebar").addEventListener("contextmenu", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const row = target.closest("[data-row]");
  if (!(row instanceof HTMLElement)) return;
  const button = row.querySelector(".tree-menu-button");
  if (!(button instanceof HTMLButtonElement)) return;
  const actions = menuActions.get(button);
  if (actions === undefined) return;
  event.preventDefault();
  openTreeMenu(button, actions, { x: event.clientX, y: event.clientY });
});
element("sidebar").addEventListener("scroll", closeTreeMenu);
attachFolderDrop(element("sidebar"), "");
window.addEventListener("dragover", (event) => {
  if (isFilesDrag(event)) event.preventDefault();
});
window.addEventListener("drop", (event) => {
  if (isFilesDrag(event)) event.preventDefault();
  document.querySelectorAll(".tree-drop-target").forEach((el) => {
    el.classList.remove("tree-drop-target");
  });
});
window.addEventListener("dragend", () => {
  document.querySelectorAll(".tree-drop-target").forEach((el) => {
    el.classList.remove("tree-drop-target");
  });
});
document.addEventListener("click", (event) => {
  const menu = element("tree-menu");
  if (menu.hidden) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (menu.contains(target) || (menuOwner !== null && menuOwner.contains(target))) return;
  closeTreeMenu();
});
document.addEventListener("click", (event) => {
  const list = element("export-list");
  if (list.hidden) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (list.contains(target) || element("export").contains(target)) return;
  closeExportMenu();
});
document.addEventListener("click", (event) => {
  const list = element("settings-list");
  if (list.hidden) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (list.contains(target) || element("settings-button").contains(target)) return;
  closeSettingsMenu();
});
document.addEventListener("click", (event) => {
  const list = element("view-list");
  if (list.hidden) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (list.contains(target) || element("view-button").contains(target)) return;
  closeViewMenu();
});
document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Node)) return;
  for (const list of document.querySelectorAll(".cell-add-list:not([hidden])")) {
    if (list.contains(target) || list.parentElement?.contains(target)) continue;
    /** @type {HTMLElement} */ (list).hidden = true;
    list.parentElement?.querySelector(".cell-add")?.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeTreeMenu();
    closeExportMenu();
    closeCellAddMenus();
    closeSettingsMenu();
    closeViewMenu();
  }
});

/** Closes the Settings menu, when it is open. */
function closeSettingsMenu() {
  element("settings-list").hidden = true;
  element("settings-button").setAttribute("aria-expanded", "false");
  closeUISubmenu();
  closeSidebarSubmenu();
}

/** Opens the UI Style submenu, when it is closed. */
function openUISubmenu() {
  closeSidebarSubmenu();
  const list = document.getElementById("ui-styles-list");
  const btn = document.getElementById("menu-ui-style");
  if (list && btn) {
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
  }
}

/** Closes the UI Style submenu, when it is open. */
function closeUISubmenu() {
  const list = document.getElementById("ui-styles-list");
  const btn = document.getElementById("menu-ui-style");
  if (list && btn) {
    list.hidden = true;
    btn.setAttribute("aria-expanded", "false");
  }
}

/** @typedef {"stacked" | "switch"} SidebarStyle */
/** @typedef {"served" | "side"} SidebarShow */

const SIDEBAR_STYLE_KEY = "octo-sidebar-style";
const SIDEBAR_SHOW_KEY = "octo-sidebar-show";

/** @returns {SidebarStyle} */
function storedSidebarStyle() {
  try {
    return localStorage.getItem(SIDEBAR_STYLE_KEY) === "switch" ? "switch" : "stacked";
  } catch {
    return "stacked";
  }
}

/** @returns {SidebarShow} */
function storedSidebarShow() {
  try {
    return localStorage.getItem(SIDEBAR_SHOW_KEY) === "side" ? "side" : "served";
  } catch {
    return "served";
  }
}

/**
 * Shows the directory column as stacked regions or one list at a time.
 * @param {SidebarStyle} style
 */
function setSidebarStyle(style) {
  document.documentElement.setAttribute("data-sidebar", style);
  try {
    localStorage.setItem(SIDEBAR_STYLE_KEY, style);
  } catch {
    // Local storage might be blocked in restricted iframe environments.
  }
  for (const name of /** @type {const} */ (["stacked", "switch"])) {
    const button = document.getElementById(`sidebar-${name}`);
    if (button instanceof HTMLElement) {
      button.setAttribute("aria-checked", name === style ? "true" : "false");
    }
  }
}

/**
 * In the one-list style, shows the Served Directory or the Side Directories.
 * @param {SidebarShow} show
 */
function setSidebarShow(show) {
  document.documentElement.setAttribute("data-sidebar-show", show);
  try {
    localStorage.setItem(SIDEBAR_SHOW_KEY, show);
  } catch {
    // Local storage might be blocked in restricted iframe environments.
  }
  const served = document.getElementById("sidebar-show-served");
  const side = document.getElementById("sidebar-show-side");
  if (served instanceof HTMLElement) {
    served.setAttribute("aria-selected", show === "served" ? "true" : "false");
  }
  if (side instanceof HTMLElement) {
    side.setAttribute("aria-selected", show === "side" ? "true" : "false");
  }
}

/** Opens the Sidebar submenu, when it is closed. */
function openSidebarSubmenu() {
  closeUISubmenu();
  const list = document.getElementById("sidebar-styles-list");
  const button = document.getElementById("menu-sidebar");
  if (list && button) {
    list.hidden = false;
    button.setAttribute("aria-expanded", "true");
  }
}

/** Closes the Sidebar submenu, when it is open. */
function closeSidebarSubmenu() {
  const list = document.getElementById("sidebar-styles-list");
  const button = document.getElementById("menu-sidebar");
  if (list && button) {
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
}

/** Restores the sidebar style and binds its Settings choices. */
function initSidebarStyle() {
  setSidebarStyle(storedSidebarStyle());
  setSidebarShow(storedSidebarShow());

  const submenu = document.getElementById("menu-sidebar-submenu");
  const trigger = document.getElementById("menu-sidebar");
  if (submenu && trigger) {
    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      const list = document.getElementById("sidebar-styles-list");
      if (list && list.hidden) openSidebarSubmenu();
      else closeSidebarSubmenu();
    });
    submenu.addEventListener("mouseenter", () => openSidebarSubmenu());
    submenu.addEventListener("mouseleave", () => closeSidebarSubmenu());
  }

  for (const name of /** @type {const} */ (["stacked", "switch"])) {
    const button = document.getElementById(`sidebar-${name}`);
    if (button instanceof HTMLElement) {
      button.addEventListener("click", () => {
        setSidebarStyle(name);
        closeSettingsMenu();
      });
    }
  }

  const served = document.getElementById("sidebar-show-served");
  const side = document.getElementById("sidebar-show-side");
  if (served instanceof HTMLElement) {
    served.addEventListener("click", () => setSidebarShow("served"));
  }
  if (side instanceof HTMLElement) {
    side.addEventListener("click", () => setSidebarShow("side"));
  }
}

/** Closes the View list, when it is open. */
function closeViewMenu() {
  element("view-list").hidden = true;
  element("view-button").setAttribute("aria-expanded", "false");
}

/** Closes any cell add dropdown menus that are open. */
function closeCellAddMenus() {
  for (const menu of document.querySelectorAll(".cell-add-list:not([hidden])")) {
    /** @type {HTMLElement} */ (menu).hidden = true;
    const btn = menu.parentElement?.querySelector(".cell-add");
    btn?.setAttribute("aria-expanded", "false");
  }
}

/** Closes the Export list, when it is open. */
function closeExportMenu() {
  element("export-list").hidden = true;
  element("export").setAttribute("aria-expanded", "false");
}
element("model-test-popup").addEventListener("toggle", (event) => {
  if (event instanceof ToggleEvent && event.newState === "closed") noteProbePopupClosed();
});
document.addEventListener(
  "scroll",
  (event) => {
    const popup = modelTestPopup();
    if (!popup.matches(":popover-open")) return;
    const target = event.target;
    if (target instanceof Node && (target === popup || popup.contains(target))) return;
    closeProbePopup(popup);
  },
  true,
);
window.addEventListener("resize", () => closeProbePopup(modelTestPopup()));
element("notebook-model-dialog").addEventListener("close", () => closeProbePopup(modelTestPopup()));
element("tree-file-input").addEventListener("change", () => {
  const input = /** @type {HTMLInputElement} */ (element("tree-file-input"));
  const files = [...(input.files ?? [])];
  input.value = "";
  if (files.length === 0) return;
  void uploadTreeFiles(uploadInto, files);
});
element("tree-new").addEventListener("click", () => {
  const status = !element("list").hidden
    ? element("status")
    : !element("session").hidden
      ? element("session-status")
      : element("tree-status");
  void newNotebook(status);
});
/** @type {Uint8Array | undefined} */
let pendingBundleBytes;

function chooseBundleUpload() {
  const input = /** @type {HTMLInputElement} */ (element("bundle-file-input"));
  input.value = "";
  input.click();
}

/**
 * @param {File} file
 */
async function handleBundleFile(file) {
  const status = element("status");
  try {
    status.textContent = "Inspecting bundle…";
    const bytes = new Uint8Array(await file.arrayBuffer());
    const response = await request("/api/bundles/inspect", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: file,
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `The server answered ${response.status}`);
    }
    const result = await response.json();
    pendingBundleBytes = bytes;
    openBundleImportDialog(result);
    status.textContent = "";
  } catch (cause) {
    status.textContent = `Could not inspect bundle: ${describe(cause)}`;
  }
}

/**
 * @param {{ manifest: { title: string; originalNotebook: string; runCount: number; createdAt: string }; suggestedTarget: string; exists: boolean }} info
 */
function openBundleImportDialog(info) {
  const dialog = /** @type {HTMLDialogElement} */ (element("bundle-import-dialog"));
  element("bundle-import-title").textContent = info.manifest.title || "Import Notebook Bundle";
  const runText = info.manifest.runCount === 1 ? "1 run" : `${info.manifest.runCount} runs`;
  const dateText = new Date(info.manifest.createdAt).toLocaleString();
  element("bundle-import-summary").textContent =
    `Original: ${info.manifest.originalNotebook} · ${runText} · Exported: ${dateText}`;
  const targetInput = /** @type {HTMLInputElement} */ (element("bundle-import-target"));
  targetInput.value = info.suggestedTarget;
  const warning = element("bundle-import-warning");
  warning.hidden = !info.exists;
  element("bundle-import-status").textContent = "";

  targetInput.oninput = () => {
    const val = targetInput.value.trim();
    const to = val.endsWith(".md") ? val : `${val}.md`;
    const taken = new Set(listed.map((entry) => entry.path));
    warning.hidden = !taken.has(to);
  };

  if (!dialog.open) dialog.showModal();
}

async function submitBundleImport() {
  if (pendingBundleBytes === undefined) return;
  const targetInput = /** @type {HTMLInputElement} */ (element("bundle-import-target"));
  const given = targetInput.value.trim();
  if (given === "") {
    element("bundle-import-status").textContent = "Please enter a destination file name.";
    return;
  }
  const to = given.endsWith(".md") ? given : `${given}.md`;
  const status = element("bundle-import-status");
  status.textContent = "Importing bundle…";

  try {
    const response = await request(`/api/bundles/import?to=${encodeURIComponent(to)}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: /** @type {BodyInit} */ (pendingBundleBytes),
    });
    if (!response.ok) {
      const msg = (await response.text()).trim() || `The server answered ${response.status}`;
      throw new Error(msg);
    }
    const result = await response.json();
    const dialog = /** @type {HTMLDialogElement} */ (element("bundle-import-dialog"));
    dialog.close();
    pendingBundleBytes = undefined;
    await refreshTree();
    await refreshOpenList();
    editOnOpen = result.path;
    location.hash = hashFor(result.path, "author");
  } catch (cause) {
    status.textContent = `Could not import: ${describe(cause)}`;
  }
}

element("list-import-bundle").addEventListener("click", () => {
  chooseBundleUpload();
});
element("bundle-file-input").addEventListener("change", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const file = input.files?.[0];
  if (file !== undefined) {
    void handleBundleFile(file);
  }
});
element("bundle-import-cancel").addEventListener("click", () => {
  const dialog = /** @type {HTMLDialogElement} */ (element("bundle-import-dialog"));
  dialog.close();
  pendingBundleBytes = undefined;
});
element("bundle-import-close").addEventListener("click", () => {
  const dialog = /** @type {HTMLDialogElement} */ (element("bundle-import-dialog"));
  dialog.close();
  pendingBundleBytes = undefined;
});
element("bundle-import-confirm").addEventListener("click", () => {
  void submitBundleImport();
});
element("editor").addEventListener("submit", (event) => {
  event.preventDefault();
  void saveDraft();
});
window.addEventListener("hashchange", () => {
  sessionStorage.setItem("activeTab", "notebook");
  route();
});
window.addEventListener(
  "scroll",
  () => {
    if (programmaticScrollCount > 0) return;
    handleUserScroll();
  },
  { passive: true },
);
window.addEventListener(
  "wheel",
  (event) => {
    if (event.deltaY < 0 && autoFollowAgent) {
      autoFollowAgent = false;
    }
  },
  { passive: true },
);
window.addEventListener(
  "touchmove",
  () => {
    setTimeout(() => {
      if (programmaticScrollCount === 0) handleUserScroll();
    }, 0);
  },
  { passive: true },
);
window.addEventListener(
  "keydown",
  (event) => {
    if (
      (event.key === "PageUp" || event.key === "Home" || event.key === "ArrowUp") &&
      autoFollowAgent &&
      !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
    ) {
      autoFollowAgent = false;
    }
  },
  { passive: true },
);
element("sidebar").addEventListener(
  "scroll",
  () => {
    if (autoFollowAgent && currentRunningCellId !== "") {
      autoFollowAgent = false;
    }
  },
  { passive: true },
);
route();

/** How often to check that the Connection is still known to the server. */
const HEARTBEAT_INTERVAL = 2000;

async function checkConnection() {
  if (asking !== undefined) return;
  try {
    const response = await fetch("/api/notebooks");
    if (response.status === 401) {
      /** @type {{ authenticate?: Method }} */
      const told = await response.json().catch(() => ({}));
      void askToConnect(told.authenticate ?? "password");
    }
  } catch {
    // The server is restarting or unreachable; retry on the next interval.
  }
}

setInterval(() => void checkConnection(), HEARTBEAT_INTERVAL);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void checkConnection();
});
