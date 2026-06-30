/**
 * 文件功能：渲染 KnoMate 的 Obsidian 设置页。
 * 边界说明：设置页只读写插件配置；API key 使用密码输入，不以普通文本展示。
 */

import { DEFAULT_BACKEND_HOST, DEFAULT_WRITE_BACK_DIRECTORY } from "@knomate/shared";
import { PluginSettingTab, Setting, type App } from "obsidian";
import type KnoMatePlugin from "../main";

/**
 * Obsidian 设置页实现。
 */
export class KnoMateSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: KnoMatePlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "KnoMate 设置" });

    this.addHeading("后端");
    this.addText("主机", "本地后端监听地址。", this.plugin.settings.backend.host, async (value) => {
      this.plugin.settings.backend.host = value.trim() || DEFAULT_BACKEND_HOST;
      await this.plugin.saveSettings();
    });
    this.addNumber("端口", "本地后端 WebSocket 端口。", this.plugin.settings.backend.port, async (value) => {
      this.plugin.settings.backend.port = value;
      await this.plugin.saveSettings();
    });

    this.addHeading("模型");
    this.addText("Ollama 地址", "本地 Ollama 服务地址。", this.plugin.settings.ollama.baseUrl, async (value) => {
      this.plugin.settings.ollama.baseUrl = value.trim();
      await this.plugin.saveSettings();
    });
    this.addText("Ollama 模型", "后端默认聊天模型。", this.plugin.settings.ollama.model, async (value) => {
      this.plugin.settings.ollama.model = value.trim();
      await this.plugin.saveSettings();
    });
    this.addText("Ollama 向量模型", "语义向量索引使用的本地 embedding 模型。", this.plugin.settings.ollama.embeddingModel, async (value) => {
      this.plugin.settings.ollama.embeddingModel = value.trim();
      await this.plugin.saveSettings();
    });
    this.addText("OpenAI 兼容地址", "兼容 OpenAI Chat Completions 的 base URL。", this.plugin.settings.openAICompatible.baseUrl, async (value) => {
      this.plugin.settings.openAICompatible.baseUrl = value.trim();
      await this.plugin.saveSettings();
    });
    this.addPassword("OpenAI 兼容 API key", "仅保存在 Obsidian 插件数据中，不会写入日志。", this.plugin.settings.openAICompatible.apiKey, async (value) => {
      this.plugin.settings.openAICompatible.apiKey = value;
      await this.plugin.saveSettings();
    });
    this.addText("OpenAI 兼容模型", "云端或自托管兼容接口的聊天模型。", this.plugin.settings.openAICompatible.model, async (value) => {
      this.plugin.settings.openAICompatible.model = value.trim();
      await this.plugin.saveSettings();
    });

    this.addHeading("联网搜索");
    this.addToggle("启用联网搜索", "关闭时后端不会调用外部搜索服务。", this.plugin.settings.webSearch.enabled, async (value) => {
      this.plugin.settings.webSearch.enabled = value;
      await this.plugin.saveSettings();
    });
    this.addText("搜索 Provider", "当前支持 Tavily。", this.plugin.settings.webSearch.provider, async (value) => {
      this.plugin.settings.webSearch.provider = value.trim() || "tavily";
      await this.plugin.saveSettings();
    });
    this.addPassword("搜索 API key", "仅在显式启用联网搜索时使用。", this.plugin.settings.webSearch.apiKey, async (value) => {
      this.plugin.settings.webSearch.apiKey = value;
      await this.plugin.saveSettings();
    });

    this.addHeading("索引");
    this.addToggle("启用索引", "关闭后本地搜索工具不会返回索引结果。", this.plugin.settings.indexing.enabled, async (value) => {
      this.plugin.settings.indexing.enabled = value;
      await this.plugin.saveSettings();
    });
    this.addNumber("返回条数", "每次本地搜索返回的最大片段数。", this.plugin.settings.indexing.topK, async (value) => {
      this.plugin.settings.indexing.topK = value;
      await this.plugin.saveSettings();
    });
    this.addNumber("片段长度", "构建索引时单个片段的最大字符数。", this.plugin.settings.indexing.chunkSize, async (value) => {
      this.plugin.settings.indexing.chunkSize = value;
      await this.plugin.saveSettings();
    });

    this.addHeading("写回");
    this.addText("默认写回目录", "新建笔记的默认目录。", this.plugin.settings.writeBack.defaultDirectory, async (value) => {
      this.plugin.settings.writeBack.defaultDirectory = value.trim() || DEFAULT_WRITE_BACK_DIRECTORY;
      await this.plugin.saveSettings();
    });
  }

  private addHeading(title: string): void {
    new Setting(this.containerEl).setName(title).setHeading();
  }

  private addText(name: string, description: string, value: string, onChange: (value: string) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addText((text) => text.setValue(value).onChange(onChange));
  }

  private addPassword(name: string, description: string, value: string, onChange: (value: string) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addText((text) => {
        text.inputEl.type = "password";
        text.setValue(value).onChange(onChange);
      });
  }

  private addNumber(name: string, description: string, value: number, onChange: (value: number) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addText((text) => {
        text.inputEl.type = "number";
        text.setValue(String(value)).onChange(async (next) => {
          const parsed = Number(next);
          if (Number.isFinite(parsed) && parsed > 0) {
            await onChange(parsed);
          }
        });
      });
  }

  private addToggle(name: string, description: string, value: boolean, onChange: (value: boolean) => Promise<void>): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addToggle((toggle) => toggle.setValue(value).onChange(onChange));
  }
}
