"""Local implementation console. Events, approvals and effects share the caller's transaction."""

import datetime
import hashlib
import re
import secrets
from collections import Counter
from decimal import Decimal, InvalidOperation
from access import BUILD, OPS, SALES, ROLES, check, panels, OPTIONAL
from intelligence import allowed, task, extract
from profiles import get, dialog
from storage import Problem, clean, now, require, uid, pack

EVENTS = ["客户建档", "登记业务记录", "商机赢单", "新增对象记录", "推进对象状态"]
CHECKS = [
    "核实数据来源与处理范围",
    "确认业务字段和负责人",
    "用脱敏样本试跑分析",
    "核对审批与重复执行",
    "实测备份恢复及重启",
    "使用方签收与交接",
]
TYPES = ["文本", "数字", "日期", "金额"]


def cfg(t, id, kind, active=True):
    x = t.get("fdeDef", id)
    require(
        x and x["kind"] == kind and (x["active"] or not active),
        "配置不存在或已停用",
        409,
    )
    return x


def version(x, d):
    require(x and d.get("version") == x["version"], "内容已变化，请刷新后再试", 409)


def write(t, u, d):
    role = u["role"]
    check(role in BUILD)
    kind = d["kind"]
    require(kind in ("object", "flow", "skill", "doc"))
    old = cfg(t, d["id"], kind, False) if d.get("id") else None
    if old:
        version(old, d)
        check(kind != "flow" or old["approval"] or role == "主管")
        t.put("fdeHistory", old["id"] + "." + str(old["version"]), old)
    if d["action"] == "fdeToggle":
        require(old)
        x = dict(old, active=not old["active"])
    else:
        name = clean(d["name"], 48)
        pid = get(t, d["profileId"])["id"]
        require(not old or old["profileId"] == pid, "配置不可跨业务移动")
        require(
            not any(
                v["kind"] == kind
                and v["profileId"] == pid
                and v["name"] == name
                and v["id"] != d.get("id")
                for v in t.all("fdeDef")
            ),
            "同业务下名称已存在",
        )
        x = dict(
            id=old["id"] if old else uid(),
            name=name,
            kind=kind,
            profileId=pid,
            active=old["active"] if old else True,
        )
        if kind == "object":
            require(not old, "已使用的结构请另建对象，避免影响旧记录")
            fields = []
            for line in clean(d["schema"], 800).splitlines():
                if not line.strip():
                    continue
                k, _, v = line.strip().partition("=")
                k = clean(k, 24)
                v = v.strip() or "文本"
                require(
                    k not in ("constructor", "__proto__", "prototype")
                    and v in TYPES
                    and k not in [a["name"] for a in fields],
                    "字段须唯一，类型为文本、数字、日期或金额",
                )
                fields.append(dict(name=k, type=v))
            steps = [clean(s, 18) for s in re.split("[,，、]", clean(d["steps"], 200))]
            require(
                1 <= len(fields) <= 12
                and 2 <= len(steps) <= 8
                and len(set(steps)) == len(steps),
                "请填写 1–12 个字段、2–8 个不同状态",
            )
            parent = d.get("parent", "")
            if parent:
                require(cfg(t, parent, "object")["profileId"] == pid)
            x.update(fields=fields, steps=steps, parent=parent)
        elif kind == "flow":
            event = d["event"]
            require(event in EVENTS)
            obj = d.get("object", "") if event in EVENTS[3:] else ""
            if event in EVENTS[3:]:
                require(cfg(t, obj, "object")["profileId"] == pid, "请选择本业务对象")
            hours = int(d["hours"])
            require(1 <= hours <= 720, "请设置 1 到 720 小时")
            approval = d.get("approval") is not False
            check(approval or role == "主管")
            x.update(
                event=event,
                object=obj,
                hours=hours,
                title=clean(d["title"], 100),
                approval=approval,
            )
        else:
            x.update(body=clean(d["body"], 3000), terms=clean(d["terms"], 180))
            require(terms(x), "请填写关键词")
            if kind == "doc":
                until = clean(d.get("until", ""), 10, True)
                if until:
                    datetime.date.fromisoformat(until)
                x.update(source=clean(d["source"], 120), until=until)
            else:
                x.update(agent=clean(d["agent"], 36))
    x.update(version=1 if not old else old["version"] + 1, at=now())
    t.put("fdeDef", x["id"], x)
    t.audit(u["id"], "平台配置 · " + kind + " v" + str(x["version"]))
    return {"id": x["id"]}


