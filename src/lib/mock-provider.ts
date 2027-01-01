import type {
  BoardSettings,
  BoardSnapshot,
  Comment,
  DataProvider,
  Profile,
  Session,
  Task,
  TaskEvent,
  TaskInput,
} from "./types";

const DATA_KEY = "private-task-board.demo.data.v2";
const SESSION_KEY = "private-task-board.demo.session.v2";
const profiles: Profile[] = [
  { id: "demo-owner", username: "owner", role: "owner" },
  { id: "demo-agent", username: "agent", role: "agent" },
  { id: "demo-master", username: "master", role: "master" },
];

function isoOffset(days: number, hours = 0): string {
  return new Date(Date.now() + days * 86_400_000 + hours * 3_600_000).toISOString();
}

function seed(): BoardSnapshot {
  const created = isoOffset(-2);
  const tasks: Task[] = [
    {
      id: "demo-task-1", title: "整理本周任务执行摘要", details: "汇总本周已完成事项、受阻原因和下周建议，输出一页中文摘要。",
      priority: "high", status: "pending", due_at: isoOffset(1, 4), estimated_cost: 12,
      deliverable_type: "Markdown 摘要", creator_id: "demo-owner", assignee_id: null, created_at: created,
      started_at: null, completed_at: null, result: null, delivery_url: null, blocked_reason: null,
      needs_confirmation: false, archived_at: null,
    },
    {
      id: "demo-task-2", title: "检查移动端新建任务流程", details: "在手机尺寸下验证登录、新建任务、编辑和状态修改，记录实际结果。",
      priority: "medium", status: "in_progress", due_at: isoOffset(2), estimated_cost: 18,
      deliverable_type: "验收记录", creator_id: "demo-master", assignee_id: "demo-agent", created_at: isoOffset(-1),
      started_at: isoOffset(0, -2), completed_at: null, result: null, delivery_url: null, blocked_reason: null,
      needs_confirmation: false, archived_at: null,
    },
    {
      id: "demo-task-3", title: "补充外部平台授权", details: "等待 owner 确认目标账号和可见范围后再继续，不执行任何公开发布。",
      priority: "high", status: "blocked", due_at: isoOffset(3), estimated_cost: 5,
      deliverable_type: "授权确认记录", creator_id: "demo-owner", assignee_id: "demo-agent", created_at: isoOffset(-3),
      started_at: isoOffset(-1), completed_at: null, result: null, delivery_url: null,
      blocked_reason: "缺少 owner 对目标账号与公开范围的明确确认。", needs_confirmation: true, archived_at: null,
    },
    {
      id: "demo-task-4", title: "建立任务字段验收清单", details: "逐项核对任务字段、状态时间与交付信息，形成可复用清单。",
      priority: "low", status: "done", due_at: isoOffset(-1), estimated_cost: 8,
      deliverable_type: "核对清单", creator_id: "demo-owner", assignee_id: "demo-agent", created_at: isoOffset(-4),
      started_at: isoOffset(-3), completed_at: isoOffset(-2), result: "已完成 15 个字段及状态时间核对，清单已保存。",
      delivery_url: "https://example.com/demo-delivery", blocked_reason: null, needs_confirmation: false, archived_at: null,
    },
  ];
  return {
    tasks,
    profiles,
    comments: [
      { id: "demo-comment-1", task_id: "demo-task-2", author_id: "demo-agent", body: "已完成桌面流程，正在核对窄屏表单与拖动替代操作。", kind: "progress", created_at: isoOffset(0, -1) },
      { id: "demo-comment-2", task_id: "demo-task-1", author_id: "demo-master", body: "摘要中请单独列出仍需人工决定的事项。", kind: "comment", created_at: isoOffset(0, -3) },
    ],
    events: tasks.map((task, index) => ({
      id: `demo-event-${index}`, task_id: task.id, actor_id: task.creator_id, action: "创建任务",
      from_status: null, to_status: task.status, note: null, created_at: task.created_at,
    })),
    settings: { id: 1, budget: 40, agent_settings: { instructions: "只认领信息完整且无需人工确认的任务；完成前必须填写真实交付结果。", auto_claim: false }, updated_by: "demo-owner", updated_at: created, site_disabled: false, disabled_by: null, disabled_at: null },
  };
}

