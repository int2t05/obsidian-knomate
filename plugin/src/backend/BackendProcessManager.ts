/**
 * 文件功能：管理插件内本地后端进程启动参数。
 * 边界说明：这里仅生成和判断启动行为，真实进程启动需由 Obsidian/Electron 环境执行。
 */

export type BackendLaunchOptions = {
  backendEntry: string;
  port: number;
};

export type BackendLaunchCommand = {
  command: string;
  args: string[];
  env: Record<string, string>;
};

/**
 * 判断是否需要启动后端。
 * @param isHealthy 后端健康检查函数
 * @returns 已健康返回 false，否则返回 true
 */
export async function shouldStartBackend(isHealthy: () => Promise<boolean>): Promise<boolean> {
  return !(await isHealthy());
}

/**
 * 创建 Node 后端启动命令。
 * @param options 后端入口和端口
 * @returns 可传给子进程的命令描述
 */
export function createBackendLaunchCommand(options: BackendLaunchOptions): BackendLaunchCommand {
  // TODO: 在 Obsidian/Electron 环境接入真实 child_process 启动、健康检查、日志路径和卸载关闭。
  return {
    command: "node",
    args: [options.backendEntry],
    env: {
      KNOMATE_BACKEND_PORT: String(options.port)
    }
  };
}
