"use client";

import { FormEvent, useState } from "react";
import { KeyRound, Power, PowerOff, ShieldAlert } from "lucide-react";
import { Modal } from "./ui";
import type { BoardSettings, Role } from "@/lib/types";

export function SettingsDialog({ role, settings, busy, onClose, onSave, onSetSiteDisabled, onRotateOwnerPassword }: {
  role: Role;
  settings: BoardSettings;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: Pick<BoardSettings, "budget" | "agent_settings">) => Promise<void>;
  onSetSiteDisabled: (disabled: boolean) => Promise<void>;
  onRotateOwnerPassword: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const [budget, setBudget] = useState(String(settings.budget));
  const [instructions, setInstructions] = useState(settings.agent_settings.instructions);
  const [autoClaim, setAutoClaim] = useState(settings.agent_settings.auto_claim);
  const [error, setError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(budget);
    if (!Number.isFinite(value) || value < 0) { setError("预算必须是非负数字。"); return; }
    if (!instructions.trim()) { setError("请填写 agent 工作说明。"); return; }
    await onSave({ budget: value, agent_settings: { instructions: instructions.trim(), auto_claim: autoClaim } });
  }

  async function toggleSite() {
    const nextDisabled = !settings.site_disabled;
    const message = nextDisabled
      ? "确认立即禁用网站？master 和 agent 将不能读取或修改任务，只有 owner 可以恢复。"
      : "确认恢复网站？master 和 agent 将重新获得各自的任务权限。";
    if (!window.confirm(message)) return;
    await onSetSiteDisabled(nextDisabled);
  }

  async function rotatePassword(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPasswordMessage("");
    if (!currentPassword) { setError("请输入当前 owner 密码。"); return; }
    if (newPassword.length < 12) { setError("新密码至少需要 12 个字符。"); return; }
    if (newPassword !== confirmPassword) { setError("两次输入的新密码不一致。"); return; }
    if (currentPassword === newPassword) { setError("新密码不能与当前密码相同。"); return; }
    try {
      await onRotateOwnerPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("owner 密码已轮换，其他登录会话已注销。请妥善保存新密码。 ");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "密码轮换失败，请重试。");
    }
  }

  const siteControl = <section className="security-section" aria-label="网站紧急控制">
    <div className="section-heading"><div><p className="eyebrow">EMERGENCY CONTROL</p><h3><ShieldAlert size={17} />网站紧急控制</h3></div></div>
    <p className="security-copy">禁用后，master 和 agent 只能看到停用提示，不能读取或修改任务；owner 可随时恢复。</p>
    <div className={`site-status ${settings.site_disabled ? "is-disabled" : ""}`}>
      <span><strong>当前状态：{settings.site_disabled ? "已禁用" : "正常运行"}</strong>{settings.disabled_at && <small>操作时间：{new Date(settings.disabled_at).toLocaleString("zh-CN")}</small>}</span>
      <button className={`button ${settings.site_disabled ? "button-primary" : "button-danger"}`} type="button" disabled={busy} onClick={() => void toggleSite().catch(() => undefined)}>
        {settings.site_disabled ? <><Power size={16} />恢复网站</> : <><PowerOff size={16} />禁用网站</>}
      </button>
    </div>
  </section>;

  return (
    <Modal title={role === "owner" ? "工作空间设置" : "网站安全控制"} eyebrow={role === "owner" ? "OWNER SETTINGS" : "AGENT SECURITY"} onClose={onClose}>
      {role === "owner" && <form onSubmit={submit}>
        <div className="form-body">
          <div className="settings-note">这里的手动预算用于任务筛选，不代表 Kimi 的真实剩余额度。</div>
          <label className="field-label" htmlFor="budget">本轮可用任务预算</label>
          <div className="input-suffix"><input id="budget" type="number" min="0" step="1" value={budget} onChange={(event) => setBudget(event.target.value)} required /><span>额度</span></div>
          <label className="field-label" htmlFor="agent-instructions">agent 工作说明</label>
          <textarea id="agent-instructions" rows={5} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="写明选择任务、执行和交付时的约束…" required />
          <label className="checkbox-row"><input type="checkbox" checked={autoClaim} onChange={(event) => setAutoClaim(event.target.checked)} /><span><strong>允许检查时认领最优先任务</strong><small>保存为后续受保护定时任务的配置；静态网页不会自行运行 agent。</small></span></label>
        </div>
        <footer className="modal-footer"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? "正在保存…" : "保存设置"}</button></footer>
      </form>}
      <div className="form-body security-body">
        {siteControl}
        {role === "owner" && <form onSubmit={rotatePassword} className="password-section">
          <div className="section-heading"><div><p className="eyebrow">PASSWORD ROTATION</p><h3><KeyRound size={17} />轮换 owner 密码</h3></div></div>
          <p className="security-copy">怀疑密码泄露时使用。系统会先验证当前密码，再设置新密码并注销其他登录会话。</p>
          <label className="field-label" htmlFor="owner-current-password">当前密码</label>
          <input id="owner-current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          <label className="field-label" htmlFor="owner-new-password">新密码（至少 12 个字符）</label>
          <input id="owner-new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={12} required />
          <label className="field-label" htmlFor="owner-confirm-password">确认新密码</label>
          <input id="owner-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={12} required />
          {passwordMessage && <p className="form-success" role="status">{passwordMessage}</p>}
          <button className="button button-secondary password-submit" type="submit" disabled={busy}>{busy ? "正在轮换…" : "验证并轮换密码"}</button>
        </form>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
