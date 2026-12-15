import argparse
import base64
import getpass
import json
import mimetypes
import os
import secrets
import sys
import threading
from collections import deque
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import automation
import platform_desk as fde
from access import BUILD, SALES, ROLES, panels, check, OPTIONAL
import growth
from growth.channels import Channels
from business import command, mask, state, user
from demo import seed
from intelligence import model_step
from ark_models import MODELS, valid_model
from profiles import profiles
from reminders import tick
from sources import preview, scan
from storage import DB, Problem, clean, now, pack, require, verify

ROOT = Path(__file__).resolve().parent


class Desk:
    def __init__(self, db, demo=False, content=False):
        self.content = content
        self.db = db
        self.demo = demo
        db.ark_key = "" if demo else os.environ.get("ARK_API_KEY", "").strip()
        self.sessions = {}
        self.stopped = threading.Event()
        self.channels = Channels(self)
        self.failures = deque()
        self.errors = set()
        self.lock = threading.RLock()
        if demo:
            with db.tx() as t:
                seed(t)
                growth.seed(t)
                fde.demo_roles(t)

    def login(self, t, a, d):
        if a == "demo":
            require(self.demo, "未开启演示", 403)
            role = d.get("role", "主管")
            require(role in ROLES)
            u = next(v for v in t.all("user") if v["role"] == role and v["active"])
        elif a == "setup":
            require(not self.demo and not t.all("user"), "工作区已创建")
            cfg = t.cfg()
            cfg["org"] = clean(d["org"], 40)
            t.put("cfg", "main", cfg)
            u = user(t, d, "主管")
        else:
            while self.failures and self.failures[0] < now() - 120:
                self.failures.popleft()
            require(len(self.failures) < 10, "请稍后再试", 429)
            u = next((v for v in t.all("user") if v["name"] == d["name"].strip()), None)
            if not u or not u["active"] or not verify(d["password"], u["password"]):
                self.failures.append(now())
                raise Problem("账号或密码错误", 403)
        t.audit(u["id"], "登录")
        token = secrets.token_urlsafe(32)
        self.sessions[token] = (u["id"], u["epoch"], now() + 12 * 3600)
        return token

    def who(self, t, s):
        auth = self.sessions.get(s)
        if not auth or auth[2] < now():
            return
        u = t.get("user", auth[0])
        if u and u["active"] and u["epoch"] == auth[1]:
            return u

    def api(self, s, d):
        a = d.get("action")
        if self.content:
            require(
                a
                in (
                    "setup",
                    "login",
                    "logout",
                    "state",
                    "settings",
                    "member",
                    "toggle",
                    "role",
                    "password",
                    "backup",
                    "saveProfile",
                    "tryProfile",
                )
                or (
                    isinstance(a, str) and a.startswith("growth") and a != "growthLink"
                ),
                "独立内容库未启用销售功能",
                403,
            )
        if a == "growthChannel":
            return self.channels.api(s, d), None
        if isinstance(a, str) and a.startswith("growth"):

            def content_user(t, session):
                u = self.who(t, session)
                require(u, "请先登录", 401)
                check(5 in panels(t, u["role"], self.content))
                return u

            return growth.api(self.db, content_user, s, d), None
        if a == "logout":
            self.sessions.pop(s, None)
            self.channels.disconnect(s)
            return {}, ""
        if a in ("tryProfile", "intake"):
            return automation.analyze(self.db, d, s, self.who), None
        if a == "settings":
            require(valid_model(d.get("model")), "请选择方舟模型或有效的 ep- 接入点")
            key = clean(d.get("arkKey", ""), 256, True)
            if key or d.get("clearKey"):
                require(not self.demo, "演示区不保留密钥")
                require(not (key and d.get("clearKey")), "请勿同时更新和清空密钥")
                require(
                    not key or (key.isascii() and key.isprintable() and " " not in key),
                    "请检查密钥格式",
                )
        with self.db.tx() as t:
            if a in ("login", "setup", "demo"):
                token = self.login(t, a, d)
                if a == "demo":
                    self.sessions.pop(s, None)
                return {}, token
            u = self.who(t, s)
            if a == "state":
                info = {
                    "demo": self.demo,
                    "contentOnly": self.content,
                    "setup": not t.all("user"),
                    "issues": list(self.errors),
                    "database": "PostgreSQL" if self.db.pg else "SQLite",
                }
                if u:
                    info.update(state(t, u, self.db.path))
                    info.update(arkModels=MODELS, arkReady=bool(self.db.ark_key))
                    role = u["role"]
                    info.update(
                        pages=panels(t, role, self.content),
                        roles=ROLES if role == "主管" or self.demo else [],
                    )
                    if role != "运维":
                        info["profiles"] = (
                            profiles(t)
                            if role in SALES | BUILD
                            else [
                                {k: p[k] for k in ("id", "name", "version")}
                                for p in profiles(t)
                            ]
                        )
                    if role not in SALES:
                        info["cfg"] = (
                            dict(info["cfg"], model="工作区默认模型")
                            if role == "运维"
                            else info["cfg"]
                        )
                        info["clients"] = []
                    if not self.content:
                        info["platform"] = fde.panel(t, u)
                        if role == "主管":
                            info.update(
                                optional=OPTIONAL,
                                matrix={k: panels(t, k) for k in OPTIONAL},
                            )
                        if role in SALES and 10 in info["pages"]:
                            references = t.all("fdeDef")
                            for client in info["clients"]:
                                if (
                                    client.get("consent")
                                    and not client.get("shared")
                                    and client.get("ai")
                                    and client["pref"] != "stop"
                                ):
                                    client["references"] = fde.assistant(
                                        t,
                                        (client.get("profile") or {"id": "general"})[
                                            "id"
                                        ],
                                        " ".join(
                                            f["quote"]
                                            for f in client["facts"]
                                            if f["status"]
                                            in ("待确认", "已确认", "已修正")
                                        )[:2500],
                                        references,
                                    )
                return info, None
            require(u, "登录已失效，请重新登录", 401)
            if isinstance(a, str) and a.startswith("fde"):
                rid = clean(d.get("requestId", ""), 64, True)
                if rid and a != "fdeTrial":
                    k = u["id"] + "." + str(u["epoch"]) + "." + rid
                    if t.get("fdeRequest", k):
                        return t.get("fdeRequest", k), None
                out = fde.command(t, u, d)
                if rid and a != "fdeTrial":
                    t.put("fdeRequest", k, out)
                return out, None
            if a not in (
                "settings",
                "member",
                "toggle",
                "role",
                "backup",
                "password",
                "saveProfile",
            ):
                check(u["role"] in SALES)
            if a in ("member", "role", "toggle", "settings"):
                check(u["role"] == "主管")
            if a == "saveProfile":
                return automation.save(t, u, d), None
            if a == "intakeConfirm":
                out = automation.confirm(t, u, d, s)
                if out.get("message"):
                    fde.on_client(t, a, t.get("client", out["id"]), d)
                return out, None
            if a == "preflight":
                require(
                    u["role"] != "运维" and d.get("consent") is True,
                    "请先确认授权",
                    403,
                )
                blob = base64.b64decode(d["file"], validate=True)
                require(len(blob) <= 4 * 1024 * 1024, "建档文件请控制在 4 MB 内")
                out = preview(blob)
                require(
                    out["fmt"] != "AX" and len(out["names"]) <= 2,
                    "请从已有客户的导入页核实身份",
                )
                return out, None
            if a == "evidence":
                c = t.get("client", d["id"])
                require(c and c["owner"] == u["id"] and c["consent"], "无原文权限", 403)
                t.audit(u["id"], "查看原文", c["id"])
                return {
                    "messages": mask(c, u["id"])["messages"],
                    "version": c["version"],
                }, None
            if a in ("preview", "axReview"):
                c = t.get("client", d["id"])
                require(
                    c and c["owner"] == u["id"] and c["consent"], "需要客户授权", 403
                )
                if a == "axReview":
                    payload = next(
                        (
                            x["payload"]
                            for x in c["pending"]
                            if x.get("ax") and x["id"] == d["ref"]
                        ),
                        None,
                    )
                    require(payload, "该片段已处理")
                    t.audit(u["id"], "查看待核片段", c["id"])
                    return dict(preview(base64.b64decode(payload)), file=payload), None
                return preview(base64.b64decode(d["file"], validate=True)), None
            if a == "backup":
                require(
                    u["role"] == "主管" and verify(d["password"], u["password"]),
                    "需要主管验证",
                    403,
                )
                t.audit(u["id"], "创建加密快照")
            else:
                require(
                    not (self.demo and a in ["password", "member", "toggle", "role"]),
                    "演示区不管理账号",
                )
                if d.get("requestId"):
                    k = (
                        u["id"]
                        + "."
                        + str(u["epoch"])
                        + "."
                        + clean(d["requestId"], 64)
                    )
                    old = t.get("request", k)
                    if old:
                        return old, None
                result = command(t, u, d) or {"ok": True}
                if a in (
                    "create",
                    "deal",
                    "module",
                    "transfer",
                    "withdraw",
                    "assignProfile",
                    "preference",
                    "message",
                    "import",
                ):
                    fde.on_client(t, a, t.get("client", result["id"]), d)
                if a == "settings" and (key or d.get("clearKey")):
                    self.db.ark_key = key
                if d.get("requestId"):
                    t.put("request", k, result)
                return result, None
        return {
            "file": base64.b64encode(self.db.backup(clean(d["secret"], 128))).decode()
        }, None

    def workers(self):
        cache = {}

        def run(name, fn, seconds):
            while not self.stopped.is_set():
                try:
                    res = fn()
                    self.errors.discard(name)
                    self.stopped.wait(0.2 if res else seconds)
                except Exception:
                    self.errors.add(name)
                    print("后台任务失败，将重试", name, file=sys.stderr)
                    self.stopped.wait(5)

        for args in [
            ("渠道同步异常", self.channels.tick, 10),
            ("选题日报异常", lambda: growth.tick(self.db), 60),
            ("提醒异常", lambda: tick(self.db), 20),
            (
                "目录扫描异常",
                lambda: not fde.paused(self.db, "scan") and scan(self.db, cache),
                2,
            ),
            (
                "分析任务异常",
                lambda: not fde.paused(self.db, "model") and model_step(self.db),
                2,
            ),
        ]:
            if self.content and args[0] not in ("选题日报异常", "渠道同步异常"):
                continue
            threading.Thread(target=run, args=args, daemon=True).start()


