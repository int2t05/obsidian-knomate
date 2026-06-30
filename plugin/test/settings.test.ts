import { describe, expect, test } from "vitest";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, redactSettingsForLog } from "../src/settings/KnoMateSettings";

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

});
