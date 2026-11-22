import { describe, expect, it } from "vitest";

import { LONGEST_TOOL_TEXT, clipToolCall, clipToolText } from "./tool-call.js";

describe("a tool call carried on the live session", () => {
  it("leaves a short call as it was", () => {
    const call = { name: "read", input: { path: "notes/a.txt" }, result: "hello" };

    expect(clipToolCall(call)).toEqual(call);
  });

  it("keeps the id and cuts a file-sized argument and result", () => {
    const body = "x".repeat(LONGEST_TOOL_TEXT + 50);
    const clipped = clipToolCall({
      id: "call-1",
      name: "read",
      input: { path: "notes/a.txt", contents: body },
      result: body,
    });

    expect(clipped.id).toBe("call-1");
    expect(clipped.result?.endsWith("\n…")).toBe(true);
    expect(clipped.result?.length).toBeLessThan(body.length);
    const contents =
      clipped.input !== null && typeof clipped.input === "object" && "contents" in clipped.input
        ? clipped.input.contents
        : undefined;
    expect(contents).toBe(clipToolText(body));
  });
});
