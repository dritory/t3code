import { OrchestratorMcpFailure } from "@t3tools/contracts";
import {
  CHANGE_BRIEF_ATTENTIONS,
  CHANGE_BRIEF_LIMITS,
  CHANGE_BRIEF_NOTE_KINDS,
  CHANGE_BRIEF_TOOL_NAME,
} from "@t3tools/shared/changeBrief";
import { SEND_TO_USER_MAX_LENGTH, SEND_TO_USER_TOOL_NAME } from "@t3tools/shared/toolOutput";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

// Claude 5.1+ returns text written before a tool call only as a short summary; tool input arrives intact.
// It affects only the caller's thread, so read-only sandboxes and plan mode may use it.
const SendToUserTool = Tool.make(SEND_TO_USER_TOOL_NAME, {
  description:
    "Show the user a Markdown message in this thread, exactly as written, before your turn ends. Use it for content the user must read in full mid-turn, such as a draft, a code block, or what a question you are about to ask refers to. Don't repeat it in your reply.",
  parameters: Schema.Struct({
    message: Schema.String.check(
      Schema.isMinLength(1),
      Schema.isMaxLength(SEND_TO_USER_MAX_LENGTH),
    ).annotate({ description: "Markdown, shown verbatim." }),
  }),
  success: Schema.Struct({
    sentMessage: Schema.String,
    message: Schema.String,
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Send a message to the user")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  // Claude Code defers MCP tools behind ToolSearch; Anthropic says to declare this from the first request.
  .annotate(Tool.Meta, { "anthropic/alwaysLoad": true });

const briefText = (max: number) =>
  Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));

const ChangeBriefInput = Schema.Struct({
  summary: Schema.optional(briefText(CHANGE_BRIEF_LIMITS.summary)).annotate({
    description: "What the change does, as the user would see it. One or two sentences.",
  }),
  notes: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(CHANGE_BRIEF_NOTE_KINDS).annotate({
        description:
          "claim: a behaviour the change now has. decision: a choice you made and the alternative you rejected. assumption: something you relied on without checking. unsure: code you doubt. yours: a part you left for the user to write or decide.",
      }),
      text: briefText(CHANGE_BRIEF_LIMITS.text),
      path: Schema.optional(briefText(CHANGE_BRIEF_LIMITS.path)).annotate({
        description: "Repository-relative file the note is about.",
      }),
      line: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))).annotate({
        description: "Line in the file as it is now. Needs `path`.",
      }),
      evidence: Schema.optional(briefText(CHANGE_BRIEF_LIMITS.evidence)).annotate({
        description: "For a claim: the test, command or output that shows it. Omit if unverified.",
      }),
    }),
  ).check(Schema.isMaxLength(CHANGE_BRIEF_LIMITS.notes)),
  files: Schema.optional(
    Schema.Array(
      Schema.Struct({
        path: briefText(CHANGE_BRIEF_LIMITS.path),
        attention: Schema.Literals(CHANGE_BRIEF_ATTENTIONS).annotate({
          description:
            "read: logic a mistake would hide in. skim: straightforward. skip: mechanical or generated.",
        }),
      }),
    ).check(Schema.isMaxLength(CHANGE_BRIEF_LIMITS.files)),
  ),
});

// Like send_to_user, it only affects what the caller's own thread shows.
const ChangeBriefTool = Tool.make(CHANGE_BRIEF_TOOL_NAME, {
  description:
    "Hand in a brief of the change you made, shown to the user beside the code: what it does, the choices and assumptions behind it, where you are unsure, and how closely each file needs reading. Call it once, after your last edit of a turn that changed files, and again if you change more. A new brief replaces the last. Be honest and short; never pad it.",
  parameters: ChangeBriefInput,
  success: Schema.Struct({
    changeBrief: ChangeBriefInput,
    message: Schema.String,
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Hand in a change brief")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const MessageToolkit = Toolkit.make(SendToUserTool, ChangeBriefTool);
