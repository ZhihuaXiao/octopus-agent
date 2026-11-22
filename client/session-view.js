// @ts-check

/**
 * @typedef {{ id?: string, name: string, input: unknown, result?: string, isError?: boolean }} ToolCall
 * @typedef {{
 *   kind: "tool",
 *   id?: string,
 *   name: string,
 *   input: unknown,
 *   result?: string,
 *   isError?: boolean,
 * } | { kind: "text", text: string } | { kind: "thinking", text: string }} CellPart
 * @typedef {{
 *   id: string,
 *   status: string,
 *   text: string,
 *   body?: string,
 *   thinking?: string,
 *   startedAt?: string,
 *   run?: string,
 *   toolCalls: ToolCall[],
 *   parts?: CellPart[],
 * }} CellView
 * @typedef {{
 *   sequence: number,
 *   running: boolean,
 *   run?: string,
 *   cells: CellView[],
 * }} SessionView
 */

/**
 * Records `call` on the cell the page is drawing. A later event with the same
 * id updates that call, and adds the part when the call was stored without one.
 * @param {CellView} cell
 * @param {ToolCall} call
 */
export function applyToolCall(cell, call) {
  const id = call.id;
  const at = id === undefined ? -1 : cell.toolCalls.findIndex((item) => item.id === id);
  const partForCall = () => ({
    kind: /** @type {const} */ ("tool"),
    ...(id !== undefined ? { id } : {}),
    name: call.name,
    input: call.input,
    ...(call.result !== undefined ? { result: call.result } : {}),
    ...(call.isError === true ? { isError: true } : {}),
  });
  if (at !== -1) {
    const prior = cell.toolCalls[at];
    if (prior !== undefined) cell.toolCalls[at] = { ...prior, ...call };
    const part = cell.parts?.find((item) => item.kind === "tool" && item.id === id);
    if (part !== undefined && part.kind === "tool") {
      part.name = call.name;
      part.input = call.input;
      if (call.result !== undefined) part.result = call.result;
      else delete part.result;
      if (call.isError === true) part.isError = true;
      else delete part.isError;
    } else {
      if (cell.parts === undefined) cell.parts = [];
      cell.parts.push(partForCall());
    }
    return;
  }
  cell.toolCalls.push(call);
  if (cell.parts === undefined) cell.parts = [];
  cell.parts.push(partForCall());
}

/**
 * The session to draw. A snapshot older than the one already on the page keeps
 * the tool rows and running state the page has already heard. A snapshot that
 * is current is used as it arrived.
 * @template {SessionView} T
 * @param {SessionView} current
 * @param {T} incoming
 * @returns {T}
 */
export function adoptSnapshot(current, incoming) {
  if (incoming.sequence >= current.sequence) return incoming;
  return /** @type {T} */ ({
    ...incoming,
    running: current.running,
    ...(current.run !== undefined ? { run: current.run } : {}),
    cells: incoming.cells.map((cell) => {
      const prior = current.cells.find((item) => item.id === cell.id);
      if (prior === undefined) return cell;
      const streamed =
        prior.status === "running" ||
        prior.text !== "" ||
        prior.toolCalls.length > 0 ||
        (prior.parts?.length ?? 0) > 0;
      if (!streamed) return cell;
      return {
        ...cell,
        status: prior.status,
        text: prior.text,
        toolCalls: prior.toolCalls,
        ...(prior.parts !== undefined ? { parts: prior.parts } : {}),
        ...(prior.thinking !== undefined ? { thinking: prior.thinking } : {}),
        ...(prior.startedAt !== undefined ? { startedAt: prior.startedAt } : {}),
        ...(prior.run !== undefined ? { run: prior.run } : {}),
      };
    }),
  });
}
