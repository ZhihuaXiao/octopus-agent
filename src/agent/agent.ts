/**
 * The agent boundary.
 *
 * Every non-deterministic thing the system does passes through this interface,
 * which is what lets the runner be tested without ever reaching a real model.
 * Two implementations: one over pi's SDK, one scripted for tests.
 */

import type { Environment } from "./environment.js";

/** A tool the agent invoked during a turn, recorded so a run shows what it did. */
export interface ToolCall {
  name: string;
  input: unknown;
  /**
   * The id pi gave this call, when it has one. A result for the same id updates
   * the call that already started, instead of being recorded as a second call.
   */
  id?: string;
  /** What the tool returned, once it had. Absent while the tool is still running. */
  result?: string;
  /** Whether the tool finished with an error. */
  isError?: boolean;
}

/**
 * What one turn spent: its tokens, and what the provider charged for them.
 *
 * The cost is the agent's figure rather than one derived here from the token
 * counts, because the prices are the provider's and pi already keeps them —
 * a copy of the price list here would drift, as ADR-0018 says of pi's retry
 * classification. In US dollars, as pi reports it.
 */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cost: number;
}

/**
 * One attempt at a turn that the agent gave up on and made again.
 *
 * Only a transient provider or transport error is retried — an overloaded
 * provider, a dropped connection — because that is the one class of failure
 * a second attempt can be expected to get past. Pi decides which errors those
 * are and does the retrying; the Run records that it happened.
 */
export interface Retry {
  /** What the attempt failed with. */
  error: string;
}

/** One slice of the context a turn sent, in the order the window is drawn. */
export type ContextPartName = "system" | "tools" | "rules" | "skills" | "conversation";

export interface ContextPart {
  readonly name: ContextPartName;
  readonly tokens: number;
}

/**
 * How full the model's window was when a turn ended.
 *
 * `tokens` is the provider's count of that window when the session still has
 * it, and an estimate from the text when a compaction has replaced the history
 * the count belonged to. `estimated` says which. The parts add up to `tokens`.
 */
export interface ContextUsage {
  readonly tokens: number;
  /** The model's context window, when the turn ran on a model that has one. */
  readonly window?: number;
  readonly estimated: boolean;
  readonly parts: readonly ContextPart[];
}

export interface CellResult {
  text: string;
  /**
   * What the model thought, when it recorded any. Kept apart from `text`,
   * which is what it said. Absent when it recorded none.
   */
  thinking?: string;
  toolCalls: ToolCall[];
  usage: Usage;
  /** The model that actually ran, which providers rotate under stable names. */
  model: string;
  /** The attempts this turn was retried past before it produced anything, in order. */
  retries: Retry[];
  /**
   * The Anchor the turn ended on: where the Agent Session now sits, so a later
   * Run can fork it here instead of replaying every turn up to this one.
   *
   * Absent when the turn produced no entry to point at, which is a turn that
   * failed before the agent said anything.
   */
  anchor?: string;
  /**
   * The system prompt the turn was given. Absent when the agent recorded none,
   * which a scripted turn does not: only a turn that ran through pi has one.
   */
  systemPrompt?: string;
  /**
   * How full the model's window was at the end of the turn. Absent when the
   * turn left nothing in the window to measure, which a scripted turn does not:
   * only a turn that ran through pi has one.
   */
  context?: ContextUsage;
}

/**
 * How a Run asks for an agent: the Notebook's declared environment, as far as
 * it is the agent's to honour.
 *
 * Passed at creation rather than set afterwards, because a session that has
 * already loaded the wrong Workspace's skills cannot be talked out of them.
 */
export interface AgentSetup {
  /** The Workspace, which is the working directory of everything the agent does. */
  readonly workspace: string;
  /** The only tools the agent may use. Absent leaves pi's own default set. */
  readonly tools?: readonly string[];
  /**
   * The system prompt, in place of pi's own. Absent leaves pi's. Empty sends
   * none: not pi's built-in prompt, and not the workspace's `SYSTEM.md`,
   * project instructions, or skill list.
   */
  readonly systemPrompt?: string;
  /** The only Skills the agent is given, by name. Absent gives it every Skill pi loads. */
  readonly skills?: readonly string[];
  /** What the Run was told about trusting the Workspace, when it was told anything. */
  readonly trust?: boolean;
  /**
   * An existing Agent Session to reopen rather than start, named as the agent
   * itself reports one. How a Run carries on from an earlier one: an Anchor is
   * an entry inside a particular Agent Session, so it addresses nothing in one
   * that never held that entry.
   */
  readonly agentSession?: string;
  /** The notebook this agent is being set up for, if any. */
  readonly notebook?: string;
}

/**
 * Makes the agent a Run needs. The Run owns the agent's lifetime, so it is
 * this rather than a ready-made agent that a Run is given: only the Run knows,
 * from the Notebook it has just parsed, what the agent should be set up with.
 */
export type AgentFactory = (setup: AgentSetup) => Promise<Agent>;

/**
 * A turn that ended in failure, with the attempts that were retried before it.
 *
 * Its own class rather than a bare `Error`, because a turn that failed after
 * three tries and one that failed at once should not read alike in the record
 * — and the retries happened inside the agent, so only the agent can say.
 */
