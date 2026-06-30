/**
 * 文件功能：封装协议和工具参数校验逻辑。
 * 边界说明：校验失败统一返回结构化错误，避免调用方执行危险工具。
 */

import Ajv, { type ErrorObject } from "ajv";
import { createKnoMateError, type KnoMateError } from "../protocol/errors";
import type { ToolName } from "../protocol/tools";
import { toolArgumentSchemas } from "./toolSchemas";

export type ValidationResult =
  | { ok: true }
  | {
      ok: false;
      error: KnoMateError;
    };

const ajv = new Ajv({ allErrors: true });
const validators = new Map<string, ReturnType<typeof ajv.compile>>();

/**
 * 校验工具参数是否符合共享 schema。
 * @param tool 工具名
 * @param args 模型或调用方传入的工具参数
 * @returns 校验结果
 */
export function validateToolArguments(tool: string, args: unknown): ValidationResult {
  if (!isToolName(tool)) {
    return { ok: false, error: createKnoMateError("UNKNOWN_TOOL", `未知工具: ${tool}`) };
  }

  const validate = getCompiledValidator(tool, toolArgumentSchemas[tool]);
  if (validate(args)) {
    return { ok: true };
  }

  return {
    ok: false,
    error: createKnoMateError("INVALID_TOOL_ARGUMENTS", formatAjvErrors(validate.errors))
  };
}

/**
 * 校验 WebSocket 事件包络是否满足最小协议要求。
 * @param envelope 待校验事件
 * @returns 校验结果
 */
export function validateEventEnvelope(envelope: unknown): ValidationResult {
  if (!isRecord(envelope) || typeof envelope.event !== "string") {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "事件必须包含 event 字段") };
  }

  if (!isKnownEventName(envelope.event)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", `未知事件: ${envelope.event}`) };
  }

  if (envelope.event === "tool_call" && !isToolCallEnvelope(envelope)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "tool_call 事件缺少 taskId/callId/tool") };
  }

  if (envelope.event === "tool_result" && !isToolResultEnvelope(envelope)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "tool_result 事件缺少 taskId/callId") };
  }

  if (envelope.event === "error" && !isStructuredError(envelope.error)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "错误事件必须包含 code 和 message") };
  }

  if ((envelope.event === "message" || envelope.event === "delta" || envelope.event === "user_message") && typeof envelope.content !== "string") {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "消息事件必须包含 content") };
  }

  if (envelope.event === "write_preview" && !isWritePreviewEnvelope(envelope)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "write_preview is missing required fields") };
  }

  if (envelope.event === "write_decision" && !isWriteDecisionEnvelope(envelope)) {
    return { ok: false, error: createKnoMateError("INVALID_EVENT", "accepted write_decision must include proposalId") };
  }

  return { ok: true };
}

function isToolName(tool: string): tool is ToolName {
  return Object.prototype.hasOwnProperty.call(toolArgumentSchemas, tool);
}

function isKnownEventName(event: string): boolean {
  switch (event) {
    case "ready":
    case "message":
    case "delta":
    case "error":
    case "task_status":
    case "tool_call":
    case "write_preview":
    case "user_message":
    case "tool_result":
    case "write_decision":
    case "cancel_task":
    case "heartbeat":
      return true;
    default:
      return false;
  }
}

function getCompiledValidator(name: string, schema: Record<string, unknown>) {
  const cached = validators.get(name);
  if (cached) {
    return cached;
  }
  const validate = ajv.compile(schema);
  validators.set(name, validate);
  return validate;
}

function formatAjvErrors(errors: ErrorObject[] | null | undefined): string {
  if (!errors?.length) {
    return "工具参数无效";
  }
  return errors.map((error) => `${error.instancePath || "/"} ${error.message ?? "无效"}`).join("; ");
}

/**
 * 判断值是否为普通对象（非 null、非数组）。
 * 跨包通用工具，供其他模块通过 @knomate/shared 复用。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStructuredError(value: unknown): value is KnoMateError {
  return isRecord(value) && typeof value.code === "string" && typeof value.message === "string";
}

function isToolCallEnvelope(envelope: Record<string, unknown>): boolean {
  return (
    typeof envelope.taskId === "string" &&
    typeof envelope.callId === "string" &&
    typeof envelope.tool === "string" &&
    isRecord(envelope.arguments)
  );
}

function isToolResultEnvelope(envelope: Record<string, unknown>): boolean {
  if (typeof envelope.taskId !== "string" || typeof envelope.callId !== "string" || typeof envelope.ok !== "boolean") {
    return false;
  }
  if (envelope.ok === true) {
    return Object.prototype.hasOwnProperty.call(envelope, "result");
  }
  return isStructuredError(envelope.error);
}

function isWritePreviewEnvelope(envelope: Record<string, unknown>): boolean {
  if (typeof envelope.taskId !== "string" || !isRecord(envelope.preview)) {
    return false;
  }

  const preview = envelope.preview;
  return (
    typeof preview.proposalId === "string" &&
    isWriteAction(preview.operation) &&
    typeof preview.targetPath === "string" &&
    typeof preview.content === "string" &&
    typeof preview.summary === "string" &&
    Array.isArray(preview.sources) &&
    (preview.diff === undefined || Array.isArray(preview.diff))
  );
}

function isWriteDecisionEnvelope(envelope: Record<string, unknown>): boolean {
  if (typeof envelope.taskId !== "string" || typeof envelope.accepted !== "boolean") {
    return false;
  }
  return envelope.accepted === false || typeof envelope.proposalId === "string";
}

function isWriteAction(value: unknown): boolean {
  return value === "create_note" || value === "append_to_current_note" || value === "update_note";
}
