import { describe, expect, test } from "vitest";
import { createBackendWebSocketUrl } from "../src/backend/backendConnection";
import {
  createBackendLaunchCommand,
  createBackendProcessManager,
  shouldStartBackend
} from "../src/backend/BackendProcessManager";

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

  test("builds the runtime WebSocket URL from backend settings", () => {
    const url = createBackendWebSocketUrl({ host: "127.0.0.1", port: 48765 });

    expect(url).toBe("ws://127.0.0.1:48765");
  });

  test("starts the backend process only when health check fails", async () => {
    const spawned: string[] = [];
    const manager = createBackendProcessManager({
      launch: { backendEntry: "backend/dist/index.js", port: 48765 },
      isHealthy: async () => false,
      spawn(command, args) {
        spawned.push(`${command} ${args.join(" ")}`);
        return { stop: () => undefined, child: { exitCode: null, signalCode: null, on: () => undefined } };
      }
    });

    await manager.start();

    expect(spawned).toEqual(["node backend/dist/index.js"]);
  });

  test("stops the started backend process", async () => {
    let stopped = false;
    const manager = createBackendProcessManager({
      launch: { backendEntry: "backend/dist/index.js", port: 48765 },
      isHealthy: async () => false,
      spawn() {
        return { stop: () => { stopped = true; }, child: { exitCode: 0, signalCode: null, on: () => undefined } };
      }
    });

    await manager.start();
    await manager.stop();

    expect(stopped).toBe(true);
  });
});
