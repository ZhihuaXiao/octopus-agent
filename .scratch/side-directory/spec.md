# Spec: Side Directory

**Status:** ready-for-agent
**Date:** 2026-11-22
**Vocabulary:** [CONTEXT.md](../../CONTEXT.md) — terms used here are defined there
**Decisions:** [ADR-0026](../../docs/adr/0026-a-side-directory-is-hand-work-beside-the-served-directory.md)

## Problem Statement

The sidebar lists one directory, the Served Directory, and a Workspace Review only covers text files inside it. When a Run ends on the Notebook, the first of those files opens as a non-notebook tab. A file a person is editing outside the Served Directory has nowhere to be listed or opened.

A file that sits in the parent of the Served Directory, rather than inside some neighbouring child directory, is the sharp case. There is no directory that contains that file without also containing the Served Directory. Today that file cannot be reached at all.

## Solution

A Side Directory is a directory the user adds beside the Served Directory, to open and edit files by hand. There can be more than one. A parent of the Served Directory counts: the Served Directory is left out of that listing, so a file sitting in the parent can be edited while the project stays listed only as the Served Directory.

A Side Directory is not a Workspace. A Run does not operate on it, a file in it is not a Workspace Review, and a notebook file there opens as text and does not become the Notebook Session. The Notebook keeps the one Workspace it already has.

The server remembers the set for the Served Directory, so a second browser sees the same one. The user adds a directory by naming a path on the machine the server runs on, and can remove it without deleting its files, or delete a folder inside it when the files should go too.

## User Stories

### Adding and listing

1. As a developer, I want to add a directory outside the Served Directory by naming its path on the server's machine, so that I can work on files that the sidebar cannot list today.
2. As a developer, I want to add more than one Side Directory, so that files I am editing in different places are all listed.
3. As a developer, I want a wide parent, including my home directory, to be an allowed Side Directory, so that a file sitting directly in that parent can be opened.
4. As a developer, I want the Served Directory left out of a parent Side Directory's listing, so that the project is not shown twice and I cannot change it through the parent.
5. As a developer, I want everything inside the Served Directory left out of that listing too, at any depth, so that a higher ancestor still shows the loose files beside the project and hides the project itself.
6. As a developer, I want adding the Served Directory itself refused, so that the sidebar does not list one tree twice.
7. As a developer, I want adding a directory inside the Served Directory refused, so that I am not given a second copy of a folder the sidebar already shows.
8. As a developer, I want a missing path refused, so that a Side Directory is a directory that exists.
9. As a developer, I want a file path refused, so that a Side Directory is a directory.
10. As a developer, I want naming a directory that is already added, including by another path to the same real directory, to leave the set unchanged, so that one directory is one Side Directory.
11. As a developer, I want the Served Directory listed first and the Side Directories after it in the order I added them, so that the project stays where I expect it.
12. As a developer, I want a Side Directory's listing to leave out any other Side Directory, so that a parent and a child I both added are not two views of the same files.
13. As a developer, I want the narrower Side Directory to keep its own listing, so that hiding the overlap does not hide the directory I added.
14. As a developer, I want `node_modules` and names that start with `.` listed in a Side Directory, and their contents listed when expanded, so that I can reach files the Served Directory's listing leaves out.
15. As a developer, I want the Served Directory's listing to keep leaving those names out, so that the project tree stays as it is.
16. As a developer, I want a symbolic link not to be walked, so that a link cannot stand in for a directory the listing omitted.
17. As a developer, I want a Side Directory the server cannot read to show that failure on itself, so that the Served Directory and the other Side Directories still list.
18. As a developer, I want a second browser on the same server to see the same Side Directories, so that the set belongs to the Served Directory rather than to one page.
19. As a developer, I want the set to still be there after the server restarts, so that I do not add the same directories every time.

### Opening and editing files

20. As a developer, I want a text file in a Side Directory to open as a non-notebook tab, so that I can read it beside the Notebook.
21. As a developer, I want to edit and save that file, so that the Side Directory is a place I work rather than a place I only look.
22. As a developer, I want one real path to be one tab, so that opening the same file from two listings does not give me two drafts.
23. As a developer, I want a file that is not text to be listed and not opened, so that a Side Directory treats it the same way the Served Directory does.
24. As a developer, I want a notebook file in a Side Directory to open as text, so that clicking it does not replace the Notebook Session I am running.
25. As a developer, I want to rename a file in a Side Directory, so that I can fix its name without leaving the page.
26. As a developer, I want to upload a file into a Side Directory, and to drop a file onto one of its folders, so that I can bring a file in the same way I do in the Served Directory.
27. As a developer, I want to download a text file from a Side Directory, so that the file menu matches a text file in the Served Directory.
28. As a developer, I want to preview a Markdown or HTML file from a Side Directory, so that opening it is the same kind of tab I already have.
29. As a developer, I want a Side Directory tab to stay in the tab bar when I switch Notebooks, so that the file I am editing beside the project does not disappear with the Notebook.
30. As a developer, I want a text tab opened from the Served Directory to stay with the Notebook it was opened in, so that switching Notebooks still restores that Notebook's own tabs.

