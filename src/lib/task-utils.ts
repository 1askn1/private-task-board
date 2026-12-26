import type { Priority, Status, Task } from "./types";

export const STATUS_LABELS: Record<Status, string> = {
  pending: "待处理",
  in_progress: "进行中",
  blocked: "受阻",
  done: "已完成",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  high: "高优先级",
  medium: "中优先级",
  low: "低优先级",
};

export const STATUS_ORDER: Status[] = ["pending", "in_progress", "blocked", "done"];

export function taskIsActionable(task: Task): boolean {
  return Boolean(
    task.title.trim() &&
      task.details.trim() &&
      task.deliverable_type.trim() &&
      !task.needs_confirmation &&
      task.estimated_cost >= 0,
  );
}

export function selectNextTask(tasks: Task[], budget: number): Task | null {
  const priorityScore: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return (
    tasks
      .filter(
        (task) =>
          task.status === "pending" &&
          !task.archived_at &&
          !task.assignee_id &&
          task.estimated_cost <= budget &&
          taskIsActionable(task),
      )
      .sort((a, b) => {
        const byPriority = priorityScore[a.priority] - priorityScore[b.priority];
        if (byPriority) return byPriority;
        const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.MAX_SAFE_INTEGER;
        const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.MAX_SAFE_INTEGER;
        return aDue - bDue || new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      })[0] ?? null
  );
}

export function formatDate(value: string | null, includeTime = false): string {
  if (!value) return "未设置";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "日期无效";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

export function isOverdue(task: Task): boolean {
  return Boolean(task.due_at && task.status !== "done" && new Date(task.due_at).getTime() < Date.now());
}

export function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
