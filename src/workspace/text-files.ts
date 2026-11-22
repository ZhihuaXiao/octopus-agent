/**
 * Text files the notebook can open: source and data a person reads as text,
 * beside the Notebook itself. Plain text, Markdown, CSV, JSON, YAML, and the
 * usual source extensions — Python, JavaScript, TypeScript, Java, and the
 * other languages named below. A Markdown file that has a Cell is still a
 * Notebook; one that does not is a text file, and so is every other name on
 * this list.
 *
 * A Run that creates or changes one of these leaves a review: the bytes to
 * put back, until somebody accepts the file as it stands or rejects it. The
 * comparison is against the served directory, which is the tree the notebook
 * shows. Dot-directories and `node_modules` are left out, as they are in that
 * tree — a Run's own records live under `.octo` and are not reviews.
 */

import { lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";

import { within } from "../util/paths.js";

/** Extensions opened as text, lowercase, with the leading dot `extname` returns. */
const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".txt",
  ".text",
  ".log",
  ".md",
  ".markdown",
  ".rst",
  ".csv",
  ".tsv",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".svg",
  ".ini",
  ".cfg",
  ".conf",
  ".sql",
  ".graphql",
  ".gql",
  ".proto",
  ".py",
  ".pyi",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".mts",
  ".cts",
  ".tsx",
  ".java",
  ".c",
  ".h",
  ".cpp",
  ".cc",
  ".cxx",
  ".hpp",
  ".hh",
  ".hxx",
  ".cs",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".swift",
  ".kt",
  ".kts",
  ".scala",
  ".sh",
  ".bash",
  ".zsh",
  ".lua",
  ".pl",
  ".r",
  ".dart",
  ".ex",
  ".exs",
  ".erl",
  ".hs",
  ".ml",
  ".mli",
  ".clj",
  ".cljs",
  ".vue",
  ".svelte",
  ".tf",
  ".gradle",
]);

/**
 * As much of one text file as a review keeps, and as much as a subtab will
 * open. A larger file is left on disk and out of the review: the whole of it
 * would be copied into the journal for as long as the review stood.
 */
export const LONGEST_TEXT = 1024 * 1024;

/** Whether `name` is one of the text files a notebook opens. The check is the extension alone. */
export const isTextFile = (name: string): boolean =>
  TEXT_EXTENSIONS.has(extname(name).toLowerCase());

/**
 * A text file a Run created or changed, still waiting. `before` is what to
 * write back on a rejection; a file that was created has none, and rejecting
 * it removes it.
 */
export interface TextReview {
  readonly path: string;
  readonly kind: "created" | "modified";
  readonly before?: string;
}

/** Directories that are a tool's, not the work: the same ones the folder tree skips. */
const isSkipped = (name: string) => name === "node_modules" || name.startsWith(".");

/**
 * The path a text-file name has under `directory`, or nothing when it is not
 * a text file there — a climb out, a null byte, or some other extension.
 */
export function textPath(directory: string, name: string): string | undefined {
  if (name.includes("\0") || !isTextFile(name)) return undefined;
  const file = resolve(directory, name);
  if (!within(directory, file)) return undefined;
  return relative(directory, file).split(sep).join("/");
}

/** How reading one text file went. */
export type ReadText =
  | { readonly kind: "text"; readonly path: string; readonly text: string }
  | { readonly kind: "absent" }
  | { readonly kind: "invalid" }
  | { readonly kind: "too-large" };

/** The text file `name` names under `directory`, when it is one this view opens. */
export async function readTextFile(directory: string, name: string): Promise<ReadText> {
  const path = textPath(directory, name);
  if (path === undefined) return { kind: "invalid" };
  const file = resolve(directory, path);

  let info;
  try {
    info = await lstat(file);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return { kind: "absent" };
    throw cause;
  }
  // A link is not followed: it can name a file outside the directory.
  if (!info.isFile()) return { kind: "absent" };
  if (info.size > LONGEST_TEXT) return { kind: "too-large" };

  const bytes = await readFile(file);
  if (bytes.includes(0)) return { kind: "invalid" };
  return { kind: "text", path, text: bytes.toString("utf8") };
}

/** How writing one text file went. */
export type WrittenText =
  | { readonly kind: "saved"; readonly path: string }
  | { readonly kind: "absent" }
  | { readonly kind: "invalid" }
  | { readonly kind: "too-large" };