### When a file is gone

31. As a developer, I want deleting a file to leave its tab open with a red line through the title, so that I can still see which file I removed.
32. As a developer, I want the same red line when a folder delete takes an open file with it, so that every open file inside the folder is marked rather than closed.
33. As a developer, I want that red line when I delete a file in the Served Directory too, so that a deleted file behaves the same in both listings.
34. As a developer, I want the tab's body to say the file is not there, so that I am not shown stale contents as if the file remained.
35. As a developer, I want the red line to mean the file is not on disk, so that it also appears when a Side Directory's folder disappears while the tab is open.
36. As a developer, I want an unsaved draft in that tab to stay, so that deleting the file does not throw away what I had typed.
37. As a developer, I want Save on that draft to write the file back and clear the line, so that I can restore the file from the tab.
38. As a developer, I want Save to recreate missing parent directories of that file only, so that the write succeeds after the folder that held it was deleted.
39. As a developer, I want Save not to restore a Side Directory that delete forgot, so that restoring one file does not bring back a directory I removed from the sidebar on purpose.
40. As a developer, I want the line to clear when the file is on disk again and I had no draft, so that a file which returns loses the mark.
41. As a developer, I want deleting the Notebook that is the open session to behave as it does today, so that the red line is for a text-file tab and not a new way to keep a deleted Notebook open.
42. As a developer, I want removing a Side Directory to leave its open tabs unmarked, so that taking the directory off the sidebar does not pretend the files are gone.

### Remove, absence, and delete

43. As a developer, I want to remove a Side Directory from the sidebar without deleting its files, so that I can stop listing a directory I still need on disk.
44. As a developer, I want a removed Side Directory to be forgotten, so that it does not come back on its own while its folder still exists.
45. As a developer, I want a Side Directory whose folder has disappeared to stop being listed, so that the sidebar does not show a directory that is not there.
46. As a developer, I want that missing Side Directory to come back on its own, in its former place, when the folder returns, so that unplugging a disk does not make me add the directory again.
47. As a developer, I want to delete a folder in a Side Directory, including its root, so that I can remove the directory from disk and not only from the sidebar.
48. As a developer, I want that delete to remove the folder and everything inside it, so that a directory which holds files can actually be deleted.
49. As a developer, I want a confirmation that names the folder and says the contents go, so that I do not destroy a tree by accident.
50. As a developer, I want deleting a folder to forget any Side Directory whose real path is that folder or inside it, so that a destroyed directory does not come back when something recreates the path.
51. As a developer, I want those forgotten Side Directories to stay forgotten if the folders are created again, so that coming back on its own is only for a folder that disappeared, not for one I deleted.
52. As a developer, I want no folder delete in the Served Directory, so that the project the Notebook is running in cannot lose a folder from the sidebar.
53. As a developer, I want a folder to have no rename, so that rename stays an action on a file, as it is in the Served Directory.

### What a Side Directory is not

54. As a developer, I want a Run to keep writing only where it may write today, so that adding a Side Directory does not widen where a Cell may touch the disk.
55. As a developer, I want a file I edit in a Side Directory to stay out of the Workspace Review, so that hand work beside the project is not offered for accept or reject as a Run's change.
56. As a developer, I want a Run that ends to keep auto-opening only a reviewed file inside the Served Directory, so that a Side Directory file does not take that tab.
57. As a developer, I want the Notebook file to stay free of the Side Directory set, so that handing someone the Notebook does not hand them my other directories.
58. As a developer, I want a bundle to stay free of the Side Directory set, so that importing a bundle does not recreate my other directories on someone else's machine.
59. As a developer, I want copying the Served Directory's folder to copy the set, so that the paths travel with the project they were added for.
60. As a developer, I want no new way to create a file or a folder, so that this work lists and edits directories I already have.

## Implementation Decisions

