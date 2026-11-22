# Agent Notebook Platform

A notebook environment for agents, built on pi. Work described once as a readable document
becomes something you can run again, hand to someone else, and review in a pull request.

## Language

### The document

**Notebook**:
A Markdown document describing a piece of work as a graph of Cells. Always the file, never
the thing running it.
_Avoid_: notebook file, document, script, playbook

**Cell**:
An addressable, executable unit of a Notebook, carrying an id, a type, and its declared
Dependencies.
_Avoid_: block, step, node, chunk

**Prompt Cell**:
A Cell whose body is addressed to the agent.
_Avoid_: agent cell, LLM cell, query cell

**Approach**:
How a Prompt Cell takes its turn: agent, plan, or ask. Agent is the default and is left
unwritten. Not a Mode.
_Avoid_: mode, method, permission, sandbox

**Bash Cell**:
A Cell whose body is a shell command, run deterministically without the agent.
_Avoid_: shell cell, script cell, command cell

**Prose**:
Ordinary Markdown between Cells. Not a Cell: it has no id and no place in the Graph.
_Avoid_: prose cell, markdown cell, text cell, comment

**Input**:
A named, typed parameter declared in a Notebook's frontmatter and interpolated into Cell
bodies.
_Avoid_: parameter, argument, variable, field

**Input Reference**:
Where a Cell body names an Input, written `{{name}}` and replaced by that Input's value
before the Cell runs. Always qualified, because an unqualified "reference" is a Dependency.
_Avoid_: placeholder, template, substitution, variable

**Dependency**:
A declared edge from one Cell to another. Always written by the author, never inferred.
_Avoid_: input, reference, link, requirement

**Graph**:
The directed acyclic graph formed by Cells and their Dependencies. Determines the order
Cells run in, what is Stale, and what may run at the same time.
_Avoid_: DAG, tree, pipeline, dependency tree

**Isolated**:
A Cell that runs in a fresh context rather than the Notebook's shared one, making it
reproducible and safe to run in parallel. Orthogonal to whether it has Dependencies.
_Avoid_: independent, standalone, stateless, pure

**Mode**:
A named preset bundling a system prompt, a tool allowlist, a skill set, and a default
model, kept as a file of its own (ADR-0024). Code Mode and Work Mode ship with octo; a user
adds their own beside them. A Notebook records its Mode at creation, and no Run can choose
another.
_Avoid_: profile, persona, preset, agent type, run mode

**Workspace**:
The directory a Notebook operates on. Distinct from a Side Directory (ADR-0026).
_Avoid_: project, root, cwd, folder, side directory

**Served Directory**:
The directory the server lists and from which it opens Notebooks. A Workspace is this
directory, or a directory inside it.
_Avoid_: workspace, root, project, folder

**Side Directory**:
A directory outside the Served Directory — a parent of it included, with the Served
Directory left out of the listing — that the user adds and the server remembers, so
they can open and edit files there by hand. Not a Workspace: a file in it is not a
Workspace Review, and a notebook file there does not become the Notebook Session (ADR-0026).
_Avoid_: workspace, folder, root, mount, project

**Declared Environment**:
What a Notebook says it needs of the machine that runs it: its Workspace, Tools, Skills,
Packages and pi version. Checked before a Run's first Cell and never repaired.
_Avoid_: requirements, dependencies, prerequisites

**Environment**:
What the machine actually provides, as the agent found it. The other half of the pair: a
Declared Environment is checked against an Environment, never against the disk directly.
_Avoid_: context, surroundings, setup, host

### Running

**Notebook Session**:
A Notebook loaded live in the server, with an Agent Session attached and its own execution
state. Owned by the server, so it outlives any browser that connects to it; journaled, so
it outlives the server too, and is found under the same id when the next one starts.
_Avoid_: session (unqualified), instance, kernel, workspace

**Journal**:
Every event a Notebook Session has emitted, numbered in order and written to a file of the
session's own as it happens (ADR-0021). What a browser coming back is told from — everything
since the last number it heard — and what a server starting makes the session from again.
Never pi's session file, which is the Agent Session's and pi's to write.
_Avoid_: log, event log, history, transcript, stream

**Agent Session**:
Pi's own session object and its message history. Pi's term, kept as pi uses it.
_Avoid_: session (unqualified), conversation, context, thread

**Run**:
One execution of some or all of a Notebook's Cells.
_Avoid_: execution, job, invocation, build

**Workspace Trust**:
Whether pi loads a Workspace's own settings, Skills and Extensions. Pi's decision, which a
Run makes explicitly rather than letting pi skip it. Never a security boundary (ADR-0006).
_Avoid_: permission, approval, sandbox, allowlist

**Run Record**:
The persisted result of a Run, stored outside the Notebook: per-Cell status, timings, the
model that actually ran, token usage and cost, Anchors, and Artifacts by path.
_Avoid_: output, log, result, history, report

**Stale**:
The state of a Cell whose Dependencies have run again since it last ran, or are themselves
Stale (ADR-0015). A property of a Run, never of the Notebook.
_Avoid_: dirty, invalid, outdated, expired

**Timeout**:
How long a Cell may run before the Run stops it, declared in the Notebook as a duration on
the Cell or on the whole Notebook (ADR-0017). A Cell that outruns it is Timed Out, which is a
status of its own beside Errored, and halts the Run like an error.
_Avoid_: deadline, time limit, budget, hang detection

