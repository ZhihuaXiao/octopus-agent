/**
 * The Side Directories named for one Served Directory, in the order they were
 * added. Each is listed after the Served Directory so a file there can be
 * opened by hand (ADR-0026).
 *
 * The set is the list of absolute real paths, written in the Served
 * Directory's `.octo` beside its journals, so a server that starts again, and
 * a second browser, see the same directories. A text file is read and written
 * when its path resolves inside the Served Directory or inside one of these,
 * and refused when it resolves in neither. Renaming a file, uploading one,
 * downloading one, and deleting one follow that same boundary.
 *
 * The Served Directory, anything inside it, a missing path, and a file are
 * refused. A parent of the Served Directory is allowed, however wide. A path
 * that reaches a file only by walking into that Served Directory, including
 * through a symbolic link, is refused.
 * Naming a directory already in the set, including by another path to the
 * same real directory, leaves the set unchanged. Removing one forgets that
 * path and leaves its files on disk.
 *
 * A stored path whose folder is absent stays in the set and is left out of
 * the listing. A Side Directory that is there but cannot be read, including
 * a stored path that is no longer a directory, fails on its own, and the
 * other listings still draw.
 */

import { readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { within } from "../util/paths.js";
import { OWNER_FILE, mkdirOwner, protectOwner } from "../util/owner.js";
import {
  type RenamedFile,
  type Workspace,
  type WorkspaceRead,
  type WorkspaceRemoved,
  type WorkspaceStored,
  createWorkspace,
} from "../workspace/workspace.js";
import { type ReadText, type WrittenText, readTextFile, writeTextFile } from "./text-files.js";

/** Where the set is written: beside the journals, not inside one of them. */
const SET_FILE = join(".octo", "side-directories.json");

/**
 * Side Directories a folder delete forgot. A Save may write a file back under
 * one of them. They are not listed, and creating the folder again does not
 * put them back in the set.
 */
const FORGOTTEN_FILE = join(".octo", "side-directories-forgotten.json");

/** The set of Side Directories for one Served Directory. */
export interface SideDirectorySet {
  list(): readonly string[];
  add(named: string): Promise<AddedSideDirectory>;
  /** Forgets `named`. The directory's files stay on disk. */
  remove(named: string): Promise<RemovedSideDirectory>;
  readText(name: string): Promise<ReadText>;
  writeText(name: string, text: string): Promise<WrittenText>;
  renameFile(from: string, to: string): Promise<SideRenamed>;
  storeFile(name: string, bytes: Buffer): Promise<SideStored>;
  readFile(name: string): Promise<SideRead>;
  /** Removes a file in a Side Directory. A folder is not this. */
  deleteFile(name: string): Promise<SideRemovedFile>;
  /** Removes a folder in a Side Directory, and everything inside it. */
  deleteDirectory(name: string): Promise<DeletedSideFolder>;
}

/** A rename inside a Side Directory, or a path that is not in one. */
export type SideRenamed = RenamedFile | { readonly kind: "outside" };

/** An upload inside a Side Directory, or a path that is not in one. */
export type SideStored = WorkspaceStored | { readonly kind: "outside" };

/** A download inside a Side Directory, or a path that is not in one. */
export type SideRead = WorkspaceRead | { readonly kind: "outside" };

/** A file removed from a Side Directory, or a path this delete does not own. */
export type SideRemovedFile = WorkspaceRemoved | { readonly kind: "outside" };

/** A folder removed from a Side Directory, or a path this delete does not own. */
export type DeletedSideFolder =
  | { readonly kind: "deleted"; readonly directory: string }
  | { readonly kind: "outside" }
  | { readonly kind: "refused"; readonly problem: string };

/** How naming a Side Directory went. */
export type AddedSideDirectory =
  | { readonly kind: "added"; readonly directory: string }
  | { readonly kind: "unchanged"; readonly directory: string }
  | { readonly kind: "refused"; readonly status: 400 | 404; readonly problem: string };

/** How removing a Side Directory went. The files are never removed. */
export type RemovedSideDirectory =
  | { readonly kind: "removed" }
  | { readonly kind: "absent" }
  | { readonly kind: "refused"; readonly status: 400 | 404; readonly problem: string };

const setFile = (servedDirectory: string) => join(servedDirectory, SET_FILE);
const forgottenFile = (servedDirectory: string) => join(servedDirectory, FORGOTTEN_FILE);

async function readSet(servedDirectory: string): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(setFile(servedDirectory), "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw cause;
  }
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
    throw new Error(`The Side Directory set in ${servedDirectory} cannot be read.`);
  }
  return parsed;
}

