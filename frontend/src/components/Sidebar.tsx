import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "../store/chatStore";
import { useSettings } from "../store/settingsStore";
import { useUIPrefs } from "../store/uiPrefs";
import { filterSessions, GROUP_LABELS, groupSessions } from "../store/sessionGroups";
import { pendingApprovals } from "../store/activity";
import { useAgentPhase } from "../store/useAgentPhase";
import EditableTitle from "./EditableTitle";
import MosaicMark from "./MosaicMark";
import { MOD_KEY } from "../store/keys";
import { baseName } from "./WorkspacePicker";
import { t } from "../i18n";

// 左侧会话栏：Logo、新建会话、搜索、按 今天 / 昨天 / 近 7 天 / 更早 分组的历史会话（点击恢复、双击或 ✎ 改名）。
//
// Logo 的金色拼块反映 Agent 当前的状态（空闲 / 工作中 / 需要你处理 / 刚完成），见 store/useAgentPhase.ts。
// 可以收起成一列图标（« 按钮或 Ctrl/⌘+B），收起状态保存在界面偏好里，下次启动保持；Ctrl/⌘+K 聚焦搜索。

/** 今天只显示时间，其他显示日期。 */
function fmtTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { month: "numeric", day: "numeric" });
}

/** 会话行右侧的运行标记：待确认 > 运行中 > 有新结果 */
function ActivityMark({ act }: { act: { running: boolean; waiting: number; unread: boolean } }) {
  if (act.waiting > 0)
    return (
      <span className="ml-1.5 shrink-0 self-center rounded-full bg-warn/15 px-1.5 text-[10px] font-medium text-warn" title={t("这个会话在等你确认权限")}>
        {t("待审批 {n}", { n: act.waiting })}
      </span>
    );
  if (act.running)
    return (
      <span className="ml-1.5 flex shrink-0 items-center gap-1 self-center text-[10px] text-accent" title={t("这个会话正在运行")}>
        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
        {t("运行中")}
      </span>
    );
  return <span className="ml-1.5 inline-block h-1.5 w-1.5 shrink-0 self-center rounded-full bg-ok" title={t("有新的结果")} />;
}