**Interrupted**:
The status of a Cell that was stopped while it ran — by somebody, from the browser, through
its Notebook Session; or by the server going down under it — rather than one that failed or
outran its Timeout. A status of its own beside Errored and Timed Out because nothing about it
wants putting right; it halts the Run and leaves its dependents Stale as either of them does.
_Avoid_: cancelled, aborted, stopped, killed

**Retry**:
One attempt at a Prompt Cell's turn that pi gave up on after a transient provider or
transport error and made again (ADR-0018). Made by pi, recorded by the Run, never made by
the Run itself.
_Avoid_: re-run, redo, reattempt

**Artifact**:
A file or image a Cell left in the directory the Run gave it for the purpose, written
`{{artifacts}}` in the Cell's body (ADR-0019). Kept beside the Run Record and referenced by
path. Never the Notebook itself, and never embedded in it.
_Avoid_: output, attachment, blob, asset

**Workspace Review**:
The pending changes to text files in a Workspace made by a Run, compared against the
baseline before the Run began. Allowed to be accepted or rejected whole or by line from
the Author View before or after subsequent runs.
_Avoid_: diff, pending changes, staging, uncommitted changes

**Anchor**:
The pi entry id a Cell's turn ended on, recorded so a re-run can fork the Agent Session
where that Cell began. Only ever meaningful inside the Agent Session that produced it.
_Avoid_: checkpoint, marker, cursor, pointer

**Chat**:
An Agent Session pi had at the terminal, in the file pi wrote it to: work done once, in
conversation, that no Notebook yet describes. Agent sessions run by notebook prompt cells
are excluded from the chat list. Named as what it is to a Notebook — the thing an Import is
made from — and never a thing the server runs or shows live.
_Avoid_: conversation, transcript, terminal session, pi session (unqualified)

**Import**:
Making a Notebook, and a Run Record of what already happened, from a Chat: a Prompt Cell for
each message the user sent, a Bash Cell for each command they ran at pi's prompt, and the
turns' results read off pi's messages as a live Run's are (ADR-0022). Or, unpacking a
`.octo.zip` bundle, recreating the notebook and all past run records, artifacts, and
sessions in the destination workspace (ADR-0025). One-way by design: the source file is read and copied,
never written, and nothing syncs back to it.
_Avoid_: convert, migrate, sync

**Promote**:
An Import of a Chat chosen from pi's own list of the Workspace's Chats, in the browser,
rather than named by its path at the command line. The same implementation as Import, with
a different way of saying which Chat. Opening the promoted Notebook immediately restores
previous running results from the Run Record.
_Avoid_: upgrade, save as notebook, convert

**Export**:
A Notebook and one of its Runs made into a single HTML or Markdown document that stands
alone, so someone who will never run it can still read the answer (ADR-0023). Or, a Notebook
and its full run history, artifacts, and agent sessions packaged as a self-contained `.octo.zip`
bundle to be shared, inspected, and imported into another workspace (ADR-0025).
_Avoid_: publish, snapshot

**Bundle**:
A self-contained `.octo.zip` archive containing a Notebook, its full run history,
cell artifacts, and agent session files, packaged with a `manifest.json`. Unpacked into
a workspace with all file and session links remapped to be completely local and self-contained (ADR-0025).
_Avoid_: package (unqualified), zip (unqualified), tarball

### The interfaces

**Author View**:
The Notebook shown as Cells, for writing and running them, including editing cells, adding cells, removing cells in place, and pasting screenshots, graphs, or presentation slides into prompt cells.
_Avoid_: edit mode, editor, developer mode

**Run View**:
The same Notebook shown as a form of its Inputs and a single button, with the Cells hidden.
For people who do not write prompts — not people who may not: it is opened with the same
Connection the Author View is, and a value typed into it reaches a Cell as typed (ADR-0006).
_Avoid_: run mode, form mode, simple mode, user mode

**Preview View**:
The same Notebook shown as a single readable document without cell-editing controls:
prose and replies rendered as formatted Markdown, thoughts and tool calls expandable, and
artifacts shown inline.
_Avoid_: document mode, preview mode, read mode

**Connection**:
An authenticated client attachment to the server. Opened by presenting the one account's
credential — the token generated when the server started, or the stored password — and
held by the server until it stops; a browser carries it as a cookie, so the token leaves
the address bar once used and the password travels once. Never a security boundary between
users, since there is one user (ADR-0006).
_Avoid_: session, login, client session

**Revision**:
Which version of a Notebook's file a Notebook Session holds, named by a digest of its
bytes. A save says which Revision its draft was made from, so a draft made from an
earlier one — the file saved by another browser since, or changed on disk — is detected
rather than written over what it never saw.
_Avoid_: version, etag, hash, checksum, timestamp

### Inherited from pi

**Skill**, **Package**, **Extension**, and **Tool** are pi's own concepts and keep pi's
meanings. A Notebook declares which of them it needs; it does not redefine them.

**Entry** and **Branch** likewise. An Agent Session is an append-only tree of entries, and
a branch is wherever two of them share a parent. An Anchor names an entry; forking at one
adds a branch and removes nothing (ADR-0014).
