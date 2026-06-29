/**
 * 文件功能：提供 Ollama Provider 的接口骨架。
 * 边界说明：当前阶段不接入真实网络请求，后续实现必须避免泄露 Vault 全量内容。
 */

import type { AgentProvider, ProviderRequest, ProviderResponse } from "./Provider";

export type OllamaProviderConfig = {
  baseUrl: string;
  model: string;
  timeoutMs: number;
};

export class OllamaProvider implements AgentProvider {
  readonly name = "ollama";

  constructor(readonly config: OllamaProviderConfig) {}

  /**
   * 调用 Ollama 聊天接口。
   * @param _request 模型消息和工具 schema
   * @returns 当前骨架阶段返回明确未实现错误
   */
  async chat(_request: ProviderRequest): Promise<ProviderResponse> {
    // TODO: 接入真实 Ollama HTTP API，并补充流式输出和工具调用兼容测试。
    throw new Error("OllamaProvider 尚未接入真实网络请求");
  }
}
