export interface ToolCall {
  id?: string;
  name: string;
  input: unknown;
  result?: string;
  isError?: boolean;
}

export type CellPart =
  | { kind: "tool"; id?: string; name: string; input: unknown; result?: string; isError?: boolean }
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string };

export interface CellView {
  id: string;
  status: string;
  text: string;
  body?: string;
  thinking?: string;
  startedAt?: string;
  run?: string;
  toolCalls: ToolCall[];
  parts?: CellPart[];
}

export interface SessionView {
  sequence: number;
  running: boolean;
  run?: string;
  cells: CellView[];
}

export function applyToolCall(cell: CellView, call: ToolCall): void;

export function adoptSnapshot<T extends SessionView>(current: SessionView, incoming: T): T;
