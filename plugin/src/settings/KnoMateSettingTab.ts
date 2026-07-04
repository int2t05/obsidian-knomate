/**
 * 文件功能：渲染 KnoMate 的 Obsidian 设置页。
 * 边界说明：设置页只读写插件配置；API key 使用密码输入，不以普通文本展示。
 * 布局按功能分区：后端 → 聊天模型 → 向量模型 → 联网搜索 → 本地索引 → 写回。
 * 聊天模型和向量模型各自独立选择 Provider（Ollama / OpenAI 兼容）。
 */

import { DEFAULT_BACKEND_HOST, DEFAULT_WRITE_BACK_DIRECTORY } from "@knomate/shared";
import { PluginSettingTab, Setting, type App } from "obsidian";
import type KnoMatePlugin from "../main";
import type { ProviderChoice } from "./KnoMateSettings";

const LLM_PROVIDER_OPTIONS: Record<ProviderChoice, string> = {
  ollama: "Ollama（本地）",
  openai: "OpenAI 兼容（远程/自托管）"
};

const EMBEDDING_PROVIDER_OPTIONS: Record<ProviderChoice, string> = {
  ollama: "Ollama（本地）",
  openai: "OpenAI 兼容（远程/自托管）"
};

export class KnoMateSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: KnoMatePlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "KnoMate" });

    // ═══════ 后端 ═══════
    this.section("后端连接");
    this.text("地址", "本地后端监听地址", this.plugin.settings.backend.host, async (v) => {
      this.plugin.settings.backend.host = v.trim() || DEFAULT_BACKEND_HOST;
      await this.plugin.saveSettings();
    });
    this.number("端口", "WebSocket 端口（0 = 自动分配）", this.plugin.settings.backend.port, async (v) => {
      this.plugin.settings.backend.port = v;
      await this.plugin.saveSettings();
    });

    // ═══════ 聊天模型 Provision ═══════
    this.section("聊天模型");
    this.addProviderDropdown(
      "Provider",
      "选择聊天模型的服务商",
      this.plugin.settings.llmProvider,
      LLM_PROVIDER_OPTIONS,
      async (v) => {
        this.plugin.settings.llmProvider = v;
        await this.plugin.saveSettings();
        this.display(); // 重新渲染以切换表单
      }
    );
    this.renderLLMFields();

    // ═══════ 向量模型 (Embedding) ═══════
    this.section("向量模型 (Embedding)");
    this.addProviderDropdown(
      "Provider",
      "选择向量模型的服务商",
      this.plugin.settings.embeddingProvider,
      EMBEDDING_PROVIDER_OPTIONS,
      async (v) => {
        this.plugin.settings.embeddingProvider = v;
        await this.plugin.saveSettings();
        this.display(); // 重新渲染以切换表单
      }
    );
    this.renderEmbeddingFields();

    // ═══════ 联网搜索 ═══════
    this.section("联网搜索");
    this.toggle("启用", "关闭时后端不调用外部搜索", this.plugin.settings.webSearch.enabled, async (v) => {
      this.plugin.settings.webSearch.enabled = v;
      await this.plugin.saveSettings();
    });
    this.text("Provider", "当前支持 tavily", this.plugin.settings.webSearch.provider, async (v) => {
      this.plugin.settings.webSearch.provider = v.trim() || "tavily";
      await this.plugin.saveSettings();
    });
    this.password("API Key", "仅在启用搜索时使用", this.plugin.settings.webSearch.apiKey, async (v) => {
      this.plugin.settings.webSearch.apiKey = v;
      await this.plugin.saveSettings();
    });

    // ═══════ 本地索引 ═══════
    this.section("本地索引");
    this.toggle("启用", "关闭后搜索工具不回退索引", this.plugin.settings.indexing.enabled, async (v) => {
      this.plugin.settings.indexing.enabled = v;
      await this.plugin.saveSettings();
    });
    this.number("返回条数", "每次搜索最大片段数", this.plugin.settings.indexing.topK, async (v) => {
      this.plugin.settings.indexing.topK = v;
      await this.plugin.saveSettings();
    });
    this.number("片段长度", "索引片段最大字符数", this.plugin.settings.indexing.chunkSize, async (v) => {
      this.plugin.settings.indexing.chunkSize = v;
      await this.plugin.saveSettings();
    });
    this.number("对话轮数", "每次携带的历史消息轮数（1-50）", this.plugin.settings.indexing.contextTurns, async (v) => {
      const clamped = Math.max(1, Math.min(50, v));
      this.plugin.settings.indexing.contextTurns = clamped;
      await this.plugin.saveSettings();
    });

    // ═══════ 写回 ═══════
    this.section("写回");
    this.text("默认目录", "新建笔记的默认存放目录", this.plugin.settings.writeBack.defaultDirectory, async (v) => {
      this.plugin.settings.writeBack.defaultDirectory = v.trim() || DEFAULT_WRITE_BACK_DIRECTORY;
      await this.plugin.saveSettings();
    });
  }

  // ─── LLM 表单（根据所选 Provider 动态渲染） ───

  private renderLLMFields(): void {
    if (this.plugin.settings.llmProvider === "openai") {
      const o = this.plugin.settings.openAICompatible;
      this.text("服务地址", "OpenAI 兼容 API 地址，如 https://api.openai.com/v1", o.baseUrl, async (v) => {
        this.plugin.settings.openAICompatible.baseUrl = v.trim();
        await this.plugin.saveSettings();
      });
      this.password("API Key", "仅保存在 Obsidian 数据中，不会写入日志", o.apiKey, async (v) => {
        this.plugin.settings.openAICompatible.apiKey = v;
        await this.plugin.saveSettings();
      });
      this.text("模型名称", "如 gpt-4o、deepseek-chat", o.model, async (v) => {
        this.plugin.settings.openAICompatible.model = v.trim();
        await this.plugin.saveSettings();
      });
    } else {
      const o = this.plugin.settings.ollama;
      this.text("服务地址", "Ollama 服务地址", o.baseUrl, async (v) => {
        this.plugin.settings.ollama.baseUrl = v.trim();
        await this.plugin.saveSettings();
      });
      this.text("模型名称", "如 llama3.2、qwen3", o.model, async (v) => {
        this.plugin.settings.ollama.model = v.trim();
        await this.plugin.saveSettings();
      });
    }
  }

  // ─── Embedding 表单（根据所选 Provider 动态渲染） ───

  private renderEmbeddingFields(): void {
    if (this.plugin.settings.embeddingProvider === "openai") {
      const o = this.plugin.settings.openAICompatible;
      const urlPlaceholder = this.isLLMOpenAI() ? `与聊天模型相同（${o.baseUrl || "未设置"}）` : "未设置则与聊天模型共用";
      this.text("服务地址", "Embedding API 地址，留空则与聊天模型共用", o.embeddingBaseUrl ?? "", async (v) => {
        this.plugin.settings.openAICompatible.embeddingBaseUrl = v.trim();
        await this.plugin.saveSettings();
      }, urlPlaceholder);
      const keyPlaceholder = this.isLLMOpenAI() ? "留空则与聊天模型共用" : "";
      this.password("API Key", "Embedding 专用 API Key", o.embeddingApiKey ?? "", async (v) => {
        this.plugin.settings.openAICompatible.embeddingApiKey = v;
        await this.plugin.saveSettings();
      }, keyPlaceholder);
      this.text("模型名称", "如 text-embedding-3-small", o.embeddingModel, async (v) => {
        this.plugin.settings.openAICompatible.embeddingModel = v.trim();
        await this.plugin.saveSettings();
      });
      this.number("向量维度", "需与模型输出维度一致", o.embeddingDimensions ?? 1536, async (v) => {
        this.plugin.settings.openAICompatible.embeddingDimensions = v;
        await this.plugin.saveSettings();
      });
    } else {
      const o = this.plugin.settings.ollama;
      const placeholder = this.isLLMOllama() ? `与聊天模型相同（${o.baseUrl || "未设置"}）` : "未设置则与聊天模型共用";
      this.text("服务地址", "Embedding API 地址，留空则与聊天模型共用", o.embeddingBaseUrl ?? "", async (v) => {
        this.plugin.settings.ollama.embeddingBaseUrl = v.trim();
        await this.plugin.saveSettings();
      }, placeholder);
      this.text("模型名称", "如 nomic-embed-text、bge-m3", o.embeddingModel, async (v) => {
        this.plugin.settings.ollama.embeddingModel = v.trim();
        await this.plugin.saveSettings();
      });
      this.number("向量维度", "需与模型输出维度一致", o.embeddingDimensions ?? 768, async (v) => {
        this.plugin.settings.ollama.embeddingDimensions = v;
        await this.plugin.saveSettings();
      });
    }
  }

  /** 当 LLM 和 Embedding 都选用 OpenAI 时，避免重复显示 API Key */
  private isLLMOpenAI(): boolean {
    return this.plugin.settings.llmProvider === "openai";
  }

  /** LLM 选用 Ollama 时，Embedding 显示对应回退提示 */
  private isLLMOllama(): boolean {
    return this.plugin.settings.llmProvider === "ollama";
  }

  // ─── helper 方法 ───

  private section(title: string): void {
    this.containerEl.createEl("h3", { text: title });
  }

  private addProviderDropdown(
    label: string,
    desc: string,
    value: ProviderChoice,
    options: Record<ProviderChoice, string>,
    onChange: (v: ProviderChoice) => Promise<void>
  ): void {
    new Setting(this.containerEl)
      .setName(label)
      .setDesc(desc)
      .addDropdown((d) =>
        d
          .addOptions(options)
          .setValue(value)
          .onChange(async (v) => {
            await onChange(v as ProviderChoice);
          })
      );
  }

  private text(label: string, desc: string, value: string, onChange: (v: string) => Promise<void>, placeholder?: string): void {
    new Setting(this.containerEl)
      .setName(label)
      .setDesc(desc)
      .addText((t) => {
        if (placeholder) { t.setPlaceholder(placeholder); }
        t.setValue(value).onChange(onChange);
      });
  }

  private password(label: string, desc: string, value: string, onChange: (v: string) => Promise<void>, placeholder?: string): void {
    new Setting(this.containerEl)
      .setName(label)
      .setDesc(desc)
      .addText((t) => {
        t.inputEl.type = "password";
        if (placeholder) { t.setPlaceholder(placeholder); }
        t.setValue(value).onChange(onChange);
      });
  }

  private number(label: string, desc: string, value: number, onChange: (v: number) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(label)
      .setDesc(desc)
      .addText((t) => {
        t.inputEl.type = "number";
        t.setValue(String(value)).onChange(async (next) => {
          const parsed = Number(next);
          if (Number.isFinite(parsed) && parsed > 0) {
            await onChange(parsed);
          }
        });
      });
  }

  private toggle(label: string, desc: string, value: boolean, onChange: (v: boolean) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(label)
      .setDesc(desc)
      .addToggle((t) => t.setValue(value).onChange(onChange));
  }
}