/**
 * Writes the text file `name`. A file that is already there is replaced.
 * A file that is not there is written back, and missing parent directories
 * of that file are created. No other directory is created. A link is left
 * alone: this does not write through it, and it does not put a Side
 * Directory back into the set.
 */
export async function writeTextFile(
  directory: string,
  name: string,
  text: string,
): Promise<WrittenText> {
  const path = textPath(directory, name);
  if (path === undefined || text.includes("\0")) return { kind: "invalid" };
  if (Buffer.byteLength(text, "utf8") > LONGEST_TEXT) return { kind: "too-large" };
  const file = resolve(directory, path);

  let info;
  try {
    info = await lstat(file);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOTDIR") return { kind: "absent" };
    if (code !== "ENOENT") throw cause;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, "utf8");
    return { kind: "saved", path };
  }
  if (!info.isFile()) return { kind: "absent" };

  await writeFile(file, text, "utf8");
  return { kind: "saved", path };
}

/** How many files to read at once. A run's baseline is the whole tree. */
const READ_AT_ONCE = 32;

/**
 * Every text file under `directory`, as path to bytes. Skips the directories
 * the folder tree skips, links, files that are too long, and files that are
 * not text. Directories are listed together, and files are read together, so
 * a workspace of many files does not wait on them one at a time.
 */
export async function readTextFiles(directory: string): Promise<Map<string, string>> {
  const paths: string[] = [];
  await collect(directory, paths);
  paths.sort();
  const found = new Map<string, string>();
  let cursor = 0;
  const readNext = async (): Promise<void> => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const path = paths[index];
      if (path === undefined) return;
      const read = await readOne(directory, path);
      if (read !== undefined) found.set(read[0], read[1]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_AT_ONCE, paths.length) }, () => readNext()));
  return new Map([...found.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

async function collect(directory: string, paths: string[]): Promise<void> {
  // A directory that cannot be listed is not an empty one. Swallowing the
  // error would drop every file under it and let a run start against a
  // baseline that never saw them.
  const dirents = await readdir(directory, { withFileTypes: true });
  const nested: Promise<void>[] = [];
  for (const dirent of dirents) {
    if (isSkipped(dirent.name)) continue;
    const path = join(directory, dirent.name);
    if (dirent.isDirectory()) nested.push(collect(path, paths));
    else if (dirent.isFile() && isTextFile(dirent.name)) paths.push(path);
  }
  await Promise.all(nested);
}

async function readOne(root: string, path: string): Promise<[string, string] | undefined> {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.size > LONGEST_TEXT) return undefined;
    const bytes = await readFile(path);
    if (bytes.includes(0)) return undefined;
    return [relative(root, path).split(sep).join("/"), bytes.toString("utf8")];
  } catch {
    return undefined;
  }
}

/**
 * Reviews for files `after` has that `before` did not, or has different
 * bytes for. A file that went away is not a review: nothing was generated,
 * and there is no new text to accept. Paths are in order, so two equal
 * results compare equal.
 */
export function reviewsBetween(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): TextReview[] {
  const reviews: TextReview[] = [];
  for (const [path, text] of after) {
    const prior = before.get(path);
    if (prior === undefined) reviews.push({ path, kind: "created" });
    else if (prior !== text) reviews.push({ path, kind: "modified", before: prior });
  }
  return reviews.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * The snapshot a later comparison should use. A review still open keeps the
 * bytes from before that change, so a later Run does not treat an unaccepted
 * file as the starting point. Accepting updates the snapshot; until then the
 * original bytes stay the ones a rejection writes back.
 */
export function baselineUnder(
  disk: ReadonlyMap<string, string>,
  pending: readonly TextReview[],
): Map<string, string> {
  const baseline = new Map(disk);
  for (const review of pending) {
    if (review.kind === "created") baseline.delete(review.path);
    else if (review.before !== undefined) baseline.set(review.path, review.before);
  }
  return baseline;
}

/** Puts a rejected file back: the previous bytes, or nothing if it was new. */
export async function revertText(
  directory: string,
  review: TextReview,
): Promise<"reverted" | "invalid"> {
  const path = textPath(directory, review.path);
  if (path === undefined) return "invalid";
  const file = resolve(directory, path);
  if (review.kind === "created") {
    try {
      await rm(file, { force: true });
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code;
      if (code === "EISDIR" || code === "EPERM" || code === "ENOTEMPTY") return "invalid";
      throw cause;
    }
    return "reverted";
  }
  if (review.before === undefined) return "invalid";
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, review.before, "utf8");
  return "reverted";
}