def terms(x):
    return [v.strip().casefold() for v in re.split("[,，、]", x["terms"]) if v.strip()]


def fresh(x):
    return x["active"] and (
        not x.get("until")
        or x["until"]
        >= datetime.datetime.fromtimestamp(
            now(), datetime.timezone(datetime.timedelta(hours=8))
        )
        .date()
        .isoformat()
    )


def assistant(t, pid, text, definitions=None):
    hits = []
    for x in definitions if definitions is not None else t.all("fdeDef"):
        if x["kind"] not in ("doc", "skill") or not fresh(x) or x["profileId"] != pid:
            continue
        matched = [term for term in terms(x) if term in text.casefold()]
        if matched:
            hits.append(dict(x, matched=matched))
    return sorted(hits, key=lambda x: (-len(x["matched"]), x["name"]))[:8]


def record(t, u, d):
    check(u["role"] in SALES)
    obj = cfg(t, d["object"], "object")
    if obj["parent"]:
        cfg(t, obj["parent"], "object")
    if d["action"] == "fdeAdvance":
        r = t.get("fdeRecord", d["id"])
        check(r and r["owner"] == u["id"] and r["object"] == obj["id"])
        version(r, d)
        require(r["step"] + 1 < len(obj["steps"]), "已完成")
        r.update(step=r["step"] + 1, version=r["version"] + 1)
        event = EVENTS[4]
    else:
        parent = d.get("parent", "")
        if obj["parent"]:
            rel = t.get("fdeRecord", parent)
            check(rel and rel["owner"] == u["id"] and rel["object"] == obj["parent"])
        else:
            require(not parent)
        values = {}
        for f in obj["fields"]:
            v = clean(d["values"].get(f["name"], ""), 240)
            if f["type"] == "日期":
                datetime.date.fromisoformat(v)
            if f["type"] in ("数字", "金额"):
                try:
                    num = Decimal(v)
                    require(
                        num.is_finite()
                        and abs(num) <= 10**12
                        and (
                            f["type"] != "金额"
                            or (num >= 0 and num.as_tuple().exponent >= -2)
                        ),
                        "请检查数字范围及金额小数位",
                    )
                except (InvalidOperation, ArithmeticError):
                    raise Problem("请输入有效数字")
            values[f["name"]] = v
        r = dict(
            id=uid(),
            version=1,
            object=obj["id"],
            owner=u["id"],
            step=0,
            parent=parent,
            values=values,
        )
        event = EVENTS[3]
    r["at"] = now()
    t.put("fdeRecord", r["id"], r)
    t.audit(u["id"], event)
    emit(t, event, obj["profileId"], r["owner"], r["id"], str(r["version"]), obj["id"])
    return dict(id=r["id"])


