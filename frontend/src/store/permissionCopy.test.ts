import { describe, expect, it } from "vitest";
import { describePermission } from "./permissionCopy";

describe("实际运行时权限说明", () => {
  it("区分 Codex 的工作区沙箱、只读和无沙箱", () => {
    expect(describePermission("codex", "default")).toContain("工作区内写文件与运行命令不询问");
    expect(describePermission("codex", "accept_edits")).toBe(describePermission("codex", "default"));
    expect(describePermission("codex", "readonly")).toContain("可能询问");
    expect(describePermission("codex", "auto")).toContain("不使用 Codex 沙箱");
  });
  it("区分 Claude Code 的规划与未加载的引擎", () => {
    expect(describePermission("claudecode", "readonly")).toContain("规划模式");
    expect(describePermission("pi", "accept_edits")).toContain("执行命令前仍询问");
    expect(describePermission(undefined, "default")).toContain("尚未确认引擎");
  });
});
