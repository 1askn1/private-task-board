"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { closestCorners, DndContext, DragEndEvent, DragOverlay, DragStartEvent, KeyboardSensor, PointerSensor, TouchSensor, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Archive, ArrowDownUp, CheckCircle2, ChevronDown, CircleAlert, ClipboardCheck, Filter, LayoutDashboard, ListFilter, LogOut, Plus, RefreshCw, Search, Settings2, ShieldAlert, Sparkles, WalletCards } from "lucide-react";
import { getProvider, readableError } from "@/lib/provider";
import { isMockMode } from "@/lib/supabase";
import { PRIORITY_LABELS, selectNextTask, STATUS_LABELS, STATUS_ORDER } from "@/lib/task-utils";
import type { BoardSettings, BoardSnapshot, Comment, Priority, Session, Status, Task, TaskInput } from "@/lib/types";
import { LoginScreen } from "./login-screen";
import { LoadingScreen, Toast } from "./ui";
import { TaskForm } from "./task-form";
import { TaskDetails } from "./task-details";
import { SettingsDialog } from "./settings-dialog";
import { TaskCard } from "./task-card";
import { SiteDisabled } from "./site-disabled";

const provider = getProvider();
type SortMode = "priority" | "due" | "created";
type ToastState = { message: string; tone: "error" | "success" } | null;

