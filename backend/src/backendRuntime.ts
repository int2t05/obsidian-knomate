/**
 * 文件功能：组装后端 AgentRunner、ToolRegistry 和后端本地工具。
 * 边界说明：该运行时只注册后端工具和插件工具桥，不直接访问 Vault。
 */

import { createAgentRunner, type AgentRunner } from "./agent/AgentRunner";
import type { AgentProvider } from "./providers/Provider";
import { createToolRegistry, type ToolRegistry } from "./tools/ToolRegistry";
import type { PluginToolBridge } from "./tools/pluginToolBridge";
import type { WebSearchProvider } from "./tools/webSearchProvider";

export type BackendRuntimeOptions = {
  provider: AgentProvider | undefined;
  webSearchProvider: WebSearchProvider;
  maxToolLoops: number;
  pluginBridge?: PluginToolBridge;
};

export type BackendRuntime = {
  runner: AgentRunner;
  toolRegistry: ToolRegistry;
};

/**
 * 创建后端运行时，把 AgentRunner 和工具注册器接在一起。
 * @param options Provider、联网搜索和插件工具桥
 * @returns 可注入 WebSocket server 的运行时对象
 */
export function createBackendRuntime(options: BackendRuntimeOptions): BackendRuntime {
  const toolRegistry = createToolRegistry(options.pluginBridge);
  toolRegistry.registerBackendHandler("web_search", async (args) =>
    options.webSearchProvider.search(String(args.query), typeof args.limit === "number" ? args.limit : undefined)
  );

  return {
    toolRegistry,
    runner: createAgentRunner({
      provider: options.provider,
      toolRegistry,
      maxToolLoops: options.maxToolLoops
    })
  };
}
