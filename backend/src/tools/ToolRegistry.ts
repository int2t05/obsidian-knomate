/**
 * 文件功能：注册并执行后端 Agent 工具。
 * 边界说明：插件作用域工具只通过桥接执行，后端不得直接访问 Vault。
 */

import {
  createKnoMateError,
  getBuiltInToolDefinitions,
  validateToolArguments,
  type KnoMateError,
  type ToolCallEnvelope,
  type ToolDefinition,
  type ToolName,
  type ToolResultEnvelope
} from "@knomate/shared";

import type { PluginToolBridge } from "./pluginToolBridge";

export type BackendToolHandler = (args: Record<string, unknown>, call: ToolCallEnvelope) => Promise<unknown> | unknown;

export type ToolRegistry = {
  registerBackendHandler(tool: ToolName, handler: BackendToolHandler): void;
  execute(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
  listTools(): ToolDefinition[];
};

/**
 * 创建工具注册器。
 * @param pluginBridge 可选插件工具桥
 * @returns 工具注册器实例
 */
export function createToolRegistry(pluginBridge?: PluginToolBridge): ToolRegistry {
  const tools = new Map<ToolName, ToolDefinition>();
  const backendHandlers = new Map<ToolName, BackendToolHandler>();

  for (const tool of getBuiltInToolDefinitions()) {
    tools.set(tool.name, tool);
  }

  const toolList = Array.from(tools.values());

  return {
    registerBackendHandler(tool, handler) {
      backendHandlers.set(tool, handler);
    },

    async execute(call) {
      const tool = tools.get(call.tool as ToolName);
      if (!tool) {
        return {
          taskId: call.taskId,
          callId: call.callId,
          ok: false,
          error: createKnoMateError("UNKNOWN_TOOL", `未知工具: ${call.tool}`)
        };
      }

      const validation = validateToolArguments(tool.name, call.arguments);
      if (!validation.ok) {
        return { taskId: call.taskId, callId: call.callId, ok: false, error: validation.error };
      }

      if (tool.scope === "plugin") {
        if (!pluginBridge) {
          return {
            taskId: call.taskId,
            callId: call.callId,
            ok: false,
            error: createKnoMateError("WEBSOCKET_DISCONNECTED", `插件工具不可用: ${tool.name}`)
          };
        }
        return pluginBridge.requestPluginTool(call);
      }

      const handler = backendHandlers.get(tool.name);
      if (!handler) {
        return {
          taskId: call.taskId,
          callId: call.callId,
          ok: false,
          error: createKnoMateError("UNKNOWN_TOOL", `后端工具未注册处理器: ${tool.name}`)
        };
      }

      const result = await handler(call.arguments, call);
      if (isBackendHandlerError(result)) {
        return { taskId: call.taskId, callId: call.callId, ok: false, error: result.error };
      }
      return { taskId: call.taskId, callId: call.callId, ok: true, result };
    },

    listTools() {
      return toolList;
    }
  };
}

function isBackendHandlerError(value: unknown): value is { ok: false; error: KnoMateError } {
  if (typeof value !== "object" || value === null || !("ok" in value) || !("error" in value)) {
    return false;
  }
  const error = (value as { ok?: unknown; error?: unknown }).error;
  return (value as { ok?: unknown }).ok === false && isKnoMateError(error);
}

function isKnoMateError(value: unknown): value is KnoMateError {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { message?: unknown }).message === "string"
  );
}