export class TurnFailure extends Error {
  constructor(
    message: string,
    readonly retries: readonly Retry[] = [],
    /**
     * Whether the turn was stopped by whoever asked for it, through the signal,
     * rather than failing on its own. Said by the agent rather than read off the
     * signal afterwards, because a signal that fired as the turn was finishing
     * has stopped nothing, and the turn's result is not to be thrown away for it.
     */
    readonly aborted = false,
    /**
     * What the turn had spent by the time it failed. Spent all the same, and
     * the record has to say so: a Cell that failed after a long think is not a
     * Cell that cost nothing. Zero when the agent never got as far as a request.
     */
    readonly usage: Usage = noUsage,
    /**
     * The system prompt the turn was given, when the agent had one by the time
     * it failed. Empty when it recorded none.
     */
    readonly systemPrompt = "",
    /**
     * How full the window was when the turn failed, when it had got as far as
     * filling one. A failure after a long context is not a failure that used none.
     */
    readonly context?: ContextUsage,
  ) {
    super(message);
    this.name = "TurnFailure";
  }

  /** The failure of a turn that was told to stop, after whatever it had retried and spent. */
  static aborted(
    retries: readonly Retry[] = [],
    usage: Usage = noUsage,
    systemPrompt = "",
    context?: ContextUsage,
  ): TurnFailure {
    return new TurnFailure("The turn was aborted", retries, true, usage, systemPrompt, context);
  }
}

/** What a Run asks of one turn, beyond the body it sends. */
export interface TurnOptions {
  /**
   * The model to take this turn on, named as the Notebook names one — the
   * provider and the model, `anthropic/claude-haiku-4-5`. Absent leaves the
   * agent on its own default. Per turn rather than per agent, because a Cell
   * may override the Notebook's model and the Cell after it goes back.
   */
  readonly model?: string;
  /**
   * The thinking level for this turn (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`).
   * Absent leaves the agent on its current thinking level.
   */
  readonly thinking?: string;
  /**
   * How this Prompt Cell takes its turn. Agent leaves the session's tools as
   * they are. Plan narrows them to reading. Ask takes them away for the turn.
   * Either way the session is put back when the turn ends, so the next Cell
   * is not left in the one before it. Not the Notebook's Mode.
   */
  readonly approach?: "agent" | "plan" | "ask";
  /**
   * Asks the agent to stop the turn where it is. A turn that is stopped this
   * way rejects with a `TurnFailure` marked `aborted` rather than resolving
   * with half a reply, since whatever it had said so far was not what the Cell
   * asked for. A signal that fires once the turn is over stops nothing, and the
   * turn resolves as it would have.
   */
  readonly signal?: AbortSignal;
  /**
   * Called with each fragment of the reply as the agent produces it, so
   * whoever asked can show the turn as it goes rather than when it is over.
   * Per turn rather than per agent, because the text is a Cell's and only the
   * Run knows which Cell is speaking.
   */
  readonly onText?: (text: string) => void;
  /**
   * Called with each fragment of what the model thought, as it thinks it, so
   * whoever asked can show that beside the reply. The whole thought is on the
   * result once the turn is over, when it recorded any. Per turn, as `onText`
   * is, because the thought is a Cell's.
   */
  readonly onThinking?: (thinking: string) => void;
  /**
   * Called with each tool the agent invokes, as it invokes it, so whoever
   * asked can show what the agent is doing rather than only what it says it
   * did. The same calls are on the result once the turn is over.
   */
  readonly onToolCall?: (call: ToolCall) => void;
  /**
   * Optional image attachments (screenshots, graphs, slides) for multimodal models.
   */
  readonly images?: readonly ImageAttachment[];
}

export interface ImageAttachment {
  readonly type: "image";
  readonly data: string;
  readonly mimeType: string;
}

export interface Agent {
  /**
   * Runs one Prompt Cell body and resolves with everything the turn produced.
   *
   * Rejects with a `TurnFailure` when the turn ended in an error, and with
   * anything else when the agent itself could not take the turn — a model it
   * cannot find or has no key for among them.
   */
  prompt(body: string, options?: TurnOptions): Promise<CellResult>;
  /**
   * Moves the Agent Session back to an Anchor, so the next turn continues from
   * there rather than from wherever the last one left it. `undefined` moves it
   * back before the first entry, which is where a Cell that ran first began.
   *
   * Forking rather than rewinding: what the session held past the Anchor stays
   * in it as an abandoned branch, because a turn that has already changed the
   * Workspace is not made not to have happened by discarding its record of it.
   */
  resumeFrom(anchor: string | undefined): Promise<void>;
  /** What the agent found around it, for the Notebook's declarations to be checked against. */
  readonly environment: Environment;
  /** Where this Agent Session is kept, for a later Run to carry on from it. */
  readonly agentSession: string | undefined;
  /**
   * Whether an Agent Session this agent was asked to reopen was reopened, or
   * was not there to reopen and it started one of its own instead.
   *
   * An agent that starts a session of its own when asked for one that is gone,
   * rather than failing, has to say which it did: the Anchors a Run carries on
   * from address entries in the session that was asked for, and there is
   * nothing in the new one to fork at.
   */
  readonly reopenedAgentSession: boolean;
  dispose(): Promise<void>;
}

export const noUsage: Usage = { inputTokens: 0, outputTokens: 0, cost: 0 };

/** What a Cell produced when it never got as far as producing anything. */
export const emptyResult: CellResult = {
  text: "",
  toolCalls: [],
  usage: noUsage,
  model: "",
  retries: [],
};
