# 01: Add a Side Directory and edit a text file

**What to build:** You name a directory outside the Served Directory. It is listed after the Served Directory, and it is still there after the server restarts. You open a text file in it, edit it, and save it. A notebook file opens as text and does not become the Notebook Session. A file that is not text is listed and does not open. Naming the Served Directory, anything inside it, a missing path, a file, or a second path to the same real directory is refused. A parent that contains the Served Directory is not part of this ticket.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Naming an existing directory outside the Served Directory adds it and lists it after the Served Directory
- [x] The set is still there after the server restarts, and a second browser sees it
- [x] A text file in the Side Directory opens, edits, and saves
- [x] A notebook file in the Side Directory opens as text and does not become the Notebook Session
- [x] A file that is not text is listed and does not open
- [x] The Served Directory, anything inside it, a missing path, a file, and a second path to the same real directory are refused
- [x] A parent that contains the Served Directory is refused by this ticket
