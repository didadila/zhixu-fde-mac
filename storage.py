"""One deployment per organisation. Encrypted documents, serializable writes."""

import base64
import contextlib
import hashlib
import json
import os
import secrets
import sqlite3
import threading
import time
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def uid():
    return secrets.token_hex(9)


def now():
    return int(time.time())


def pack(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).encode()


class Problem(Exception):
    def __init__(self, msg, code=400):
        self.code = code
        super().__init__(msg)


def require(cond, msg="请求参数不正确", code=400):
    if not cond:
        raise Problem(msg, code)


def clean(s, n=120, optional=False):
    require(
        isinstance(s, str) and len(s) <= n and (optional or s.strip()),
        f"内容不能为空或超过 {n} 个字符",
    )
    return s.strip()


def derive(s, salt):
    return hashlib.scrypt(
        s.encode(), salt=salt, n=32768, r=8, p=1, maxmem=96 * 1024**2, dklen=32
    )


def passwd(s):
    require(isinstance(s, str) and 10 <= len(s) <= 128, "密码长度需为 10 至 128 个字符")
    salt = os.urandom(16)
    return (salt + derive(s, salt)).hex()


def verify(s, h):
    b = bytes.fromhex(h)
    return (
        isinstance(s, str)
        and len(s) <= 128
        and secrets.compare_digest(b[16:], derive(s, b[:16]))
    )


def seal(key, data, aad):
    iv = os.urandom(12)
    return iv + AESGCM(key).encrypt(iv, data, aad)


def unseal(key, data, aad):
    return AESGCM(key).decrypt(data[:12], data[12:], aad)


class DB:
    def __init__(self, path, pg=None):
        self.path = Path(path).resolve()
        self.path.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.pg = pg
        self.lock = threading.RLock()
        secret = self.path / "local.key"
        if not secret.exists():
            require(
                not (self.path / "desk.sqlite").exists(), "数据密钥缺失，请恢复密钥"
            )
            with os.fdopen(
                os.open(secret, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb"
            ) as f:
                f.write(os.urandom(32))
        self.key = secret.read_bytes()
        with self.tx() as tx:
            tx.sql(
                "CREATE TABLE IF NOT EXISTS desk (kind TEXT NOT NULL,id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id))"
            )
            tx.get("cfg", "main")

    @contextlib.contextmanager
    def tx(self):
        with self.lock:
            if self.pg:
                import psycopg

                conn = psycopg.connect(self.pg)
                conn.execute("SELECT pg_advisory_xact_lock(481971)")
            else:
                conn = sqlite3.connect(self.path / "desk.sqlite", timeout=10)
                conn.execute("PRAGMA secure_delete=ON")
                conn.execute("BEGIN IMMEDIATE")
            try:
                yield Tx(conn, self.key, bool(self.pg))
                conn.commit()
            except BaseException:
                conn.rollback()
                raise
            finally:
                conn.close()

    def backup(self, secret):
        require(len(secret) >= 12, "备份口令至少 12 位")
        salt = os.urandom(16)
        with self.tx() as t:
            rows = [
                [k, i, t.decode(k, i, x)]
                for k, i, x in t.sql("SELECT kind,id,data FROM desk")
            ]
        return b"SD01" + salt + seal(derive(secret, salt), pack(rows), b"desk")

    def restore(self, blob, secret):
        require(blob[:4] == b"SD01", "快照格式不匹配")
        rows = json.loads(unseal(derive(secret, blob[4:20]), blob[20:], b"desk"))
        with self.tx() as t:
            require(
                t.sql("SELECT COUNT(*) FROM desk").fetchone()[0] == 0,
                "仅支持恢复到全新数据目录",
            )
            for k, i, x in rows:
                t.put(k, i, x)
            t.audit("system", "从快照恢复")


class Tx:
    def __init__(self, c, key, pg):
        self.c, self.key, self.pg = c, key, pg

    def sql(self, q, v=()):
        return self.c.execute(q.replace("?", "%s") if self.pg else q, v)

    def decode(self, k, i, x):
        return json.loads(unseal(self.key, base64.b64decode(x), pack([k, i])))

    def get(self, k, i, default=None):
        r = self.sql("SELECT data FROM desk WHERE kind=? AND id=?", (k, i)).fetchone()
        return self.decode(k, i, r[0]) if r else default

    def all(self, k):
        return [
            self.decode(k, i, x)
            for i, x in self.sql("SELECT id,data FROM desk WHERE kind=?", (k,))
        ]

    def put(self, k, i, x):
        b = base64.b64encode(seal(self.key, pack(x), pack([k, i]))).decode()
        self.sql(
            "INSERT INTO desk VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
            (k, i, b),
        )

    def delete(self, k, i):
        self.sql("DELETE FROM desk WHERE kind=? AND id=?", (k, i))

    def audit(self, u, action, cid=""):
        self.put("audit", uid(), dict(actor=u, action=action, client=cid, at=now()))

    def cfg(self):
        from ark_models import DEFAULT, valid_model

        cfg = self.get(
            "cfg",
            "main",
            dict(
                sla=30, start=9, end=18, weekends=False, model=DEFAULT, org="我的工作区"
            ),
        )
        if not valid_model(cfg.get("model")):
            cfg["model"] = DEFAULT
        return cfg
