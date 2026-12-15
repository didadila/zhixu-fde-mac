import base64
import copy
import hashlib

import profiles
from access import ROLES, SALES
from intelligence import allowed, messages, safe, sync, task
from sources import add, batch, ingest, parse, revoke
from storage import Problem, clean, now, passwd, require, uid, verify

STAGES = ["初步接洽", "需求确认", "方案沟通", "商务决策", "已赢单", "已流失"]


def find(rows, id):
    v = next((x for x in rows if x["id"] == id), None)
    require(v, "记录不存在或没有权限", 404)
    return v


def money(v):
    x = float(v or 0)
    require(0 <= x <= 10**11, "金额超出范围")
    return round(x, 2)


def date(v):
    x = int(v)
    require(946684800 < x < 4102444800, "请检查日期")
    return x


def user(t, d, role=None):
    name = clean(d["name"], 25)
    require(
        not any(u["name"].casefold() == name.casefold() for u in t.all("user")),
        "成员名已存在",
    )
    role = role or d["role"]
    require(role in ROLES, "角色无效")
    u = dict(
        id=uid(),
        name=name,
        role=role,
        password=passwd(d["password"]),
        active=True,
        epoch=1,
    )
    t.put("user", u["id"], u)
    return u


def public(u):
    return {k: u[k] for k in ("id", "name", "role", "active")}


def eligible(t, id):
    a = t.get("user", id)
    require(a and a["active"] and a["role"] in SALES, "负责人不可用")
    return id


def entry(c, event, who, note=""):
    c["log"].insert(0, dict(at=now(), event=event, actor=who, note=note))


def new(owner, name, org="", basis="客户授权", ai=True):
    return dict(
        id=uid(),
        owner=owner,
        name=clean(name, 55),
        org=clean(org, 90, True),
        basis=clean(basis, 120),
        source=dict(watch=False, folder=uid()),
        consent=True,
        ai=ai,
        cloud=False,
        created=now(),
        coverage="partial",
        pref="any",
        rev=0,
        version=0,
        messages=[],
        facts=[],
        deals=[],
        tasks=[],
        log=[],
        pending=[],
        batches=[],
        summary="",
        draft="",
        next="",
        job={"status": "未启用"},
    )


def deal(c, name, amount=0, stage="初步接洽"):
    v = dict(
        id=uid(),
        name=clean(name),
        amount=money(amount),
        stage=stage,
        owner=c["owner"],
        collab="",
        note="",
        reason="",
        updated=now(),
    )
    c["deals"].append(v)
    return v


def store(t, c, who, action, note=""):
    c["version"] += 1
    entry(c, action, who, note)
    t.put("client", c["id"], c)
    t.audit(who, action, c["id"])


def mask(c, who):
    if c["owner"] == who:
        v = copy.deepcopy(c)
        v["messages"] = messages(v)
        for p in v["pending"]:
            p.pop("payload", None)
        if not v["consent"]:
            v.update(
                messages=[],
                facts=[],
                summary="",
                next="",
                draft="",
                pending=[],
                log=[],
                batches=[],
                source=dict(watch=False),
                tasks=[],
                deals=[],
                basis="",
            )
        return v
    if not c["consent"]:
        return
    shared = [d for d in c["deals"] if who in [d["collab"], d["owner"]]]
    if not shared:
        return
    v = {
        k: c[k]
        for k in [
            "id",
            "name",
            "version",
            "owner",
            "pref",
            "coverage",
            "consent",
            "created",
        ]
    }
    return dict(
        v,
        shared=True,
        businessId=(c.get("profile") or profiles.BASE)["id"],
        deals=shared,
        tasks=[
            {**task, "ref": ""}
            for task in c["tasks"]
            if task["deal"] in {d["id"] for d in shared}
        ],
        facts=[],
        messages=[],
        log=[],
        pending=[],
        batches=[],
        summary="",
        draft="",
        next="",
        source={"watch": False},
        job={"status": "仅商机"},
    )


