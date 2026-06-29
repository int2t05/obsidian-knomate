/**
 * 文件功能：把后端 plugin scope 工具调用桥接到 Obsidian 插件。
 * 边界说明：后端只发送工具请求并等待结果，不直接读取或写入 Vault。
 */

import { createKnoMateError, type ToolCallEnvelope, type ToolResultEnvelope } from "@knomate/shared";

export type PluginToolBridgeOptions = {
  timeoutMs: number;
  sendToolCall(call: ToolCallEnvelope): Promise<void> | void;
};

export type PluginToolBridge = {
  requestPluginTool(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
  resolveToolResult(result: ToolResultEnvelope): void;
};

/**
 * 创建插件工具桥。
 * @param options 发送工具调用和超时配置
 * @returns 可请求插件工具并接收结果的桥对象
 */
export function createPluginToolBridge(options: PluginToolBridgeOptions): PluginToolBridge {
  const pending = new Map<string, (result: ToolResultEnvelope) => void>();

  return {
    async requestPluginTool(call) {
      const resultPromise = new Promise<ToolResultEnvelope>((resolve) => {
        pending.set(call.callId, resolve);
        setTimeout(() => {
          if (!pending.has(call.callId)) {
            return;
          }
          pending.delete(call.callId);
          resolve({
            taskId: call.taskId,
            callId: call.callId,
            ok: false,
            error: createKnoMateError("PLUGIN_TOOL_TIMEOUT", `插件工具超时: ${call.tool}`)
          });
        }, options.timeoutMs).unref?.();
      });

      await options.sendToolCall(call);
      return resultPromise;
    },

    resolveToolResult(result) {
      const resolve = pending.get(result.callId);
      if (!resolve) {
        return;
      }
      pending.delete(result.callId);
      resolve(result);
    }
  };
}
