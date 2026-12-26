"use client";

import { useEffect } from "react";
import { CheckCircle2, CircleAlert, X } from "lucide-react";

export function Modal({ title, eyebrow, children, onClose, wide = false }: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-header">
          <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 id="modal-title">{title}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭弹窗"><X size={20} /></button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function Toast({ message, tone, onClose }: { message: string; tone: "error" | "success"; onClose: () => void }) {
  useEffect(() => {
    if (tone === "success") {
      const timer = window.setTimeout(onClose, 3500);
      return () => window.clearTimeout(timer);
    }
  }, [tone, onClose]);
  return (
    <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="关闭提示"><X size={17} /></button>
    </div>
  );
}

export function LoadingScreen({ label = "正在读取任务看板…" }: { label?: string }) {
  return <main className="loading-screen"><div className="brand-mark" aria-hidden="true">F</div><div className="spinner" /><p>{label}</p></main>;
}
