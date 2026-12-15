import hashlib
import json
import os
import stat
from datetime import datetime

import wechat_zip as wz
from intelligence import TZ, restrict, sync
from storage import Problem, clean, now, pack, require, uid

LIMIT = 16 * 1024 * 1024


def fingerprint(*items):
    return hashlib.sha256(pack(items)).hexdigest()


def add(c, text, side, ts=None, key=None, hist=False, src="手动登记", fp=None):
    require(side in ["seller", "customer"], "请核实发言人")
    text = clean(text, 12000)
    ts = int(ts or now())
    require(946684800 < ts <= now() + 86400, "消息时间不正确")
    key = key or uid()
    old = next((m for m in c["messages"] if m["id"] == key), None)
    if old:
        if old.get("gone"):
            return False
        require(
            (old["text"], old["side"], old["ts"]) == (text, side, ts),
            "相同消息 ID 内容冲突",
        )
        return False
    m = dict(
        id=key,
        text=text,
        ts=ts,
        side=side,
        seq=len(c["messages"]),
        history=hist,
        src=src,
        fp=fp,
    )
    c["messages"].append(m)
    if side == "customer":
        pref = restrict(text)
        if pref == "stop" or (pref == "text" and c["pref"] == "any"):
            c["pref"] = pref
            c["prefRef"] = key
    return True


def revoke(c, key):
    msg = next((m for m in c["messages"] if m["id"] == key), None)
    if msg is None:
        msg = {"id": key, "ts": now(), "seq": len(c["messages"]), "side": "customer"}
        c["messages"].append(msg)
    msg.update(gone=True, text="", fp=None)
    c["facts"] = [f for f in c["facts"] if f["ref"] != key]
    for t in c["tasks"]:
        if t["ref"] == key:
            t.update(title="原始证据已撤回，核实履约状态", ref="", result="")
    c["coverage"] = "partial"


def decode(blob):
    require(0 < len(blob) <= LIMIT, "单文件上限 16 MB")
    rows = []
    if blob[:2] == b"PK":
        fmt = "ZIP"
        for sender, stamp, text in wz.parse(blob):
            ts = int(datetime.fromisoformat(stamp).replace(tzinfo=TZ).timestamp())
            rows.append(
                dict(label=sender, text=text, ts=ts, fp=wz.token((sender, stamp, text)))
            )
    else:
        txt = blob.decode("utf-8-sig").strip()
        if txt.startswith("·"):
            import io
            import zipfile

            f = io.BytesIO()
            with zipfile.ZipFile(f, "w") as z:
                z.writestr("聊天记录.txt", txt + "\n")
            return decode(f.getvalue())
        fmt = None
        for line in txt.splitlines():
            if not line.strip():
                continue
            o = json.loads(line)
            kind = "AX" if "labels" in o else "JSONL"
            require(fmt in (None, kind), "不能混合不同类型的记录")
            fmt = kind
            if fmt == "AX":
                require(isinstance(o["labels"], list), "格式异常")
                for x in o["labels"]:
                    rows.append(
                        dict(
                            label="未知", text=clean(x, 12000), ts=int(o["observed_at"])
                        )
                    )
            else:
                side = o["speaker"]
                require(side in ["seller", "customer", "recall"], "无法识别发送人")
                rows.append(
                    dict(
                        side=side,
                        peer=clean(o["peer"]),
                        mid=clean(o["id"], 240),
                        text=o.get("text", ""),
                        ts=int(o["ts_ms"]) // 1000,
                    )
                )
    require(0 < len(rows) <= 2000, "没有可用记录或超过 2000 条")
    return fmt, rows


def parse(blob):
    try:
        return decode(blob)
    except Problem:
        raise
    except Exception:
        raise Problem("无法解析，请使用微信原始 ZIP、聊天记录.txt 或指定格式 JSONL")


def preview(blob):
    fmt, rows = parse(blob)
    names = sorted({r.get("label", r.get("peer", "")) for r in rows})
    return dict(
        fmt=fmt, n=len(rows), names=names, rows=rows if fmt == "AX" else rows[:8]
    )


def batch(c, sha, fmt, n, added, status):
    c["batches"].insert(
        0, dict(id=sha, fmt=fmt, n=n, added=added, status=status, at=now())
    )