def apply(t, r):
    # Only internal actions are supported. Revalidate the target at approval time.
    if r["object"]:
        cfg(t, r["object"], "object")
        owner = t.get("user", r["owner"])
        require(
            owner
            and owner["active"]
            and owner["role"] in SALES
            and 11 in panels(t, owner["role"]),
            "负责人暂时无权完成对象任务",
        )
        rec = t.get("fdeRecord", r["target"])
        require(
            rec and rec["owner"] == r["owner"] and str(rec["version"]) == r["stamp"],
            "对象状态已改变，请驳回旧任务",
        )
    else:
        c = t.get("client", r["target"])
        require(
            c
            and c["owner"] == r["owner"]
            and allowed(c)
            and (c.get("profile") or {"id": "general"})["id"] == r["profileId"],
            "客户授权或业务已变化",
        )
        if r["event"] == "商机赢单":
            require(
                any(
                    d["id"] == r["stamp"] and d["stage"] == "已赢单" for d in c["deals"]
                ),
                "商机状态已变更",
            )
        q = task(c, r["title"], now() + r["hours"] * 3600, key="fde:" + r["id"])
        require(q, "重复任务", 409)
        r["task"] = q["id"]
        c["version"] += 1
        t.put("client", c["id"], c)
    r.update(status="待办", due=now() + r["hours"] * 3600)


def emit(t, event, pid, owner, target, stamp, obj=""):
    for f in t.all("fdeDef"):
        if (
            f["kind"] != "flow"
            or not f["active"]
            or f["profileId"] != pid
            or f["event"] != event
            or f["object"] != obj
        ):
            continue
        key = hashlib.sha256(pack([f["id"], target, stamp])).hexdigest()
        if t.get("fdeRun", key):
            continue
        r = dict(
            id=key,
            flow=f["id"],
            name=f["name"],
            title=f["title"],
            profileId=pid,
            event=event,
            owner=owner,
            target=target,
            object=obj,
            stamp=stamp,
            hours=f["hours"],
            revision=f["version"],
            version=1,
            status="待审批",
            at=now(),
        )
        if not f["approval"]:
            apply(t, r)
        t.put("fdeRun", key, r)
        t.audit("system", "流程触发 · " + event)


def on_client(t, action, c, d):
    if action in ("transfer", "withdraw", "erase", "assignProfile") or not allowed(c):
        for r in t.all("fdeRun"):
            if not r["object"] and r["target"] == c["id"]:
                if r["status"] == "待审批" or action in (
                    "withdraw",
                    "erase",
                    "transfer",
                ):
                    t.delete("fdeRun", r["id"])
        return
    if action in ("create", "intakeConfirm"):
        event, stamp = EVENTS[0], "create"
    elif action == "module":
        event, stamp = EVENTS[1], c["records"][0]["id"]
    elif action == "deal" and d["stage"] == "已赢单":
        event, stamp = EVENTS[2], d.get("deal") or c["deals"][-1]["id"]
    else:
        return
    emit(
        t,
        event,
        (c.get("profile") or {"id": "general"})["id"],
        c["owner"],
        c["id"],
        stamp,
    )


def decide(t, u, d):
    r = t.get("fdeRun", d["id"])
    require(r, "任务已失效", 409)
    version(r, d)
    mode = d["mode"]
    if mode in ("批准", "驳回"):
        check(u["role"] == "主管")
        require(r["status"] == "待审批", "已处理", 409)
        if mode == "批准":
            f = cfg(t, r["flow"], "flow")
            require(f["version"] == r["revision"], "流程已变化，请驳回旧任务")
            apply(t, r)
        else:
            r["status"] = "已驳回"
    else:
        check(u["role"] in SALES and u["id"] == r["owner"] and r["object"])
        require(mode == "完成" and r["status"] == "待办", "任务状态已变化", 409)
        r["status"] = "已完成"
    r.update(version=r["version"] + 1, updated=now())
    t.put("fdeRun", r["id"], r)
    t.audit(u["id"], "内部任务 · " + mode)


SURFACE = {"object": 6, "doc": 10, "flow": 8, "skill": 9}


