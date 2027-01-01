"use client";

import { FormEvent, useEffect, useState } from "react";
import { Archive, ArchiveRestore, CalendarClock, CheckCircle2, CircleAlert, ExternalLink, FileText, History, MessageSquare, Pencil, Send, Trash2, UserRound } from "lucide-react";
import { Modal } from "./ui";
import { formatDate, PRIORITY_LABELS, STATUS_LABELS, STATUS_ORDER } from "@/lib/task-utils";
import type { BoardSnapshot, Comment, Session, Status, Task } from "@/lib/types";

export function TaskDetails({ task, snapshot, session, busy, onClose, onEdit, onUpdate, onClaim, onComment, onDelete }: {
  task: Task;
  snapshot: BoardSnapshot;
  session: Session;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onUpdate: (id: string, patch: Partial<Task>) => Promise<void>;
  onClaim: (id: string) => Promise<void>;
  onComment: (taskId: string, body: string, kind: Comment["kind"]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [status, setStatus] = useState<Status>(task.status);
  const [result, setResult] = useState(task.result ?? "");
  const [deliveryUrl, setDeliveryUrl] = useState(task.delivery_url ?? "");
  const [blockedReason, setBlockedReason] = useState(task.blocked_reason ?? "");
  const [comment, setComment] = useState("");
  const [commentKind, setCommentKind] = useState<Comment["kind"]>("comment");
  const [tab, setTab] = useState<"work" | "history">("work");
  const [error, setError] = useState("");
  const role = session.user.role;
  const canEdit = role === "owner" || (role === "master" && task.creator_id === session.user.id);
  const canPrioritize = (role === "owner" || role === "master") && !task.archived_at;
  const canExecute = role === "owner" || (role === "agent" && task.assignee_id === session.user.id);
  const canClaim = role === "agent" && task.status === "pending" && !task.assignee_id;
  const profiles = new Map(snapshot.profiles.map((profile) => [profile.id, profile.username]));
  const comments = snapshot.comments.filter((item) => item.task_id === task.id);
  const events = snapshot.events.filter((item) => item.task_id === task.id);

  useEffect(() => {
    setStatus(task.status);
    setResult(task.result ?? "");
    setDeliveryUrl(task.delivery_url ?? "");
    setBlockedReason(task.blocked_reason ?? "");
  }, [task]);

  async function saveExecution() {
    if (status === "done" && !result.trim()) { setError("请填写真实完成结果后再标记完成。"); return; }
    if (status === "blocked" && !blockedReason.trim()) { setError("请写明缺少的资料、权限或决定。"); return; }
    setError("");
    try {
      await onUpdate(task.id, { status, result: result.trim() || null, delivery_url: deliveryUrl.trim() || null, blocked_reason: blockedReason.trim() || null });
    } catch { /* 全局错误提示已显示，保留当前编辑内容。 */ }
  }

  async function submitComment(event: FormEvent) {
    event.preventDefault();
    if (!comment.trim()) return;
    try {
      await onComment(task.id, comment, commentKind);
      setComment("");
    } catch { /* 保留评论内容以便重试。 */ }
  }

  async function remove() {
    if (window.confirm("确认删除这个任务？其评论和操作记录也会一并删除。此操作不可撤销。")) {
      try { await onDelete(task.id); } catch { /* 全局错误提示已显示。 */ }
    }
  }

  return (
    <Modal title={task.title} eyebrow={`TASK · ${task.id.slice(0, 8).toUpperCase()}`} onClose={onClose} wide>
      <div className="detail-meta">
        <span className={`priority priority-${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>
        <span className={`status-pill status-${task.status}`}>{STATUS_LABELS[task.status]}</span>
        {task.needs_confirmation && <span className="confirm-pill"><CircleAlert size={14} />需人工确认</span>}
        {task.archived_at && <span className="confirm-pill"><Archive size={14} />已归档</span>}
      </div>
      <div className="detail-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "work"} className={tab === "work" ? "active" : ""} onClick={() => setTab("work")}><FileText size={16} />任务与进展</button>
        <button type="button" role="tab" aria-selected={tab === "history"} className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}><History size={16} />操作记录 <span>{events.length}</span></button>
      </div>
      <div className="detail-body">
        {tab === "work" ? <>
          <section className="detail-section"><h3>详细要求</h3><p className="task-description">{task.details}</p></section>
          {canPrioritize && <section className="priority-control"><label className="field-label" htmlFor="detail-priority">任务优先级{role === "master" && task.creator_id !== session.user.id ? "（master 可调整）" : ""}</label><select id="detail-priority" aria-label="调整任务优先级" value={task.priority} disabled={busy} onChange={(event) => void onUpdate(task.id, { priority: event.target.value as Task["priority"] }).catch(() => undefined)}><option value="high">高优先级</option><option value="medium">中优先级</option><option value="low">低优先级</option></select></section>}
          <section className="facts-grid">
            <div><UserRound size={16} /><span>发布人</span><strong>{profiles.get(task.creator_id) ?? "未知"}</strong></div>
            <div><UserRound size={16} /><span>执行人</span><strong>{task.assignee_id ? profiles.get(task.assignee_id) ?? "未知" : "待认领"}</strong></div>
            <div><CalendarClock size={16} /><span>截止时间</span><strong>{formatDate(task.due_at, true)}</strong></div>
            <div><FileText size={16} /><span>交付形式</span><strong>{task.deliverable_type}</strong></div>
            <div><span className="fact-icon">◎</span><span>预计消耗</span><strong>{task.estimated_cost} 额度</strong></div>
            <div><CalendarClock size={16} /><span>创建时间</span><strong>{formatDate(task.created_at, true)}</strong></div>
          </section>
          {canClaim && <section className="claim-box"><div><strong>这个任务尚未认领</strong><p>认领后将进入“进行中”，由你更新执行进展。</p></div><button className="button button-primary" type="button" disabled={busy} onClick={() => void onClaim(task.id).catch(() => undefined)}>认领任务</button></section>}
          {canExecute && !task.archived_at && <section className="execution-panel">
            <div className="section-heading"><div><p className="eyebrow">EXECUTION</p><h3>执行与交付</h3></div>{canEdit && <button className="button button-quiet" type="button" onClick={onEdit}><Pencil size={15} />编辑基本信息</button>}</div>
            <label className="field-label" htmlFor="execution-status">任务状态</label>
            <select id="execution-status" value={status} onChange={(event) => setStatus(event.target.value as Status)}>{STATUS_ORDER.map((value) => <option value={value} key={value}>{STATUS_LABELS[value]}</option>)}</select>
            <label className="field-label" htmlFor="execution-result">完成结果 {status === "done" && <span>*</span>}</label>
            <textarea id="execution-result" value={result} onChange={(event) => setResult(event.target.value)} placeholder="填写真实完成内容、产出位置和验收说明；未完成不要标记完成。" rows={3} />
            <label className="field-label" htmlFor="execution-url">交付文件或结果链接</label>
            <input id="execution-url" value={deliveryUrl} onChange={(event) => setDeliveryUrl(event.target.value)} placeholder="https://… 或实际文件路径" />
            <label className="field-label" htmlFor="execution-blocked">受阻原因 {status === "blocked" && <span>*</span>}</label>
            <textarea id="execution-blocked" value={blockedReason} onChange={(event) => setBlockedReason(event.target.value)} placeholder="明确写出缺少的资料、权限或人工决定。" rows={2} />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary" type="button" disabled={busy} onClick={saveExecution}>{busy ? "正在保存…" : "保存执行结果"}</button>
          </section>}
          {canEdit && !canExecute && !task.archived_at && <button className="button button-secondary" type="button" onClick={onEdit}><Pencil size={16} />编辑任务</button>}
          {!canExecute && (task.result || task.delivery_url || task.blocked_reason) && <section className="delivery-readonly"><h3>执行结果</h3>{task.result && <p>{task.result}</p>}{task.delivery_url && <p className="delivery-link">{task.delivery_url}</p>}{task.blocked_reason && <p className="blocked-copy"><strong>受阻原因：</strong>{task.blocked_reason}</p>}</section>}
          {task.status === "done" && task.completed_at && <p className="completion-note"><CheckCircle2 size={16} />完成于 {formatDate(task.completed_at, true)}</p>}
          <section className="comments-section">
            <div className="section-heading"><h3><MessageSquare size={17} />评论与进度 <span className="count-badge">{comments.length}</span></h3></div>
            <div className="comment-list">{comments.length ? comments.map((item) => <article className="comment" key={item.id}><div className="avatar">{(profiles.get(item.author_id) ?? "?").slice(0, 1).toUpperCase()}</div><div><p><strong>{profiles.get(item.author_id) ?? "未知"}</strong><span className={item.kind === "progress" ? "progress-label" : ""}>{item.kind === "progress" ? "进度" : "评论"}</span><time>{formatDate(item.created_at, true)}</time></p><p>{item.body}</p></div></article>) : <p className="empty-copy">还没有评论，补充第一条信息吧。</p>}</div>
            <form className="comment-form" onSubmit={submitComment}>
              <div className="comment-kind"><button type="button" className={commentKind === "comment" ? "active" : ""} onClick={() => setCommentKind("comment")}>评论</button>{role !== "master" && <button type="button" className={commentKind === "progress" ? "active" : ""} onClick={() => setCommentKind("progress")}>进度说明</button>}</div>
              <textarea aria-label="评论内容" value={comment} onChange={(event) => setComment(event.target.value)} placeholder={commentKind === "progress" ? "记录当前进展和下一步…" : "补充要求或留下评论…"} rows={2} />
              <button className="button button-secondary" type="submit" disabled={busy || !comment.trim()}><Send size={15} />发送</button>
            </form>
          </section>
        </> : <section className="history-list">{events.length ? events.map((event) => <article className="history-item" key={event.id}><span className="history-dot" /><div><p><strong>{event.actor_id ? profiles.get(event.actor_id) ?? "未知" : "系统"}</strong> {event.action}</p>{event.from_status && event.from_status !== event.to_status && <p>{STATUS_LABELS[event.from_status]} → {event.to_status ? STATUS_LABELS[event.to_status] : "未知"}</p>}{event.note && <p className="history-note">{event.note}</p>}<time>{formatDate(event.created_at, true)}</time></div></article>) : <p className="empty-copy">暂无操作记录。</p>}</section>}
      </div>
      {role === "owner" && <footer className="modal-footer detail-footer"><button className="button button-danger-quiet" type="button" disabled={busy} onClick={remove}><Trash2 size={16} />删除任务</button><button className="button button-secondary" type="button" disabled={busy} onClick={() => void onUpdate(task.id, { archived_at: task.archived_at ? null : new Date().toISOString() }).catch(() => undefined)}>{task.archived_at ? <><ArchiveRestore size={16} />取消归档</> : <><Archive size={16} />归档任务</>}</button></footer>}
      {task.delivery_url && /^https?:\/\//.test(task.delivery_url) && <a className="floating-delivery" href={task.delivery_url} target="_blank" rel="noreferrer">打开交付链接<ExternalLink size={15} /></a>}
    </Modal>
  );
}
