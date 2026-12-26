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
import { requireSupabase, usernameToEmail } from "./supabase";

async function currentSession(): Promise<Session | null> {
  const client = requireSupabase();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) return null;
  const { data: profile, error } = await client.from("profiles").select("id,username,role").eq("id", authData.user.id).single();
  if (error) throw new Error(`无法读取当前账户权限：${error.message}`);
  return { user: profile as Profile, isDemo: false };
}

async function requiredSession(): Promise<Session> {
  const current = await currentSession();
  if (!current) throw new Error("登录已失效，请重新登录。");
  return current;
}

export const supabaseProvider: DataProvider = {
  getSession: currentSession,
  onAuthChange(callback) {
    const client = requireSupabase();
    const { data } = client.auth.onAuthStateChange(() => {
      setTimeout(callback, 0);
    });
    return () => data.subscription.unsubscribe();
  },
  async signIn(username, password) {
    const client = requireSupabase();
    const normalized = username.trim().toLowerCase();
    if (!/^(owner|agent|member)$/.test(normalized)) throw new Error("用户名不存在。");
    const { error } = await client.auth.signInWithPassword({ email: usernameToEmail(normalized), password });
    if (error) throw new Error("用户名或密码错误，或账户尚未初始化。");
    const current = await requiredSession();
    return current;
  },
  async signOut() {
    const { error } = await requireSupabase().auth.signOut();
    if (error) throw new Error(error.message);
  },
  async load(): Promise<BoardSnapshot> {
    await requiredSession();
    const client = requireSupabase();
    const [tasks, profiles, comments, events, settings] = await Promise.all([
      client.from("tasks").select("*").order("created_at", { ascending: false }),
      client.from("profiles").select("id,username,role"),
      client.from("comments").select("*").order("created_at", { ascending: false }),
      client.from("task_events").select("*").order("created_at", { ascending: false }),
      client.from("settings").select("*").eq("id", 1).single(),
    ]);
    const failure = [tasks, profiles, comments, events, settings].find((result) => result.error);
    if (failure?.error) throw new Error(`读取看板失败：${failure.error.message}`);
    return {
      tasks: (tasks.data ?? []) as Task[],
      profiles: (profiles.data ?? []) as Profile[],
      comments: (comments.data ?? []) as Comment[],
      events: (events.data ?? []) as TaskEvent[],
      settings: settings.data as BoardSettings,
    };
  },
  async createTask(input: TaskInput) {
    const { user } = await requiredSession();
    const { data, error } = await requireSupabase().from("tasks").insert({
      ...input,
      due_at: input.due_at ? new Date(input.due_at).toISOString() : null,
      creator_id: user.id,
      status: "pending",
    }).select().single();
    if (error) throw new Error(`新建失败：${error.message}`);
    return data as Task;
  },
  async updateTask(id, patch) {
    await requiredSession();
    const normalized = { ...patch };
    if (normalized.due_at) normalized.due_at = new Date(normalized.due_at).toISOString();
    if (normalized.status === "in_progress") normalized.started_at = new Date().toISOString();
    if (normalized.status === "done") normalized.completed_at = new Date().toISOString();
    if (normalized.status && normalized.status !== "done") normalized.completed_at = null;
    const { data, error } = await requireSupabase().from("tasks").update(normalized).eq("id", id).select().single();
    if (error) throw new Error(`保存失败：${error.message}`);
    return data as Task;
  },
  async claimTask(id) {
    const { user } = await requiredSession();
    const { data, error } = await requireSupabase().from("tasks").update({
      status: "in_progress", assignee_id: user.id, started_at: new Date().toISOString(),
    }).eq("id", id).eq("status", "pending").is("assignee_id", null).select().maybeSingle();
    if (error) throw new Error(`认领失败：${error.message}`);
    if (!data) throw new Error("任务已被认领或状态已变化，请刷新看板。");
    return data as Task;
  },
  async deleteTask(id) {
    await requiredSession();
    const { error } = await requireSupabase().from("tasks").delete().eq("id", id);
    if (error) throw new Error(`删除失败：${error.message}`);
  },
  async addComment(taskId, body, kind) {
    const { user } = await requiredSession();
    const { data, error } = await requireSupabase().from("comments").insert({ task_id: taskId, author_id: user.id, body: body.trim(), kind }).select().single();
    if (error) throw new Error(`发送失败：${error.message}`);
    return data as Comment;
  },
  async saveSettings(patch) {
    const { user } = await requiredSession();
    const { data, error } = await requireSupabase().from("settings").update({
      ...patch, updated_by: user.id, updated_at: new Date().toISOString(),
    }).eq("id", 1).select().single();
    if (error) throw new Error(`设置保存失败：${error.message}`);
    return data as BoardSettings;
  },
};
