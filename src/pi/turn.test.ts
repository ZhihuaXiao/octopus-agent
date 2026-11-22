import { describe, expect, it } from "vitest";

import { summariseTurn } from "./turn.js";

describe("summariseTurn", () => {
  it("keeps a tool argument as the turn recorded it", () => {
    const command = "x".repeat(50_000);
    const summary = summariseTurn([
      {
        role: "assistant",
        content: [{ type: "toolCall", id: "call-1", name: "bash", arguments: { command } }],
        stopReason: "toolUse",
      },
      {
        role: "toolResult",
        toolCallId: "call-1",
        content: [{ type: "text", text: "ok" }],
        isError: false,
      },
    ]);

    expect(summary.toolCalls[0]?.input).toEqual({ command });
  });
});
