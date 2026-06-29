import { describe, expect, test } from "vitest";
import { registerKnoMatePluginFeatures } from "../src/pluginRegistration";

describe("KnoMate plugin registration", () => {
  test("registers the chat view, settings tab, and MVP commands", () => {
    const calls: string[] = [];
    const plugin = {
      registerView: (type: string) => calls.push(`view:${type}`),
      addSettingTab: () => calls.push("settings"),
      addCommand: (command: { id: string }) => calls.push(`command:${command.id}`),
      app: {}
    };

    registerKnoMatePluginFeatures(plugin as never);

    expect(calls).toContain("view:knomate-view");
    expect(calls).toContain("settings");
    expect(calls).toContain("command:open-knomate-chat");
    expect(calls).toContain("command:rebuild-knomate-index");
    expect(calls).toContain("command:show-knomate-index-status");
  });
});
