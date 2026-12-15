"""Interactive, one-shot analysis. No generic network execution or credential storage."""

import base64
import hashlib
import json
import re

from access import BUILD, SALES, panels
from ark_models import MODELS
from business import deal, new, store
from intelligence import apply_model, messages, suspicious, sync
from profiles import ark, dialog, get, table, validate
from sources import add, ingest, parse
from storage import Problem, clean, now, pack, require, seal, uid, unseal


def handle_preview(t, u, d):
    require(
        u["role"] in (BUILD if d["action"] == "tryProfile" else SALES),
        "无业务权限",
        403,
    )
    require(d.get("consent") is True, "请确认处理范围和授权")
    test = d["action"] == "tryProfile"
    if test:
        p = dict(validate(d["profile"]), id="preview", version=0)
    else:
        p = get(t, d["profileId"])
    c = new(u["id"], "待核客户")
    c["profile"] = p
    cfg = t.cfg()
    peer = ""
    c["intake"] = ""
    if not test and d.get("file"):
        blob = base64.b64decode(d["file"], validate=True)
        require(len(blob) <= 4 * 1024 * 1024, "建档预览限 4 MB，大文件请先建档再导入")
        fmt, rows = parse(blob)
        require(fmt != "AX", "未知方向的 AX 记录请从客户的导入页逐条核实")
        require(len(rows) <= 300, "建档支持 300 条以内，大批量请先建档再导入")
        peer = d.get("peer", "") if fmt == "ZIP" else ""
        ingest(t, c, blob, d)
        c["intake"] = hashlib.sha256(blob).hexdigest()
    else:
        raw = p["sample"] if test else d["text"]
        for r in dialog(raw):
            add(c, r["text"], r["side"], hist=True, src="建档片段")
        c["intake"] = hashlib.sha256(raw.strip().encode()).hexdigest()
        sync(c, cfg)
    require(len(pack(c)) < 1400000, "文本过长，请先建档后分批导入")
    require(messages(c), "没有可用消息")
    same = [
        x
        for x in t.all("client")
        if x.get("intake") == c["intake"]
        or any(b["id"] == c["intake"] for b in x["batches"])
    ]
    if not test:
        require(not same, "这份记录已入库，请核查已有客户以免重复建档")
    return c, cfg["model"], peer


def run(c, model, peer, d):
    p = c["profile"]
    source = d.get("engine", "ark")
    require(source in ["rules", "ark"])
    ms = [x for x in messages(c) if not suspicious(x["text"])][-16:]
    explicit = "，".join(m["text"] for m in ms if m["side"] == "customer")

    def guess(pattern):
        hit = re.search(pattern, explicit)
        return hit.group(1) if hit else ""

    name = peer or guess(
        r"(?:叫我|我是|我叫)([\u4e00-\u9fff]{1,6}?(?:女士|先生|老师|爸爸|妈妈|总|经理)|[\u4e00-\u9fff]{2,4})(?=[，。！？,！\n ]|$)"
    )
    org = guess(r"(?:来自|公司是|单位是)([^,，；。！\n]{2,32})")
    out = {}
    engine = "本地规则"
    status = ""
    if c["pref"] == "stop":
        status = "检测到拒联，已停用分析和联系建议。"
    elif ms and source != "rules":
        require(d.get("external") is True, "请单独确认允许发送至方舟")
        chosen = d.get("model") or model
        out = ark(ms, p, d.get("key"), chosen)
        engine = "方舟 · " + MODELS.get(chosen, chosen)
        try:
            apply_model(c, ms, out, engine)
        except Exception:
            raise Problem("模型没有返回有效的分析结果，请重试或选择规则")
        if c["job"].get("guard"):
            status = "检测到未经核实的试听或效果承诺，已拦截该回复。"
        if out.get("name") and isinstance(out["name"], str) and out["name"] in explicit:
            name = out["name"][:55]
        if out.get("org") and isinstance(out["org"], str) and out["org"] in explicit:
            org = out["org"][:90]
    else:
        c["job"] = {"status": "本地规则"}
    if not name:
        name = (
            ("家长" if "试听意愿" in table(p["fields"]) else "新咨询")
            + " · "
            + c["id"][:5]
        )
    quotes = [
        dict(
            field=f["field"],
            quote=f["quote"],
            engine=f["engine"],
            speaker=next((x["side"] for x in messages(c) if x["id"] == f["ref"]), ""),
        )
        for f in c["facts"]
    ]

    def first(k):
        return next((x["quote"] for x in quotes if x["field"] == k), "")

    subject = first("需求")
    if first("科目"):
        stage = next(
            (x for x in table(p["fields"]).get("学段", []) if x in explicit), ""
        )
        topic = next(
            (x for x in table(p["fields"]).get("科目", []) if x in explicit),
            first("科目"),
        )
        subject = stage + topic + " · 课程咨询"
    missing = [k for k in table(p["fields"]) if k not in {x["field"] for x in quotes}]
    nxt = out.get("next", "") if out else ""
    if suspicious(nxt) or (c["pref"] == "text" and re.search("打电话|致电|回电", nxt)):
        nxt = ""
    if c["job"].get("guard") and re.search("安排.{0,6}试听|预约.{0,4}试听", nxt):
        nxt = "核实试听条件和可用档期，取得家长确认后再预约。"
    if not nxt and missing and c["pref"] != "stop":
        nxt = "优先核实：" + missing[0]
    return dict(
        engine=engine,
        name=name,
        org=org,
        deal=subject[:48] or "首次咨询",
        summary=c["summary"],
        next=nxt,
        missing=missing,
        facts=quotes[:40],
        pref=c["pref"],
        notice=status,
        count=len(messages(c)),
        sent=len(ms) if out else 0,
    )


