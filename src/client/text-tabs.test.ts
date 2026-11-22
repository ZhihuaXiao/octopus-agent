import { describe, expect, it } from "vitest";

import {
  closeTextTab,
  openTextTab,
  renameTextTab,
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
