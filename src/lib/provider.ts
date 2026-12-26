import type { DataProvider } from "./types";
import { isMockMode } from "./supabase";
import { mockProvider } from "./mock-provider";
import { supabaseProvider } from "./supabase-provider";

export function getProvider(): DataProvider {
  return isMockMode ? mockProvider : supabaseProvider;
}

export function readableError(error: unknown): string {
  if (error instanceof Error) {
    if (error.message.includes("Failed to fetch")) return "网络连接失败，修改未保存，请检查后重试。";
    return error.message;
  }
  return "操作失败，修改未保存，请重试。";
}