def analyze(db, d, session, auth):
    with db.tx() as t:
        u = auth(t, session)
        require(u, "请重新登录", 401)
        c, model, peer = handle_preview(t, u, d)
    if not d.get("key"):
        d = {**d, "key": getattr(db, "ark_key", "")}
    result = run(c, model, peer, d)
    with db.tx() as t:
        current = auth(t, session)
        require(current and current["id"] == u["id"], "登录已过期", 401)
        t.audit(u["id"], "交互试跑 · " + result["engine"])
        if d["action"] == "intake":
            from platform_desk import assistant

            result["references"] = (
                assistant(
                    t,
                    c["profile"]["id"],
                    " ".join(
                        m["text"]
                        for m in messages(c)
                        if m["side"] == "customer" and not suspicious(m["text"])
                    ),
                )
                if c["pref"] != "stop" and 10 in panels(t, u["role"])
                else []
            )
            protected = seal(
                t.key,
                pack(dict(c=c, expires=now() + 900)),
                ("preview-" + session).encode(),
            )
            result["ticket"] = base64.b64encode(protected).decode()
            result["similar"] = [
                v["name"]
                for v in t.all("client")
                if v["owner"] == u["id"] and v["name"] == result["name"]
            ]
    return result


def confirm(t, u, d, session):
    try:
        data = json.loads(
            unseal(
                t.key, base64.b64decode(d["ticket"]), ("preview-" + session).encode()
            )
        )
    except Exception:
        raise Problem("预览无效，请重新分析")
    c = data["c"]
    require(
        data["expires"] >= now() and c["owner"] == u["id"],
        "预览已过期，请重新生成",
        409,
    )
    if t.get("client", c["id"]):
        return {"id": c["id"]}
    require(u["role"] in SALES and d.get("consent") is True, "请核实建档授权")
    for v in t.all("client"):
        require(
            v.get("intake") != c["intake"]
            and not any(x["id"] == c["intake"] for x in v["batches"]),
            "已有相同来源的档案，请勿重复建档",
        )
        ext = c["source"].get("external")
        require(not ext or v["source"].get("external") != ext, "外部标识已被绑定")
    c.update(
        name=clean(d["name"], 55),
        org=clean(d.get("org", ""), 90, True),
        basis=clean(d["basis"], 120),
    )
    if d.get("deal"):
        deal(c, clean(d["deal"]))
    if d.get("watch") and (c["source"].get("me") or c["source"].get("external")):
        c["source"]["watch"] = True
    if d.get("originPost"):
        from growth import bind

        bind(t, c, d["originPost"])
    c["cloud"] = d.get("cloud") is True
    store(t, c, u["id"], "智能建档 · " + c["profile"]["name"])
    return dict(id=c["id"], message="已建档，候选信息请在需求档案中复核")


def save(t, u, d):
    require(u["role"] in BUILD, "没有方案编辑权限", 403)
    p = validate(d["profile"])
    key = d.get("profileId")
    from profiles import profiles

    require(
        not any(
            item["name"].casefold() == p["name"].casefold() and item["id"] != key
            for item in profiles(t)
        ),
        "该业务名称已存在，请更换名称",
    )
    if not key:
        key = uid()
        v = 1
    else:
        prior = t.get("profile", key)
        require(
            prior and prior["version"] == d["version"],
            "方案已变更，请刷新或另存副本",
            409,
        )
        v = prior["version"] + 1
    p.update(id=key, version=v)
    t.put("profile", key, p)
    t.audit(u["id"], "保存分析方案")
    return {"profile": p}
