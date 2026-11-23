import { describe, expect, it } from "vitest";

import {
  closeTextTab,
  drawnTextTabs,
  fileDeleted,
  folderDeleteConfirmation,
  folderDeleted,
  openTextTab,
  renameTextTab,
  fileReturned,
  saveTextTab,
  sideDirectoriesGone,
  textTabsOnShow,
} from "../../client/text-tabs.js";

describe("a text tab opened from a Side Directory", () => {
  it("stays when the Notebook changes", () => {
    const open = openTextTab([], "work.md", "/side/notes.txt", "side");

    expect(textTabsOnShow(open, "other.md")).toEqual(["/side/notes.txt"]);
  });

  it("stays when it was opened with no Notebook on show", () => {
    const open = openTextTab([], undefined, "/side/notes.txt", "side");

    expect(textTabsOnShow(open, "work.md")).toEqual(["/side/notes.txt"]);
  });
});

describe("a text tab opened from the Served Directory", () => {
  it("is open with the Notebook it was opened in", () => {
    const open = openTextTab([], "work.md", "src/app.py", "served");

    expect(textTabsOnShow(open, "work.md")).toEqual(["src/app.py"]);
  });

  it("stays behind when another Notebook is on show", () => {
    const open = openTextTab([], "work.md", "src/app.py", "served");

    expect(textTabsOnShow(open, "other.md")).toEqual([]);
  });

  it("does not follow a Notebook when it was opened with none on show", () => {
    const open = openTextTab([], undefined, "src/app.py", "served");

    expect(textTabsOnShow(open, undefined)).toEqual(["src/app.py"]);
    expect(textTabsOnShow(open, "work.md")).toEqual([]);
  });

  it("is that Notebook's own tab when another Notebook opens the same file", () => {
    let open = openTextTab([], "work.md", "src/app.py", "served");
    open = openTextTab(open, "other.md", "src/app.py", "served");

    expect(textTabsOnShow(open, "work.md")).toEqual(["src/app.py"]);
    expect(textTabsOnShow(open, "other.md")).toEqual(["src/app.py"]);
  });
});

describe("one real path", () => {
  it("is one tab when it is opened twice", () => {
    let open = openTextTab([], "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");
    open = openTextTab(open, "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");

    expect(textTabsOnShow(open, "work.md")).toEqual(["/side/notes.txt", "src/app.py"]);
  });
});

describe("the same real path opened from both listings", () => {
  it("is one tab", () => {
    let open = openTextTab([], "work.md", "/srv/notes.txt", "served");
    open = openTextTab(open, "other.md", "/srv/notes.txt", "side");

    expect(textTabsOnShow(open, "work.md")).toEqual(["/srv/notes.txt"]);
    expect(textTabsOnShow(open, "other.md")).toEqual(["/srv/notes.txt"]);
  });
});

