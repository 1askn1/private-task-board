"use client";

import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { CalendarDays, CircleAlert, GripVertical, UserRound } from "lucide-react";
import { formatDate, isOverdue, PRIORITY_LABELS } from "@/lib/task-utils";
import type { Profile, Task } from "@/lib/types";

export function TaskCard({ task, profiles, draggable, onOpen, overlay = false }: {
  task: Task;
  profiles: Map<string, Profile>;
  draggable: boolean;
  onOpen: () => void;
  overlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id, disabled: !draggable || overlay });
  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined;
  const overdue = isOverdue(task);
  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`task-card ${isDragging ? "is-dragging" : ""} ${overlay ? "drag-overlay" : ""} priority-border-${task.priority}`}
      onClick={onOpen}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(); } }}
      aria-label={`查看任务：${task.title}`}
      {...listeners}
      {...attributes}
      aria-disabled={draggable ? undefined : false}
    >
      <div className="card-topline"><span className={`priority priority-${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>{draggable && <GripVertical className="drag-handle" size={16} aria-label="可拖动" />}</div>
      <h3>{task.title}</h3>
      <p className="card-deliverable">{task.deliverable_type}</p>
      {task.needs_confirmation && <p className="card-confirmation"><CircleAlert size={13} />需人工确认</p>}
      <div className="card-meta">
        <span><UserRound size={14} />{profiles.get(task.creator_id)?.username ?? "未知"}</span>
        <span className={overdue ? "overdue" : ""}><CalendarDays size={14} />{task.due_at ? formatDate(task.due_at) : "无截止日期"}</span>
      </div>
      <div className="card-footer"><span>{task.estimated_cost} 额度</span>{task.assignee_id && <span className="assignee-avatar" title={`执行人：${profiles.get(task.assignee_id)?.username ?? "未知"}`}>{(profiles.get(task.assignee_id)?.username ?? "?").slice(0, 1).toUpperCase()}</span>}</div>
    </article>
  );
}