def panel(t, u):
    role = u["role"]
    builder = role in BUILD
    defs = t.all("fdeDef")
    show = panels(t, role)
    visible = [x for x in defs if SURFACE[x["kind"]] in show and (builder or fresh(x))]
    records = (
        [x for x in t.all("fdeRecord") if x["owner"] == u["id"]]
        if role in SALES and 6 in show
        else []
    )
    runs = []
    clients = (
        {c["id"]: c for c in t.all("client")} if role in OPS or role in SALES else {}
    )
    for r in t.all("fdeRun") if 11 in show else []:
        if role == "销售" and r["owner"] != u["id"]:
            continue
        if not r["object"]:
            c = clients.get(r["target"])
            if not c or not c["consent"] or c["owner"] != r["owner"]:
                continue
            if r.get("task"):
                q = next((q for q in c["tasks"] if q["id"] == r["task"]), None)
                if not q:
                    continue
                r.update(status=q["status"], due=q["due"])
        if role not in SALES:
            r = {
                k: r[k]
                for k in ("event", "at", "status", "revision", "id", "profileId")
            }
        elif r["owner"] != u["id"]:
            r.pop("target", None)
            r.pop("stamp", None)
            r.pop("task", None)
        runs.append(r)
    result = dict(
        defs=[dict(x, fresh=fresh(x)) for x in visible],
        records=sorted(records, key=lambda x: -x["at"]),
        runs=sorted(runs, key=lambda x: -x["at"]),
    )
    if 7 in show:
        cs = [c for c in clients.values() if c["consent"]]
        result.update(
            health=dict(
                watches=sum(bool(c["source"]["watch"]) for c in cs),
                gaps=sum(len(c["pending"]) for c in cs),
                scan=max(
                    [t.get("health", c["id"], 0) for c in cs if c["source"]["watch"]]
                    or [0]
                ),
                channels=Counter(
                    a["platform"] for a in t.all("channel") if not a.get("synthetic")
                ),
                jobs=Counter(c["job"]["status"] for c in cs),
                sources=sum(bool(x.get("feed")) for x in t.all("library")),
                sync=t.get("fdeControl", "main", {}),
            )
        )
    if builder:
        result["history"] = sorted(
            [
                x
                for x in t.all("fdeHistory")
                if SURFACE[x["kind"]] in show
                and x["kind"] != "object"
                and (role == "主管" or x.get("approval", True))
            ],
            key=lambda x: -x["version"],
        )
        result["checks"] = CHECKS
        result["delivery"] = t.all("fdeDelivery")
    return result


def command(t, u, d):
    a = d["action"]
    role = u["role"]
    show = panels(t, role)
    if a == "fdePanels":
        check(role == "主管")
        target = d["role"]
        require(target in OPTIONAL and isinstance(d["selected"], list))
        require(all(k in OPTIONAL[target] for k in d["selected"]), "面板不可分配")
        require(d["previous"] == panels(t, target), "权限已变化，请刷新", 409)
        if target == "销售" and 11 not in d["selected"]:
            require(6 not in d["selected"], "使用业务对象需要同时开启任务与审批")
            ids = {x["id"] for x in t.all("user") if x["role"] == "销售"}
            require(
                not any(
                    x["object"]
                    and x["owner"] in ids
                    and x["status"] in ("待办", "待审批")
                    for x in t.all("fdeRun")
                ),
                "请先处理未结的销售对象任务",
            )
        t.put("fdePanels", target, d["selected"])
        t.audit(u["id"], "更新角色面板 · " + target)
        return {"ok": True}
    if a == "fdeRestore":
        check(role in BUILD and SURFACE.get(d["kind"]) in show)
        prev = t.get("fdeHistory", clean(d["id"], 32) + "." + str(int(d["revision"])))
        require(
            prev and prev["kind"] == d["kind"] and prev["kind"] != "object",
            "版本不存在",
        )
        return write(t, u, dict(prev, action="fdeSave", version=d["version"]))
    if a in ("fdeSave", "fdeToggle"):
        check(SURFACE.get(d["kind"]) in show)
        return write(t, u, d)
    check(
        {
            "fdeRecord": 6,
            "fdeAdvance": 6,
            "fdeTrial": 9,
            "fdeDecision": 11,
            "fdeDelivery": 12,
            "fdeControl": 7,
        }.get(a)
        in show
    )
    if a in ("fdeRecord", "fdeAdvance"):
        return record(t, u, d)
    if a == "fdeDecision":
        decide(t, u, d)
    elif a == "fdeControl":
        check(role == "主管")
        require(d["name"] in ("scan", "model"))
        v = t.get("fdeControl", "main", {})
        require(bool(v.get(d["name"])) == d["paused"], "开关已变化", 409)
        v[d["name"]] = not d["paused"]
        t.put("fdeControl", "main", v)
        t.audit(
            u["id"], "后台开关 · " + d["name"] + (" 暂停" if v[d["name"]] else " 启用")
        )
    elif a == "fdeDelivery":
        check(role in BUILD)
        key = get(t, d["profileId"])["id"]
        x = t.get("fdeDelivery", key, dict(profileId=key, version=0))
        version(x, d)
        done = d["done"]
        require(isinstance(done, list) and all(k in CHECKS for k in done))
        x.update(
            done=list(dict.fromkeys(done)),
            note=clean(d.get("note", ""), 600, True),
            version=x["version"] + 1,
            at=now(),
        )
        t.put("fdeDelivery", key, x)
        t.audit(u["id"], "更新实施验收")
    elif a == "fdeTrial":
        check(role in BUILD)
        p = get(t, d["profileId"])
        text = clean(d["text"], 2000)
        ms = [dict(m, id=uid(), ts=now()) for m in dialog(text)]
        hints = [x for x in assistant(t, p["id"], text) if SURFACE[x["kind"]] in show]
        t.audit(u["id"], "技能本地试跑")
        return dict(hits=hints, facts=extract(ms, p))
    else:
        raise Problem("未知平台操作")
    return {"ok": True}