class LocalServer(ThreadingHTTPServer):
    def stop_workers(self):
        if not self.app.stopped.is_set():
            self.app.stopped.set()
            self.app.channels.disconnect()

    def shutdown(self):
        self.stop_workers()
        super().shutdown()

    def server_close(self):
        if hasattr(self, "app"):
            self.stop_workers()
        super().server_close()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, status, body, ct="application/json; charset=utf-8", token=None):
        data = body if isinstance(body, bytes) else pack(body)
        self.send_response(status)
        self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        if token is not None:
            self.send_header(
                "Set-Cookie",
                self.server.cookie
                + "="
                + token
                + "; Path=/; SameSite=Strict; HttpOnly; Max-Age="
                + ("43200" if token else "0"),
            )
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            path = "/index.html"
        if path not in ["/index.html", "/app.js", "/app.css", "/icon.svg"]:
            return self.send(404, {})
        self.send(
            200,
            (ROOT / "static" / path[1:]).read_bytes(),
            mimetypes.guess_type(path)[0] + "; charset=utf-8",
        )

    def do_POST(self):
        try:
            host = self.headers.get("Host", "")
            require(
                host == self.server.host
                and self.headers.get("Origin") == "http://" + host
                and self.headers.get("X-Desk") == "salesdesk"
                and self.path == "/api",
                "只允许本机页面请求",
                403,
            )
            size = int(self.headers.get("Content-Length", "0"))
            require(0 < size <= 25 * 1024**2, "文件太大")
            d = json.loads(self.rfile.read(size))
            require(isinstance(d, dict))
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            token = cookies.get(self.server.cookie)
            out, key = self.server.app.api(token.value if token else "", d)
            self.send(200, out, token=key)
        except Problem as e:
            self.send(e.code, {"error": str(e)})
        except (
            ValueError,
            TypeError,
            KeyError,
            OverflowError,
            AttributeError,
            IndexError,
        ):
            self.send(400, {"error": "请检查输入格式、必填项与时间"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            print("Request failed:", type(e).__name__, file=sys.stderr)
            self.send(500, {"error": "操作失败，未完成的事务已回滚"})


def serve(db, port, demo=False, content=False):
    app = Desk(db, demo, content)
    server = LocalServer(("127.0.0.1", port), Handler)
    server.app = app
    server.host = "127.0.0.1:" + str(server.server_port)
    server.cookie = "sd" + str(port)
    app.workers()
    print("SalesDesk http://" + server.host, flush=True)
    return server


if __name__ == "__main__":
    os.umask(0o077)
    p = argparse.ArgumentParser()
    p.add_argument("--data", default=os.getenv("SALES_DATA", str(ROOT / ".local")))
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--demo", action="store_true")
    mode.add_argument("--content", action="store_true")
    p.add_argument("--port", type=int)
    p.add_argument("--restore", type=Path)
    args = p.parse_args()
    db = DB(
        Path(args.data)
        / ("demo" if args.demo else "content" if args.content else "workspace"),
        None if args.demo or args.content else os.getenv("SALES_DATABASE_URL"),
    )
    if args.restore:
        db.restore(args.restore.read_bytes(), getpass.getpass("快照口令："))
        print("已恢复。请核验权限、监听目录及备份之后的授权变化。")
    else:
        try:
            svr = serve(
                db,
                args.port or (8765 if args.demo else 8767 if args.content else 8766),
                args.demo,
                args.content,
            )
            if os.getenv("SALES_OPEN") == "1":
                import webbrowser

                webbrowser.open("http://" + svr.host)
            with svr:
                svr.serve_forever()
        except KeyboardInterrupt:
            pass
