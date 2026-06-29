/**
 * 文件功能：定义 Agent 任务生命周期状态。
 * 边界说明：这些状态用于普通 UI 展示，不能包含冗长工具日志。
 */

export type TaskStatus =
  | "idle"
  | "indexing"
  | "searching_notes"
  | "calling_model"
  | "web_searching"
  | "waiting_write_confirm"
  | "writing_note"
  | "completed"
  | "failed"
  | "cancelled";

export type TaskContext = {
  taskId: string;
  status: TaskStatus;
  createdAt: string;
};

const terminalTaskStatuses = new Set<TaskStatus>(["completed", "failed", "cancelled"]);

/**
 * 判断任务状态是否已经结束。
 * @param status Agent 当前任务状态
 * @returns 结束状态返回 true，仍在执行返回 false
 */
export function isTerminalTaskStatus(status: TaskStatus): boolean {
  return terminalTaskStatuses.has(status);
}