export default function Sidebar({ onDismiss }: { onDismiss?: () => void }) {
  const { sessions, sessionId, newSession, loadSession, deleteSession, renameSession, running, backendKind } = useChat();
  const usage = useChat((s) => s.sessionUsage);
  const queue = useChat((s) => s.queue);
  const activity = useChat((s) => s.activity);
  const backgroundWaiting = pendingApprovals(activity, sessionId).count;
  const waitingHere = useChat((s) => s.permissions.length);
  const openSettings = useSettings((s) => s.show);
  const collapsed = useUIPrefs((s) => s.prefs.sidebarCollapsed) && !onDismiss;
  const updatePrefs = useUIPrefs((s) => s.update);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const phase = useAgentPhase();
  const groups = useMemo(() => groupSessions(filterSessions(sessions, query)), [sessions, query]);
  const toggle = () => onDismiss ? onDismiss() : void updatePrefs({ sidebarCollapsed: !useUIPrefs.getState().prefs.sidebarCollapsed });
  const createSession = () => { onDismiss?.(); void newSession(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector(".studio-permission-dialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!onDismiss && useUIPrefs.getState().prefs.sidebarCollapsed) toggle();
        setTimeout(() => searchRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (collapsed) {
    return (
      <aside className="studio-sidebar flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line bg-side py-2">
        <MosaicMark size="sm" state={phase} className="mb-1 mt-1" />
        <button className="rail-btn" onClick={toggle} title={t("展开会话栏（Ctrl/⌘+B）")} aria-label={t("展开会话栏（Ctrl/⌘+B）")}>
          »
        </button>
        <button className="rail-btn" onClick={createSession} title={t("＋ 新会话")} aria-label={t("＋ 新会话")}>
          ＋
        </button>
        <div className="flex-1" />
        <button className="rail-btn" onClick={() => void openSettings()} title={t("⚙ 设置")} aria-label={t("⚙ 设置")}>
          ⚙
        </button>
      </aside>
    );
  }

  return (
    <aside className="studio-sidebar studio-sidebar-open flex w-[var(--sidebar-width)] min-h-0 shrink-0 flex-col bg-side">
      <div className="studio-brand flex shrink-0 items-center gap-2.5 px-3">
        <MosaicMark size="sm" state={phase} decorative={false} />
        <span className="studio-wordmark text-[17px] font-semibold tracking-tight">Mosaic</span>
        {backgroundWaiting > 0 && <span className="shrink-0 rounded-full bg-warn/10 px-1.5 text-[10px] text-warn" title={t("其他会话有 {n} 项待审批", { n: backgroundWaiting })}>{backgroundWaiting}</span>}
        {backendKind === "demo" && <span className="studio-demo-badge shrink-0 whitespace-nowrap rounded bg-warn/15 px-1.5 py-0.5 text-[10px] text-warn">{t("演示模式")}</span>}
        <div className="flex-1" />
        <button className="rounded-ctl px-1.5 text-muted hover:bg-panel-2 hover:text-fg" onClick={toggle} title={onDismiss ? t("关闭") : t("收起会话栏（Ctrl/⌘+B）")} aria-label={onDismiss ? t("关闭") : t("收起会话栏（Ctrl/⌘+B）")}>
          {onDismiss ? "✕" : "«"}
        </button>
      </div>
      <div className="space-y-2.5 px-3 pt-1">
        <button
          className="studio-new w-full rounded-ctl px-3 py-2.5 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={createSession}
        >
          {t("＋ 新会话")}
        </button>
        <label className="flex h-10 items-center gap-2 rounded-ctl border border-line bg-panel px-2.5 text-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-[var(--focus-ring)]">
          <span className="text-muted" aria-hidden="true">⌕</span>
          <input
            ref={searchRef}
            autoFocus={!!onDismiss}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted"
            placeholder={t("搜索会话…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())}
            aria-label={t("搜索会话…")}
          />
          {query ? (
            <button className="text-xs text-muted hover:text-fg" onClick={() => setQuery("")} aria-label={t("清除搜索")}>
              ✕
            </button>
          ) : (
            <kbd className="rounded border border-line px-1 text-[10px] text-muted">{MOD_KEY} K</kbd>
          )}
        </label>
      </div>
      <nav className="mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label={t("历史会话")}>
        {sessions.length === 0 && <div className="px-2 py-2 text-xs text-muted">{t("还没有保存的会话")}</div>}
        {sessions.length > 0 && groups.length === 0 && <div className="px-2 py-2 text-xs text-muted">{t("没有匹配的会话")}</div>}
        {groups.map((g) => (
          <section key={g.key} className="mb-2">
            <div className="px-2 pb-1 pt-2 text-[11px] font-medium text-muted">{t(GROUP_LABELS[g.key])}</div>
            {g.items.map((s) => {
              const active = s.id === sessionId;
              // 多个会话可以同时运行：当前会话看 running / permissions，后台会话看事件累积出来的活动状态
              const act = active ? { running, waiting: waitingHere, unread: false } : activity[s.id];
              return (
                <div
                  key={s.id}
                  className={`group relative flex min-h-[52px] cursor-pointer items-center rounded-ctl border px-2.5 py-2 text-sm ${active ? "border-line bg-panel" : "border-transparent hover:bg-panel-2/70"}`}
                  onClick={() => { if (editing !== s.id) { if (s.id !== sessionId) void loadSession(s.id); onDismiss?.(); } }}
                  aria-current={active ? "true" : undefined}
                >
                  {/* 当前会话左侧的金色细条：与 Logo 里"正在执行"的金色拼块呼应 */}
                  {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-gold" aria-hidden="true" />}
                  <div className="min-w-0 flex-1">
                    <div className="relative flex">
                      {editing !== s.id && <button
                        className="pointer-events-none absolute inset-0 rounded focus-visible:outline-2 focus-visible:outline-accent"
                        aria-label={(s.title || t("（无标题）")) + (act?.waiting ? ` · ${t("待审批 {n}", { n: act.waiting })}` : "")}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (s.id !== sessionId) void loadSession(s.id);
                          onDismiss?.();
                        }}
                      />}
                      <EditableTitle
                        value={s.title}
                        placeholder={t("（无标题）")}
                        editing={editing === s.id}
                        onEditingChange={(v) => setEditing(v ? s.id : null)}
                        onSave={(title) => renameSession(s.id, title)}
                        className={active ? "font-medium" : ""}
                      />
                      {act && (act.waiting > 0 || act.running || act.unread) && <ActivityMark act={act} />}
                    </div>
                    <div className="truncate text-[11px] text-muted" title={`${s.workspace ? s.workspace + "\n" : ""}${s.provider}/${s.model} · ${new Date(s.updated_at).toLocaleString()}`}>
                      {queue.some((m) => m.sessionId === s.id) && <span className="mr-1 rounded-full bg-accent-soft px-1.5 text-[10px] font-medium text-accent">{t("待发送 {n} 条", { n: queue.filter((m) => m.sessionId === s.id).length })}</span>}
                      {s.workspace && <>📁 {baseName(s.workspace)} · </>}
                      {s.provider}/{s.model} · {fmtTime(s.updated_at)}
                    </div>
                  </div>
                  {editing !== s.id && (
                    <div className="ml-1 hidden shrink-0 group-hover:flex group-focus-within:flex">
                      <button
                        className="rounded px-1 text-xs text-muted hover:text-fg"
                        title={t("改名")}
                        aria-label={t("改名")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(s.id);
                        }}
                      >
                        ✎
                      </button>
                      <button
                        className="rounded px-1 text-xs text-muted hover:text-danger disabled:opacity-40"
                        title={t("删除")}
                        disabled={!!act?.running}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(t("删除会话「{title}」？", { title: s.title }))) void deleteSession(s.id);
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </nav>
      <div className="border-t border-line px-3 pt-3 pb-2">
        <div className="mb-1 px-2 py-1.5 text-xs">
          <div className="mb-1 font-semibold text-muted">{t("本会话用量")}</div>
          <div className="flex justify-between gap-2 font-mono text-[11px]"><span>{t("输入 {n}", { n: usage.input_tokens.toLocaleString() })}</span><span>{t("输出 {n}", { n: usage.output_tokens.toLocaleString() })}</span></div>
        </div>
        <button
          className="flex w-full items-center gap-2 rounded-ctl px-2 py-2 text-left text-sm text-muted hover:bg-panel-2 hover:text-fg disabled:opacity-50"
          onClick={() => { onDismiss?.(); void openSettings(); }}
        >
          {t("⚙ 设置")}
        </button>
      </div>
    </aside>
  );
}
