// 应用外壳：左侧会话栏 + 右侧对话区（消息流、输入框、状态栏）+ 权限弹窗。
// 组件只从 useChat 读状态、调用动作；事件处理全部在 store/reducer.ts。

import { useEffect, useRef, useState, type ReactNode } from "react";
import ActivityPanel from "./components/ActivityPanel";
import Composer from "./components/Composer";
import SidePanel, { toggleSideTab, useArtifactCount } from "./components/SidePanel";
import MessageList from "./components/MessageList";
import PermissionDialog from "./components/PermissionDialog";
import SettingsDialog from "./components/SettingsDialog";
import UpdateButton from "./components/UpdateButton";
import GitWindow from "./components/GitWindow";
import UpdateDialog from "./components/UpdateDialog";
import NavIcon from "./components/Icons";
import { baseName } from "./components/WorkspacePicker";
import Sidebar from "./components/Sidebar";
import EditableTitle from "./components/EditableTitle";
import StatusBar from "./components/StatusBar";
import { onShellNavigate } from "./bridge/electron";
import { t } from "./i18n";
import { pendingApprovals } from "./store/activity";
import { useChat } from "./store/chatStore";
import { useUpdate } from "./store/updateStore";
import { useUIPrefs } from "./store/uiPrefs";

export default function App() {
  const init = useChat((s) => s.init);
  const toast = useChat((s) => s.toast);
  const dismissToast = useChat((s) => s.dismissToast);
  const title = useChat((s) => s.title);
  const loadPrefs = useUIPrefs((s) => s.load);
  // 切换语言时用 key 重新挂载整个界面，让所有 t() 重新求值（状态都在 store 里，不会丢）。
  const lang = useUIPrefs((s) => s.lang);
  const contextPanel = useUIPrefs((s) => s.prefs.contextPanel);
  const sideTab = useUIPrefs((s) => s.prefs.sideTab);
  const artifactCount = useArtifactCount();
  // 内容区需容纳编辑器；避开旧断点附近侧栏仍占空间的情况。
  const narrow = useMedia("(width < 832px)");
  const inlineInspector = useMedia("(min-width: 1120px)");
  const [showSessions, setShowSessions] = useState(false);
  const [inspector, setInspector] = useState<"context" | "artifacts" | null>(null);
  const workspace = useChat((s) => s.workspace);
  const workspaceName = baseName(workspace);

  useEffect(() => {
    if (!narrow) setShowSessions(false);
    if (inlineInspector) setInspector(null);
  }, [narrow, inlineInspector]);

  useEffect(() => {
    if (!narrow) return;
    const shortcuts = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== "b" && key !== "k") return;
      // 抽屉内部的快捷键交给 Sidebar；这里负责从对话区打开它。
      if (event.target instanceof HTMLElement && event.target.closest("dialog")) return;
      if (document.querySelector("dialog[open], [aria-modal='true']")) return;
      event.preventDefault();
      setShowSessions(true);
    };
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [narrow]);

  useEffect(() => {
    // 自动检查更新依赖用户设置：必须先加载 updateCheck 偏好再启动调度。
    // 避免偏好还没读取完时按默认值发起检查，且不会阻塞聊天初始化。
    void loadPrefs().then(() => useUpdate.getState().init());
    void init();
  }, [init, loadPrefs]);

  // 桌面壳的跳转：点系统通知回到对应会话；全局快捷键新建会话并聚焦输入框。
  useEffect(
    () =>
      onShellNavigate((target) => {
        const chat = useChat.getState();
        if (target.kind === "session") {
          void chat.loadSession(target.id);
          return;
        }
        void chat.newSession().then(() => setTimeout(() => document.querySelector<HTMLTextAreaElement>("textarea")?.focus(), 50));
      }),
    [],
  );

  return (
    <div key={lang} className="studio-shell flex h-full flex-col bg-bg text-fg">
      <div className="studio-layout flex min-h-0 flex-1">
      {!narrow && <Sidebar />}
      <main className="studio-main flex min-w-0 flex-1 flex-col">
        <header className="studio-header flex shrink-0 items-center border-b border-line text-sm">
          {narrow && <button
            className="rail-btn shrink-0"
            aria-label={t("会话列表")}
            aria-haspopup="dialog"
            onClick={() => setShowSessions(true)}
          ><NavIcon name="sidebar" /></button>}
          {workspaceName && <span className="studio-breadcrumb hidden shrink-0 items-center gap-2 text-xs text-muted sm:flex" title={workspace}>
            <NavIcon name="folder" />
            <span className="max-w-32 truncate">{workspaceName}</span>
            <span aria-hidden="true">/</span>
          </span>}
          <HeaderTitle title={title} />
          <div className="flex-1" />
          <PendingApprovalButton />
          <UpdateButton />
          {/* 窄窗口临时用抽屉，不改桌面端保存的展开偏好。 */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              className={`rounded-md px-2 py-1 text-xs ${(inlineInspector ? contextPanel && sideTab === "context" : inspector === "context") ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`}
              onClick={() => inlineInspector ? toggleSideTab("context") : setInspector("context")}
              aria-haspopup={inlineInspector ? undefined : "dialog"}
              title={t("显示 / 隐藏上下文明细")}
              aria-pressed={(inlineInspector ? contextPanel && sideTab === "context" : inspector === "context")}
            >
              {t("上下文")}
            </button>
            <button
              className={`rounded-md px-2 py-1 text-xs ${(inlineInspector ? contextPanel && sideTab === "artifacts" : inspector === "artifacts") ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`}
              onClick={() => inlineInspector ? toggleSideTab("artifacts") : setInspector("artifacts")}
              aria-haspopup={inlineInspector ? undefined : "dialog"}
              title={t("查看 agent 写出的文件：网页、流程图、文档")}
              aria-pressed={(inlineInspector ? contextPanel && sideTab === "artifacts" : inspector === "artifacts")}
            >
              {t("产物")}
              {artifactCount > 0 && <span className="ml-1 rounded-full bg-accent px-1.5 text-[10px] text-on-accent">{artifactCount}</span>}
            </button>
          </div>
        </header>
        {toast && (
          <div className="flex items-center justify-between border-b border-danger/40 bg-danger/10 px-5 py-2 text-sm text-danger">
            <span>{toast}</span>
            <button className="text-xs opacity-70 hover:opacity-100" onClick={dismissToast}>
              {t("关闭")}
            </button>
          </div>
        )}
        {/* 右侧面板从标题栏下面一直到窗口底部（和输入框、状态栏并排），所以把它放在最外层的横向布局里 */}
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1">
              <MessageList />
              <ActivityPanel />
            </div>
            <Composer />

          </div>
          {inlineInspector && <SidePanel />}
        </div>
      </main>
      </div>
      <StatusBar />
      {narrow && <StudioDrawer open={showSessions} label={t("会话列表")} onDismiss={() => setShowSessions(false)}>
        <Sidebar onDismiss={() => setShowSessions(false)} />
      </StudioDrawer>}
      {!inlineInspector && <StudioDrawer open={!!inspector} label={t("右侧面板")} onDismiss={() => setInspector(null)} right>
        {inspector && <SidePanel transient={{ tab: inspector, onTab: setInspector, onDismiss: () => setInspector(null) }} />}
      </StudioDrawer>}
      <PermissionDialog />
      <UpdateDialog />
      <GitWindow />
      <SettingsDialog />
    </div>
  );
}

