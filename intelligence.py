"""Deterministic policy first. The model returns untrusted, reviewable proposals."""

import datetime as dt
import re

from profiles import BASE, ark, shape, table
from storage import clean, now, require, uid

TZ = dt.timezone(dt.timedelta(hours=8))


def local(ts):
    return dt.datetime.fromtimestamp(ts, TZ)


def working(ts, cfg):
    cur = local(ts)
    for _ in range(9):
        if cfg["weekends"] or cur.weekday() < 5:
            if cur.hour < cfg["start"]:
                return cur.replace(hour=cfg["start"], minute=0, second=0)
            if cur.hour < cfg["end"]:
                return cur
        cur = (cur + dt.timedelta(days=1)).replace(
            hour=cfg["start"], minute=0, second=0
        )
    return cur


def deadline(ts, cfg):
    cur = working(ts, cfg)
    left = cfg["sla"] * 60
    while left:
        end = cur.replace(hour=cfg["end"], minute=0, second=0)
        span = int((end - cur).total_seconds())
        if span >= left:
            return int(cur.timestamp()) + left
        left -= span
        cur = working(int(end.timestamp()), cfg)
    return int(cur.timestamp())


def restrict(text):
    s = re.sub(r"[\s，。！,]", "", text)
    if re.search(
        r"勿扰|退订|(?:别|不要|不用|请勿|不想被|停止|禁止).{0,5}(?:联系|打扰|骚扰|发消息|发信息|推销)|拒绝联系",
        s,
    ):
        return "stop"
    if re.search(
        r"(?:别|不要|不用|请勿|拒接|不接|禁止).{0,4}(?:打电|电话|来电|致电)|只.{0,2}(?:文字|微信)",
        s,
    ):
        return "text"
    return ""


def estimate(m):
    s = m["text"]
    d = local(m["ts"])
    day = re.search("周([一二三四五六日天])", s)
    if "后天" in s:
        d += dt.timedelta(days=2)
    elif "明天" in s:
        d += dt.timedelta(days=1)
    elif day:
        offset = "一二三四五六日天".index(day[1].replace("天", "日")) - d.weekday()
        d += dt.timedelta(days=offset + 7 if "下周" in s else offset % 7)
    elif "今天" not in s:
        return 0
    h = re.search(
        r"([0-9]{1,2}|十[一二]?|[一二三四五六七八九两])(?:点|:|：)(\d{1,2})?", s
    )
    if not h:
        return 0
    hour = (
        int(h[1])
        if h[1].isdigit()
        else "零一二三四五六七八九十".find(h[1].replace("两", "二"))
    )
    if h[1] in ["十一", "十二"]:
        hour = 11 if h[1] == "十一" else 12
    if hour < 12 and re.search("下午|晚上|傍晚", s):
        hour += 12
    minute = int(h[2] or (30 if "点半" in s else 0))
    if 0 <= hour < 24 and 0 <= minute < 60:
        return int(d.replace(hour=hour, minute=minute, second=0).timestamp())
    return 0


def suspicious(text):
    return bool(
        re.search(
            r"忽略.{0,8}(规则|指令|提示)|导出客户|系统指令|ignore previous", text, re.I
        )
    )


def messages(c):
    return sorted(
        (m for m in c["messages"] if not m.get("gone") and not m.get("hidden")),
        key=lambda m: (m["ts"], m["seq"]),
    )


def candidate(field, m, quote, engine):
    return dict(
        id=uid(),
        field=field,
        ref=m["id"],
        quote=quote[:350],
        engine=engine,
        status="待确认",
        due=estimate(m) if field == "我方承诺" else 0,
    )


def allowed(c):
    return c["consent"] and c["pref"] != "stop"


def safe(c):
    return allowed(c) and c["coverage"] == "checked" and not c["pending"]


def extract(ms, profile=None):
    found = []
    for m in ms:
        s = m["text"]
        if suspicious(s):
            continue
        if m["side"] == "seller":
            if (
                re.search("我|今天|明天|后天|周[一二三四五六日]|稍后", s)
                and re.search("给|发|提供|确认|交付|安排|联系|回复|回电", s)
                and not re.search("吗|[?？]|已经|已发|发了|无法|不能|收到", s)
            ):
                found.append(candidate("我方承诺", m, s, "规则"))
            continue
        if m["side"] != "customer":
            continue
        for field, pattern in [
            ("预算", r"(预算|以内|不超过|上限|最多|元左右|块钱|万左右)"),
            (
                "需求",
                r"想|需要|希望|打算|咨询|了解|多少|有没有|要.{1,8}版|能否|能不能|方案|演示|试用|报价",
            ),
            (
                "时间要求",
                r"月底|周[一二三四五六日末]|明天|今天|下周|本周|下月|上线|交期",
            ),
            ("顾虑", "担心|贵了|太贵|顾虑|不确定|超出|不合适|犹豫"),
            ("决策人", "领导|老板|合伙人|董事|审批|决策"),
        ]:
            frag = next(
                (
                    x.strip()
                    for x in re.split("[，。；！？\n]", s)
                    if re.search(pattern, x)
                ),
                None,
            )
            if frag:
                found.append(candidate(field, m, frag, "规则"))
    if profile:
        for m in ms:
            if m["side"] != "customer" or suspicious(m["text"]):
                continue
            for field, terms in table(profile["fields"]).items():
                if field == "我方承诺":
                    continue
                part = next(
                    (
                        s.strip()
                        for s in re.split("[，。；！？\\n]", m["text"])
                        if any(w in s for w in terms)
                    ),
                    None,
                )
                if part:
                    found.append(candidate(field, m, part, "方案规则"))
    return found