def paused(db, key):
    with db.tx() as t:
        return t.get("fdeControl", "main", {}).get(key, False)


def demo_roles(t):
    from business import user

    for role in ROLES:
        if not any(u["role"] == role for u in t.all("user")):
            user(t, dict(name="演示" + role, password=secrets.token_hex(18)), role)
    if t.get("cfg", "fdeDemo"):
        return
    u = t.get("user", t.get("cfg", "demo"))

    def add(kind, name, **kw):
        return write(
            t,
            u,
            dict(action="fdeSave", kind=kind, name=name, profileId="general", **kw),
        )["id"]

    obj = add(
        "object",
        "报价单",
        schema="项目名称=文本\n报价金额=金额\n有效期=日期",
        steps="待核对,已确认,已归档",
    )
    add(
        "flow",
        "报价复核",
        event=EVENTS[3],
        object=obj,
        hours=24,
        title="复核报价范围与有效期",
        approval=True,
    )
    add(
        "skill",
        "需求核对",
        agent="销售助理",
        terms="报价,预算,迁移",
        body="先确认使用人数及交付时间，再核实是否需要迁移服务。",
    )
    add(
        "doc",
        "报价说明",
        source="示例服务手册 · 第 2 章",
        terms="报价,迁移,费用",
        body="报价单应注明使用期限、服务范围与有效期。数据迁移费用单独核算。",
    )
    record(
        t,
        u,
        dict(
            action="fdeRecord",
            object=obj,
            values={
                "项目名称": "团队协作版",
                "报价金额": "12800",
                "有效期": str(datetime.date.today() + datetime.timedelta(days=14)),
            },
        ),
    )
    from business import new, deal, store
    from sources import add as message
    from intelligence import sync

    who = next(v["id"] for v in t.all("user") if v["role"] == "销售")
    c = new(who, "苏晴", "云杉设计", "虚构演示")
    deal(c, "方案咨询", 6800)
    message(
        c,
        "想了解报价和迁移费用，预算八千元。",
        "customer",
        now() - 120,
        hist=True,
        src="演示会话",
    )
    sync(c, t.cfg())
    task(c, "核实迁移需求与报价范围", now() + 86400)
    store(t, c, who, "建立演示客户")
    t.put("cfg", "fdeDemo", True)