function PendingApprovalButton() {
  const activity = useChat((s) => s.activity);
  const current = useChat((s) => s.sessionId);
  const activeCount = useChat((s) => s.permissions.length);
  const loadSession = useChat((s) => s.loadSession);
  const [opening, setOpening] = useState(false);
  const { count, sessionId } = pendingApprovals(activity, current);
  const total = count + activeCount;
  useEffect(() => {
    if (!total) return;
    const previous = document.title;
    document.title = `${t("待审批 {n}", { n: total })} · Mosaic`;
    return () => { document.title = previous; };
  }, [total]);

  return <>
    <span className="sr-only" role="status">{count > 0 ? t("其他会话有 {n} 项待审批", { n: count }) : ""}</span>
    {sessionId && <button
      type="button"
      className="studio-approval shrink-0 whitespace-nowrap rounded-full border border-warn/40 bg-warn/10 px-2 py-1 font-semibold text-warn focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={t("打开待审批会话（共 {n} 项）", { n: count })}
      disabled={opening}
      onClick={() => {
        setOpening(true);
        void loadSession(sessionId).finally(() => setOpening(false));
      }}
    >{t("待审批 {n}", { n: count })}</button>}
  </>;
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

function StudioDrawer({ open, label, onDismiss, right = false, children }: { open: boolean; label: string; onDismiss: () => void; right?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog
    ref={ref}
    aria-label={label}
    className={`studio-session-drawer${right ? " studio-inspector-drawer" : ""}`}
    onClose={onDismiss}
    onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}
  >
    {open && children}
  </dialog>;
}

// 顶部的会话标题：双击或点 ✎ 改名。空会话（还没发消息）也能先起名，第一轮结束时一起保存。
function HeaderTitle({ title }: { title: string }) {
  const sessionId = useChat((s) => s.sessionId);
  const renameSession = useChat((s) => s.renameSession);
  const [editing, setEditing] = useState(false);
  return (
    <div className="group flex min-w-0 items-center gap-1">
      <EditableTitle value={title} placeholder={t("新会话")} editing={editing} onEditingChange={setEditing} onSave={(v) => (sessionId ? renameSession(sessionId, v) : false)} className="font-medium" />
      {!editing && (
        <button className="shrink-0 rounded px-1 text-xs text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus:opacity-100" onClick={() => setEditing(true)} title={t("改名")} aria-label={t("改名")}>
          ✎
        </button>
      )}
    </div>
  );
}