async function writeSet(servedDirectory: string, directories: readonly string[]): Promise<void> {
  const file = setFile(servedDirectory);
  await mkdirOwner(join(servedDirectory, ".octo"));
  await writeFile(file, `${JSON.stringify(directories)}\n`, { encoding: "utf8", mode: OWNER_FILE });
  await protectOwner(file);
}

async function readForgotten(servedDirectory: string): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(forgottenFile(servedDirectory), "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw cause;
  }
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) return [];
  return parsed;
}

async function writeForgotten(
  servedDirectory: string,
  directories: readonly string[],
): Promise<void> {
  const file = forgottenFile(servedDirectory);
  await mkdirOwner(join(servedDirectory, ".octo"));
  await writeFile(file, `${JSON.stringify(directories)}\n`, { encoding: "utf8", mode: OWNER_FILE });
  await protectOwner(file);
}

/**
 * Whether `absolute` is the Served Directory, or inside it, once a symbolic
 * link is resolved. A parent listing leaves that directory out, so a link
 * cannot stand in for it.
 */
async function overlapsServed(servedReal: string, absolute: string): Promise<boolean> {
  try {
    const real = await realpath(absolute);
    return real === servedReal || within(servedReal, real);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP") return false;
    if (code === "EACCES" || code === "EPERM") return false;
    throw cause;
  }
}

/**
 * Whether `absolute` names the Served Directory or a path inside it. A name
 * that is not on disk yet is judged by the nearest ancestor that is, so a
 * new file cannot follow a symbolic link into the omitted project.
 */
async function reachesServed(servedReal: string, absolute: string): Promise<boolean> {
  let current = absolute;
  for (;;) {
    try {
      const real = await realpath(current);
      return real === servedReal || within(servedReal, real);
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP") {
        const parent = dirname(current);
        if (parent === current) return false;
        current = parent;
        continue;
      }
      if (code === "EACCES" || code === "EPERM") return false;
      throw cause;
    }
  }
}

const INSIDE_SERVED = "That path is inside the Served Directory.";

/**
 * The real file `name` names inside one Side Directory. A relative path is a
 * file of the Served Directory, so it is not looked for here.
 */
function sideFile(
  directories: readonly string[],
  name: string,
): { readonly root: string; readonly relativePath: string; readonly absolute: string } | undefined {
  if (!isAbsolute(name)) return undefined;
  const absolute = resolve(name);
  for (const root of directories) {
    if (!within(root, absolute)) continue;
    return { root, absolute, relativePath: relative(root, absolute).split(sep).join("/") };
  }
  return undefined;
}

/**
 * The real directory `named` would add, or why it is not a Side Directory.
 * A parent of the Served Directory is a directory too, however wide.
 */
async function locateDirectory(
  servedDirectory: string,
  named: string,
): Promise<
  | { readonly kind: "directory"; readonly directory: string }
  | { readonly kind: "refused"; readonly status: 400 | 404; readonly problem: string }
> {
  let directory: string;
  try {
    directory = await realpath(resolve(servedDirectory, named));
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { kind: "refused", status: 404, problem: "That path is not there." };
    }
    throw cause;
  }
  const servedReal = await realpath(servedDirectory);
  if (directory === servedReal) {
    return { kind: "refused", status: 400, problem: "That path is the Served Directory." };
  }
  if (within(servedReal, directory)) {
    return { kind: "refused", status: 400, problem: "That path is inside the Served Directory." };
  }
  const info = await stat(directory);
  if (!info.isDirectory()) {
    return { kind: "refused", status: 400, problem: "That path is a file." };
  }
  return { kind: "directory", directory };
}

/** How a stored Side Directory stands when the listing is drawn. */
export type ListedSideDirectory =
  { readonly kind: "absent" } | { readonly kind: "present" } | { readonly kind: "unreadable" };

