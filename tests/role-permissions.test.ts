import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mockProvider } from "../src/lib/mock-provider";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
beforeEach(() => storage.clear());

async function login(username: string) {
  await mockProvider.signIn(username, "local-role-test");
}

test("master 可调整他人任务优先级，但不能改标题或执行状态", async () => {
  await login("master");
  const changed = await mockProvider.updateTask("demo-task-1", { priority: "low" });
  assert.equal(changed.priority, "low");
  await assert.rejects(mockProvider.updateTask("demo-task-1", { title: "越权标题" }), /只能修改优先级/);
  await assert.rejects(mockProvider.updateTask("demo-task-1", { status: "done" }), /只能修改优先级/);
  assert.equal((await mockProvider.load()).tasks.find((task) => task.id === "demo-task-1")?.title, "整理本周任务执行摘要");
});

test("master 仍可编辑自己任务的基本字段，但不能改执行状态", async () => {
  await login("master");
  const changed = await mockProvider.updateTask("demo-task-2", { title: "master 已编辑", priority: "high" });
  assert.equal(changed.title, "master 已编辑");
  assert.equal(changed.priority, "high");
  await assert.rejects(mockProvider.updateTask("demo-task-2", { status: "done" }), /权限/);
});

test("agent 没有密码轮换权限，owner 的测试轮换可执行", async () => {
  await login("agent");
  await assert.rejects(mockProvider.rotateOwnerPassword("old-password", "new-password-123"), /只有 owner/);
  await mockProvider.signOut();
  await login("owner");
  await assert.doesNotReject(mockProvider.rotateOwnerPassword("old-password", "new-password-123"));
});

test("agent 可禁用但不能恢复；禁用后非 owner 无法读取或写入任务", async () => {
  await login("agent");
  const disabled = await mockProvider.setSiteDisabled(true);
  assert.equal(disabled.site_disabled, true);
  assert.equal((await mockProvider.load()).tasks.length, 0);
  await assert.rejects(mockProvider.setSiteDisabled(false), /只有 owner/);
  await assert.rejects(mockProvider.addComment("demo-task-1", "禁用期间越权评论", "comment"), /网站已禁用/);
  await mockProvider.signOut();

  await login("master");
  assert.equal((await mockProvider.load()).tasks.length, 0);
  await assert.rejects(mockProvider.updateTask("demo-task-1", { priority: "low" }), /网站已禁用/);
  await mockProvider.signOut();

  await login("owner");
  assert.ok((await mockProvider.load()).tasks.length > 0);
  const restored = await mockProvider.setSiteDisabled(false);
  assert.equal(restored.site_disabled, false);
  assert.equal(restored.disabled_by, null);
  assert.equal(restored.disabled_at, null);
});

test("master 不能禁用网站或修改系统设置", async () => {
  await login("master");
  await assert.rejects(mockProvider.setSiteDisabled(true), /只有 owner 或 agent/);
  const settings = (await mockProvider.load()).settings;
  await assert.rejects(mockProvider.saveSettings({ budget: 99, agent_settings: settings.agent_settings }), /只有 owner/);
});