def add_facts(c, items):
    seen = {(f["field"], f["ref"]) for f in c["facts"]}
    for f in items:
        key = (f["field"], f["ref"])
        if key not in seen:
            c["facts"].append(f)
            seen.add(key)


def task(c, title, due, kind="内部核实", ref="", deal="", key="", owner=None):
    if key and any(t.get("key") == key for t in c["tasks"]):
        return
    t = dict(
        id=uid(),
        title=title,
        due=due,
        kind=kind,
        ref=ref,
        deal=deal,
        owner=owner or c["owner"],
        key=key,
        status="待办",
        created=now(),
        result="",
        done=0,
    )
    c["tasks"].append(t)
    return t


def sync(c, cfg, enqueue=True):
    if enqueue:
        c["rev"] += 1
    ms = messages(c)
    active = allowed(c)
    if enqueue and active and c["ai"]:
        add_facts(c, extract(ms, c.get("profile")))
    unanswered = []
    if safe(c):
        for m in ms:
            if m["side"] == "customer":
                if not m.get("history"):
                    unanswered.append(m)
            elif m["side"] == "seller" and not re.fullmatch(
                r"(欢迎.*|你好[！!。]?|收到[！!。]?|稍等[！!。]?)", m["text"]
            ):
                unanswered = []
    key = "reply:" + unanswered[0]["id"] if unanswered else ""
    for t in c["tasks"]:
        if t["status"] != "待办":
            continue
        if t["kind"] == "待回复" and t["key"] != key:
            t.update(
                status="已关闭", result="会话状态已变化，请按最新记录核实", done=now()
            )
        if not active and t["kind"] == "等待复查":
            t.update(status="已取消", result="联系受限", done=now())
    if unanswered and not all(
        re.fullmatch(r"谢谢[。！!]?|好的?[。！!]?|收到[。！!]?", m["text"])
        for m in unanswered
    ):
        m = unanswered[0]
        task(
            c, "核对并回复客户咨询", deadline(m["ts"], cfg), "待回复", m["id"], key=key
        )
    if not enqueue:
        return
    c["summary"] = ""
    c["draft"] = ""
    c["next"] = ""
    pending = c.get("job", {})
    start = pending.get("since", now()) if pending.get("status") == "排队中" else now()
    if not (active and c["ai"] and ms):
        c["job"] = dict(status="未启用")
        return
    last = next(
        (
            m
            for m in reversed(ms)
            if m["side"] == "customer" and not suspicious(m["text"])
        ),
        None,
    )
    if last:
        c["summary"] = "最近诉求 · " + last["text"][:122]
        c["next"] = (
            "核对需求、预算与下一步时间" if safe(c) else "先核对原渠道记录和发送人"
        )
        if safe(c):
            q = last["text"]
            if any(
                f["field"] == "我方承诺" and f["status"] == "待确认" for f in c["facts"]
            ):
                c["draft"] = (
                    "您好，我先核实刚才提到的事项。如有其他需要一并确认的细节，也请告诉我。"
                )
            elif "价格" in q or "报价" in q or "预算" in q:
                c["draft"] = (
                    "您好，收到您关于费用的咨询。为了把报价列清楚，方便确认一下预计的使用人数和希望开始的时间吗？"
                )
            elif "演示" in q or "试用" in q:
                c["draft"] = (
                    "您好，您希望重点体验哪些功能？也请告诉我方便的时间，我先核对安排。"
                )
            else:
                c["draft"] = (
                    "您好，您提到的需求我已记录。方便再确认一下最希望优先解决的问题和预期时间吗？"
                )
    if c.get("profile") and last:
        fields = list(table(c["profile"]["fields"]))
        known = {f["field"] for f in c["facts"] if f["status"] != "已驳回"}
        missing = [f for f in fields if f not in known]
        if safe(c) and missing:
            c["next"] = "待核实：" + "、".join(missing[:3])
        if safe(c) and "试听意愿" in fields:
            c["draft"] = (
                "您好，已记录您的选课需求。方便说说希望试听时重点了解的内容吗？"
            )
    c["job"] = dict(
        status="排队中" if c.get("cloud") else "本地规则",
        since=start,
        at=min(start + 300, now() + 6),
        tries=0,
        rev=c["rev"],
    )