/**
 * A missing folder is absent, so the listing omits it and the stored path
 * stays. A folder that is there but cannot be read is unreadable, and so is
 * a stored path that is no longer a directory. That one fails on its own.
 */
export async function listedSideDirectory(directory: string): Promise<ListedSideDirectory> {
  try {
    const info = await stat(directory);
    if (!info.isDirectory()) return { kind: "unreadable" };
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { kind: "absent" };
    return { kind: "unreadable" };
  }
  try {
    await readdir(directory);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { kind: "absent" };
    return { kind: "unreadable" };
  }
  return { kind: "present" };
}

/**
 * File operations for one Side Directory. A notebook file is a file, and a
 * name the Served Directory would hide is still reachable.
 */
function sideWorkspace(root: string): Workspace {
  return createWorkspace({ directory: root, renameNotebookFiles: true, includeHidden: true });
}

/**
 * Reads `name` when it is a file under a Side Directory a folder delete
 * forgot. A file that is not there is absent, so the page can say so.
 * Any other path is refused.
 */
async function readRestoredText(
  servedReal: string,
  forgotten: readonly string[],
  name: string,
): Promise<ReadText> {
  const placed = await restoredFile(servedReal, forgotten, name);
  if (placed === undefined) return { kind: "invalid" };
  const read = await readTextFile(placed.root, placed.relativePath);
  if (read.kind === "text") return { kind: "text", path: placed.absolute, text: read.text };
  return read;
}

/**
 * Writes `text` at `name` when `name` is a file under a Side Directory a
 * folder delete forgot. Parent directories of that file are created. The
 * set is not changed. Any other path is refused.
 */
async function writeRestoredText(
  servedReal: string,
  forgotten: readonly string[],
  name: string,
  text: string,
): Promise<WrittenText> {
  const placed = await restoredFile(servedReal, forgotten, name);
  if (placed === undefined) return { kind: "invalid" };
  const written = await writeTextFile(placed.root, placed.relativePath, text);
  if (written.kind === "saved") return { kind: "saved", path: placed.absolute };
  return written;
}

/**
 * A file under a forgotten Side Directory, when `name` is not a way into the
 * Served Directory. Anything else is not restored.
 */
async function restoredFile(
  servedReal: string,
  forgotten: readonly string[],
  name: string,
): Promise<
  { readonly root: string; readonly relativePath: string; readonly absolute: string } | undefined
> {
  if (!isAbsolute(name)) return undefined;
  const absolute = resolve(name);
  const root = forgotten.find((directory) => within(directory, absolute));
  if (root === undefined) return undefined;
  if (await reachesServed(servedReal, absolute)) return undefined;
  return { root, absolute, relativePath: relative(root, absolute).split(sep).join("/") };
}

