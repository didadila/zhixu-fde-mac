"""Phase two. Team editorial library with per-business topics and first-touch attribution."""

import datetime as dt
import re
from urllib.parse import urlsplit
from storage import Problem, clean, now, require, uid
from profiles import get
from business import store, money
from ark_models import valid_model, MODELS
from . import editor, feeds

TZ = dt.timezone(dt.timedelta(hours=8))
CHANNELS = {
    "小红书": ("xiaohongshu.com", "xhslink.com"),
    "抖音": ("douyin.com", "iesdouyin.com"),
}
SEED = [
    (
        "拿到报价单，哪些费用最容易漏看",
        "比价前要对齐计费单位、服务周期和交付范围。额外安装费、培训费和续费条件可以分别确认。",
    ),
    (
        "试用时要测什么",
        "先选一个团队每周都会遇到的场景，准备一份虚构样例，记录操作步骤、耗时和遇到的问题。",
    ),
    (
        "选供应商前，先问哪三个问题",
        "先确认谁来实施、验收看什么，以及出了问题谁负责。把口头说明转成能复查的书面记录。",
    ),
]
FAMILY = [
    (
        "试听时家长可以观察什么",
        "试听时可以记录孩子在哪一步主动提问，老师怎样引导孩子解释思路，课后能否复述一个具体例子。",
    ),
    (
        "科学课怎么比较",
        "比较课程时可以问清每次课的实验环节、材料费用和安全安排，再看课程目标是否符合家庭预期。",
    ),
    (
        "怎样核对课时费用",
        "家长可逐项核对课时长度、材料费用、缺课补课方式、退费条款和负责答疑的人。",
    ),
]


def today():
    return dt.datetime.fromtimestamp(now(), TZ).date().isoformat()


def library(t, p):
    return t.get(
        "library",
        p["id"],
        dict(
            id=p["id"],
            version=0,
            audience="正在比较课程的家长"
            if p["id"] == "education"
            else "正在评估" + p["name"] + "的潜在客户",
            style="用简明例子解释选择标准，提供可执行的清单，避免夸张承诺。",
            feed="",
            daily=False,
            sources=[],
            topics=[],
            day="",
            engine="",
            status="",
            lastRun="",
        ),
    )


def put(t, lib):
    lib["version"] += 1
    t.put("library", lib["id"], lib)


def add(lib, rows):
    count = 0
    for row in reversed(rows):
        if any(
            (row["url"] and x["url"] == row["url"])
            or (x["title"], x["text"]) == (row["title"], row["text"])
            for x in lib["sources"]
        ):
            continue
        if len(lib["sources"]) >= 100:
            break
        lib["sources"].insert(0, dict(row, id=uid(), at=now()))
        count += 1
    return count


def seed(t):
    for key, rows in [("general", SEED), ("education", FAMILY)]:
        lib = library(t, get(t, key))
        if lib["version"]:
            continue
        add(lib, [dict(title=a, text=b, url="", label="虚构示例") for a, b in rows])
        lib.update(
            topics=editor.ideas({}, lib["sources"], None, None),
            day=today(),
            engine="本地示例",
        )
        put(t, lib)


def find(lib, key):
    src = next((x for x in lib["sources"] if x["id"] == key), None)
    require(src, "素材已变化，请刷新", 409)
    return src


def scope(t, u, profile):
    require(u, "请先登录", 401)
    require(u["role"] in ["主管", "销售", "内容运营"], "没有内容权限", 403)
    p = get(t, profile)
    return p, library(t, p)


def home(t, u, lib):
    posts = [x for x in t.all("post") if x["profileId"] == lib["id"]]
    clients = [
        c
        for c in t.all("client")
        if c["consent"]
        and c.get("originPost")
        and (u["role"] == "主管" or c["owner"] == u["id"])
    ]
    entries = [
        r
        for r in t.all("growthLead")
        if r["profileId"] == lib["id"]
        and (u["role"] == "主管" or r["owner"] == u["id"])
    ]
    for x in posts:
        x["inquiries"] = [r for r in entries if r["postId"] == x["id"]]
        cs = [c for c in clients if c["originPost"] == x["id"]]
        deals = [d for c in cs for d in c["deals"]]
        won = [d for d in deals if d["stage"] == "已赢单"]
        x["stats"] = dict(
            valid=sum(r["quality"] == "有效" for r in x["inquiries"]),
            leads=len(cs),
            deals=len(deals),
            won=len(won),
            amount=round(sum(d["amount"] for d in won), 2),
        )
        x.update(editor.lint(x))
    return dict(lib=lib, posts=sorted(posts, key=lambda x: x["updated"], reverse=True))


