# 10: Delete a folder in a Side Directory

**What to build:** You can delete the Side Directory root or any folder in its listing. A confirmation names the folder and says the contents go. The folder and everything inside it are removed. Any Side Directory whose real path was that folder, or inside it, is forgotten and does not come back if the path is created again. Open tabs for files inside it get the red line. Save does not restore a forgotten Side Directory. The Served Directory does not gain folder delete, and a folder cannot be renamed.

**Blocked by:** 09 — A deleted file keeps its tab

**Status:** ready-for-agent

- [ ] The Side Directory root and any folder in its listing can be deleted, after a confirmation that names the folder and says the contents go
- [ ] The folder and everything inside it are removed from disk
- [ ] Any Side Directory whose real path was that folder, or inside it, is forgotten and does not return if the path is created again
- [ ] Open tabs for files inside the deleted folder get the red line
- [ ] Save restores the file only, and does not restore a forgotten Side Directory
- [ ] The Served Directory does not gain folder delete
- [ ] A folder cannot be renamed
