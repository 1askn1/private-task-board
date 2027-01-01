"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, Check, LockKeyhole, ShieldCheck, Users } from "lucide-react";
import { readableError } from "@/lib/provider";
import type { Session } from "@/lib/types";

export function LoginScreen({ isDemo, onLogin }: { isDemo: boolean; onLogin: (username: string, password: string) => Promise<Session> }) {
  const [username, setUsername] = useState(isDemo ? "owner" : "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { await onLogin(username, password); }
    catch (reason) { setError(readableError(reason)); }
    finally { setBusy(false); }
  }

  return (
    <main className="login-page">
      <section className="login-story">
        <div className="login-brand"><span className="brand-mark">F</span><span>Flowboard</span></div>
        <div className="story-copy">
          <p className="eyebrow">PRIVATE WORKSPACE</p>
          <h1>把任务放在这里，<br />让进展清晰可见。</h1>
          <p>一个只属于你们三个人的工作空间。发布、认领、执行、交付，每一步都有记录。</p>
          <ul className="feature-list">
            <li><span><Check size={16} /></span>清晰的四列任务流</li>
            <li><span><Check size={16} /></span>基于真实身份的权限隔离</li>
            <li><span><Check size={16} /></span>完整的进度与操作历史</li>
          </ul>
        </div>
        <p className="login-footnote"><ShieldCheck size={16} /> 私人空间 · 未登录不可读取任务</p>
      </section>
      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div className="login-icon"><LockKeyhole size={24} /></div>
          <p className="eyebrow">WELCOME BACK</p>
          <h2>登录任务看板</h2>
          <p className="muted">使用分配给你的账户继续</p>
          {isDemo && <div className="demo-notice"><Users size={17} /><span>本地演示模式：选择 owner、master 或 agent，输入任意非空密码。此模式不验证真实身份。</span></div>}
          <label className="field-label" htmlFor="username">用户名</label>
          <input id="username" name="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="输入用户名" required autoFocus />
          <label className="field-label" htmlFor="password">密码</label>
          <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="输入密码" required />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary login-submit" disabled={busy} type="submit">
            {busy ? <><span className="button-spinner" />正在验证…</> : <>进入看板<ArrowRight size={18} /></>}
          </button>
          <p className="security-note">登录状态由 {isDemo ? "本机浏览器演示存储" : "Supabase Auth"} 管理</p>
        </form>
      </section>
    </main>
  );
}
