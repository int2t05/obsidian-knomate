/**
 * 文件功能：管理插件内本地后端进程启动参数和生命周期。
 * 边界说明：这里不读取 Vault，只负责健康检查、启动命令生成和进程停止。
 */

export type BackendLaunchOptions = {
  backendEntry: string;
  port: number;
  /** 额外的环境变量（Provider 配置等） */
  env?: Record<string, string>;
};

export type BackendLaunchCommand = {
  command: string;
  args: string[];
  env: Record<string, string>;
};

export type BackendProcessHandle = {
  stop(): void;
  /** 子进程引用，用于等待退出 */
  readonly child: { exitCode: number | null; signalCode: string | null; on(event: string, listener: (...args: unknown[]) => void): void };
};

export type BackendProcessManagerOptions = {
  launch: BackendLaunchOptions;
  cwd?: string;
  isHealthy(): Promise<boolean>;
  spawn(command: string, args: string[], env: Record<string, string>, cwd?: string): BackendProcessHandle;
};

export type BackendProcessManager = {
  start(): Promise<void>;
  stop(): Promise<void>;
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
  return {
    command: "node",
    args: [options.backendEntry],
    env: {
      KNOMATE_BACKEND_PORT: String(options.port),
      ...options.env
    }
  };
}

/**
 * 创建后端进程管理器。
 * @param options 启动参数、健康检查和进程创建函数
 * @returns 可启动和停止本地后端的管理器
 */
export function createBackendProcessManager(options: BackendProcessManagerOptions): BackendProcessManager {
  let processHandle: BackendProcessHandle | undefined;

  return {
    async start() {
      if (!(await shouldStartBackend(options.isHealthy))) {
        return;
      }
      const launch = createBackendLaunchCommand(options.launch);
      processHandle = options.spawn(launch.command, launch.args, launch.env, options.cwd);
    },

    async stop() {
      if (!processHandle) {
        return;
      }
      processHandle.stop();
      // 等待进程退出（最多 5 秒），确保端口释放后再启动新进程
      await waitForProcessExit(processHandle.child, 5000);
      processHandle = undefined;
    }
  };
}

/** 轮询等待子进程退出 */
function waitForProcessExit(child: BackendProcessHandle["child"], timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, timeoutMs);
    child.on("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