- A Side Directory is server state for one Served Directory. The set is the list of absolute real paths, in add order, written in the Served Directory's `.octo` beside its journals. It is not written beside one Notebook, not written under `~/.octo`, and not written into the Notebook.
- The sidebar receives one listing for the Served Directory and one listing per Side Directory whose folder is present. The Served Directory's listing is first. A Side Directory whose folder is absent is omitted from the response and kept in the stored set. A Side Directory that is present but cannot be read, including a stored path that is no longer a directory, is present in the response as its own failure and does not blank the other listings.
- Walking a Side Directory skips any entry whose real path is the Served Directory or inside it, or is another Side Directory or inside it. Symbolic links are not walked. The Served Directory's own walk is unchanged, and still skips `node_modules` and names that start with `.`. A Side Directory's walk includes those names and lists their children.
- A text or file operation accepts a path that resolves inside the Served Directory or inside a Side Directory, and refuses a path outside both. A path that would only be reached by walking through an omitted overlap is refused. Rename of a file, delete of a file, upload, and drop follow that same boundary. Delete of a folder is offered only for a folder in a Side Directory, including the Side Directory root. It removes that folder and everything inside it, then forgets any stored Side Directory whose real path is the deleted folder or inside it.
- Saving a text file writes the bytes, creating missing parent directories of that file and no others. It does not add a Side Directory back into the set.
- The page asks for confirmation before a folder delete. The confirmation names the folder and says the contents are removed. The server performs the delete when asked.
- A Workspace Review continues to scan only the Served Directory. Publishing reviews, accepting, and rejecting are unchanged. Where a Run may write is unchanged. Adding a Side Directory does not register a cell-access root, and a cell-access root does not become a Side Directory.
- Exporting or importing a bundle does not read or write the Side Directory set. The bundle remains the Notebook and its runs.
- File identity for tabs is the real path. The page's tab rules live in a pure module the page draws: which tabs are open, which titles carry a red line, which body is shown, and what Save does. The module does not talk to the DOM.
- A text tab opened from the Served Directory is remembered with the Notebook that was open. A text tab opened from a Side Directory is remembered for the page, and stays when the Notebook changes. A file that is not text never becomes a tab. A notebook file in a Side Directory is a text tab, not a Notebook Session.
- The red line means the file is not on disk. It is drawn when a file delete or a folder delete removes an open file, in either listing, and when an open Side Directory file disappears because its directory is gone. The tab stays open. Its body says the file is not there. A draft already held for that path stays, and Save writes it back and clears the line. With no draft, the line clears once the file is on disk again. Starting a new draft from a marked tab that has none is not required. Removing a Side Directory does not mark tabs. Deleting the Notebook that is the open session is unchanged.
- There is no operation to create a file or a folder, and no operation to rename a folder. File rename stays a file action in both listings.

## Testing Decisions

**What makes a good test here:** it drives a public surface and asserts on what that surface returns or what is left on disk. It does not inspect how a listing is walked, how a path is stored, or how the page paints a tab.

**Seam one — the running server, over HTTP.** Start a server on a temporary Served Directory and request the tree, text, rename, upload, file delete, folder delete, Side Directory add and remove, and bundle export. Assert on the response and on the disk. This seam covers adding and refusing paths, real-path identity, omission of the Served Directory and of other Side Directories, inclusion of `node_modules` and dot-names only in a Side Directory, a missing folder omitted and restored, an unreadable Side Directory failing alone, the set surviving restart in the Served Directory's `.octo`, file bytes written outside the Served Directory, folder delete forgetting nested Side Directories, a Workspace Review that stays inside the Served Directory, a Run's write boundary left unchanged, and a bundle that does not carry the set. Prior art is the server's folder-tree, text-file, rename, upload, and delete tests.

**Seam two — a pure client module.** Call it with the open tabs, the Notebook on show, the paths that are missing, and any drafts. Assert which tabs remain, which titles are marked, what the body says, and what Save writes back. This seam covers a Side Directory tab surviving a Notebook switch, a Served Directory tab staying with its Notebook, the red line after a file or folder delete, the line when a file is merely absent, a draft kept and written back, the line clearing when a file with no draft returns, and remove leaving tabs unmarked. Prior art is the session-view module tests. The page is the adapter that draws the module. There is no browser test and no test of the page script.

No lower seam. The walk, the stored file, and the review scan are reached only through the server.

## Out of Scope

Creating a new file or a new folder. Renaming a folder. Deleting a folder in the Served Directory. A Run that operates on a Side Directory, a Workspace Review of a file there, or a Side Directory file that auto-opens when a Run ends. Treating a cell-access root as a Side Directory, or a Side Directory as somewhere a Cell may write. Opening a notebook file in a Side Directory as the Notebook Session. Storing the set in the Notebook, in `~/.octo`, or in a bundle. A second Workspace. A native directory picker. A browser or DOM test.

## Further Notes

ADR-0026 is the decision this spec implements. The words are the ones in `CONTEXT.md`: Side Directory, Served Directory, Workspace, Workspace Review, Notebook, Notebook Session, Run, and bundle.

The red line changes today's file delete in the Served Directory. That delete currently closes the tab. After this work the tab stays open and the title is struck through, in both listings.

Copying the Served Directory's folder copies the stored paths because they live in its `.octo`. Handing someone only the Notebook file, or a bundle, does not.
