import { describe, expect, test } from "vitest";
import { createKnoMateError, isTerminalTaskStatus, validateEventEnvelope } from "../src/index";

describe("shared protocol", () => {
  test("accepts a ready event envelope", () => {
    const result = validateEventEnvelope({ event: "ready", connectionId: "conn-1" });

    expect(result.ok).toBe(true);
  });

  test("rejects an unknown event envelope", () => {
    const result = validateEventEnvelope({ event: "surprise" });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("requires structured error envelopes to include code and message", () => {
    const result = validateEventEnvelope({ event: "error", error: { code: "MODEL_TIMEOUT" } });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("creates searchable structured errors", () => {
    const error = createKnoMateError("WRITE_REJECTED", "用户拒绝写回");

    expect(error.code).toBe("WRITE_REJECTED");
    expect(error.message).toBe("用户拒绝写回");
  });

  test("marks completed task states as terminal", () => {
    expect(isTerminalTaskStatus("completed")).toBe(true);
    expect(isTerminalTaskStatus("failed")).toBe(true);
    expect(isTerminalTaskStatus("searching_notes")).toBe(false);
  });
});
