#!/usr/bin/env python3
"""Exercise the built Studio UI with a fake Electron bridge, never a real agent.

Serve frontend/dist, then run with Python Playwright and Chromium installed.
For an existing binary use --chromium /path/to/chromium.
"""
import argparse
import json
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BRIDGE = r"""({skin}) => {
  let sid = 'a', seq = 0, listener, provider = 'Local', mode = 'default';
  const ongoing = new Set(), pending = {}, decisions = [];
  const titles = {a: '会话 A：监控检查', b: '会话 B：变更审批'};
  const profiles = [
    {name:'Local', type:'fake', available:true, models:['Demo']},
    {name:'Codex', type:'codex', available:true, models:['default']},
  ];
  const status = (id) => ({
    session_id:id, title:titles[id], provider, model:provider === 'Codex' ? 'default':'Demo',
    permission_mode:mode, workspace:'/demo/project', usage:{input_tokens:0,output_tokens:0},
    running:ongoing.has(id), running_sessions:[...ongoing],
  });
  function emit(id, type, data) {
    const event = {v:1, id:'e'+(++seq), seq, ts:new Date().toISOString(), session_id:id, agent_id:'main', type, data};
    if(type==='permission_request') pending[data.request_id]=event;
    if(type==='permission_resolved') delete pending[data.request_id];
    listener(event);
  }
  window.mosaic = {
    platform:'win32',
    onEvent(cb){ listener=cb; return ()=>{}; },
    async call(name,args){
      if(name==='GetUIPrefs') return {language:'zh',skin,updateCheck:'off'};
      if(name==='GetStatus') return status(sid);
      if(name==='GetProfiles') return profiles;
      if(name==='ListSessions') return Object.keys(titles).map(id=>({id,title:titles[id],provider,model:'Demo',workspace:'/demo/project',updated_at:new Date().toISOString()}));
      if(name==='LoadSession'){ sid=args[0]; return {status:status(sid),events:Object.values(pending).filter(e=>e.session_id===sid),earlier:0}; }
      if(name==='SetModel'){ provider=args[0]; return status(sid); }
      if(name==='SetPermissionMode'){ mode=args[0]; return mode; }
      if(name==='RespondPermission'){
        const [id,decision]=args, event=pending[id];
        decisions.push([id,decision]);
        if(event) emit(event.session_id,'permission_resolved',{request_id:id,call_id:event.data.call_id,decision});
      }
      return null;
    }
  };
  window.fixture = {decisions, start(id){ongoing.add(id);emit(id,'turn_start',{turn_id:'t'+id,provider,model:'Demo'});}, request(id,key){emit(id,'permission_request',{request_id:key,call_id:key,tool:'write_file',risk:'write',summary:'修改示例文件',input:{path:'example.txt'}});}};
}"""


def open_page(browser, url, width=768, scale=1, skin="ruyao"):
    page = browser.new_page(viewport={"width": width, "height": 800}, device_scale_factor=scale)
    page.add_init_script(f"({BRIDGE})({json.dumps({'skin': skin})})")
    page.goto(url)
    expect(page.get_by_role("textbox", name="消息输入框")).to_be_enabled()
    expect(page.locator(".studio-header")).to_contain_text("会话 A")
    return page


def verify_approvals(page, width, screenshots):
    page.evaluate("fixture.start('a'); fixture.start('b'); fixture.request('b','p1');")
    target = page.get_by_role("button", name="打开待审批会话（共 1 项）")
    expect(target).to_be_visible()
    assert "待审批 1" in page.title()
    dialog = page.get_by_role("alertdialog", name="需要你的确认")
    expect(dialog).not_to_be_visible()
    expect(page.get_by_role("textbox", name="消息输入框")).to_be_enabled()
    if width < 832:
        drawer = page.get_by_role("dialog", name="会话列表")
        page.get_by_role("button", name="会话列表").click()
        expect(drawer.get_by_role("button", name=re.compile("会话 B.*待审批 1"))).to_be_visible()
        page.keyboard.press("Escape")
        expect(drawer).not_to_be_visible()
    if screenshots:
        page.screenshot(path=str(screenshots / f"mosaic-approvals-{width}.png"))
    target.click()
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("button", name="稍后处理")).to_be_focused()
    if screenshots:
        page.screenshot(path=str(screenshots / f"mosaic-dialog-{width}.png"))
    page.keyboard.press("Enter")
    expect(dialog).not_to_be_visible()
    assert page.evaluate("fixture.decisions") == []
    page.get_by_role("button", name="处理", exact=True).click()
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    assert page.evaluate("fixture.decisions") == []
    page.get_by_role("button", name="处理", exact=True).click()
    expect(dialog).to_be_visible()
    dialog.get_by_role("button", name="仅此一次允许").click()
    expect(dialog).not_to_be_visible()
    expect(target).not_to_be_visible()
    assert page.evaluate("fixture.decisions") == [["p1", "allow"]]
    assert page.title() == "Mosaic"


def verify_composer(page, width):
    page.locator(".studio-composer-config select").first.select_option(label="Codex / default")
    expect(page.locator("#composer-permission-note")).to_contain_text("工作区内写文件与运行命令不询问")
    expect(page.locator("#composer-permission-note")).to_contain_text("不支持图片附件")
    box = page.get_by_role("textbox", name="消息输入框")
    box.fill("第一行\n第二行\n第三行")
    send = page.get_by_role("button", name="发送", exact=True)
    expect(send).to_be_enabled()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    bounds = send.bounding_box()
    assert bounds and bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= width
    assert bounds["y"] >= 0 and bounds["y"] + bounds["height"] <= 800
    more = page.get_by_text("更多操作", exact=True)
    if more.is_visible():
        more.click()
        expect(page.get_by_role("button", name="添加附件", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(more).to_be_focused()
    else:
        expect(page.get_by_role("button", name="添加附件", exact=True)).to_be_visible()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:4177")
    parser.add_argument("--chromium")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=args.chromium, args=["--no-sandbox", "--disable-dev-shm-usage"])
        contexts = 0
        for width in (1440, 1000, 768, 700):
            for skin in ("ruyao", "forest", "sunset", "nord"):
                for scale in (1, 1.25):
                    page = open_page(b, args.url, width, scale, skin)
                    verify_composer(page, width)
                    page.context.close()
                    contexts += 1
        for width in (1440, 768, 390):
            page = open_page(b, args.url, width)
            verify_approvals(page, width, args.screenshots)
            page.context.close()
        print(f"Chromium {b.version}: {contexts} composer combinations; approval flow at 1440, 768 and 390 CSS px.")
        b.close()


if __name__ == "__main__":
    main()
