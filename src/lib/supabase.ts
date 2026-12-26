import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isMockMode = process.env.NEXT_PUBLIC_DATA_MODE === "mock";
export const hasSupabaseConfig = Boolean(url && anonKey);

export const supabase = hasSupabaseConfig
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export function requireSupabase() {
  if (!supabase) throw new Error("尚未配置 Supabase 公开连接信息，请先完成部署配置。");
  return supabase;
}

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@task-board.internal`;
}
