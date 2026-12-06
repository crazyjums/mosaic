import type { PermissionMode } from "../bridge";
import { t } from "../i18n";

// 权限档位（参考 Claude Code 的权限模式），从保守到放开。与 Go 端 permission.Modes() 一一对应。
// label / desc 是中文原文，渲染时用 t() 翻译。
export const MODES: { value: PermissionMode; label: string; desc: string }[] = [
  { value: "readonly", label: "只读", desc: "只能读文件和列目录，写文件、执行命令一律拒绝" },
  { value: "default", label: "默认", desc: "读操作直接放行，写文件和执行命令前询问" },
  { value: "accept_edits", label: "自动接受编辑", desc: "读写文件直接放行，执行命令前仍询问" },
  { value: "auto", label: "全部放行", desc: "所有操作都不再询问，包括执行任意命令" },
];

/** 展示运行时档位的实际约束；不会更改后端权限规则。 */
export function describePermission(type: string | undefined, mode: PermissionMode) {
  if (!type) return t("尚未确认引擎，权限行为取决于模型配置");
  if (type === "codex") {
    if (mode === "default" || mode === "accept_edits") return t("工作区内写文件与运行命令不询问；越界或提权时可能询问");
    if (mode === "readonly") return t("只读沙箱；需要额外权限的操作可能询问");
    return t("不询问，也不使用 Codex 沙箱");
  }
  if (type === "claudecode" && mode === "readonly") return t("规划模式；不修改文件");
  return t(MODES.find((m) => m.value === mode)?.desc ?? "");
}
