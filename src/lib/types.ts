export type Role = "owner" | "master" | "agent";
export type Status = "pending" | "in_progress" | "blocked" | "done";
export type Priority = "high" | "medium" | "low";

export interface Profile {
  id: string;
  username: string;
  role: Role;
}

export interface Session {
  user: Profile;
  isDemo: boolean;
}

export interface Task {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  status: Status;
  due_at: string | null;
  estimated_cost: number;
  deliverable_type: string;
  creator_id: string;
  assignee_id: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  result: string | null;
  delivery_url: string | null;
  blocked_reason: string | null;
  needs_confirmation: boolean;
  archived_at: string | null;
}

export interface TaskInput {
  title: string;
  details: string;
  priority: Priority;
  due_at: string | null;
  estimated_cost: number;
  deliverable_type: string;
  needs_confirmation: boolean;
}

export interface Comment {
  id: string;
  task_id: string;
  author_id: string;
  body: string;
  kind: "comment" | "progress";
  created_at: string;
}

export interface TaskEvent {
  id: string;
  task_id: string;
  actor_id: string | null;
  action: string;
  from_status: Status | null;
  to_status: Status | null;
  note: string | null;
  created_at: string;
}

export interface BoardSettings {
  id: number;
  budget: number;
  agent_settings: {
    instructions: string;
    auto_claim: boolean;
  };
  updated_by: string | null;
  updated_at: string;
  site_disabled: boolean;
  disabled_by: string | null;
  disabled_at: string | null;
}

export interface BoardSnapshot {
  tasks: Task[];
  profiles: Profile[];
  comments: Comment[];
  events: TaskEvent[];
  settings: BoardSettings;
}

export interface DataProvider {
  getSession(): Promise<Session | null>;
  onAuthChange(callback: () => void): () => void;
  signIn(username: string, password: string): Promise<Session>;
  signOut(): Promise<void>;
  load(): Promise<BoardSnapshot>;
  createTask(input: TaskInput): Promise<Task>;
  updateTask(id: string, patch: Partial<Task>): Promise<Task>;
  claimTask(id: string): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  addComment(taskId: string, body: string, kind: Comment["kind"]): Promise<Comment>;
  saveSettings(patch: Pick<BoardSettings, "budget" | "agent_settings">): Promise<BoardSettings>;
  setSiteDisabled(disabled: boolean): Promise<BoardSettings>;
  rotateOwnerPassword(currentPassword: string, newPassword: string): Promise<void>;
}