def total(cs):
    ds = [d for c in cs for d in c["deals"]]
    ts = [v for c in cs for v in c["tasks"]]
    acts = [v for c in cs for v in c["facts"] if v["status"] != "待确认"]
    done = [v for v in ts if v["status"] == "已完成"]
    return dict(
        n=len(cs),
        won=sum(d["amount"] for d in ds if d["stage"] == "已赢单"),
        stages=[sum(d["stage"] == s for d in ds) for s in STAGES],
        reviewed=len(acts),
        corrected=sum(f["status"] == "已修正" for f in acts),
        finished=len(done),
        onTime=sum(x["done"] <= x["due"] for x in done),
        stalled=sum(
            now() - d["updated"] > 7 * 86400 and d["stage"] not in STAGES[-2:]
            for d in ds
        ),
        watched=sum(c["source"]["watch"] for c in cs),
        gaps=sum(bool(c["pending"]) for c in cs),
        overdue=sum(v["status"] == "待办" and v["due"] < now() for v in ts),
    )


def state(t, u, root):
    users = list(map(public, t.all("user")))
    allc = t.all("client")
    cs = []
    for c in allc if u["role"] in SALES else []:
        v = mask(c, u["id"])
        if not v:
            continue
        if v["source"]["watch"]:
            v["path"] = str(root / "inbox" / v["source"]["folder"])
            v["checked"] = t.get("health", v["id"], 0)
        # Raw evidence is only returned by the audited per-customer endpoint.
        v["last"] = v["messages"][-1]["ts"] if v["messages"] else 0
        v["first"] = v["messages"][0]["ts"] if v["messages"] else 0
        v["count"] = len(v.pop("messages"))
        cs.append(v)
    scope = allc if u["role"] == "主管" else [c for c in allc if c["owner"] == u["id"]]
    stats = total([c for c in scope if c["consent"]])
    if u["role"] not in SALES:
        users = [public(u)]
        stats = {}
    if u["role"] == "运维":
        stats = {
            "watched": sum(c["source"]["watch"] for c in allc),
            "gaps": sum(bool(c["pending"]) for c in allc),
        }
    for a in users:
        if u["role"] == "主管":
            a["count"] = sum(c["owner"] == a["id"] for c in allc)
            a["open"] = sum(
                q["owner"] == a["id"] and q["status"] == "待办"
                for c in allc
                for q in c["tasks"]
            )
    audit = (
        sorted(t.all("audit"), key=lambda l: l["at"], reverse=True)[:50]
        if u["role"] in ["主管", "运维"]
        else []
    )
    if u["role"] == "运维":
        audit = [
            dict(at=x["at"], action=x["action"].split(" · ")[0].split("至")[0])
            for x in audit
        ]
    live = {
        (c["id"], q["id"], q["due"])
        for c in cs
        for q in c["tasks"]
        if q["status"] == "待办"
    }
    alerts = [
        a
        for a in t.all("alert")
        if a["owner"] == u["id"] and (a["client"], a["task"], a["due"]) in live
    ]
    return dict(
        alerts=alerts,
        me=public(u),
        users=users,
        clients=cs,
        stats=stats,
        audit=audit,
        cfg=t.cfg(),
        stages=STAGES,
        clock=now(),
    )


