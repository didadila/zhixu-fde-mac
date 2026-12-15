"""Parse only exact work identifiers and counts. No title matching or numeric IDs in JS."""

import csv
import io
import json
import re
import zipfile
from collections import Counter
from urllib.parse import urlsplit
from storage import Problem, require, now, uid
from . import save

XHS = "小红书"
DY = "抖音"
FIELDS = ("views", "likes", "comments", "favorites", "shares", "impressions")
COLUMNS = {
    XHS: (
        ("_id", "笔记ID", "笔记id", "note_id", "作品ID"),
        ("观看", "观看量", "阅读量", "阅读", "浏览量"),
    ),
    DY: (("作品ID", "作品id", "aweme_id", "视频ID"), ("播放", "播放量", "播放次数")),
}
OTHER = (
    ("点赞", "点赞量", "点赞数"),
    ("评论", "评论量", "评论数"),
    ("收藏", "收藏量", "收藏数"),
    ("分享", "分享量", "分享数", "转发量"),
    ("曝光", "曝光量", "封面展示次数"),
)
MAX = 5 * 1024 * 1024


def valid(platform, value):
    return isinstance(value, str) and bool(
        re.fullmatch(r"[a-f0-9]{24}" if platform == XHS else r"[0-9]{16,22}", value)
    )


def remote_id(platform, url):
    v = urlsplit(url)
    domain, pattern = (
        ("xiaohongshu.com", r"/(?:explore|discovery/item)/([a-f0-9]{24})/?")
        if platform == XHS
        else ("douyin.com", r"/(?:video|note)/([0-9]{16,22})/?")
    )
    if v.scheme == "https" and v.hostname in (domain, "www." + domain):
        match = re.fullmatch(pattern, v.path)
        if match:
            return match[1]


def exact(value):
    if value is None or str(value).strip() in ("", "-", "—"):
        return None
    s = str(value).strip()
    if re.fullmatch(r"(?:[0-9]{1,11}|[0-9]{1,3}(?:,[0-9]{3}){1,3})", s):
        n = int(s.replace(",", ""))
        if n <= 10**10:
            return n
    raise Problem("含非精确计数")


def spreadsheet(raw):
    from openpyxl import load_workbook

    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(
            len(z.infolist()) <= 300
            and sum(r.file_size for r in z.infolist()) <= 24 * 1024**2,
            "工作簿过大",
        )
        for f in z.namelist():
            if f.endswith((".xml", ".rels")):
                require(
                    b"<!DOCTYPE" not in z.read(f).replace(b"\0", b"").upper(),
                    "工作簿含不支持的声明",
                )
    wb = load_workbook(
        io.BytesIO(raw), read_only=True, data_only=False, keep_links=False
    )
    try:
        ws = wb.worksheets[0]
        require((ws.max_row or 0) <= 5001 and (ws.max_column or 0) <= 128, "表格过大")
        for r in ws.iter_rows(values_only=True, max_col=128):
            yield list(r)
    finally:
        wb.close()


def read_file(platform, raw):
    require(0 < len(raw) <= MAX, "报表需在 5 MB 内")
    try:
        if raw.startswith(b"PK"):
            rows = spreadsheet(raw)
        else:
            try:
                text = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = raw.decode("gb18030")
            rows = csv.reader(io.StringIO(text, newline=""), strict=True)
        head = [str(c or "").strip() for c in next(rows)]
        require(
            len(head) <= 128
            and len(set(filter(bool, head))) == len(list(filter(bool, head))),
            "表头重复或过宽",
        )

        def column(options):
            indexes = [i for i, h in enumerate(head) if h in options]
            require(len(indexes) <= 1, "存在多个同类指标列，请保留一列")
            return indexes[0] if indexes else None

        columns = [column(o) for o in (*COLUMNS[platform], *OTHER, ("作者", "账号"))]
        require(
            None not in columns[:3],
            "首行需含作品 ID、观看或播放、点赞列。可下载模板核对",
        )
        out = []
        for i, r in enumerate(rows, 2):
            require(i <= 5001, "单次最多 5000 行")
            if not any(x not in (None, "") for x in r):
                continue
            require(len(r) == len(head), "第 %d 行列数不一致" % i)
            rid, *values, author = [r[j] if j is not None else None for j in columns]
            out.append(
                (
                    rid.strip() if isinstance(rid, str) else "",
                    values,
                    str(author or "").strip(),
                )
            )
        require(out, "报表没有数据")
        return out
    except Problem:
        raise
    except ImportError:
        raise Problem("需安装 openpyxl，或另存为 CSV")
    except Exception:
        raise Problem("无法读取文件，请检查 CSV 或 XLSX 格式")


