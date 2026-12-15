"""Single-threaded Chrome sessions. Only the visible creator's fixed pages are used."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
from storage import require, Problem
from .reports import dashboard, XHS

PATHS = {
    XHS: (
        "https://creator.xiaohongshu.com",
        "/publish/publish?from=homepage&target=",
        "/statistics/data-analysis",
        "/api/galaxy/creator/datacenter/note/analyze/list",
    ),
    "抖音": (
        "https://creator.douyin.com",
        "/creator-micro/content/upload",
        "/creator-micro/content/manage",
        "/web/api/creator/item/list",
    ),
}


def text(post):
    return "\n\n".join(filter(None, [post["body"], post.get("tags", "")]))


def start_url(platform, video):
    base, path, *_ = PATHS[platform]
    return base + path + (("video" if video else "image") if platform == XHS else "")


def check_page(page, platform, editor=False):
    url = urlsplit(page.url)
    require(
        "https://" + url.netloc == PATHS[platform][0]
        and url.scheme == "https"
        and "/login" not in url.path,
        "请在专用窗口完成登录并打开对应创作页面",
    )
    if editor:
        require(
            url.path.startswith(
                "/publish/" if platform == XHS else "/creator-micro/content/"
            ),
            "请先回到发布页并核对账号",
        )
    require(
        not page.get_by_text(
            re.compile(r"^(短信登录|扫码登录|验证码登录|安全验证|请完成验证)$")
        ).first.is_visible(),
        "请本人完成平台验证",
    )


def form(page):
    return (
        page.locator('input[placeholder*="标题"]:visible:not([placeholder*="商品"])'),
        page.locator(
            '.tiptap[contenteditable=true]:visible,.ProseMirror[contenteditable=true]:visible,.zone-container[contenteditable=true]:visible,[contenteditable=true][data-placeholder*="描述"]:visible,textarea[placeholder*="正文"]:visible'
        ),
    )


def lines(value):
    return [s for s in value.replace("\r", "").strip().split("\n") if s.strip()]


def verify(page, post):
    check_page(page, post["platform"], True)
    title, body = form(page)
    require(title.count() == body.count() == 1, "编辑框缺失或不唯一，请在平台检查")
    val = body.evaluate("e=>e.tagName==='TEXTAREA'?e.value:e.innerText")
    require(
        title.input_value().strip() == post["title"]
        and lines(val) == lines(text(post)),
        "页面文案与审核稿不一致，请核对，未触发提交",
    )


def prepare(page, post, files, video):
    platform = post["platform"]
    check_page(page, platform, True)
    kind = "video" if video else "image"
    picker = page.locator(f'input[type=file][accept*="{kind}"]')
    if not picker.count() and not video:
        tab = page.get_by_text(
            "上传图文" if platform == XHS else "发布图文", exact=True
        )
        if tab.count() == 1 and tab.is_visible():
            tab.click()
    if video and not picker.count():
        picker = page.locator('input[type=file]:not([accept*="image"])')
    picker.first.wait_for(state="attached", timeout=7000)
    require(
        picker.count() == 1 and picker.evaluate("e=>!e.files.length"),
        "请打开空白上传页，核实素材类型",
    )
    check_page(page, platform, True)
    picker.set_input_files(files, timeout=90000)
    title, body = form(page)
    title.first.wait_for(timeout=90000)
    body.first.wait_for(timeout=10000)
    check_page(page, platform, True)
    require(title.count() == body.count() == 1, "无法唯一确定标题或正文")
    title.fill(post["title"])
    body.fill(text(post))
    body.blur()
    page.wait_for_timeout(350)
    verify(page, post)


def submit(page, post):
    verify(page, post)
    button = page.get_by_role("button", name="发布", exact=True)
    require(
        button.count() == 1 and button.is_visible() and button.is_enabled(),
        "发布按钮缺失、受限或不唯一，需人工核验",
    )
    # One click only. Never confirm any secondary dialog or assume platform acceptance.
    button.click(timeout=3500, no_wait_after=True)


def read(ctx, platform):
    origin, _, path, api = PATHS[platform]
    page = ctx.new_page()
    try:

        def match(r):
            u = urlsplit(r.url)
            return (
                r.request.method in ("GET", "POST")
                and u.scheme == "https"
                and u.netloc == urlsplit(origin).netloc
                and u.path.rstrip("/") == api
            )

        with page.expect_response(match, timeout=24000) as result:
            page.goto(origin + path, wait_until="domcontentloaded", timeout=20000)
            check_page(page, platform)
        response = result.value
        require(response.ok, "创作者后台未返回可用数据，请核对登录与授权")
        return dashboard(platform, response.body())
    finally:
        page.close()


class Browser:
    def __init__(self, demo):
        self.demo = demo
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="creator")
        self.contexts = {}
        self.editor = {}
        self.browser = None
        self.pw = None

    def call(self, key, platform, op, **params):
        try:
            return self.pool.submit(self._run, key, platform, op, params).result()
        except Problem:
            raise
        except ImportError:
            raise Problem("需先安装 requirements.txt 中的 Playwright")
        except Exception as e:
            raise Problem(
                "Chrome 任务中断，请检查专用窗口、登录和页面控件，或改用报表导入 · "
                + type(e).__name__
            )

    def _run(self, key, platform, op, d):
        if op == "close":
            ctx = self.contexts.pop(key, None)
            self.editor.pop(key, None)
            if ctx:
                try:
                    ctx.close()
                except Exception:
                    pass
            if not self.contexts:
                if self.browser:
                    self.browser.close()
                if self.pw:
                    self.pw.stop()
                self.browser = self.pw = None
            return
        require(not self.demo, "演示空间禁止连接真实平台")
        if op == "open":
            from playwright.sync_api import sync_playwright

            if not self.pw:
                self.pw = sync_playwright().start()
            if not self.browser or not self.browser.is_connected():
                self.contexts.clear()
                self.editor.clear()
                self.browser = self.pw.chromium.launch(channel="chrome", headless=False)
            ctx = self.contexts.get(key)
            if not ctx or not ctx.pages:
                if ctx:
                    ctx.close()
                ctx = self.browser.new_context(
                    locale="zh-CN", accept_downloads=False, service_workers="block"
                )
                self.contexts[key] = ctx
            p = ctx.new_page()
            self.editor[key] = (p, None)
            p.set_default_timeout(6000)
            p.goto(
                start_url(platform, d["video"]),
                wait_until="domcontentloaded",
                timeout=30000,
            )
            p.bring_to_front()
            return
        ctx = self.contexts.get(key)
        require(ctx and ctx.pages, "请先打开专用窗口并确认账号")
        if op == "read":
            return read(ctx, platform)
        p, jid = self.editor[key]
        require(not p.is_closed(), "创作页已关闭")
        if op == "prepare":
            require(jid is None, "请核验上一份稿件后打开新的创作页")
            self.editor[key] = (p, d["job"])
            prepare(p, d["post"], d["files"], d["video"])
            p.bring_to_front()
        elif op == "submit":
            require(jid == d["job"], "窗口或稿件已变化，请人工核验")
            self.editor[key] = (p, None)
            submit(p, d["post"])


# Local test pages use the same upload, verification, submit and report parsers.
# Every request is intercepted, all other destinations are blocked.
def local_fixture(platform, fixtures):
    x = platform == XHS
    post = dict(
        platform=platform,
        title="同名案例",
        body="演练第一段\n\n核对第二段",
        tags="#本地演练",
    )
    origin, _, path, api = PATHS[platform]
    url = start_url(platform, not x)
    rid = "650000000000000000000011" if x else "7654321098765432101"
    payload = (
        {
            "data": {
                "note_infos": [
                    dict(
                        id=rid,
                        read_count=735,
                        like_count=45,
                        comment_count=9,
                        fav_count=16,
                        share_count=7,
                        imp_count=912,
                    )
                ]
            }
        }
        if x
        else {
            "items": [
                dict(
                    id=int(rid),
                    metrics=dict(
                        view_count=851,
                        like_count=71,
                        comment_count=3,
                        favorite_count=2,
                        share_count=9,
                        cover_show=1200,
                    ),
                )
            ]
        }
    )
    files = [
        str(fixtures / f)
        for f in (["image1.png", "image2.png"] if x else ["sample.mp4"])
    ]
    html = (
        '<meta charset="utf-8"><input multiple type=file accept="'
        + ("image/*" if x else "video/*")
        + '"><input placeholder="填写标题"><div class="'
        + ("tiptap" if x else "zone-container")
        + '" contenteditable="true">旧的文案</div><button onclick="window.n=(window.n||0)+1">发布</button>'
    )

    def route(r):
        target = r.request.url
        if target == url:
            r.fulfill(content_type="text/html", body=html)
        elif target == origin + path:
            r.fulfill(
                content_type="text/html", body='<script>fetch("' + api + '")</script>'
            )
        elif target == origin + api:
            r.fulfill(content_type="application/json", body=json.dumps(payload))
        else:
            r.abort()

    return post, files, url, route, rid


def rehearsal(platform, fixtures):
    from playwright.sync_api import sync_playwright

    post, files, url, route, rid = local_fixture(platform, fixtures)
    x = platform == XHS
    with sync_playwright() as pl:
        b = pl.chromium.launch(channel="chrome", headless=True)
        try:
            ctx = b.new_context(offline=True, service_workers="block")
            ctx.route("**/*", route)
            p = ctx.new_page()
            p.set_default_timeout(3000)
            p.goto(url)
            prepare(p, post, files, not x)
            require(
                p.locator("input[type=file]").evaluate("el=>el.files.length")
                == len(files)
            )
            submit(p, post)
            require(p.evaluate("window.n") == 1)
            rows = read(ctx, platform)
            require(rows[0][0] == rid)
            return rows
        finally:
            b.close()
