import datetime as dt
import hashlib
import io
import json
import re
import zipfile

HEADER = re.compile(r"(?m)^·([^\n]+)\n(\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2})\n")
MAX_FILE = 64 * 1024 * 1024
MAX_TEXT = 4 * 1024 * 1024


def label(info):
    s = info.filename
    if not info.flag_bits & 0x800:
        try:
            s = s.encode("cp437").decode("utf8")
        except UnicodeError:
            pass
    return s


def parse(blob):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        if len(z.infolist()) > 1000:
            raise ValueError()
        parts = [f for f in z.infolist() if label(f).split("/")[-1] == "聊天记录.txt"]
        if len(parts) != 1 or not (0 < parts[0].file_size <= MAX_TEXT):
            raise ValueError()
        raw = z.read(parts[0]).decode("utf-8-sig").replace("\r\n", "\n")
    hits = list(HEADER.finditer(raw))
    if not hits or hits[0].start() or len(hits) > 2000 or "\x00" in raw:
        raise ValueError()
    out = []
    for i, h in enumerate(hits):
        stop = hits[i + 1].start() if i + 1 < len(hits) else len(raw)
        sender, stamp = h.groups()
        stamp = dt.datetime.strptime(stamp, "%Y年%m月%d日 %H:%M").isoformat(
            timespec="minutes"
        )
        body = raw[h.end() : stop].rstrip("\n")
        if not body or not sender.strip() or (out and stamp < out[-1][1]):
            raise ValueError()
        out.append((sender, stamp, body))
    return out


def digest(b):
    return hashlib.sha256(b).hexdigest()


def token(row):
    return digest(json.dumps(row, ensure_ascii=False).encode())


def align(old, new):
    if not old:
        return "baseline", 0
    n = min(len(old), len(new))
    hits = [k for k in range(2, n + 1) if old[-k:] == new[:k]]
    if len(hits) != 1:
        return "review", 0
    k = hits[0]
    anchor = new[:k]
    if len(set(anchor)) == 1:
        return "review", 0
    for series in (old, new):
        if sum(series[i : i + k] == anchor for i in range(len(series) - k + 1)) != 1:
            return "review", 0
    return ("same_window" if k == len(new) else "append"), k
