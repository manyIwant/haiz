"""Run the isolated Lab in Chromium with all nonlocal requests blocked."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("site", type=Path)
    cli.add_argument("fixtures", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--browser", default="/usr/bin/chromium")
    args = cli.parse_args()
    cases = [json.loads(line) for line in args.fixtures.read_text(encoding="utf-8").splitlines()]
    entries = [item for item in cases if item.get("events") and item["sender"] == "official"]
    if not entries:
        raise ValueError("The offline history replay requires confirmed-source examples with prior events")
    with ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(args.site))) as server, sync_playwright() as playwright:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        base=f"http://127.0.0.1:{server.server_port}"
        browser=playwright.chromium.launch(executable_path=args.browser,args=["--no-sandbox"])
        try:
            page=browser.new_page(viewport={"width":393,"height":852},timezone_id="Asia/Shanghai")
            errors=[]
            outside=[]
            page.on("pageerror",lambda error: errors.append(str(error)))
            def intercept(route):
                if route.request.url.startswith(base+"/"):
                    route.continue_()
                else:
                    outside.append(route.request.url)
                    route.abort()
            page.route("**/*",intercept)
            page.goto(base+"/unified-lab.html")
            page.get_by_role("checkbox",name="将通知来源设为独立已核实").check()
            outputs=[]
            for row in entries:
                page.get_by_role("textbox",name="通知原文").fill(row["text"])
                page.get_by_role("textbox",name="已确认历史事项（每行一条）").fill("\n".join(
                    e["title"] + (" | " + e["subject"] if e.get("subject") else "") for e in row["events"]))
                page.get_by_label("参考时间").fill(row["now"][:16])
                assignment=row["senderContext"]["assignment"]
                page.get_by_label("虚构发信人角色").select_option(assignment["role"])
                page.get_by_label("已确认任教学科").fill(assignment.get("subject",""))
                page.get_by_role("button",name="实时运行").click()
                page.get_by_role("heading",name="本地结构候选对照").wait_for(timeout=30000)
                page.get_by_text("四种候选及编辑分数",exact=True).click()
                actual=json.loads(page.locator("details[open] pre").inner_text())
                encoded=row["text"].encode("utf-16-le")
                for frame in actual["adjusted"]["frames"]:
                    span=frame["span"]
                    assert encoded[2*span["s"]:2*span["e"]].decode("utf-16-le")==span["text"],row["id"]
                changed=page.get_by_text("处历史变更。",exact=False).count()
                outputs.append({"id":row["id"],"frameEvidence":actual["adjusted"]["frames"],"changeVisible":bool(changed)})
            assert not errors,errors
            assert not outside,outside
            assert any(item["changeVisible"] for item in outputs), "No visible history adjustment"
            assert any(frame.get("change",{}).get("state")=="blocked" for item in outputs for frame in item["frameEvidence"])
            args.output.write_text(json.dumps(outputs,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
            print(f"{len(outputs)} offline scenarios, {sum(item['changeVisible'] for item in outputs)} with a visible history adjustment")
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    main()
