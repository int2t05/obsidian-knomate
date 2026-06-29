import { describe, expect, test } from "vitest";
import { createBackendLaunchCommand, shouldStartBackend } from "../src/backend/BackendProcessManager";

describe("BackendProcessManager", () => {
  test("does not start backend when health check is already available", async () => {
    const decision = await shouldStartBackend(async () => true);

    expect(decision).toBe(false);
  });

  test("creates a node launch command for the bundled backend", () => {
    const command = createBackendLaunchCommand({ backendEntry: "backend/dist/index.js", port: 48765 });

    expect(command.command).toBe("node");
    expect(command.args).toContain("backend/dist/index.js");
    expect(command.env.KNOMATE_BACKEND_PORT).toBe("48765");
  });
});