def bind(t, c, pid):
    post = t.get("post", pid)
    require(post and post["state"] == "已发布", "请先登记作品发布")
    require(
        c["consent"]
        and (c.get("profile") or {"id": "general"})["id"] == post["profileId"],
        "仅能关联同业务的已授权客户",
    )
    require(not c.get("originPost"), "已有归因，请先解除原关联")
    c.update(originPost=pid, originTitle=post["platform"] + " · " + post["title"])


def getpost(t, u, d, write=True):
    x = t.get("post", d["postId"])
    require(x and x["profileId"] == d["profileId"], "找不到本业务作品", 404)
    if write:
        require(u["role"] == "主管" or x["owner"] == u["id"], "仅作者或主管能修改", 403)
        require(x["version"] == d["version"], "作品已有更新，请刷新", 409)
    return x


def save(t, u, x, event):
    x.update(version=x["version"] + 1, updated=now())
    x.setdefault("history", []).insert(0, dict(event=event, at=now(), by=u["name"]))
    t.put("post", x["id"], x)
    t.audit(u["id"], "内容 · " + event)
    return dict(id=x["id"])


def fields(d):
    return dict(
        title=clean(d["title"], 100),
        body=clean(d["body"], 5000),
        tags=clean(d.get("tags", ""), 180, True),
    )