def ingest(t, c, blob, opts, automatic=False):
    require(c["consent"], "授权已撤销")
    sha = wz.digest(blob)
    before = next((b for b in c["batches"] if b["id"] == sha), None)
    if before and before["status"] == "已入库":
        return "已导入过，未重复写入"
    if before and automatic:
        return "等待人工处理"
    fmt, rows = parse(blob)
    src = c["source"]
    offset = 0
    if fmt == "ZIP":
        me = clean(opts.get("me", ""))
        peer = clean(opts.get("peer", ""))
        require(
            peer != me and all(x["label"] in [peer, me] for x in rows),
            "只支持已核实双方名称的一对一会话",
        )
        if src.get("me"):
            require([src["me"], src["peer"]] == [me, peer], "来源与当前绑定不一致")
        if automatic:
            require(src.get("me") == me and src["peer"] == peer, "请先核实会话")
        src.update(me=me, peer=peer)
        previous = [m["fp"] for m in c["messages"] if m.get("fp")][-2000:]
        mode, offset = wz.align(previous, [m["fp"] for m in rows])
        if mode == "review":
            require(
                not automatic and opts.get("resolve") is True,
                "无法确认连续性，请核对后指定跳过条数",
            )
            offset = int(opts["offset"])
            require(0 <= offset <= len(rows), "跳过条数无效")
        for r in rows:
            r["side"] = "seller" if r["label"] == me else "customer"
    elif fmt == "JSONL":
        peers = {r["peer"] for r in rows}
        require(len(peers) == 1, "请将不同客户拆分为独立文件")
        peer = next(iter(peers))
        require(
            not src.get("external") or src["external"] == peer, "客户标识与绑定不一致"
        )
        require(
            not automatic or src.get("external") == peer, "首次导入需要确认客户标识"
        )
        for other in t.all("client"):
            require(
                other["id"] == c["id"] or other["source"].get("external") != peer,
                "该外部身份已关联其他客户",
            )
        src["external"] = peer
    else:
        require(
            not automatic and len(opts.get("sides", [])) == len(rows),
            "AX 记录需要逐条核实发言人",
        )
        for r, side in zip(rows, opts["sides"]):
            r["side"] = side
    added = 0
    for i, r in enumerate(rows[offset:], offset):
        key = (
            fingerprint("file", r["peer"], r["mid"])
            if fmt == "JSONL"
            else fingerprint(sha, i)
        )
        if r["side"] == "skip":
            continue
        if r["side"] == "recall":
            revoke(c, key)
        else:
            added += int(
                add(c, r["text"], r["side"], r["ts"], key, True, fmt, r.get("fp"))
            )
    if before:
        c["batches"].remove(before)
    batch(c, sha, fmt, len(rows), added, "已入库")
    c["pending"] = [e for e in c["pending"] if e["id"] != sha]
    c["coverage"] = "partial"
    sync(c, t.cfg())
    return f"新增 {added} 条 · 仅覆盖所选记录"


def scan(db, cache):
    """One private, generated directory per authorised thread, never arbitrary paths."""
    with db.tx() as t:
        sources = [
            (c["id"], c["source"]["folder"])
            for c in t.all("client")
            if c["consent"] and c["source"].get("watch")
        ]
    for cid, folder in sources:
        root = db.path / "inbox" / folder
        if root.is_symlink() or root.parent.is_symlink():
            continue
        root.mkdir(parents=True, mode=0o700, exist_ok=True)
        files = []
        for f in root.iterdir():
            if (
                f.is_symlink()
                or not f.is_file()
                or f.suffix.lower() not in (".zip", ".txt", ".jsonl")
            ):
                continue
            st = f.stat()
            files.append((st.st_mtime_ns, f, st.st_size, st.st_ino))
        for m, f, size, ino in sorted(files):
            sig = m, size, ino
            if cache.get(f) == (sig, True):
                continue
            if f not in cache or cache[f][0] != sig:
                cache[f] = (sig, False)
                break
            if size <= LIMIT:
                with os.fdopen(os.open(f, os.O_RDONLY | os.O_NOFOLLOW), "rb") as file:
                    stat2 = os.fstat(file.fileno())
                    if not stat.S_ISREG(stat2.st_mode) or stat2.st_nlink != 1:
                        continue
                    blob = file.read(LIMIT + 1)
                    if len(blob) != size:
                        break
                sha = wz.digest(blob)
            else:
                sha = fingerprint(str(f), sig)
                blob = b""
            with db.tx() as t:
                c = t.get("client", cid)
                if (
                    not c
                    or not c["consent"]
                    or not c["source"]["watch"]
                    or c["source"]["folder"] != folder
                ):
                    break
                if not any(b["id"] == sha for b in c["batches"]):
                    try:
                        ingest(t, c, blob, c["source"], True)
                    except (Problem, ValueError, TypeError, KeyError):
                        c = t.get("client", cid)
                        batch(c, sha, "文件", 0, 0, "待核对")
                        c["pending"].append(dict(id=sha, name=f.name))
                        c["coverage"] = "partial"
                        sync(c, t.cfg())
                    c["version"] += 1
                    t.put("client", cid, c)
                    t.audit("watch", "目录检查 · " + c["batches"][0]["status"], cid)
            cache[f] = (sig, True)
        with db.tx() as t:
            c = t.get("client", cid)
            if c and c["source"].get("watch") and c["source"]["folder"] == folder:
                t.put("health", cid, now())
