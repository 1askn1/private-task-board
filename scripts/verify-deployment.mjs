import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const phase = process.argv[2];
if (phase === "config") {
  const failures = [];
  if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") failures.push("生产部署必须使用 NEXT_PUBLIC_DATA_MODE=supabase");
  if (!/^https:\/\/.+\.supabase\.co\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || "")) failures.push("NEXT_PUBLIC_SUPABASE_URL 缺失或格式无效");
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes("your-")) failures.push("NEXT_PUBLIC_SUPABASE_ANON_KEY 缺失或仍是占位值");
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("生产配置检查通过：仅使用公开 Supabase URL 和 anon key。");
} else if (phase === "artifact") {
  const out = path.resolve("out");
  const files = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(target);
      else files.push(target);
    }
  }
  await walk(out);
  if (!files.some((file) => file.endsWith(`${path.sep}index.html`))) throw new Error("out/index.html 不存在");
  const privateValues = ["SUPABASE_SERVICE_ROLE_KEY", "OWNER_PASSWORD", "AGENT_PASSWORD", "MASTER_PASSWORD"]
    .map((name) => process.env[name])
    .filter((value) => value && value.length >= 6);
  const forbiddenNames = ["SUPABASE_SERVICE_ROLE_KEY", "OWNER_PASSWORD", "AGENT_PASSWORD", "MASTER_PASSWORD"];
  for (const file of files) {
    if (!/\.(html|js|css|json|txt|map)$/.test(file)) continue;
    const content = await readFile(file, "utf8");
    for (const value of privateValues) if (content.includes(value)) throw new Error(`构建产物包含本机私密环境变量值：${path.basename(file)}`);
    for (const name of forbiddenNames) if (content.includes(name)) throw new Error(`构建产物包含私密变量名称 ${name}：${path.basename(file)}`);
  }
  console.log(`静态产物检查通过：${files.length} 个文件，未检出已提供的私密变量。`);
} else {
  console.error("用法：node scripts/verify-deployment.mjs config|artifact");
  process.exit(1);
}