def dashboard(platform, raw):
    require(len(raw) <= 12 * 1024**2, "后台返回过大，请改用文件")
    data = json.loads(raw, parse_int=str)
    require(
        isinstance(data, dict)
        and str(data.get("code", 0)) == "0"
        and str(data.get("status_code", 0)) == "0"
        and data.get("success") is not False,
        "后台未授权或返回异常",
    )
    x = platform == XHS
    items = (data.get("data") or {}).get("note_infos") if x else data.get("items")
    require(
        isinstance(items, list) and 0 < len(items) <= 500, "当前页没有可核验的作品数据"
    )
    keys = (
        (
            "read_count",
            "like_count",
            "comment_count",
            "fav_count",
            "share_count",
            "imp_count",
        )
        if x
        else (
            "view_count",
            "like_count",
            "comment_count",
            "favorite_count",
            "share_count",
            "cover_show",
        )
    )
    out = []
    for item in items:
        stats = item if x else item.get("metrics") or {}
        out.append((item.get("id"), [stats.get(k) for k in keys], ""))
    return out


def apply(t, u, account, rows, stamp, source, preview=False):
    require(type(stamp) is int and 0 < stamp <= now(), "请选择已经过去的统计时间")
    platform = account["platform"]
    dup = Counter(r for r, _, _ in rows if isinstance(r, str))
    targets = {
        p["remote"]: p
        for p in t.all("post")
        if p.get("channelId") == account["id"]
        and p["state"] == "已发布"
        and p["platform"] == platform
        and p["profileId"] == account["profileId"]
    }
    status = Counter()
    issues = []
    for i, (rid, nums, author) in enumerate(rows, 1):
        try:
            require(valid(platform, rid), "ID 缺失或格式有误")
            require(dup[rid] == 1, "表内重复 ID")
            require(not author or author == account["name"], "账号不符")
            p = targets.get(rid)
            require(p, "未绑定作品")
            require(not p.get("historical") or stamp >= p["published"], "早于实际发布")
            values = {k: exact(v) for k, v in zip(FIELDS, nums)}
            require(
                values["views"] is not None and values["likes"] is not None,
                "观看或点赞缺值",
            )
            last = p.get("lastMetric")
            if last and last["at"] == stamp and last["values"] == values:
                status["已去重"] += 1
                continue
            require(not last or last["at"] < stamp, "旧数据或时间冲突")
            require(stamp > p.get("manualAt", 0), "早于手工更新")
            require(not p.get("holdMetrics"), "已暂停自动覆盖")
            if source == "后台观测":
                require(
                    all(values[k] >= p[k] for k in ("views", "likes")),
                    "后台计数下降，需核实口径",
                )
            if not preview:
                snap = dict(
                    postId=p["id"],
                    account=account["id"],
                    remote=rid,
                    at=stamp,
                    received=now(),
                    source=source,
                    values=values,
                )
                t.put("channelSnapshot", uid(), snap)
                p.update(views=values["views"], likes=values["likes"], lastMetric=snap)
                save(t, u, p, "渠道回流 · " + source)
            status["可更新" if preview else "已更新"] += 1
        except Problem as e:
            status[str(e)] += 1
            if len(issues) < 20:
                issues.append(f"记录 {i} · {str(e)}")
    return dict(
        message="，".join(f"{k} {n}" for k, n in status.items()),
        counts=dict(status),
        issues=issues,
    )
