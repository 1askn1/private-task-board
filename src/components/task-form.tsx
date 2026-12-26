"use client";

import { FormEvent, useState } from "react";
import { Modal } from "./ui";
import type { Priority, Task, TaskInput } from "@/lib/types";
import { toDateTimeLocal } from "@/lib/task-utils";

export function TaskForm({ task, busy, onClose, onSubmit }: {
  task?: Task;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: TaskInput) => Promise<void>;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [details, setDetails] = useState(task?.details ?? "");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? "medium");
  const [dueAt, setDueAt] = useState(toDateTimeLocal(task?.due_at ?? null));
  const [cost, setCost] = useState(String(task?.estimated_cost ?? 10));
  const [deliverable, setDeliverable] = useState(task?.deliverable_type ?? "");
  const [confirmation, setConfirmation] = useState(task?.needs_confirmation ?? false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const numericCost = Number(cost);
    if (!title.trim() || !details.trim() || !deliverable.trim()) {
      setError("请完整填写标题、详细要求和交付形式。");
      return;
    }
    if (!Number.isFinite(numericCost) || numericCost < 0) {
      setError("预计消耗必须是非负数字。");
      return;
    }
    setError("");
    await onSubmit({ title: title.trim(), details: details.trim(), priority, due_at: dueAt || null, estimated_cost: numericCost, deliverable_type: deliverable.trim(), needs_confirmation: confirmation });
  }

  return (
    <Modal title={task ? "编辑任务" : "创建一个新任务"} eyebrow={task ? "EDIT TASK" : "NEW TASK"} onClose={onClose}>
      <form onSubmit={submit} className="task-form">
        <div className="form-body">
          <label className="field-label" htmlFor="task-title">任务标题 <span>*</span></label>
          <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="一句话说明要做什么" maxLength={160} required autoFocus />
          <label className="field-label" htmlFor="task-details">详细要求 <span>*</span></label>
          <textarea id="task-details" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="写清目标、输入资料、验收标准和限制条件…" rows={5} required />
          <div className="form-grid">
            <div><label className="field-label" htmlFor="task-priority">优先级</label><select id="task-priority" value={priority} onChange={(event) => setPriority(event.target.value as Priority)}><option value="high">高优先级</option><option value="medium">中优先级</option><option value="low">低优先级</option></select></div>
            <div><label className="field-label" htmlFor="task-due">截止时间</label><input id="task-due" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></div>
            <div><label className="field-label" htmlFor="task-cost">预计额度消耗</label><input id="task-cost" type="number" min="0" step="1" value={cost} onChange={(event) => setCost(event.target.value)} required /></div>
            <div><label className="field-label" htmlFor="task-deliverable">交付形式 <span>*</span></label><input id="task-deliverable" value={deliverable} onChange={(event) => setDeliverable(event.target.value)} placeholder="例如：Markdown 报告" required /></div>
          </div>
          <label className="checkbox-row"><input type="checkbox" checked={confirmation} onChange={(event) => setConfirmation(event.target.checked)} /><span><strong>需要 owner 人工确认</strong><small>agent 的自动检查会跳过此任务，直到确认事项解决。</small></span></label>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? "正在保存…" : task ? "保存修改" : "发布任务"}</button></footer>
      </form>
    </Modal>
  );
}
