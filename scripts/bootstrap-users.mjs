import { createClient } from "@supabase/supabase-js";

const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "OWNER_PASSWORD", "AGENT_PASSWORD", "MASTER_PASSWORD"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`缺少本地环境变量：${missing.join(", ")}`);
  process.exit(1);
}

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const accounts = ["owner", "master", "agent"];

async function findExisting(email) {
  let page = 1;
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
    page += 1;
  }
  throw new Error("账户列表超过预期，请手工核对已有用户。");
}

for (const username of accounts) {
  const email = `${username}@task-board.internal`;
  const password = process.env[`${username.toUpperCase()}_PASSWORD`];
  if (password.length < 12) throw new Error(`${username} 的初始化密码至少需要 12 个字符。`);
  const existing = await findExisting(email);
  const result = existing
    ? await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true, user_metadata: { username, role: username } })
    : await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username, role: username } });
  if (result.error) throw new Error(`${username} 初始化失败：${result.error.message}`);
  const { error } = await admin.from("profiles").upsert({ id: result.data.user.id, username, role: username });
  if (error) throw new Error(`${username} 权限档案写入失败：${error.message}`);
  console.log(`已初始化 ${username}（未输出密码或密钥）。`);
}
console.log("三个账户和权限档案均已写入。请在 Supabase Auth 设置中关闭公开注册。");
