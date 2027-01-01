import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const baseURL = "http://127.0.0.1:4173";
const issues = [];
const checks = [];
await mkdir("verification", { recursive: true });

function watch(page, name) {
  page.on("pageerror", (error) => issues.push(`${name} pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") issues.push(`${name} console: ${message.text()}`); });
  page.on("response", (response) => { if (response.status() >= 400) issues.push(`${name} HTTP ${response.status()}: ${response.url()}`); });
  page.on("requestfailed", (request) => issues.push(`${name} request failed: ${request.url()} ${request.failure()?.errorText}`));
}

async function login(page, username) {
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill("local-ui-check");
  await page.getByRole("button", { name: "进入看板" }).click();
  await expect(page.getByRole("heading", { name: "任务看板", exact: true })).toBeVisible();
}

async function logout(page) {
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page.getByRole("heading", { name: "登录任务看板" })).toBeVisible();
}

async function createTask(page, { title, priority = "高优先级", cost = "5", due = "2020-01-01T00:00" }) {
  await page.getByRole("button", { name: "新建任务", exact: true }).click();
  await page.locator("#task-title").fill(title);
  await page.locator("#task-details").fill("这是浏览器验收任务：输入完整，验收标准为实际状态、字段与刷新后的持久化结果一致。");
  await page.locator("#task-priority").selectOption({ label: priority });
  await page.locator("#task-cost").fill(cost);
  await page.locator("#task-deliverable").fill("浏览器验收记录");
  await page.locator("#task-due").fill(due);
  await page.getByRole("button", { name: "发布任务", exact: true }).click();
  await expect(page.getByRole("button", { name: `查看任务：${title}`, exact: true })).toBeVisible();
}

async function openTask(page, title) {
  await page.getByRole("button", { name: `查看任务：${title}`, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

async function closeDialog(page) {
  await page.getByRole("button", { name: "关闭弹窗" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function closeToast(page) {
  const button = page.getByRole("button", { name: "关闭提示" });
  if (await button.count()) await button.click();
}

async function dragCard(page, title, targetStatus) {
  const source = page.getByRole("button", { name: `查看任务：${title}`, exact: true });
  const target = page.locator(`.column-${targetStatus}`);
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error(`无法取得拖动坐标：${title} -> ${targetStatus}`);
  await page.mouse.move(from.x + from.width / 2, from.y + 50);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 100, { steps: 18 });
  await page.mouse.up();
}

const localEdge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const executablePath = process.env.BROWSER_EXECUTABLE_PATH || (existsSync(localEdge) ? localEdge : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "zh-CN" });
  await context.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (window.__failTaskSave && key.includes("demo.data")) throw new DOMException("模拟写入失败", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  const page = await context.newPage();
  watch(page, "desktop");
  await page.goto(baseURL, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "登录任务看板" })).toBeVisible();
  await expect(page.getByText("整理本周任务执行摘要")).toHaveCount(0);
  await page.screenshot({ path: "verification/login-desktop.png", fullPage: true });
  checks.push("未登录仅显示登录页，不显示任务内容");

  await login(page, "owner");
  await expect(page.locator(".board-column")).toHaveCount(4);
  await page.getByRole("button", { name: "工作空间设置" }).click();
  await page.locator("#budget").fill("5");
  await page.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(page.locator(".budget-chip strong")).toHaveText("5");
  await page.getByRole("button", { name: "工作空间设置" }).click();
  await page.locator("#owner-current-password").fill("local-ui-check");
  await page.locator("#owner-new-password").fill("new-owner-password-123");
  await page.locator("#owner-confirm-password").fill("new-owner-password-123");
  await page.getByRole("button", { name: "验证并轮换密码" }).click();
  await expect(page.getByText("owner 密码已轮换，其他登录会话已注销。请妥善保存新密码。")).toBeVisible();
  await closeDialog(page);
  checks.push("owner 密码轮换入口、当前密码校验和测试模式轮换反馈");
  await createTask(page, { title: "验收-Owner任务", cost: "5" });
  await createTask(page, { title: "验收-拖动任务", priority: "低优先级", cost: "1", due: "" });
  await closeToast(page);
  await page.getByRole("textbox", { name: "搜索任务" }).fill("Owner任务");
  await expect(page.locator(".task-card")).toHaveCount(1);
  await page.getByRole("textbox", { name: "搜索任务" }).fill("");
  await page.getByLabel("按状态筛选").selectOption("done");
  await expect(page.locator(".board-column")).toHaveCount(1);
  await page.getByLabel("按状态筛选").selectOption("all");
  await page.getByLabel("按发布人筛选").selectOption({ label: "master" });
  await expect(page.getByText("验收-Owner任务", { exact: true })).toHaveCount(0);
  await page.getByLabel("按发布人筛选").selectOption("all");
  await page.getByLabel("任务排序").selectOption("due");
  await page.getByLabel("任务排序").selectOption("priority");
  await page.screenshot({ path: "verification/desktop-board.png", fullPage: true });
  checks.push("owner 登录、修改预算、发布任务、四列桌面看板、关键词/状态/发布人筛选与排序");

  await logout(page);
  await login(page, "master");
  await expect(page.getByRole("button", { name: "工作空间设置" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "检查任务板" })).toHaveCount(0);
  await createTask(page, { title: "验收-Master任务", priority: "中优先级", cost: "4" });
  await openTask(page, "验收-Master任务");
  await page.getByRole("button", { name: "编辑任务", exact: true }).click();
  await page.locator("#task-title").fill("验收-Master任务-已编辑");
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "验收-Master任务-已编辑" })).toBeVisible();
  await page.getByLabel("评论内容").fill("master 的评论已实际保存。");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(page.getByText("master 的评论已实际保存。")).toBeVisible();
  await closeDialog(page);
  await openTask(page, "验收-Owner任务");
  await expect(page.getByRole("button", { name: "编辑任务", exact: true })).toHaveCount(0);
  await expect(page.locator("#execution-status")).toHaveCount(0);
  await page.getByLabel("调整任务优先级").selectOption("medium");
  await expect(page.locator(".detail-meta .priority")).toHaveText("中优先级");
  await closeToast(page);
  await closeDialog(page);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "查看任务：验收-Master任务-已编辑", exact: true })).toBeVisible();
  checks.push("master 发布、编辑自己任务、评论、调整他人任务优先级、刷新持久化；无预算和 agent 设置权限");

  await logout(page);
  await login(page, "agent");
  await expect(page.getByRole("button", { name: "新建任务", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "检查任务板" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "验收-Owner任务" })).toBeVisible();
  await page.locator("#execution-status").selectOption("done");
  await page.getByRole("button", { name: "保存执行结果" }).click();
  await expect(page.getByText("请填写真实完成结果后再标记完成。")).toBeVisible();
  await page.locator("#execution-result").fill("已实际完成 owner 任务的浏览器验收，结果由自动化操作核对。");
  await page.getByRole("button", { name: "保存执行结果" }).click();
  await expect(page.locator(".status-pill")).toHaveText("已完成");
  await page.getByRole("button", { name: "进度说明", exact: true }).click();
  await page.getByLabel("评论内容").fill("agent 已完成并核对交付结果。");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(page.getByText("agent 已完成并核对交付结果。")).toBeVisible();
  await closeDialog(page);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator(".column-done").getByText("验收-Owner任务", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "检查任务板" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "验收-Master任务-已编辑" })).toBeVisible();
  await page.locator("#execution-status").selectOption("blocked");
  await page.getByRole("button", { name: "保存执行结果" }).click();
  await expect(page.getByText("请写明缺少的资料、权限或决定。")).toBeVisible();
  await page.locator("#execution-blocked").fill("等待 owner 提供验收所需的明确确认，未执行高风险操作。");
  await page.getByRole("button", { name: "保存执行结果" }).click();
  await expect(page.locator(".status-pill")).toHaveText("受阻");
  await closeDialog(page);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator(".column-blocked").getByText("验收-Master任务-已编辑", { exact: true })).toBeVisible();
  checks.push("agent 按预算选择并认领 owner/master 任务；完成结果、进度、受阻原因与刷新持久化");

  await logout(page);
  await login(page, "owner");
  await closeToast(page);
  await openTask(page, "验收-Owner任务");
  await page.getByRole("button", { name: "归档任务", exact: true }).click();
  await closeDialog(page);
  await expect(page.getByRole("button", { name: "查看任务：验收-Owner任务", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "归档", exact: true }).click();
  await openTask(page, "验收-Owner任务");
  await page.getByRole("button", { name: "取消归档", exact: true }).click();
  await closeDialog(page);
  await page.getByRole("button", { name: "返回看板", exact: true }).click();
  await expect(page.locator(".column-done").getByText("验收-Owner任务", { exact: true })).toBeVisible();
  await createTask(page, { title: "验收-单笔删除任务", cost: "1" });
  await openTask(page, "验收-单笔删除任务");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "删除任务", exact: true }).click();
  await expect(page.getByRole("button", { name: "查看任务：验收-单笔删除任务", exact: true })).toHaveCount(0);
  await closeToast(page);
  checks.push("owner 归档、查看归档、取消归档和二次确认后的单笔删除");
  await dragCard(page, "验收-拖动任务", "in_progress");
  await expect(page.locator(".column-in_progress").getByText("验收-拖动任务", { exact: true })).toBeVisible();
  await expect(page.locator(".toast-success")).toContainText("已移动到“进行中”并保存");
  await closeToast(page);
  checks.push("鼠标拖动修改状态并保存");

  await page.evaluate(() => { window.__failTaskSave = true; });
  await dragCard(page, "验收-拖动任务", "pending");
  await expect(page.locator(".toast-error")).toContainText("看板已恢复原状态");
  await expect(page.locator(".column-in_progress").getByText("验收-拖动任务", { exact: true })).toBeVisible();
  await expect(page.locator(".column-pending").getByText("验收-拖动任务", { exact: true })).toHaveCount(0);
  await page.evaluate(() => { window.__failTaskSave = false; });
  checks.push("模拟保存失败后提示并回滚，不假装成功");
  await closeToast(page);
  await expect(page.getByRole("button", { name: "退出登录" })).toBeEnabled();

  await logout(page);
  await login(page, "agent");
  await page.getByRole("button", { name: "网站安全控制" }).click();
  await expect(page.locator("#owner-current-password")).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "禁用网站", exact: true }).click();
  await expect(page.getByRole("heading", { name: "网站已禁用", exact: true })).toBeVisible();
  await expect(page.locator(".task-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "恢复网站", exact: true })).toHaveCount(0);
  await logout(page);
  await login(page, "owner");
  await expect(page.locator(".owner-disabled-banner")).toBeVisible();
  await page.locator(".owner-disabled-banner").getByRole("button", { name: "恢复网站", exact: true }).click();
  await expect(page.locator(".owner-disabled-banner")).toHaveCount(0);
  await expect(page.locator(".board-column")).toHaveCount(4);
  checks.push("agent 一键禁用、无密码轮换或恢复入口；owner 实际恢复网站并保留任务");
  await context.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-CN" });
  const phone = await mobile.newPage();
  watch(phone, "mobile");
  await phone.goto(baseURL, { waitUntil: "networkidle" });
  await login(phone, "master");
  await createTask(phone, { title: "手机端-Master任务", cost: "1" });
  await closeToast(phone);
  const noOverflow = await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  if (!noOverflow) throw new Error("手机看板出现整页横向滚动");
  await phone.screenshot({ path: "verification/mobile-board.png", fullPage: true });
  await logout(phone);
  await login(phone, "agent");
  await phone.getByRole("button", { name: "检查任务板" }).click();
  await expect(phone.getByRole("dialog").getByRole("heading", { name: "手机端-Master任务" })).toBeVisible();
  await phone.locator("#execution-status").selectOption("blocked");
  await phone.locator("#execution-blocked").fill("手机端验收：模拟等待补充资料。");
  await phone.getByRole("button", { name: "保存执行结果" }).click();
  await expect(phone.locator(".status-pill")).toHaveText("受阻");
  await phone.locator(".modal").evaluate((element) => element.scrollTo({ top: 0 }));
  await phone.screenshot({ path: "verification/mobile-detail.png" });
  await closeDialog(phone);
  await phone.reload({ waitUntil: "networkidle" });
  await expect(phone.locator(".column-blocked").getByText("手机端-Master任务", { exact: true })).toBeVisible();
  const stillNoOverflow = await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  if (!stillNoOverflow) throw new Error("手机任务操作后出现整页横向滚动");
  checks.push("390px 手机登录、新建、agent 状态修改、刷新持久化；无整页横向滚动");
  await mobile.close();

  if (issues.length) throw new Error(`浏览器控制台或资源错误：\n${issues.join("\n")}`);
  checks.push("全部验收页面无控制台错误、无请求失败、无 HTTP 4xx/5xx");
  await writeFile("verification/e2e-results.json", JSON.stringify({ status: "passed", mode: "本地 mock 界面验收（非 Supabase Auth/RLS 实测）", checks, browserIssues: issues }, null, 2));
  console.log(checks.map((check) => `✓ ${check}`).join("\n"));
} finally {
  await browser.close();
}
