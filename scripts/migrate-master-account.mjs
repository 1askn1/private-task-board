import { createClient } from "@supabase/supabase-js";

const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`缺少本机临时环境变量：${missing.join(", ")}`);
  process.exit(1);
}

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let existingMember = null;
let existingMaster = null;
for (let page = 1; page <= 20; page += 1) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  existingMember ??= data.users.find((user) => user.email?.toLowerCase() === "member@task-board.internal") ?? null;
  existingMaster ??= data.users.find((user) => user.email?.toLowerCase() === "master@task-board.internal") ?? null;
  if (data.users.length < 200) break;
}

const account = existingMaster ?? existingMember;
if (!account) throw new Error("没有找到原 member 或已有 master 账户，未做任何修改。");
if (existingMaster && existingMember && existingMaster.id !== existingMember.id) {
  throw new Error("member 与 master 两个 Auth 账户同时存在，请人工核对，未做任何修改。");
}

if (!existingMaster) {
  const { error } = await admin.auth.admin.updateUserById(account.id, {
    email: "master@task-board.internal",
    email_confirm: true,
    user_metadata: { ...account.user_metadata, username: "master", role: "master" },
  });
  if (error) throw new Error(`master 登录邮箱迁移失败：${error.message}`);
}

const { error } = await admin.from("profiles").update({ username: "master", role: "master" }).eq("id", account.id);
if (error) throw new Error(`master 权限档案迁移失败：${error.message}`);
console.log("原 member 已平滑迁移为 master；账户 UUID 和密码保持不变，未输出任何密钥。");