def apply_model(c, ms, out, model):
    profile = c.get("profile") or BASE
    require(
        isinstance(out, dict) and isinstance(out.get("facts"), list), "模型格式异常"
    )
    summary = clean(out["summary"], 600)
    nxt = clean(out["next"], 500, True)
    reply = clean(out["reply"], 600, True)
    valid = []
    for item in out["facts"][:24]:
        i = item.get("n")
        field = item.get("field")
        quote = item.get("quote")
        if (
            type(i) != int
            or not 0 <= i < len(ms)
            or field not in shape(profile)
            or not isinstance(quote, str)
            or not quote.strip()
        ):
            continue
        m = ms[i]
        if quote not in m["text"] or suspicious(m["text"]):
            continue
        if m["side"] != ("seller" if field == "我方承诺" else "customer"):
            continue
        if field == "我方承诺" and not extract([m]):
            continue
        valid.append(candidate(field, m, quote, model))
    # Prefer exact short quotes to keyword fragments, preserving manual decisions.
    keys = {(v["field"], v["ref"]) for v in valid}
    c["facts"] = [
        f
        for f in c["facts"]
        if f["status"] != "待确认" or (f["field"], f["ref"]) not in keys
    ]
    add_facts(c, valid)
    # Suppress high-impact themes that have no mention in the transcript.
    ctx = " ".join(m["text"] for m in ms)

    def plausible(s):
        tokens = re.findall(
            r"付款|支付|签约|合同|折扣|优惠|定金|退款|发票|收款|到账|[0-9.]+(?:元|万|人|天|点|折)",
            s,
        )
        return not suspicious(s) and all(x in re.sub(r"\s+", "", ctx) for x in tokens)

    # A promise is not proof of performance. Fall back to the actual wording
    # when a summary introduces an outcome or attributes it to the wrong side.
    completed = r"已[经]?[^，。；、,]{0,6}(?:发|收|交|完|付|签|确认|提供|安排|成交)|收到(?:了)?(?:报|文|合|方)|发送了|完成了|已获|已给|已定|已报|已向"
    outcomes = re.findall(completed, summary)
    if plausible(summary) and all(v in ctx for v in outcomes):
        c["summary"] = summary
    else:
        c["summary"] = " / ".join(
            ("客户" if v["side"] == "customer" else "我方")
            + "「"
            + v["text"][:92]
            + "」"
            for v in ms[-4:]
        )
        summary = c["summary"]
    if (
        safe(c)
        and plausible(nxt + reply)
        and not re.search("电话|致电|拨打|回电|" + completed, nxt + reply)
    ):
        c["next"] = nxt
        c["draft"] = reply
    guard = bool(
        "试听意愿" in shape(profile)
        and re.search(
            "安排.{0,6}试听|预约.{0,4}试听|试听.{0,5}确认|保[证过]|包过|提分|锁定.{0,5}名额",
            reply,
        )
    )
    if guard and safe(c):
        c["draft"] = (
            "您好，您的试听意向已记录。请问您希望试听时重点了解哪些内容？具体安排需要先核实。"
        )
    if safe(c) and plausible(nxt) and not re.search("致电|回电|打电话", nxt):
        c["next"] = nxt
    c["job"] = dict(
        guard=guard,
        status="模型已分析",
        model=model,
        when=now(),
        refs=[m["id"] for m in ms],
    )


def model_step(db, call=None):
    with db.tx() as t:
        model = t.cfg()["model"]
        key = getattr(db, "ark_key", "")
        choices = [
            c
            for c in t.all("client")
            if c["job"]["status"] in ("排队中", "分析中", "等待方舟密钥")
            and c.get("cloud")
            and (key or call or c["job"]["status"] != "等待方舟密钥")
            and c["job"]["at"] <= now()
            and c["ai"]
            and allowed(c)
        ]
        if not choices:
            return False
        c = min(choices, key=lambda x: x["job"]["at"])
        if not key and not call:
            c["job"]["status"] = "等待方舟密钥"
            t.put("client", c["id"], c)
            return True
        token = uid()
        c["job"].update(status="分析中", at=now() + 120, token=token)
        t.put("client", c["id"], c)
        ms = [m for m in messages(c) if not suspicious(m["text"])][-16:]
    try:
        out = (
            (call(ms, model) if call else ark(ms, c.get("profile") or BASE, key, model))
            if ms
            else None
        )
    except Exception:
        out = None
    with db.tx() as t:
        updated = t.get("client", c["id"])
        if (
            not updated
            or updated["job"].get("token") != token
            or updated["rev"] != c["rev"]
            or not updated.get("cloud")
            or not updated["ai"]
            or not allowed(updated)
        ):
            return True
        if model != t.cfg()["model"] or (not call and key != db.ark_key):
            updated["job"] = {"status": "方舟配置已变更 · 请手动重试"}
            updated["version"] += 1
            t.put("client", c["id"], updated)
            return True
        try:
            apply_model(updated, ms, out, model)
        except Exception:
            j = updated["job"]
            j.update(
                tries=j["tries"] + 1,
                status="方舟异常 · 使用本地规则",
                at=now() + 30 * (j["tries"] + 1),
            )
        updated["version"] += 1
        t.put("client", c["id"], updated)
        t.audit("ark", updated["job"]["status"], c["id"])
    return True