export function BoardApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [formTask, setFormTask] = useState<Task | null | "new">(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [creator, setCreator] = useState("all");
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");
  const [sortMode, setSortMode] = useState<SortMode>("priority");
  const [showArchived, setShowArchived] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const initialize = useCallback(async () => {
    try {
      const current = await provider.getSession();
      setSession(current);
      setSnapshot(current ? await provider.load() : null);
    } catch (error) {
      setToast({ message: readableError(error), tone: "error" });
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void initialize();
    return provider.onAuthChange(() => { void initialize(); });
  }, [initialize]);

  async function login(username: string, password: string) {
    const current = await provider.signIn(username, password);
    const data = await provider.load();
    setSession(current);
    setSnapshot(data);
    return current;
  }

  async function logout() {
    setBusy(true);
    try {
      await provider.signOut();
      setSession(null);
      setSnapshot(null);
      setSelectedId(null);
    } catch (error) { setToast({ message: readableError(error), tone: "error" }); }
    finally { setBusy(false); }
  }

  async function refresh(showToast = true) {
    setBusy(true);
    try {
      const data = await provider.load();
      setSnapshot(data);
      if (showToast) setToast({ message: "看板已更新为最新数据。", tone: "success" });
    } catch (error) { setToast({ message: readableError(error), tone: "error" }); }
    finally { setBusy(false); }
  }

  async function perform(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setToast(null);
    try {
      await action();
      setSnapshot(await provider.load());
      setToast({ message: success, tone: "success" });
    } catch (error) {
      setToast({ message: readableError(error), tone: "error" });
      throw error;
    } finally { setBusy(false); }
  }

  async function submitTask(input: TaskInput) {
    try {
      if (formTask === "new") await perform(() => provider.createTask(input), "任务已发布到待处理列。");
      else if (formTask) await perform(() => provider.updateTask(formTask.id, input), "任务修改已保存。");
      setFormTask(null);
    } catch { /* 错误提示由 perform 统一展示，表单保留输入。 */ }
  }

  async function updateTask(id: string, patch: Partial<Task>) {
    const priorityOnly = Object.keys(patch).length === 1 && "priority" in patch;
    await perform(() => provider.updateTask(id, patch), priorityOnly ? "任务优先级已更新。" : "任务状态和执行信息已保存。");
  }

  async function claimTask(id: string) {
    await perform(() => provider.claimTask(id), "任务已认领并进入进行中。");
  }

  async function addComment(taskId: string, body: string, kind: Comment["kind"]) {
    await perform(() => provider.addComment(taskId, body, kind), kind === "progress" ? "进度说明已保存。" : "评论已发送。");
  }

  async function deleteTask(id: string) {
    await perform(() => provider.deleteTask(id), "任务已删除。");
    setSelectedId(null);
  }

  async function saveSettings(patch: Pick<BoardSettings, "budget" | "agent_settings">) {
    try {
      await perform(() => provider.saveSettings(patch), "预算和 agent 设置已保存。");
      setSettingsOpen(false);
    } catch { /* 保留弹窗以便修正。 */ }
  }

  async function setSiteDisabled(disabled: boolean) {
    try {
      await perform(() => provider.setSiteDisabled(disabled), disabled ? "网站已紧急禁用，只有 owner 可以恢复。" : "网站已恢复，各角色权限已重新生效。");
      setSettingsOpen(false);
      setSelectedId(null);
      setFormTask(null);
    } catch { /* 保留当前状态并显示真实错误。 */ }
  }

  async function rotateOwnerPassword(currentPassword: string, newPassword: string) {
    setBusy(true);
    try { await provider.rotateOwnerPassword(currentPassword, newPassword); }
    catch (error) { setToast({ message: readableError(error), tone: "error" }); throw error; }
    finally { setBusy(false); }
  }

  function checkBoard() {
    if (!snapshot) return;
    const next = selectNextTask(snapshot.tasks, snapshot.settings.budget);
    if (!next) {
      setToast({ message: "没有同时满足信息完整、无需确认且不超过本轮预算的待处理任务。", tone: "error" });
      return;
    }
    void claimTask(next.id).then(() => setSelectedId(next.id)).catch(() => undefined);
  }

  const profiles = useMemo(() => new Map(snapshot?.profiles.map((profile) => [profile.id, profile]) ?? []), [snapshot]);
  const selectedTask = snapshot?.tasks.find((task) => task.id === selectedId) ?? null;
  const activeDragTask = snapshot?.tasks.find((task) => task.id === activeDragId) ?? null;

  const visibleTasks = useMemo(() => {
    if (!snapshot) return [];
    const normalizedKeyword = keyword.trim().toLowerCase();
    const priorityScore: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
    return snapshot.tasks.filter((task) => {
      if (showArchived ? !task.archived_at : task.archived_at) return false;
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (creator !== "all" && task.creator_id !== creator) return false;
      if (normalizedKeyword && !`${task.title} ${task.details} ${task.id}`.toLowerCase().includes(normalizedKeyword)) return false;
      return true;
    }).sort((a, b) => {
      if (sortMode === "priority") return priorityScore[a.priority] - priorityScore[b.priority] || new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (sortMode === "due") return (a.due_at ? new Date(a.due_at).getTime() : Number.MAX_SAFE_INTEGER) - (b.due_at ? new Date(b.due_at).getTime() : Number.MAX_SAFE_INTEGER);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [snapshot, keyword, creator, statusFilter, sortMode, showArchived]);

  async function dragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    if (!snapshot || !event.over) return;
    const id = String(event.active.id);
    const status = event.over.id as Status;
    const task = snapshot.tasks.find((item) => item.id === id);
    if (!task || !STATUS_ORDER.includes(status) || task.status === status || task.archived_at) return;
    if (status === "blocked" && !task.blocked_reason?.trim()) {
      setSelectedId(id);
      setToast({ message: "请先在任务详情中填写受阻原因，再保存为受阻。", tone: "error" });
      return;
    }
    if (status === "done" && !task.result?.trim()) {
      setSelectedId(id);
      setToast({ message: "请先填写真实完成结果，再保存为已完成。", tone: "error" });
      return;
    }
    const previous = snapshot;
    setSnapshot({ ...snapshot, tasks: snapshot.tasks.map((item) => item.id === id ? { ...item, status } : item) });
    setBusy(true);
    try {
      await provider.updateTask(id, { status });
      setSnapshot(await provider.load());
      setToast({ message: `已移动到“${STATUS_LABELS[status]}”并保存。`, tone: "success" });
    } catch (error) {
      setSnapshot(previous);
      setToast({ message: `${readableError(error)} 看板已恢复原状态。`, tone: "error" });
    } finally { setBusy(false); }
  }

  if (loading) return <LoadingScreen />;
  if (!session || !snapshot) return <><LoginScreen isDemo={isMockMode} onLogin={login} />{toast && <Toast {...toast} onClose={() => setToast(null)} />}</>;
  if (snapshot.settings.site_disabled && session.user.role !== "owner") {
    return <><SiteDisabled session={session} settings={snapshot.settings} busy={busy} onRefresh={() => refresh(false)} onLogout={logout} />{toast && <Toast {...toast} onClose={() => setToast(null)} />}</>;
  }

  const activeTasks = snapshot.tasks.filter((task) => !task.archived_at);
  const columns = statusFilter === "all" ? STATUS_ORDER : [statusFilter];
  const canCreate = session.user.role === "owner" || session.user.role === "master";

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-brand"><span className="brand-mark">F</span><div><strong>Flowboard</strong><span>私人任务看板</span></div>{isMockMode && <span className="demo-badge">本地演示</span>}</div>
        <div className="header-actions">
          <div className="budget-chip" title="owner 手动设置的本轮预算，不是真实 Kimi 剩余额度"><WalletCards size={17} /><span>本轮预算</span><strong>{snapshot.settings.budget}</strong></div>
          <div className="user-chip"><span className="avatar">{session.user.username.slice(0, 1).toUpperCase()}</span><div><strong>{session.user.username}</strong><span>{session.user.role === "owner" ? "最高管理员" : session.user.role === "agent" ? "任务执行者" : "优先级管理员"}</span></div></div>
          {(session.user.role === "owner" || session.user.role === "agent") && <button className="icon-button header-settings" type="button" onClick={() => setSettingsOpen(true)} aria-label={session.user.role === "owner" ? "工作空间设置" : "网站安全控制"}>{session.user.role === "owner" ? <Settings2 size={19} /> : <ShieldAlert size={19} />}</button>}
          <button className="icon-button" type="button" onClick={logout} disabled={busy} aria-label="退出登录"><LogOut size={19} /></button>
        </div>
      </header>

      <main className="board-main">
        <section className="board-heading">
          <div><p className="eyebrow">MY WORKSPACE</p><h1>{showArchived ? "已归档任务" : "任务看板"}</h1><p>{showArchived ? "查看和恢复已经归档的工作。" : "聚焦重要工作，让每一项任务都有明确进展。"}</p></div>
          <div className="board-actions">
            {session.user.role === "agent" && <button className="button button-agent" type="button" disabled={busy} onClick={checkBoard}><Sparkles size={17} />检查任务板</button>}
            <button className="button button-secondary refresh-button" type="button" disabled={busy} onClick={() => refresh()}><RefreshCw size={17} className={busy ? "rotating" : ""} /><span>刷新</span></button>
            {canCreate && <button className="button button-primary" type="button" onClick={() => setFormTask("new")}><Plus size={18} />新建任务</button>}
          </div>
        </section>

        {snapshot.settings.site_disabled && <section className="owner-disabled-banner" role="alert"><ShieldAlert size={20} /><div><strong>网站当前处于紧急禁用状态</strong><p>master 和 agent 无法读取或修改任务；你仍可管理数据并恢复网站。</p></div><button className="button button-primary" type="button" disabled={busy} onClick={() => void setSiteDisabled(false)}>恢复网站</button></section>}

        <section className="stats-row" aria-label="任务统计">
          <div><span className="stat-icon stat-total"><LayoutDashboard size={18} /></span><p>全部任务<strong>{activeTasks.length}</strong></p></div>
          <div><span className="stat-icon stat-progress"><RefreshCw size={18} /></span><p>进行中<strong>{activeTasks.filter((task) => task.status === "in_progress").length}</strong></p></div>
          <div><span className="stat-icon stat-blocked"><CircleAlert size={18} /></span><p>受阻<strong>{activeTasks.filter((task) => task.status === "blocked").length}</strong></p></div>
          <div><span className="stat-icon stat-done"><CheckCircle2 size={18} /></span><p>已完成<strong>{activeTasks.filter((task) => task.status === "done").length}</strong></p></div>
        </section>

        <section className="filter-bar" aria-label="任务筛选">
          <div className="search-box"><Search size={17} /><input aria-label="搜索任务" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索标题或任务内容…" /></div>
          <div className="filter-control"><ListFilter size={16} /><select aria-label="按状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as Status | "all")}><option value="all">全部状态</option>{STATUS_ORDER.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}</select><ChevronDown size={14} /></div>
          <div className="filter-control"><Filter size={16} /><select aria-label="按发布人筛选" value={creator} onChange={(event) => setCreator(event.target.value)}><option value="all">全部发布人</option>{snapshot.profiles.filter((profile) => profile.role !== "agent").map((profile) => <option value={profile.id} key={profile.id}>{profile.username}</option>)}</select><ChevronDown size={14} /></div>
          <div className="filter-control"><ArrowDownUp size={16} /><select aria-label="任务排序" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}><option value="priority">按优先级</option><option value="due">按截止时间</option><option value="created">按创建时间</option></select><ChevronDown size={14} /></div>
          {session.user.role === "owner" && <button className={`archive-toggle ${showArchived ? "active" : ""}`} type="button" onClick={() => setShowArchived((value) => !value)}><Archive size={16} />{showArchived ? "返回看板" : "归档"}</button>}
        </section>

        {visibleTasks.length === 0 && activeTasks.length > 0 && <div className="filter-empty"><ClipboardCheck size={24} /><strong>没有符合当前筛选条件的任务</strong><button type="button" onClick={() => { setKeyword(""); setCreator("all"); setStatusFilter("all"); }}>清除筛选</button></div>}

        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={(event: DragStartEvent) => setActiveDragId(String(event.active.id))} onDragCancel={() => setActiveDragId(null)} onDragEnd={dragEnd}>
          <section className={`board-grid ${columns.length === 1 ? "single-column" : ""}`} aria-label="四列任务看板">
            {columns.map((status) => <BoardColumn key={status} status={status} tasks={visibleTasks.filter((task) => task.status === status)} profiles={profiles} session={session} onOpen={setSelectedId} />)}
          </section>
          <DragOverlay>{activeDragTask && <TaskCard task={activeDragTask} profiles={profiles} draggable={false} onOpen={() => undefined} overlay />}</DragOverlay>
        </DndContext>
        <footer className="board-footer"><span><span className="connection-dot" />{isMockMode ? "演示数据仅保存在当前浏览器" : "Supabase Auth 与 RLS 权限保护"}</span><span>最后核对：{new Date(snapshot.settings.updated_at).toLocaleString("zh-CN")}</span></footer>
      </main>

      {selectedTask && <TaskDetails key={selectedTask.id} task={selectedTask} snapshot={snapshot} session={session} busy={busy} onClose={() => setSelectedId(null)} onEdit={() => setFormTask(selectedTask)} onUpdate={updateTask} onClaim={claimTask} onComment={addComment} onDelete={deleteTask} />}
      {formTask && <TaskForm task={formTask === "new" ? undefined : formTask} busy={busy} onClose={() => setFormTask(null)} onSubmit={submitTask} />}
      {settingsOpen && <SettingsDialog role={session.user.role} settings={snapshot.settings} busy={busy} onClose={() => setSettingsOpen(false)} onSave={saveSettings} onSetSiteDisabled={setSiteDisabled} onRotateOwnerPassword={rotateOwnerPassword} />}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}

function BoardColumn({ status, tasks, profiles, session, onOpen }: {
  status: Status;
  tasks: Task[];
  profiles: Map<string, import("@/lib/types").Profile>;
  session: Session;
  onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div className={`board-column column-${status} ${isOver ? "is-over" : ""}`} ref={setNodeRef}>
      <header className="column-header"><div><span className="column-dot" /><h2>{STATUS_LABELS[status]}</h2><span className="column-count">{tasks.length}</span></div><span className="column-caption">{status === "pending" ? "等待认领" : status === "in_progress" ? "正在执行" : status === "blocked" ? "需要协助" : "交付完成"}</span></header>
      <div className="column-cards">
        {tasks.length ? tasks.map((task) => <TaskCard key={task.id} task={task} profiles={profiles} draggable={!task.archived_at && (session.user.role === "owner" || (session.user.role === "agent" && task.assignee_id === session.user.id))} onOpen={() => onOpen(task.id)} />) : <div className="column-empty"><CheckCircle2 size={23} /><p>{status === "done" ? "完成的任务会出现在这里" : "暂无任务"}</p></div>}
      </div>
    </div>
  );
}
