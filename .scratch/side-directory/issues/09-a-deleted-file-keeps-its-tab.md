# 09: A deleted file keeps its tab

**What to build:** Deleting a file, in either listing, leaves the tab open with a red line through the title and says the file is not there. The same line appears when an open Side Directory file disappears because its directory is gone. A draft already in the tab stays, and Save writes it back, creating missing parent directories of that file only. With no draft, the line clears when the file is on disk again. Deleting the Notebook that is the open session is unchanged.

**Blocked by:** 08 — A Side Directory tab stays across Notebooks

**Status:** ready-for-agent

- [ ] Deleting a file in the Served Directory or in a Side Directory leaves its tab open
- [ ] The tab title has a red line through it, and the body says the file is not there
- [ ] The same line appears when an open Side Directory file disappears because its directory is gone
- [ ] A draft already in the tab stays, and Save writes it back, creating missing parent directories of that file only
- [ ] With no draft, the line clears when the file is on disk again
- [ ] Deleting the Notebook that is the open session behaves as it did before this ticket
