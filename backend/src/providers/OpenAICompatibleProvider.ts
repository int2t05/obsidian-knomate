/**
 * 文件功能：提供 OpenAI-compatible Provider 的接口骨架。
 * 边界说明：API key 只能来自配置，不得写入日志、错误消息或模型上下文。
 */

import type { AgentProvider, ProviderRequest, ProviderResponse } from "./Provider";

export type OpenAICompatibleProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
};

export class OpenAICompatibleProvider implements AgentProvider {
  readonly name = "openai-compatible";

  constructor(readonly config: OpenAICompatibleProviderConfig) {}

  /**
   * 调用 OpenAI-compatible 聊天接口。
   * @param _request 模型消息和工具 schema
   * @returns 当前骨架阶段返回明确未实现错误
   */
  async chat(_request: ProviderRequest): Promise<ProviderResponse> {
    // TODO: 接入真实 OpenAI-compatible API，并确保错误与日志中不包含 apiKey。
    throw new Error("OpenAICompatibleProvider 尚未接入真实网络请求");
  }
}
