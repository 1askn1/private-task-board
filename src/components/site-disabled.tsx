"use client";

import { LogOut, RefreshCw, ShieldOff } from "lucide-react";
import type { BoardSettings, Session } from "@/lib/types";

export function SiteDisabled({ session, settings, busy, onRefresh, onLogout }: {
  session: Session;
  settings: BoardSettings;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  return (
    <main className="disabled-page">
      <section className="disabled-card">
        <div className="disabled-icon"><ShieldOff size={30} /></div>
        <p className="eyebrow">SITE DISABLED</p>
        <h1>网站已禁用</h1>
        <p>紧急停用已生效。当前账户不能读取或修改任务，已有任务数据仍保留。</p>
        <div className="disabled-account">当前身份：<strong>{session.user.username}</strong><span>只有 owner 可以恢复网站</span></div>
        {settings.disabled_at && <time>禁用时间：{new Date(settings.disabled_at).toLocaleString("zh-CN")}</time>}
        <div className="disabled-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => void onRefresh()}><RefreshCw size={16} />检查状态</button>
          <button className="button button-primary" type="button" disabled={busy} onClick={() => void onLogout()}><LogOut size={16} />退出登录</button>
        </div>
      </section>
    </main>
  );
}
