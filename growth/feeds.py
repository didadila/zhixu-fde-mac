"""Bounded HTTPS fetch for public RSS/Atom feeds. Pin DNS results, retain TLS hostname."""

import http.client
import ipaddress
import html
import re
import socket
import ssl
from urllib.parse import urlsplit, urljoin
import xml.etree.ElementTree as ET
from storage import require, Problem, clean


def url(text):
    text = clean(text, 600)
    try:
        u = urlsplit(text)
        require(
            u.scheme == "https"
            and u.hostname
            and u.port in (None, 443)
            and not u.username
            and not u.password
            and "@" not in u.netloc
            and re.fullmatch(r"[a-zA-Z0-9.-]+", u.hostname)
            and not re.search(r"[\s\\\x00-\x1f]", text),
            "请使用公开的 HTTPS 链接",
        )
    except ValueError:
        raise Problem("链接格式不正确")
    return text


def public(host):
    ips = [
        ipaddress.ip_address(r[4][0])
        for r in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ]
    require(
        ips
        and all(
            a.is_global
            and not a.is_multicast
            and not a.is_reserved
            and not getattr(a, "ipv4_mapped", None)
            for a in ips
        ),
        "订阅仅允许公共网络地址",
    )
    return str(min(ips, key=lambda x: x.version))


def parse(raw, base):
    require(
        len(raw) <= 1024 * 1024
        and b"\0" not in raw
        and not re.search(rb"<!DOCTYPE|<!ENTITY", raw, re.I),
        "订阅文件过大或格式不支持",
    )
    root = ET.fromstring(raw.decode("utf-8-sig"))
    for x in root.iter():
        x.tag = x.tag.split("}")[-1]
    rows = []
    for item in root.iter():
        if item.tag not in ("entry", "item"):
            continue

        def pick(*tags):
            for k in tags:
                v = item.find(k)
                if v is not None:
                    return " ".join(
                        re.sub(
                            r"<[^>]*>", " ", html.unescape("".join(v.itertext()))
                        ).split()
                    )
            return ""

        link = item.find("link")
        if link is None:
            continue
        dest = link.get("href") or pick("link")
        title = pick("title")
        if not dest or not title:
            continue
        try:
            dest = url(urljoin(base, dest))
        except (Problem, ValueError):
            continue
        rows.append(
            dict(
                title=title[:100],
                text=(pick("description", "summary", "content") or title)[:800],
                url=dest,
            )
        )
        if len(rows) >= 12:
            break
    require(rows, "未找到带标题和链接的 RSS / Atom 条目")
    return rows


def fetch(source):
    src = urlsplit(url(source))
    require(source.isascii() and not src.fragment, "请输入经过编码的公开订阅地址")
    conn = http.client.HTTPSConnection(
        src.hostname, timeout=8, context=ssl.create_default_context()
    )
    try:
        ip = public(src.hostname)
        conn._create_connection = (
            lambda address, timeout, *a, **kw: socket.create_connection(
                (ip, 443), timeout
            )
        )
        conn.request(
            "GET",
            (src.path or "/") + ("?" + src.query if src.query else ""),
            headers={
                "Accept": "application/rss+xml, application/atom+xml, application/xml",
                "User-Agent": "SalesDesk/2.0",
            },
        )
        res = conn.getresponse()
        require(
            res.status == 200, "订阅返回 HTTP " + str(res.status) + "，请使用直接地址"
        )
        return parse(res.read(1024 * 1024 + 1), source)
    except (OSError, http.client.HTTPException, ET.ParseError, ValueError) as e:
        raise Problem(
            "无法加载订阅，请检查公共网络、证书和 UTF-8 RSS / Atom 格式"
        ) from e
    finally:
        conn.close()