def update(t, u, d, lib):
    a = d["action"]
    if a == "growthLink":
        require(u["role"] in ("主管", "销售"), "无客户关联权限", 403)
    if a == "growthHome":
        return home(t, u, lib)
    if a in ("growthSettings", "growthSource", "growthRemove"):
        require(d["version"] == lib["version"], "素材库已更新，请刷新", 409)
        if a == "growthSettings":
            require(u["role"] == "主管", "仅主管可以调整内容设置", 403)
            lib.update(
                audience=clean(d["audience"], 150),
                style=clean(d["style"], 1000),
                daily=d.get("daily") is True,
                feed=feeds.url(d["feed"]) if d.get("feed") else "",
            )
        elif a == "growthSource":
            row = dict(
                title=clean(d["title"], 100),
                text=clean(d["text"], 800),
                label=clean(d["label"], 60),
                url=feeds.url(d["url"]) if d.get("url") else "",
            )
            require(
                not any(
                    "个人信息" in note
                    for note in editor.problems(
                        row["text"] + row["title"] + row["label"]
                    )
                ),
                "请先移除个人信息",
            )
            require(add(lib, [row]), "素材已存在或已达到 100 条，请整理后再试")
        else:
            require(u["role"] == "主管", "仅主管可以移除素材", 403)
            lib["sources"].remove(find(lib, d["sourceId"]))
            lib["topics"] = [z for z in lib["topics"] if z["sourceId"] != d["sourceId"]]
        put(t, lib)
        t.audit(
            u["id"],
            {
                "growthSettings": "设置内容策略",
                "growthSource": "新增素材",
                "growthRemove": "移除素材",
            }[a],
        )
        return {}
    if a == "growthLead":
        x = getpost(t, u, d, False)
        require(
            x["state"] == "已发布" and d.get("confirmed") is True,
            "请核实线索授权及来源",
        )
        code = clean(d["code"], 50)
        require(
            re.fullmatch(r"[A-Za-z][a-zA-Z0-9_-]{2,49}", code)
            and not re.search(r"\d{11}", code),
            "请使用字母开头的匿名编号，勿用手机号或联系方式",
        )
        quality = d["quality"]
        require(quality in ["有效", "待核实", "无效"])
        prior = next(
            (
                r
                for r in t.all("growthLead")
                if r["code"].casefold() == code.casefold()
                and r["platform"] == x["platform"]
                and r["account"] == x["account"]
            ),
            None,
        )
        if prior:
            require(
                prior["postId"] == x["id"]
                and prior["owner"] == u["id"]
                and prior["id"] == d.get("leadId"),
                "同账号已有该线索编号，请从原记录修改",
            )
            prior.update(quality=quality, updated=now())
        else:
            require(not d.get("leadId"), "编号不可修改")
            prior = dict(
                id=uid(),
                profileId=lib["id"],
                postId=x["id"],
                code=code,
                platform=x["platform"],
                account=x["account"],
                owner=u["id"],
                quality=quality,
                created=now(),
                updated=now(),
            )
        t.put("growthLead", prior["id"], prior)
        t.audit(u["id"], "登记内容线索")
        return {}
    if a == "growthExport":
        bundle = []
        for x in home(t, u, lib)["posts"]:
            for r in x["inquiries"]:
                bundle.append(
                    {
                        k: v
                        for k, v in dict(r, url=x["url"], title=x["title"]).items()
                        if k != "owner"
                    }
                )
        t.audit(u["id"], "导出内容线索")
        return dict(entries=bundle)
    if a == "growthLink":
        x = getpost(t, u, d, False)
        c = t.get("client", d["clientId"])
        require(c and c["owner"] == u["id"] and c["consent"], "需要客户负责人权限", 403)
        require(c["version"] == d["clientVersion"], "客户已更新，请刷新", 409)
        if d.get("remove"):
            require(c.get("originPost") == x["id"])
            c.pop("originPost")
            c.pop("originTitle")
            event = "解除内容归因"
        else:
            bind(t, c, x["id"])
            event = "关联内容来源"
        store(t, c, u["id"], event, x["title"])
        return {}
    x = getpost(t, u, d)
    require(not x.get("channelJob"), "该稿件有未决发布任务，请在渠道中心核验", 409)
    if a == "growthEdit":
        require(x["state"] != "已发布", "已发布版本不可覆盖")
        x.update(**fields(d), state="草稿", advice="", reviewedBy="", reviewModel="")
        event = "保存修改"
    elif a == "growthApprove":
        require(
            x["state"] == "草稿"
            and all(d.get(k) is True for k in ("confirmed", "facts", "privacy")),
            "请逐项核对后确认",
        )
        require(not editor.lint(x)["errors"], "请先处理审核风险")
        x.update(state="待发布", reviewedBy=u["name"], reviewed=now())
        event = "人工审核通过"
    elif a == "growthPublish":
        require(
            x["state"] == "待发布" and d.get("confirmed") is True,
            "请完成审核并确认已经发布",
        )
        url = feeds.url(d["url"])
        host = urlsplit(url).hostname
        require(
            any(host == h or host.endswith("." + h) for h in CHANNELS[x["platform"]]),
            "作品链接与发布渠道不符",
        )
        require(
            not any(
                p.get("url", "").split("?")[0] == url.split("?")[0]
                for p in t.all("post")
            ),
            "该作品链接已登记",
        )
        from .reports import remote_id

        rid = remote_id(x["platform"], url)
        require(
            not rid
            or not any(
                p["platform"] == x["platform"]
                and remote_id(x["platform"], p.get("url", "")) == rid
                for p in t.all("post")
            ),
            "该作品 ID 已登记",
        )
        x.update(
            state="已发布",
            url=url,
            account=clean(d["account"], 60),
            published=now(),
            views=0,
            likes=0,
        )
        event = "登记发布"
    elif a == "growthMetrics":
        require(x["state"] == "已发布")
        x["cost"] = money(d.get("cost", x.get("cost", 0)))
        x["minutes"] = int(d.get("minutes", x.get("minutes", 0)))
        require(0 <= x["minutes"] <= 1000000)
        for k in ("views", "likes"):
            n = int(d[k])
            require(0 <= n <= 10**10, "数据超出范围")
            if x[k] != n:
                x.update(holdMetrics=True, manualAt=now())
            x[k] = n
        event = "更新表现"
    else:
        raise Problem("未知操作")
    return save(t, u, x, event)


