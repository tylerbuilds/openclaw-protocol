"use client";

import { useState } from "react";
import type { ProjectEmailConfig } from "@/lib/projects/types";
import { verifySmtp, deriveAgentEmail } from "@/lib/email/client";

type EmailSettingsPanelProps = {
  config: ProjectEmailConfig | null | undefined;
  agentNames: string[];
  onSave: (config: ProjectEmailConfig) => void;
  onClose: () => void;
};

const DEFAULTS: ProjectEmailConfig = {
  smtpHost: "",
  smtpPort: 587,
  smtpUser: "",
  smtpPass: "",
  useTls: true,
  rootDomain: "",
  rootPrefix: "agentui",
  notifyEmail: "",
  enabled: false,
};

type SmtpPreset = { label: string; smtpHost: string; smtpPort: number; useTls: boolean; note: string };

const SMTP_PRESETS: SmtpPreset[] = [
  { label: "MXRoute", smtpHost: "mail.mxrouting.net", smtpPort: 465, useTls: true, note: "Use your full email address as username" },
  { label: "Gmail / Google Workspace", smtpHost: "smtp.gmail.com", smtpPort: 465, useTls: true, note: "Use an App Password (not your account password)" },
  { label: "Outlook / Microsoft 365", smtpHost: "smtp.office365.com", smtpPort: 587, useTls: true, note: "Use your full email address as username" },
  { label: "Custom", smtpHost: "", smtpPort: 587, useTls: true, note: "" },
];

export const EmailSettingsPanel = ({
  config,
  agentNames,
  onSave,
  onClose,
}: EmailSettingsPanelProps) => {
  const [form, setForm] = useState<ProjectEmailConfig>(config ?? DEFAULTS);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [presetNote, setPresetNote] = useState("");

  const applyPreset = (preset: SmtpPreset) => {
    setForm((prev) => ({
      ...prev,
      smtpHost: preset.smtpHost || prev.smtpHost,
      smtpPort: preset.smtpPort,
      useTls: preset.useTls,
    }));
    setPresetNote(preset.note);
    setVerifyResult(null);
  };

  const set = <K extends keyof ProjectEmailConfig>(key: K, value: ProjectEmailConfig[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setVerifyResult(null);
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const result = await verifySmtp(form);
      setVerifyResult(result);
    } catch (err) {
      setVerifyResult({ ok: false, error: err instanceof Error ? err.message : "Unknown error" });
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = () => {
    onSave(form);
  };

  const canVerify = form.smtpHost && form.smtpPort && form.smtpUser && form.smtpPass;
  const canSave = form.rootDomain && form.rootPrefix && form.notifyEmail;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[480px] flex-col bg-white shadow-2xl border-l border-slate-200 animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-sm font-bold text-slate-800">Email Settings</h2>
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          <div className="space-y-6 px-6 py-5">
            {/* Enable toggle */}
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                checked={form.enabled}
                onChange={(e) => set("enabled", e.target.checked)}
              />
              <span className="text-sm font-medium text-slate-700">Enable agent emails</span>
            </label>

            {/* Domain config */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-4">
              <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Email Domain
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Root Domain</label>
                  <input
                    type="text"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                    placeholder="morpheus.dev"
                    value={form.rootDomain}
                    onChange={(e) => set("rootDomain", e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Root Prefix</label>
                  <input
                    type="text"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                    placeholder="agentui"
                    value={form.rootPrefix}
                    onChange={(e) => set("rootPrefix", e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500">Notify Email (your email)</label>
                <input
                  type="email"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                  placeholder="you@example.com"
                  value={form.notifyEmail}
                  onChange={(e) => set("notifyEmail", e.target.value)}
                />
              </div>
            </div>

            {/* SMTP config */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-4">
              <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                SMTP Server
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {SMTP_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`rounded-md border px-2.5 py-1 text-[10px] font-medium transition ${
                      form.smtpHost === preset.smtpHost && preset.smtpHost
                        ? "border-blue-300 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-500 hover:bg-slate-50"
                    }`}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {presetNote ? (
                <p className="text-[10px] text-amber-600 bg-amber-50 rounded-md px-2.5 py-1.5">
                  {presetNote}
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Host</label>
                  <input
                    type="text"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                    placeholder="smtp.morpheus.dev"
                    value={form.smtpHost}
                    onChange={(e) => set("smtpHost", e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-500">Port</label>
                  <input
                    type="number"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                    placeholder="587"
                    value={form.smtpPort}
                    onChange={(e) => set("smtpPort", parseInt(e.target.value, 10) || 587)}
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500">Username</label>
                <input
                  type="text"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                  placeholder="user@morpheus.dev"
                  value={form.smtpUser}
                  onChange={(e) => set("smtpUser", e.target.value)}
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500">Password</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type={showPassword ? "text" : "password"}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                    placeholder="SMTP password"
                    value={form.smtpPass}
                    onChange={(e) => set("smtpPass", e.target.value)}
                  />
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 px-2.5 text-[10px] font-medium text-slate-500 hover:bg-slate-50"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  checked={form.useTls}
                  onChange={(e) => set("useTls", e.target.checked)}
                />
                <span className="text-[11px] font-medium text-slate-500">Use TLS</span>
              </label>

              {/* Verify button */}
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                disabled={!canVerify || verifying}
                onClick={handleVerify}
              >
                {verifying ? "Verifying..." : "Test Connection"}
              </button>
              {verifyResult ? (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    verifyResult.ok
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {verifyResult.ok ? "Connection successful" : `Failed: ${verifyResult.error}`}
                </div>
              ) : null}
            </div>

            {/* Agent email preview */}
            {form.rootDomain && form.rootPrefix && agentNames.length > 0 ? (
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Agent Email Addresses
                </h3>
                <div className="mt-2 space-y-1">
                  {agentNames.map((name) => (
                    <div key={name} className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 w-24 truncate">
                        {name}
                      </span>
                      <span className="text-[11px] text-blue-600 font-mono">
                        {deriveAgentEmail(form, name)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-[9px] text-slate-400">
                  Configure your domain to accept catch-all or wildcard emails for *.{form.rootPrefix}@{form.rootDomain}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            className="rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
            disabled={!canSave}
            onClick={handleSave}
          >
            Save Settings
          </button>
        </div>
      </div>
    </>
  );
};
