import { describe, expect, test } from "vitest";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, redactSettingsForLog } from "../src/settings/KnoMateSettings";
import { createSettingGroups } from "../src/settings/settingGroups";

describe("KnoMateSettings", () => {
  test("keeps web search disabled by default", () => {
    const settings = createDefaultKnoMateSettings();

    expect(settings.webSearch.enabled).toBe(false);
    expect(settings.webSearch.provider).toBe("tavily");
    expect(settings.ollama.embeddingModel).toBe("");
  });

  test("redacts API keys from log-safe settings", () => {
    const settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), {
      openAICompatible: { apiKey: "sk-secret", baseUrl: "https://api.example.com", model: "agent" }
    });

    expect(redactSettingsForLog(settings).openAICompatible.apiKey).toBe("[redacted]");
  });

  test("merges partial settings without losing safe defaults", () => {
    const settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), {
      backend: { port: 48765 }
    });

    expect(settings.backend.port).toBe(48765);
    expect(settings.indexing.topK).toBe(8);
  });

  test("describes all settings fields required by the runtime", () => {
    const groups = createSettingGroups(createDefaultKnoMateSettings());

    expect(groups.map((group) => group.title)).toEqual(["后端", "模型", "联网搜索", "索引", "写回"]);
    expect(groups.flatMap((group) => group.fields)).toEqual([
      "backend.host",
      "backend.port",
      "ollama.baseUrl",
      "ollama.model",
      "ollama.embeddingModel",
      "openAICompatible.baseUrl",
      "openAICompatible.apiKey",
      "openAICompatible.model",
      "webSearch.enabled",
      "webSearch.provider",
      "webSearch.apiKey",
      "indexing.enabled",
      "indexing.topK",
      "indexing.chunkSize",
      "writeBack.defaultDirectory"
    ]);
  });
});
