import { describe, expect, it } from "vitest";

import {
  adoptSnapshot,
  applyToolCall,
  type CellView,
  type SessionView,
} from "../../client/session-view.js";

const cell = (over: Partial<CellView> = {}): CellView => ({
  id: "read",
  status: "idle",
  text: "",
  toolCalls: [],
  ...over,
});

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sequence: 1,
  running: false,
  cells: [cell()],
  ...over,
});

describe("a tool call on the page", () => {
  it("adds the part when a result arrives for a call that has none yet", () => {
    const view = cell({
      status: "running",
      toolCalls: [{ id: "read-1", name: "read", input: { path: "a.txt" } }],
      parts: [],
    });

    applyToolCall(view, {
      id: "read-1",
      name: "read",
      input: { path: "a.txt" },
      result: "contents",
    });

    expect(view.toolCalls).toEqual([
      { id: "read-1", name: "read", input: { path: "a.txt" }, result: "contents" },
    ]);
    expect(view.parts).toEqual([
      { kind: "tool", id: "read-1", name: "read", input: { path: "a.txt" }, result: "contents" },
    ]);
  });
});

describe("a session snapshot", () => {
  it("keeps tool rows already on the page when the snapshot is older", () => {
    const current = session({
      sequence: 4,
      running: true,
      run: "run-1",
      cells: [
        cell({
          status: "running",
          text: "",
          toolCalls: [{ id: "read-1", name: "read", input: { path: "a.txt" } }],
          parts: [{ kind: "tool", id: "read-1", name: "read", input: { path: "a.txt" } }],
        }),
      ],
    });
    const incoming = session({
      sequence: 2,
      running: false,
      cells: [cell({ body: "Read a.txt" })],
    });

    const adopted = adoptSnapshot(current, incoming);

    expect(adopted.running).toBe(true);
    expect(adopted.cells[0]?.toolCalls).toEqual(current.cells[0]?.toolCalls);
    expect(adopted.cells[0]?.parts).toEqual(current.cells[0]?.parts);
    expect(adopted.cells[0]?.body).toBe("Read a.txt");
  });

  it("uses a newer snapshot as the server sent it", () => {
    const current = session({ sequence: 2, running: true, run: "run-1" });
    const incoming = session({ sequence: 3, running: false, cells: [cell({ status: "idle" })] });

    expect(adoptSnapshot(current, incoming)).toBe(incoming);
  });
});
