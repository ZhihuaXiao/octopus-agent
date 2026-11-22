# A Side Directory is hand work beside the served directory

The sidebar lists one directory, the Served Directory, and a Workspace Review only covers
text files inside it. When a Run ends on the Notebook, the first of those files opens as a
non-notebook tab. A file the user is editing outside the Served Directory has nowhere to
be listed or opened.

A Side Directory is a directory the user adds for that hand work, and there can be more
than one. The server remembers the set for the Served Directory, so a second browser sees
the same one. The set is written in the Served Directory's `.octo`, next to its journals, not in
the `.octo` beside one Notebook. Copying the project folder copies those paths. A
bundle does not include the set. The Notebook file does not record it. Rename, delete, upload, and drop work
there as they do in the Served Directory. A notebook file in a Side Directory opens as
text and does not become the Notebook Session. It is not a Workspace. A Run does not
operate on it, and a file in it is not a Workspace Review.

A parent of the Served Directory may be a Side Directory. The Served Directory and
everything inside it are left out of that listing, so a file sitting in the parent can be
edited while the project stays listed only as the Served Directory. A path that is the
Served Directory, or that lies inside it, is refused: hiding that overlap would leave
nothing to list. Any other existing directory may be added, however wide. The user names
a path on the machine the server runs on. A missing path or a file is refused, and naming
a directory already added — including by another path to the same real directory — leaves
the set unchanged.

One Side Directory's listing leaves out any other Side Directory. A file is one tab,
identified by its real path. The Served Directory is listed first, and Side Directories
follow in the order they were added. A text file opened from a Side Directory stays
in the tab bar when the Notebook changes. A text file from the Served Directory stays
with the Notebook it was opened in. A file that is not text is listed and does not open.
A Side Directory listing includes `node_modules` and names that start with `.`, and
expanding one lists what is inside it. The Served Directory listing still leaves those
names out.

A Side Directory whose folder is absent is not listed. The server keeps its path, and
when the folder returns the listing comes back in the same place. Removing a Side
Directory forgets that path and leaves the files on disk.

Delete on a folder in a Side Directory removes that folder and everything inside it,
after a confirmation that names the folder and says the contents go. It is offered on
the Side Directory root and on every folder in its listing. Deleting one forgets any
Side Directory whose real path is that folder or inside it, and those do not return if
the folders are created again. The Served Directory does not gain folder delete. A
folder is not renamed. Deleting a file, or a folder that holds an open file, leaves
the tab open and draws a red line through its title. The line means the file is not
on disk, so it also appears when a Side Directory's folder disappears while the tab
is open, and it clears when the file is back. The tab's body says the file is not
there. An unsaved draft stays, and Save writes that file back and clears the line.
Save does not restore a Side Directory that delete forgot. With no draft, the line
clears when the file is on disk again. Deleting the Notebook that is the open session
is unchanged. Removing a Side Directory leaves its tabs unmarked, because the files
are still on disk. Creating a new file or folder is not part of a Side Directory.

## Considered Options

**Letting the Run operate on the extra directory too** would put those files through
Workspace Review and open them when the Run ends. It would also make the Notebook operate
on more than one directory. These files are the user's own work beside the notebook, so
the Notebook keeps the one Workspace it already has.

**Treating a cell-access root as a Side Directory**, or a Side Directory as somewhere a
Cell may write, would tie where a Run may touch the disk to where the user happens to be
editing. Widening cell access already lets a Run write outside the Served Directory, and
those paths stay out of the sidebar and out of review. Adding a Side Directory does not
widen that access.

**Recording the set in the Notebook** would hand the author's other directories to whoever
receives the file. **Remembering it only in one browser** would make a second browser on
the same server disagree about which directories are open. **Keeping the set in
`~/.octo`** would leave the paths behind when the project folder is copied. The set
belongs with the project, so it is written in the project's `.octo`.

**Opening a notebook file there as the Notebook Session** would replace the session
already running in this tab with whatever notebook happened to sit in the other directory.

**Refusing every parent** would leave a file that sits in the parent itself, rather than
in some child directory, with no Side Directory able to list it. A neighbouring child
directory can be added on its own. The file beside it cannot.

**Leaving `node_modules` and dot-names out of a Side Directory too** keeps that listing
as small as the Served Directory's, and keeps a home directory's `.ssh` out of the
sidebar. A Side Directory is where the user reaches files the Served Directory does not
list, and those names are part of what they asked to reach.

**Forgetting a path the moment its folder is absent** would make the user add it again
when the disk comes back. The return is meant to happen on its own, so the path is kept
while the folder is away.

**Deleting only an empty folder** would leave a Side Directory that holds files
impossible to remove from disk. **Folder delete in the Served Directory** would let the
sidebar delete a folder of the project the Notebook is running in. **Renaming a folder**
stays unavailable, as it already is for the Served Directory.

**Closing the tab when its file is deleted** is what the page does today. The tab
stays, with a red line through the title, so a draft can be written back. **Including
the Side Directory set in a bundle** would hand the author's other directories to
whoever imports it. The bundle stays the Notebook and its runs.

## Consequences

The server reads and writes paths outside the Served Directory, only ones the user has
added, and only as the user's own edits. Listing a parent omits the Served Directory, and
listing a Side Directory omits any other Side Directory, so neither is a second way into
a tree already shown. One Side Directory that is there but cannot be read fails on its own; the other
listings still draw. The check on where a Run may write is unchanged.
