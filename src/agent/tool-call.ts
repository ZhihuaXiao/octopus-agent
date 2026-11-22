import type { ToolCall } from "./agent.js";
import { isRecord } from "../util/guards.js";

/**
 * How much of a tool argument or result is carried on the live session.
 *
 * A `read` of a file the prompt named, or a `write` of one, is the whole file.
 * The journal, the socket, and every later snapshot of the session would
 * otherwise copy that file once per call and again inside the cell's parts.
 * The run record and the agent's own session keep the turn; this is only what
 * the page needs in order to show the call while it is happening.
 */
export const LONGEST_TOOL_TEXT = 20_000;

/** `text` when it fits, otherwise its head and a mark that the rest was left off. */
export function clipToolText(text: string): string {
  return text.length <= LONGEST_TOOL_TEXT ? text : `${text.slice(0, LONGEST_TOOL_TEXT)}\n…`;
}

/** The same bound, applied to every string in a tool's arguments. */
export function clipToolValue(value: unknown): unknown {
  if (typeof value === "string") return clipToolText(value);
  if (Array.isArray(value)) return value.map(clipToolValue);
  if (!isRecord(value)) return value;
  const clipped: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) clipped[key] = clipToolValue(item);
  return clipped;
}

/**
 * A copy of `call` safe to journal and send. Short calls are unchanged apart
 * from being a new object. `id` is kept so a result can update the call that
 * started, rather than appearing as a second call.
 */
export function clipToolCall(call: ToolCall): ToolCall {
  return {
    name: call.name,
    input: clipToolValue(call.input),
    ...(call.id !== undefined ? { id: call.id } : {}),
    ...(call.result !== undefined ? { result: clipToolText(call.result) } : {}),
    ...(call.isError === true ? { isError: true } : {}),
  };
}
