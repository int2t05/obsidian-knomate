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

  test("embeds multiple texts in parallel while preserving input order", async () => {
    const provider = new OllamaEmbeddingProvider({
      baseUrl: "http://localhost:11434",
      model: "nomic-embed-text",
      dimensions: 1,
      fetch: async (_url, init) => {
        const prompt = JSON.parse(String(init?.body)).prompt as string;
        await new Promise((resolve) => setTimeout(resolve, prompt === "alpha" ? 60 : 20));
        return new Response(JSON.stringify({ embedding: [prompt === "alpha" ? 1 : 2] }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const start = Date.now();
    const result = await provider.embedTexts(["alpha", "beta"]);

    expect(result).toEqual([[1], [2]]);
    expect(Date.now() - start).toBeLessThan(90);
  });

  test("returns a structured error for non-json Ollama failures", async () => {
    const provider = new OllamaEmbeddingProvider({
      baseUrl: "http://localhost:11434",
      model: "nomic-embed-text",
      dimensions: 1,
      fetch: async () =>
        new Response("bad gateway", {
          status: 502,
          headers: { "content-type": "text/plain" }
        })
    });

    await expect(provider.embedTexts(["alpha"])).rejects.toMatchObject({
      code: "EMBEDDING_REQUEST_FAILED",
      message: "Ollama embedding failed with status 502"
    });
  });
});