function readData(): BoardSnapshot {
  const raw = localStorage.getItem(DATA_KEY);
  if (!raw) {
    const initial = seed();
    localStorage.setItem(DATA_KEY, JSON.stringify(initial));
    return initial;
  }
  return JSON.parse(raw) as BoardSnapshot;
}

function writeData(data: BoardSnapshot) {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
}

function session(): Session {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) throw new Error("请先登录。");
  const user = JSON.parse(raw) as Profile;
  return { user, isDemo: true };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertSiteWritable(data: BoardSnapshot, user: Profile) {
  assert(!data.settings.site_disabled || user.role === "owner", "网站已禁用，只有 owner 可以恢复或继续管理。");
}

function addEvent(data: BoardSnapshot, task: Task, actorId: string, action: string, from: Task["status"] | null, note?: string) {
  const event: TaskEvent = {
    id: crypto.randomUUID(), task_id: task.id, actor_id: actorId, action,
    from_status: from, to_status: task.status, note: note ?? null, created_at: new Date().toISOString(),
  };
  data.events.unshift(event);
}

export const mockProvider: DataProvider = {
  async getSession() {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? { user: JSON.parse(raw) as Profile, isDemo: true } : null;
  },
  onAuthChange() { return () => undefined; },
  async signIn(username, password) {
    const user = profiles.find((profile) => profile.username === username.trim().toLowerCase());
    assert(user, "本地演示仅支持 owner、agent、master 三个身份。");
    assert(password.length > 0, "请输入任意非空演示密码。");
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    readData();
    return { user, isDemo: true };
  },
  async signOut() { localStorage.removeItem(SESSION_KEY); },
  async load() {
    const { user } = session();
    const data = readData();
    if (data.settings.site_disabled && user.role !== "owner") {
      return structuredClone({ ...data, tasks: [], profiles: [user], comments: [], events: [] });
    }
    return structuredClone(data);
  },
  async createTask(input: TaskInput) {
    const { user } = session();
    assert(user.role !== "agent", "agent 不能发布任务。");
    const data = readData();
    assertSiteWritable(data, user);
    const task: Task = {
      id: crypto.randomUUID(), ...input, title: input.title.trim(), details: input.details.trim(),
      deliverable_type: input.deliverable_type.trim(), due_at: input.due_at ? new Date(input.due_at).toISOString() : null,
      status: "pending", creator_id: user.id, assignee_id: null, created_at: new Date().toISOString(),
      started_at: null, completed_at: null, result: null, delivery_url: null, blocked_reason: null, archived_at: null,
    };
    data.tasks.unshift(task);
    addEvent(data, task, user.id, "创建任务", null);
    writeData(data);
    return task;
  },
  async updateTask(id, patch) {
    const { user } = session();
    const data = readData();
    assertSiteWritable(data, user);
    const task = data.tasks.find((item) => item.id === id);
    assert(task, "任务不存在或已被移除。");
    const allowedForMaster = ["title", "details", "priority", "due_at", "estimated_cost", "deliverable_type", "needs_confirmation"];
    const allowedForAgent = ["status", "result", "delivery_url", "blocked_reason", "started_at", "completed_at"];
    if (user.role === "master") {
      const keys = Object.keys(patch);
      if (task.creator_id === user.id) assert(keys.every((key) => allowedForMaster.includes(key)), "没有修改这些字段的权限。");
      else assert(keys.length > 0 && keys.every((key) => key === "priority"), "master 对他人任务只能修改优先级。");
    }
    if (user.role === "agent") {
      assert(task.assignee_id === user.id, "请先认领任务，再更新执行状态。");
      assert(Object.keys(patch).every((key) => allowedForAgent.includes(key)), "agent 只能更新执行字段。");
    }
    const from = task.status;
    const next = { ...task, ...patch };
    if (next.due_at) next.due_at = new Date(next.due_at).toISOString();
    if (next.status === "done") {
      assert(next.result?.trim(), "标记完成前必须填写真实完成结果。");
      next.completed_at = next.completed_at ?? new Date().toISOString();
    } else {
      next.completed_at = null;
    }
    if (next.status === "blocked") assert(next.blocked_reason?.trim(), "标记受阻前必须填写具体原因。");
    if (next.status === "in_progress") next.started_at = next.started_at ?? new Date().toISOString();
    Object.assign(task, next);
    addEvent(data, task, user.id, from === task.status ? "更新任务" : "更新状态", from, patch.result ?? patch.blocked_reason ?? undefined);
    writeData(data);
    return structuredClone(task);
  },
  async claimTask(id) {
    const { user } = session();
    assert(user.role === "agent", "只有 agent 可以认领任务。");
    const data = readData();
    assertSiteWritable(data, user);
    const task = data.tasks.find((item) => item.id === id);
    assert(task && task.status === "pending" && !task.assignee_id, "任务已被认领或状态已变化，请刷新看板。");
    const from = task.status;
    task.assignee_id = user.id;
    task.status = "in_progress";
    task.started_at = new Date().toISOString();
    addEvent(data, task, user.id, "认领任务", from);
    writeData(data);
    return structuredClone(task);
  },
  async deleteTask(id) {
    const { user } = session();
    assert(user.role === "owner", "只有 owner 可以删除任务。");
    const data = readData();
    assertSiteWritable(data, user);
    assert(data.tasks.some((task) => task.id === id), "任务不存在。");
    data.tasks = data.tasks.filter((task) => task.id !== id);
    data.comments = data.comments.filter((comment) => comment.task_id !== id);
    data.events = data.events.filter((event) => event.task_id !== id);
    writeData(data);
  },
  async addComment(taskId, body, kind) {
    const { user } = session();
    const data = readData();
    assertSiteWritable(data, user);
    assert(data.tasks.some((task) => task.id === taskId), "任务不存在。");
    assert(body.trim(), "内容不能为空。");
    const comment: Comment = { id: crypto.randomUUID(), task_id: taskId, author_id: user.id, body: body.trim(), kind, created_at: new Date().toISOString() };
    data.comments.unshift(comment);
    writeData(data);
    return comment;
  },
  async saveSettings(patch) {
    const { user } = session();
    assert(user.role === "owner", "只有 owner 可以修改系统设置。");
    assert(Number.isFinite(patch.budget) && patch.budget >= 0, "预算必须是非负数字。");
    const data = readData();
    data.settings = { ...data.settings, ...patch, updated_by: user.id, updated_at: new Date().toISOString() };
    writeData(data);
    return structuredClone(data.settings);
  },
  async setSiteDisabled(disabled) {
    const { user } = session();
    assert(user.role === "owner" || user.role === "agent", "只有 owner 或 agent 可以禁用网站。");
    assert(disabled || user.role === "owner", "只有 owner 可以恢复网站。");
    const data = readData();
    data.settings = {
      ...data.settings,
      site_disabled: disabled,
      disabled_by: disabled ? user.id : null,
      disabled_at: disabled ? new Date().toISOString() : null,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    };
    writeData(data);
    return structuredClone(data.settings);
  },
  async rotateOwnerPassword(currentPassword, newPassword) {
    const { user } = session();
    assert(user.role === "owner" && user.username === "owner", "只有 owner 本人可以轮换 owner 密码。");
    assert(currentPassword.length > 0, "请输入当前密码。");
    assert(newPassword.length >= 12, "新密码至少需要 12 个字符。");
    assert(currentPassword !== newPassword, "新密码不能与当前密码相同。");
  },
};