/** The set stored for `servedDirectory`, or an empty one when none has been named. */
export async function openSideDirectorySet(servedDirectory: string): Promise<SideDirectorySet> {
  const directories = await readSet(servedDirectory);
  const forgotten = await readForgotten(servedDirectory);
  const servedReal = await realpath(servedDirectory);
  return {
    list: () => directories,
    async add(named: string): Promise<AddedSideDirectory> {
      const located = await locateDirectory(servedDirectory, named);
      if (located.kind === "refused") return located;
      if (directories.includes(located.directory)) {
        return { kind: "unchanged", directory: located.directory };
      }
      directories.push(located.directory);
      await writeSet(servedDirectory, directories);
      return { kind: "added", directory: located.directory };
    },
    async remove(named: string): Promise<RemovedSideDirectory> {
      const located = await locateDirectory(servedDirectory, named);
      if (located.kind === "refused") return located;
      const index = directories.indexOf(located.directory);
      if (index < 0) return { kind: "absent" };
      directories.splice(index, 1);
      await writeSet(servedDirectory, directories);
      return { kind: "removed" };
    },
    async readText(name: string): Promise<ReadText> {
      const servedRead = await readTextFile(servedDirectory, name);
      if (servedRead.kind !== "invalid") return servedRead;
      const side = sideFile(directories, name);
      if (side !== undefined && !(await overlapsServed(servedReal, side.absolute))) {
        const read = await readTextFile(side.root, side.relativePath);
        if (read.kind === "text") return { kind: "text", path: side.absolute, text: read.text };
        return read;
      }
      return readRestoredText(servedReal, forgotten, name);
    },
    async writeText(name: string, text: string): Promise<WrittenText> {
      const servedWrite = await writeTextFile(servedDirectory, name, text);
      if (servedWrite.kind !== "invalid") return servedWrite;
      const side = sideFile(directories, name);
      if (side !== undefined && !(await reachesServed(servedReal, side.absolute))) {
        const written = await writeTextFile(side.root, side.relativePath, text);
        if (written.kind === "saved") return { kind: "saved", path: side.absolute };
        return written;
      }
      return writeRestoredText(servedReal, forgotten, name, text);
    },
    async renameFile(from: string, to: string): Promise<SideRenamed> {
      const source = sideFile(directories, from);
      if (source === undefined) return { kind: "outside" };
      if (await reachesServed(servedReal, source.absolute)) {
        return { kind: "invalid", problem: INSIDE_SERVED };
      }
      const target = sideFile(directories, to);
      if (target === undefined || target.root !== source.root) {
        return {
          kind: "invalid",
          problem: `The new name must be a file under ${source.root}.`,
        };
      }
      if (await reachesServed(servedReal, target.absolute)) {
        return { kind: "invalid", problem: INSIDE_SERVED };
      }
      const renamed = await sideWorkspace(source.root).renameFile(
        source.relativePath,
        target.relativePath,
      );
      if (renamed.kind !== "renamed") return renamed;
      return { kind: "renamed", path: join(source.root, renamed.path) };
    },
    async storeFile(name: string, bytes: Buffer): Promise<SideStored> {
      const side = sideFile(directories, name);
      if (side === undefined) return { kind: "outside" };
      if (await reachesServed(servedReal, side.absolute)) {
        return { kind: "invalid", problem: INSIDE_SERVED };
      }
      const stored = await sideWorkspace(side.root).storeFile(side.relativePath, bytes);
      if (stored.kind !== "saved" && stored.kind !== "exists") return stored;
      return { ...stored, path: join(side.root, stored.path) };
    },
    async readFile(name: string): Promise<SideRead> {
      const side = sideFile(directories, name);
      if (side === undefined) return { kind: "outside" };
      if (await reachesServed(servedReal, side.absolute)) return { kind: "invalid" };
      const read = await sideWorkspace(side.root).readFile(side.relativePath);
      if (read.kind !== "file") return read;
      return { ...read, path: join(side.root, read.path) };
    },
    async deleteFile(name: string): Promise<SideRemovedFile> {
      const side = sideFile(directories, name);
      if (side === undefined) return { kind: "outside" };
      if (await reachesServed(servedReal, side.absolute)) {
        return { kind: "invalid", problem: INSIDE_SERVED };
      }
      return sideWorkspace(side.root).removeFile(side.relativePath);
    },
    async deleteDirectory(name: string): Promise<DeletedSideFolder> {
      if (!isAbsolute(name)) return { kind: "outside" };
      let directory: string;
      try {
        directory = await realpath(name);
      } catch (cause) {
        const code = (cause as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP") {
          return { kind: "outside" };
        }
        throw cause;
      }
      const info = await stat(directory);
      if (!info.isDirectory()) return { kind: "outside" };
      if (directory === servedReal || within(directory, servedReal)) {
        return { kind: "refused", problem: "That folder contains the Served Directory." };
      }
      if (await overlapsServed(servedReal, directory)) return { kind: "outside" };
      const inside = directories.some((root) => root === directory || within(root, directory));
      if (!inside) return { kind: "outside" };
      await rm(directory, { recursive: true });
      const kept = directories.filter((root) => root !== directory && !within(directory, root));
      const dropped = directories.filter((root) => !kept.includes(root));
      if (kept.length !== directories.length) {
        directories.splice(0, directories.length, ...kept);
        await writeSet(servedDirectory, directories);
        for (const root of dropped) {
          if (!forgotten.includes(root)) forgotten.push(root);
        }
        await writeForgotten(servedDirectory, forgotten);
      }
      return { kind: "deleted", directory };
    },
  };
}