def command(t, u, d):
    a = d["action"]
    who = u["id"]
    admin = u["role"] == "主管"
    cfg = t.cfg()
    if a == "password":
        require(verify(d["current"], u["password"]), "原密码错误")
        u.update(password=passwd(d["password"]), epoch=u["epoch"] + 1)
        t.put("user", who, u)
        t.audit(who, "修改密码")
        return
    if a in ("settings", "member", "toggle", "role"):
        require(admin, "仅主管可管理工作区", 403)
        if a == "settings":
            previous = cfg.copy()
            cfg.update(
                start=int(d["start"]),
                end=int(d["end"]),
                weekends=bool(d.get("weekends")),
                sla=int(d["sla"]),
                org=clean(d["org"], 40),
                model=clean(d["model"], 100, True),
            )
            require(
                0 <= cfg["start"] < cfg["end"] <= 23 and 1 <= cfg["sla"] <= 1440,
                "时间范围不正确",
            )
            t.put("cfg", "main", cfg)
            if any(previous[k] != cfg[k] for k in ["start", "end", "weekends", "sla"]):
                for c in t.all("client"):
                    if c["consent"]:
                        sync(c, cfg, enqueue=False)
                        c["version"] += 1
                        t.put("client", c["id"], c)
        if a == "member":
            user(t, d)
        if a in ("toggle", "role"):
            v = t.get("user", d["uid"])
            require(v and v["id"] != who, "无法操作此成员")
            if a == "role":
                require(d["role"] in ROLES and d["role"] != v["role"], "请选择不同角色")
                require(v["role"] == d["previous"], "角色已改变，请刷新", 409)
            if v["active"] and (a == "toggle" or d["role"] not in SALES):
                for c in t.all("client"):
                    require(
                        c["owner"] != v["id"]
                        and all(x["owner"] != v["id"] for x in c["deals"]),
                        "请先转交该成员负责的客户及商机",
                    )
                    for x in c["deals"]:
                        if x["collab"] == v["id"]:
                            x["collab"] = ""
                            store(t, c, who, "回收协作权限")
            if a == "role":
                t.audit(who, "调整角色 · " + v["role"] + " → " + d["role"], v["id"])
                v["role"] = d["role"]
            else:
                v["active"] = not v["active"]
            v["epoch"] += 1
            t.put("user", v["id"], v)
        t.audit(
            who,
            {
                "settings": "更新工作区",
                "member": "新增成员",
                "toggle": "调整成员权限",
                "role": "变更成员角色",
            }[a],
        )
        return
    require(u["role"] in SALES, "无销售权限", 403)
    if a == "create":
        require(d.get("consent") is True, "请确认已获得授权")
        c = new(who, d["name"], d.get("org", ""), d["basis"], d.get("ai") is True)
        c["cloud"] = c["ai"] and d.get("cloud") is True
        c["profile"] = profiles.get(t, d.get("profileId", "general"))
        if d.get("deal"):
            deal(c, d["deal"], d.get("amount", 0))
        sync(c, cfg)
        store(t, c, who, "建档")
        return dict(id=c["id"])
    c = t.get("client", d["id"])
    require(c and mask(c, who), "无访问权限", 403)
    owner = c["owner"] == who
    require(owner or a in ["taskAction", "deal", "newTask"], "需要客户负责人权限", 403)
    require(d.get("version") == c["version"], "资料已更新，请刷新后重试", 409)
    if a == "erase":
        require(
            not c["consent"] and d.get("confirm") == c["name"], "先撤销授权并核对名称"
        )
        t.delete("client", c["id"])
        t.delete("health", c["id"])
        t.audit(who, "清除客户记录", c["id"])
        return
    require(c["consent"], "授权已撤销")
    note = ""
    refresh = False
    msg = ""
    if a == "assignProfile":
        p = profiles.get(t, d["profileId"])
        c["profile"] = p
        c["facts"] = [f for f in c["facts"] if f["status"] != "待确认"]
        action = "应用分析方案 · " + p["name"]
        refresh = True
    elif a == "module":
        p = c.get("profile") or profiles.BASE
        kind = d["kind"]
        schema = profiles.table(p["modules"])
        require(kind in schema, "此模块未启用")
        fields = {k: clean(d["values"].get(k, ""), 280, True) for k in schema[kind]}
        require(any(fields.values()), "请填写至少一个业务字段")
        c.setdefault("records", []).insert(
            0,
            dict(
                id=uid(),
                kind=kind,
                values=fields,
                at=now(),
                author=who,
                profile=p["name"],
            ),
        )
        action = "登记 · " + kind
    elif a == "profile":
        c.update(
            name=clean(d["name"], 55),
            org=clean(d["org"], 90, True),
            ai=d.get("ai") is True,
        )
        c["cloud"] = c["ai"] and d.get("cloud") is True
        action = "编辑档案" + (" · 允许方舟分析" if c["cloud"] else " · 关闭方舟分析")
        refresh = True
    elif a == "message":
        add(c, d["text"], d["side"], date(d["ts"]), hist=bool(d.get("history")))
        c["coverage"] = (
            "checked" if d.get("checked") and not c["pending"] else "partial"
        )
        action = "登记沟通"
        refresh = True
    elif a == "recall":
        ref = find(messages(c), d["ref"])
        revoke(c, ref["id"])
        action = "撤回证据"
        refresh = True
    elif a == "axStage":
        blob = base64.b64decode(d["file"], validate=True)
        fmt, rows = parse(blob)
        require(fmt == "AX" and len(blob) <= 512 * 1024, "仅接受小于 512 KB 的前台片段")
        sha = hashlib.sha256(blob).hexdigest()
        require(not any(b["id"] == sha for b in c["batches"]), "重复采集")
        batch(c, sha, "AX", len(rows), 0, "待核对")
        c["pending"].append(
            dict(
                id=sha,
                name="前台采集 · " + str(len(rows)) + " 条",
                ax=True,
                payload=d["file"],
            )
        )
        c["coverage"] = "partial"
        refresh = True
        action = "前台采集待核对"
        msg = "请到导入与复核页逐条核对发送人。"
    elif a == "import":
        msg = ingest(t, c, base64.b64decode(d["file"], validate=True), d)
        action = "授权导入"
        note = msg
    elif a == "watch":
        src = c["source"]
        src["watch"] = not src["watch"]
        if src["watch"]:
            require(src.get("external") or src.get("me"), "先导入一份文件并核实身份")
        action = "开启目录监听" if src["watch"] else "暂停目录监听"
    elif a == "unlink":
        require(d["basis"].strip(), "请填写解绑原因")
        c["source"] = dict(folder=uid(), watch=False)
        c["coverage"] = "partial"
        for m in c["messages"]:
            m["fp"] = None
        action = "解绑导入身份"
        note = clean(d["basis"])
        refresh = True
    elif a == "dismiss":
        item = find(c["pending"], d["ref"])
        c["pending"].remove(item)
        find(c["batches"], item["id"])["status"] = "已跳过"
        action = "跳过异常文件"
        note = clean(d["reason"])
        refresh = True
    elif a == "coverage":
        require(not c["pending"], "请先处理导入异常")
        require(d["value"] in ["partial", "checked"])
        c["coverage"] = d["value"]
        action = "核对消息覆盖"
        refresh = True
        if d.get("latest") and messages(c) and c["coverage"] == "checked":
            messages(c)[-1]["history"] = False
    elif a == "preference":
        require(d["value"] in ["stop", "text", "any"])
        c["pref"] = d["value"]
        c["prefRef"] = ""
        action = "调整联系偏好"
        note = clean(d["reason"])
        refresh = True
    elif a == "withdraw":
        c.pop("records", None)
        c.pop("intake", None)
        c.pop("profile", None)
        c.pop("originPost", None)
        c.pop("originTitle", None)
        c["consent"] = False
        c["ai"] = False
        c["cloud"] = False
        c["source"]["watch"] = False
        c["facts"] = []
        c["messages"] = []
        c["deals"] = []
        c["tasks"] = []
        c["log"] = []
        c["pending"] = []
        c["batches"] = []
        c["source"] = dict(watch=False, folder=uid())
        c["org"] = c["basis"] = ""
        action = "撤销授权并清理业务内容"
        refresh = True
    elif a == "review":
        f = find(c["facts"], d["ref"])
        require(
            f["status"] in ["待确认", "已确认", "已修正"] and allowed(c), "当前不可确认"
        )
        reject = d.get("reject")
        if f["status"] != "待确认":
            require(f.get("locked") is not True, "请先解锁")
        val = "" if reject else clean(d["value"], 350)
        f.setdefault("revisions", []).append(
            {k: v for k, v in f.items() if k in ["status", "at", "value", "by"]}
        )
        f.update(
            value=val,
            status="已驳回" if reject else "已确认" if val == f["quote"] else "已修正",
            locked=not reject,
            by=who,
            at=now(),
        )
        if f["field"] == "我方承诺":
            prev = next(
                (q for q in c["tasks"] if q["key"] == "promise:" + f["ref"]), None
            )
            if reject and prev and prev["status"] == "待办":
                prev.update(status="已取消", done=now(), result="承诺已驳回")
            if not reject:
                due = date(d["due"])
                if prev and prev["status"] == "待办":
                    prev.update(title=val, due=due)
                else:
                    task(c, val, due, "我方承诺", f["ref"], key="promise:" + f["ref"])
        action = f["status"] + " · " + f["field"]
        note = clean(d.get("reason", ""), 160, True)
    elif a == "unlock":
        find(c["facts"], d["ref"])["locked"] = False
        action = "解锁事实"
        note = clean(d["reason"])
    elif a == "newTask":
        rel = d.get("deal", "")
        item = find(c["deals"], rel) if rel else None
        require(owner or (item and item["owner"] == who), "仅负责人可安排待办", 403)
        kind = d["kind"]
        require(kind in ["内部核实", "等待复查", "我方承诺"])
        require(kind != "等待复查" or safe(c), "联系受限或记录不完整")
        task(
            c,
            clean(d["title"], 180),
            date(d["due"]),
            kind,
            deal=rel,
            owner=item["owner"] if item else who,
        )
        action = "新增待办"
    elif a == "taskAction":
        q = find(c["tasks"], d["task"])
        rel = find(c["deals"], q["deal"]) if q["deal"] else {}
        require(
            owner or q["owner"] == who or rel.get("collab") == who, "任务未授权", 403
        )
        require(q["status"] == "待办", "该任务状态已变化")
        action = d["mode"]
        require(action in ["已完成", "已取消", "延期"])
        note = clean(d["reason"], 350)
        if action == "延期":
            v = date(d["due"])
            require(v > max(now(), q["due"]), "请选择晚于原期限和当前时间的日期")
            q["due"] = v
        else:
            q.update(status=action, result=note, done=now())
        if d.get("nextTitle"):
            task(
                c,
                clean(d["nextTitle"]),
                date(d["nextDue"]),
                "内部核实",
                deal=q["deal"],
                owner=q["owner"],
            )
        action = "待办 · " + action
    elif a == "deal":
        if d.get("deal"):
            x = find(c["deals"], d["deal"])
            require(owner or who == x["owner"], "无编辑权限", 403)
        else:
            require(owner, "无新增权限", 403)
            x = deal(c, d["name"])
        stage = d["stage"]
        require(stage in STAGES)
        reason = clean(d.get("reason", ""), 160, stage not in STAGES[-2:])
        x.update(
            name=clean(d["name"]),
            stage=stage,
            amount=money(d["amount"]),
            reason=reason,
            note=clean(d.get("note", ""), 300, True),
            updated=now(),
        )
        if owner:
            x["owner"] = eligible(t, d.get("assignee") or who)
            x["collab"] = eligible(t, d["collab"]) if d.get("collab") else ""
            require(x["owner"] != x["collab"], "协作人与负责人不可相同")
        for q in c["tasks"]:
            if q["deal"] == x["id"] and q["status"] == "待办":
                q["owner"] = x["owner"]
                if stage in STAGES[-2:] and q["kind"] == "等待复查":
                    q.update(status="已取消", done=now(), result=stage)
        action = "商机 · " + stage
        note = x["name"]
    elif a == "transfer":
        target = eligible(t, d["target"])
        require(target != who, "请选择其他成员")
        c["owner"] = target
        c["cloud"] = False
        for x in c["deals"]:
            x.update(owner=target, collab="")
        for q in c["tasks"]:
            q["owner"] = target
        c["source"]["watch"] = False
        if not d.get("evidence"):
            c.pop("records", None)
            for m in c["messages"]:
                m.update(hidden=True, fp=None)
            c["facts"] = []
            c["log"] = []
            c["pending"] = []
            c["batches"] = []
            c["coverage"] = "partial"
            c["source"] = dict(folder=uid(), watch=False)
            c["basis"] = "交接摘要"
            for q in c["tasks"]:
                q.update(ref="", result="")
        action = "移交客户至 " + t.get("user", target)["name"]
        note = clean(d["reason"], 300)
        refresh = True
    elif a == "analyze":
        require(c["ai"] and allowed(c), "该客户已关闭分析或暂停联系")
        action = "重新分析"
        refresh = True
    else:
        raise Problem("未支持的操作")
    if refresh:
        sync(c, cfg)
    store(t, c, who, action, note)
    return dict(id=c["id"], message=msg)