def api(db, auth, session, d):
    a = d["action"]
    with db.tx() as t:
        u = auth(t, session)
        p, lib = scope(t, u, d["profileId"])
        if a not in ("growthIdeas", "growthDraft", "growthReview", "growthSync"):
            return update(t, u, d, lib)
        require(d["libraryVersion"] == lib["version"], "业务素材已更新，请刷新", 409)
        model = None
        key = ""
        if a == "growthSync":
            require(u["role"] == "主管" and lib["feed"], "请先由主管设置订阅源", 403)
        elif d.get("model") != "rules" and not (
            a == "growthDraft" and d.get("model") == "manual"
        ):
            model = d.get("model") or t.cfg()["model"]
            require(
                valid_model(model) and d.get("external") is True, "请确认本次方舟调用"
            )
            key = d.get("key") or db.ark_key
            require(key, "请在工作区配置方舟密钥，或为本次请求填写密钥")
        context = editor.brief(p, lib)
        if a == "growthReview":
            x = getpost(t, u, d)
            require(x["state"] == "草稿" and model, "AI 复核需要选择方舟模型和草稿")
            require(not editor.lint(x)["errors"], "请先处理本地检查发现的风险")
        if a == "growthDraft":
            r = find(lib, d["sourceId"])
            topic = dict(title=clean(d["title"], 100), angle=clean(d["angle"], 400))
            guidance = clean(d.get("guidance", ""), 500, True)
    # Never hold the database lock while waiting for an upstream service.
    engine = MODELS.get(model, model) if model else "本地模板"
    try:
        if a == "growthIdeas":
            require(lib["sources"], "请先添加素材")
            topics = editor.ideas(context, lib["sources"][:12], model, key)
        elif a == "growthDraft" and d.get("model") == "manual":
            require(d["platform"] in CHANNELS)
            result = fields(d)
            engine = "自有稿件"
        elif a == "growthDraft":
            result = fields(
                editor.compose(context, r, topic, d["platform"], guidance, model, key)
            )
        elif a == "growthReview":
            advice = editor.check(context, x, model, key)
        else:
            rows = feeds.fetch(lib["feed"])
    except (KeyError, TypeError, AttributeError, IndexError) as e:
        raise Problem("返回格式不完整，请调整素材或更换模型") from e
    with db.tx() as t:
        current = auth(t, session)
        require(current and current["id"] == u["id"], "登录已过期", 401)
        _, fresh = scope(t, current, p["id"])
        require(
            fresh["version"] == lib["version"], "素材已变化，结果未覆盖，请刷新", 409
        )
        if a == "growthDraft":
            x = dict(
                **result,
                id=uid(),
                version=0,
                profileId=p["id"],
                owner=u["id"],
                author=u["name"],
                state="草稿",
                engine=engine,
                source=r,
                topic=topic,
                platform=d["platform"],
                created=now(),
                advice="",
            )
            return save(t, u, x, "生成草稿")
        if a == "growthReview":
            x = getpost(t, current, d)
            x.update(advice=advice, reviewModel=engine)
            return save(t, u, x, "AI 复核")
        if a == "growthSync":
            require(current["role"] == "主管", "无权同步", 403)
            count = add(
                lib, [dict(r, label=urlsplit(lib["feed"]).hostname) for r in rows]
            )
            lib["status"] = f"新增 {count} 条素材 · 已去重，库容量 100 条"
        else:
            lib.update(day=today(), topics=topics, engine=engine)
        put(t, lib)
        t.audit(
            u["id"], "同步公开订阅" if a == "growthSync" else "生成选题 · " + engine
        )
        return dict(message=lib["status"] if a == "growthSync" else "已生成选题")


def tick(db):
    day = today()
    if dt.datetime.fromtimestamp(now(), TZ).hour < 8:
        return
    with db.tx() as t:
        lib = next(
            (x for x in t.all("library") if x["daily"] and x["lastRun"] != day), None
        )
        if not lib:
            return
        lib["lastRun"] = day
        put(t, lib)
    rows = []
    status = "从素材库生成"
    if lib["feed"]:
        try:
            rows = feeds.fetch(lib["feed"])
            status = "公开订阅已检查"
        except Problem as e:
            status = "同步失败，沿用已有素材 · " + str(e)
    with db.tx() as t:
        if t.get("library", lib["id"])["version"] != lib["version"]:
            return
        if rows:
            add(lib, [dict(r, label=urlsplit(lib["feed"]).hostname) for r in rows])
        if lib["day"] != day and lib["sources"]:
            lib.update(
                topics=editor.ideas({}, lib["sources"], None, None),
                day=day,
                engine="每日模板",
            )
        lib["status"] = day + " · " + status
        put(t, lib)
        t.audit("system", "更新本地选题日报")
    return True
