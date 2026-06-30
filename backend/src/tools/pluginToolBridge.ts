/**
 * 文件功能：把后端 plugin scope 工具调用桥接到 Obsidian 插件。
 * 边界说明：后端只发送工具请求并等待插件结果，不直接读写 Vault。
 */

import { createKnoMateError, type ToolCallEnvelope, type ToolResultEnvelope } from "@knomate/shared";

export type PluginToolBridgeOptions = {
  timeoutMs: number;
  sendToolCall(call: ToolCallEnvelope): Promise<void> | void;
};

export type PluginToolBridge = {
  requestPluginTool(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
  resolveToolResult(result: ToolResultEnvelope): void;
  destroy(reason?: string): void;
};

type PendingToolCall = {
  call: ToolCallEnvelope;
  resolve(result: ToolResultEnvelope): void;
  timeout: ReturnType<typeof setTimeout>;
};

/**
 * 创建插件工具桥。
 * @param options 发送工具调用和超时配置
 * @returns 可请求插件工具并接收结果的桥对象
 */
export function createPluginToolBridge(options: PluginToolBridgeOptions): PluginToolBridge {
  const pending = new Map<string, PendingToolCall>();

  return {
    async requestPluginTool(call) {
      const resultPromise = new Promise<ToolResultEnvelope>((resolve) => {
        const timeout = setTimeout(() => {
          const entry = pending.get(call.callId);
          if (!entry) {
            return;
          }
          pending.delete(call.callId);
          resolve({
            taskId: call.taskId,
            callId: call.callId,
            ok: false,
            error: createKnoMateError("PLUGIN_TOOL_TIMEOUT", `插件工具超时: ${call.tool}`)
          });
        }, options.timeoutMs);
        timeout.unref?.();

        pending.set(call.callId, { call, resolve, timeout });
      });

      await options.sendToolCall(call);
      return resultPromise;
    },

    resolveToolResult(result) {
      const entry = pending.get(result.callId);
      if (!entry) {
        return;
      }
      pending.delete(result.callId);
      clearTimeout(entry.timeout);
      entry.resolve(result);
    },

    destroy(reason = "websocket disconnected") {
      for (const [callId, entry] of pending) {
        pending.delete(callId);
        clearTimeout(entry.timeout);
        entry.resolve({
          taskId: entry.call.taskId,
          callId: entry.call.callId,
          ok: false,
          error: createKnoMateError("WEBSOCKET_DISCONNECTED", `Plugin WebSocket disconnected: ${reason}`)
        });
      }
    }
  };
}