describe("the tabs on show", () => {
  it("keeps open order, with a Side Directory tab beside the Notebook's own", () => {
    let open = openTextTab([], "work.md", "src/a.py", "served");
    open = openTextTab(open, "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "other.md", "src/b.py", "served");

    expect(textTabsOnShow(open, "other.md")).toEqual(["/side/notes.txt", "src/b.py"]);
    expect(textTabsOnShow(open, "work.md")).toEqual(["src/a.py", "/side/notes.txt"]);
  });
});

describe("closing a text tab", () => {
  it("removes a Side Directory tab from every Notebook", () => {
    let open = openTextTab([], "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");
    open = closeTextTab(open, "other.md", "/side/notes.txt");

    expect(textTabsOnShow(open, "work.md")).toEqual(["src/app.py"]);
    expect(textTabsOnShow(open, "other.md")).toEqual([]);
  });

  it("removes a Served Directory tab only from the Notebook on show", () => {
    let open = openTextTab([], "work.md", "src/app.py", "served");
    open = openTextTab(open, "other.md", "src/app.py", "served");
    open = closeTextTab(open, "work.md", "src/app.py");

    expect(textTabsOnShow(open, "work.md")).toEqual([]);
    expect(textTabsOnShow(open, "other.md")).toEqual(["src/app.py"]);
  });

  it("removes the one tab that was opened from both listings", () => {
    let open = openTextTab([], "work.md", "/srv/notes.txt", "served");
    open = openTextTab(open, "other.md", "/srv/notes.txt", "side");
    open = closeTextTab(open, "work.md", "/srv/notes.txt");

    expect(textTabsOnShow(open, "work.md")).toEqual([]);
    expect(textTabsOnShow(open, "other.md")).toEqual([]);
  });

  it("leaves the Served Directory tab when that opening from a Side Directory is closed", () => {
    let open = openTextTab([], "work.md", "/srv/notes.txt", "served");
    open = openTextTab(open, "other.md", "/srv/notes.txt", "side");
    open = closeTextTab(open, "other.md", "/srv/notes.txt");

    expect(textTabsOnShow(open, "other.md")).toEqual([]);
    expect(textTabsOnShow(open, "work.md")).toEqual(["/srv/notes.txt"]);
  });
});

describe("a deleted file", () => {
  it("leaves a Served Directory tab open, with a red line and a body that says the file is not there", () => {
    const open = openTextTab([], "work.md", "src/app.py", "served");
    const deleted = fileDeleted(open, [], "src/app.py");

    expect(textTabsOnShow(deleted.open, "work.md")).toEqual(["src/app.py"]);
    expect(drawnTextTabs(deleted.open, "work.md", deleted.missing, new Map())).toEqual([
      { path: "src/app.py", marked: true, body: "The file is not there." },
    ]);
  });

  it("leaves a Side Directory tab open the same way", () => {
    const open = openTextTab([], "work.md", "/side/notes.txt", "side");
    const deleted = fileDeleted(open, [], "/side/notes.txt");

    expect(textTabsOnShow(deleted.open, "other.md")).toEqual(["/side/notes.txt"]);
    expect(drawnTextTabs(deleted.open, "other.md", deleted.missing, new Map())).toEqual([
      { path: "/side/notes.txt", marked: true, body: "The file is not there." },
    ]);
  });

  it("draws the same line when an open Side Directory file disappears because its directory is gone", () => {
    let open = openTextTab([], "work.md", "/side/sub/notes.txt", "side");
    open = openTextTab(open, "work.md", "/side-other/kept.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");
    const missing = sideDirectoriesGone(open, [], ["/side"]);

    expect(textTabsOnShow(open, "work.md")).toEqual([
      "/side/sub/notes.txt",
      "/side-other/kept.txt",
      "src/app.py",
    ]);
    expect(drawnTextTabs(open, "work.md", missing, new Map())).toEqual([
      { path: "/side/sub/notes.txt", marked: true, body: "The file is not there." },
      { path: "/side-other/kept.txt", marked: false },
      { path: "src/app.py", marked: false },
    ]);
  });

  it("keeps a draft and writes it back, creating only that file's missing parents", () => {
    const open = openTextTab([], "work.md", "/side/gone/nested/notes.txt", "side");
    const drafts = new Map([["/side/gone/nested/notes.txt", "kept\n"]]);
    const deleted = fileDeleted(open, [], "/side/gone/nested/notes.txt");

    expect(drawnTextTabs(deleted.open, "work.md", deleted.missing, drafts)).toEqual([
      {
        path: "/side/gone/nested/notes.txt",
        marked: true,
        body: "The file is not there.",
        draft: "kept\n",
      },
    ]);

    const saved = saveTextTab(
      deleted.open,
      "work.md",
      deleted.missing,
      drafts,
      "/side/gone/nested/notes.txt",
    );
    expect(saved.write).toEqual({
      path: "/side/gone/nested/notes.txt",
      text: "kept\n",
      parents: ["/side", "/side/gone", "/side/gone/nested"],
    });
    expect(textTabsOnShow(saved.open, "work.md")).toEqual(["/side/gone/nested/notes.txt"]);
    expect(drawnTextTabs(saved.open, "work.md", saved.missing, saved.drafts)).toEqual([
      { path: "/side/gone/nested/notes.txt", marked: false },
    ]);
  });

  it("writes a Served Directory draft back and names only that file's parents", () => {
    const open = openTextTab([], "work.md", "src/pkg/app.py", "served");
    const drafts = new Map([["src/pkg/app.py", "print(1)\n"]]);
    const saved = saveTextTab(open, "work.md", ["src/pkg/app.py"], drafts, "src/pkg/app.py");

    expect(saved.write).toEqual({
      path: "src/pkg/app.py",
      text: "print(1)\n",
      parents: ["src", "src/pkg"],
    });
    expect(saved.missing).toEqual([]);
    expect(saved.drafts.has("src/pkg/app.py")).toBe(false);
  });

  it("does not write, and leaves the line, when the tab has no draft", () => {
    const open = openTextTab([], "work.md", "/side/notes.txt", "side");
    const saved = saveTextTab(open, "work.md", ["/side/notes.txt"], new Map(), "/side/notes.txt");

    expect(saved.write).toBeUndefined();
    expect(drawnTextTabs(saved.open, "work.md", saved.missing, saved.drafts)).toEqual([
      { path: "/side/notes.txt", marked: true, body: "The file is not there." },
    ]);
  });

  it("clears the line when the file is on disk again and the tab has no draft", () => {
    let open = openTextTab([], "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");
    const missing = fileReturned(["/side/notes.txt", "src/app.py"], "/side/notes.txt");

    expect(drawnTextTabs(open, "work.md", missing, new Map())).toEqual([
      { path: "/side/notes.txt", marked: false },
      { path: "src/app.py", marked: true, body: "The file is not there." },
    ]);
  });

  it("keeps the line when the file is listed again and the tab still holds a draft", () => {
    const open = openTextTab([], "work.md", "/side/notes.txt", "side");
    const drafts = new Map([["/side/notes.txt", "kept\n"]]);
    const missing = fileReturned(["/side/notes.txt"], "/side/notes.txt", drafts);

    expect(drawnTextTabs(open, "work.md", missing, drafts)).toEqual([
      {
        path: "/side/notes.txt",
        marked: true,
        body: "The file is not there.",
        draft: "kept\n",
      },
    ]);
  });

  it("does not open a marked tab when the deleted Notebook was not a text tab", () => {
    const open = openTextTab([], "work.md", "src/app.py", "served");
    const deleted = fileDeleted(open, [], "work.md");

    expect(deleted.open).toEqual(open);
    expect(deleted.missing).toEqual([]);
    expect(drawnTextTabs(deleted.open, "work.md", deleted.missing, new Map())).toEqual([
      { path: "src/app.py", marked: false },
    ]);
  });
});

describe("renaming an open file", () => {
  it("keeps the one tab under the new real path", () => {
    let open = openTextTab([], "work.md", "/side/notes.txt", "side");
    open = openTextTab(open, "work.md", "src/app.py", "served");
    open = openTextTab(open, "other.md", "src/app.py", "served");
    open = renameTextTab(open, "/side/notes.txt", "/side/renamed.txt");
    open = renameTextTab(open, "src/app.py", "src/main.py");

    expect(textTabsOnShow(open, "other.md")).toEqual(["/side/renamed.txt", "src/main.py"]);
    expect(textTabsOnShow(open, "work.md")).toEqual(["/side/renamed.txt", "src/main.py"]);
  });
});

describe("deleting a folder", () => {
  it("names the folder and says the contents are removed", () => {
    expect(folderDeleteConfirmation("docs")).toBe(
      "Delete “docs”? The folder and everything inside it are removed.",
    );
  });

  it("marks an open file inside the folder and leaves a file outside it", () => {
    const open = openTextTab([], undefined, "/side/docs/note.txt", "side");
    const withOutside = openTextTab(open, undefined, "/side/stay.txt", "side");
    const missing = folderDeleted(withOutside, [], "/side/docs");

    expect(drawnTextTabs(withOutside, undefined, missing, new Map())).toEqual([
      { path: "/side/docs/note.txt", marked: true, body: "The file is not there." },
      { path: "/side/stay.txt", marked: false },
    ]);
  });

  it("marks an open file when the Side Directory root is deleted", () => {
    const open = openTextTab([], undefined, "/side/note.txt", "side");
    const missing = folderDeleted(open, [], "/side");

    expect(drawnTextTabs(open, undefined, missing, new Map())).toEqual([
      { path: "/side/note.txt", marked: true, body: "The file is not there." },
    ]);
  });
});
