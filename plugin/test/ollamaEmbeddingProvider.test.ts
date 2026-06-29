import { describe, expect, test } from "vitest";
import { OllamaEmbeddingProvider } from "../src/indexing/OllamaEmbeddingProvider";

describe("OllamaEmbeddingProvider", () => {
  test("calls Ollama embeddings endpoint for each text", async () => {
    const bodies: unknown[] = [];
    const provider = new OllamaEmbeddingProvider({
      baseUrl: "http://localhost:11434",
      model: "nomic-embed-text",
      dimensions: 3,
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ embedding: [1, 0, 0] }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const result = await provider.embedTexts(["alpha", "beta"]);

    expect(result).toEqual([[1, 0, 0], [1, 0, 0]]);
    expect(bodies).toEqual([
      { model: "nomic-embed-text", prompt: "alpha" },
      { model: "nomic-embed-text", prompt: "beta" }
    ]);
  });
});
