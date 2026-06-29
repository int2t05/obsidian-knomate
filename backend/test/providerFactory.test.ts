import { describe, expect, test } from "vitest";
import { createProviderFromEnv } from "../src/providers/providerFactory";
import { OllamaProvider } from "../src/providers/OllamaProvider";
import { OpenAICompatibleProvider } from "../src/providers/OpenAICompatibleProvider";

describe("providerFactory", () => {
  test("uses Ollama provider by default", () => {
    const provider = createProviderFromEnv({
      OLLAMA_BASE_URL: "http://localhost:11434",
      OLLAMA_MODEL: "llama3.1"
    });

    expect(provider).toBeInstanceOf(OllamaProvider);
  });

  test("uses OpenAI-compatible provider only when explicitly selected", () => {
    const provider = createProviderFromEnv({
      KNOMATE_PROVIDER: "openai-compatible",
      OPENAI_COMPATIBLE_BASE_URL: "https://api.example.test/v1",
      OPENAI_COMPATIBLE_API_KEY: "key",
      OPENAI_COMPATIBLE_MODEL: "model"
    });

    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
  });

  test("throws a structured message when selected provider config is missing", () => {
    expect(() => createProviderFromEnv({ KNOMATE_PROVIDER: "openai-compatible" })).toThrow("MODEL_CONFIG_MISSING");
  });
});
