"""Foreground only. Captures stay in pipes until the operator submits them to local review."""

import base64
import getpass
import http.client
import json
import os
import subprocess
from pathlib import Path

port = int(os.environ.get("SALES_PORT", "8766"))
host = f"127.0.0.1:{port}"
cookie = ""


def post(action, **data):
    global cookie
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        c.request(
            "POST",
            "/api",
            json.dumps(dict(action=action, **data)).encode(),
            {
                "Origin": "http://" + host,
                "X-Desk": "salesdesk",
                "Content-Type": "application/json",
                "Cookie": cookie,
            },
        )
        r = c.getresponse()
        out = json.loads(r.read())
        if r.status != 200:
            raise SystemExit(out.get("error", "服务异常"))
        if r.getheader("Set-Cookie"):
            cookie = r.getheader("Set-Cookie").split(";")[0]
        return out
    finally:
        c.close()


def main():
    print("仅在隔离的本机测试账号下使用。请确认已获得授权，且目标会话标题唯一。")
    if post("state")["setup"]:
        raise SystemExit("请先在工作区完成建档")
    post("login", name=input("工作区成员名："), password=getpass.getpass("成员密码："))
    try:
        state = post("state")
        cs = [c for c in state["clients"] if c["consent"] and not c.get("shared")]
        for i, c in enumerate(cs, 1):
            print(i, c["name"], c["org"])
        if not cs:
            raise SystemExit("暂无已获授权的客户")
        n = int(input("选择客户序号："))
        if not 1 <= n <= len(cs):
            raise SystemExit("序号无效")
        c = cs[n - 1]
        rows = []
        with subprocess.Popen(
            ["/usr/bin/swift", str(Path(__file__).with_name("AX.swift")), "--test"],
            stdout=subprocess.PIPE,
            text=True,
        ) as proc:
            for line in proc.stdout:
                if line.startswith("AXDATA "):
                    rows.append(base64.b64decode(line[7:]))
                else:
                    print(line.strip(), flush=True)
            if proc.wait() != 0:
                raise SystemExit("未能持续确认会话，放弃本轮")
        if not rows:
            return
        print("目标客户", c["name"], "。发送人和时间尚未核对。")
        if input("提交可见片段至本机待复核区？输入 YES 确认：") != "YES":
            return
        print(
            post(
                "axStage",
                id=c["id"],
                version=c["version"],
                file=base64.b64encode(b"\n".join(rows)).decode(),
            )["message"]
        )
    finally:
        post("logout")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyboardInterrupt):
        raise SystemExit("已停止，请检查工作台、输入和本机 Swift 环境")
