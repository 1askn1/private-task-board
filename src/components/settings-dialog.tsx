"use client";

import { FormEvent, useState } from "react";
import { Modal } from "./ui";
import type { BoardSettings } from "@/lib/types";

export function SettingsDialog({ settings, busy, onClose, onSave }: {
  settings: BoardSettings;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: Pick<BoardSettings, "budget" | "agent_settings">) => Promise<void>;
}) {
  const [budget, setBudget] = useState(String(settings.budget));
  const [instructions, setInstructions] = useState(settings.agent_settings.instructions);
  const [autoClaim, setAutoClaim] = useState(settings.agent_settings.auto_claim);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(budget);
    if (!Number.isFinite(value) || value < 0) { setError("预算必须是非负数字。"); return; }
    if (!instructions.trim()) { setError("请填写 agent 工作说明。"); return; }
    await onSave({ budget: value, agent_settings: { instructions: instructions.trim(), auto_claim: autoClaim } });
  }

  return (
    <Modal title="工作空间设置" eyebrow="OWNER SETTINGS" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="settings-note">这里的手动预算用于任务筛选，不代表 Kimi 的真实剩余额度。</div>
          <label className="field-label" htmlFor="budget">本轮可用任务预算</label>
          <div className="input-suffix"><input id="budget" type="number" min="0" step="1" value={budget} onChange={(event) => setBudget(event.target.value)} required /><span>额度</span></div>
          <label className="field-label" htmlFor="agent-instructions">agent 工作说明</label>
          <textarea id="agent-instructions" rows={5} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="写明选择任务、执行和交付时的约束…" required />
          <label className="checkbox-row"><input type="checkbox" checked={autoClaim} onChange={(event) => setAutoClaim(event.target.checked)} /><span><strong>允许检查时认领最优先任务</strong><small>保存为后续受保护定时任务的配置；静态网页不会自行运行 agent。</small></span></label>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? "正在保存…" : "保存设置"}</button></footer>
      </form>
    </Modal>
  );
}
