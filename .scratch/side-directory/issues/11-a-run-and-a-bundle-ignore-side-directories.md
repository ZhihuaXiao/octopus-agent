# 11: A Run and a bundle ignore Side Directories

**What to build:** A file you edit in a Side Directory does not become a Workspace Review, and a Run does not gain the Side Directory as somewhere a Cell may write. A bundle does not include the set. Copying the Served Directory's folder still copies the set, because it lives in that folder's `.octo`.

**Blocked by:** 01 — Add a Side Directory and edit a text file

**Status:** ready-for-agent

- [ ] Editing a file in a Side Directory does not create a Workspace Review for it
- [ ] A Run does not gain a Side Directory as somewhere a Cell may write
- [ ] Exporting a bundle does not include the Side Directory set
- [ ] The set is stored in the Served Directory's `.octo`, so copying that folder copies the set
