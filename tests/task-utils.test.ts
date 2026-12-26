import test from "node:test";
import assert from "node:assert/strict";
import { selectNextTask, taskIsActionable } from "../src/lib/task-utils";
import type { Task } from "../src/lib/types";

function task(patch: Partial<Task>): Task {
  return {
    id: crypto.randomUUID(), title: "真实任务", details: "完整输入和验收标准", priority: "medium", status: "pending",
    due_at: null, estimated_cost: 5, deliverable_type: "报告", creator_id: "owner", assignee_id: null,
    created_at: "2026-01-01T00:00:00Z", started_at: null, completed_at: null, result: null,
    delivery_url: null, blocked_reason: null, needs_confirmation: false, archived_at: null, ...patch,
  };
}

test("agent 选择高优先级、预算内的待处理任务", () => {
  const selected = selectNextTask([
    task({ id: "low", priority: "low", estimated_cost: 1 }),
    task({ id: "expensive", priority: "high", estimated_cost: 30 }),
    task({ id: "high", priority: "high", estimated_cost: 10 }),
  ], 12);
  assert.equal(selected?.id, "high");
});

test("排除信息不完整、已认领、需确认和已归档任务", () => {
  const candidates = [
    task({ id: "incomplete", details: "" }),
    task({ id: "claimed", assignee_id: "agent" }),
    task({ id: "confirmation", needs_confirmation: true }),
    task({ id: "archived", archived_at: "2026-01-02T00:00:00Z" }),
    task({ id: "valid" }),
  ];
  assert.equal(selectNextTask(candidates, 20)?.id, "valid");
  assert.equal(taskIsActionable(candidates[0]), false);
});

test("同优先级按更早截止时间选择，无截止日期排后", () => {
  const selected = selectNextTask([
    task({ id: "later", priority: "high", due_at: "2026-02-02T00:00:00Z" }),
    task({ id: "none", priority: "high" }),
    task({ id: "first", priority: "high", due_at: "2026-02-01T00:00:00Z" }),
  ], 20);
  assert.equal(selected?.id, "first");
});

test("没有预算内任务时返回 null", () => {
  assert.equal(selectNextTask([task({ estimated_cost: 11 })], 10), null);
});
