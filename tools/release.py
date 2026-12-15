"""Build from explicit public inputs only. No Git repo or running service needed."""

from pathlib import Path
import hashlib
import os
import re
import stat
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = """
.gitignore README.md requirements.txt package.json run.sh AX.swift
启动工作台.command 启动独立内容库.command 体验演示.command 采集会话.command
server.py storage.py access.py platform_desk.py ui/platform.jsx ui/platform.css automation.py business.py intelligence.py profiles.py
ark_models.py reminders.py sources.py capture.py wechat_zip.py demo.py
growth/__init__.py growth/editor.py growth/feeds.py growth/channels.py
growth/creator.py growth/reports.py growth/Cards.jsx growth/Channels.jsx
growth/Content.jsx growth/channels.css growth/growth.css
ui/app.jsx ui/studio.jsx ui/style.css ui/studio.css
static/app.js static/app.css static/icon.svg static/index.html
licenses/lucide-react.txt licenses/react-dom.txt licenses/react.txt licenses/scheduler.txt
docs/业务流程图.svg docs/知序FDE系统设计方案.html tools/release.py
""".split()

# Opaque assets must be reviewed manually before updating these checksums.
ASSETS = {
    "docs/知序FDE系统设计方案.pdf": "f5ed49014dd4cf688f8e6a4fe177cdbb663e66aca8659684e2ee3a6328ab0f40",
    "examples/channels/image1.png": "2e0659a2f7cd0e0a4b5dd4d82bd8df3ece1c9b6a5fdc17425955d98e41321356",
    "examples/channels/image2.png": "c4598961baa6171d2668597bca6f38d26232ffed24d4121047193fa5e1f12d2a",
    "examples/channels/sample.mp4": "a32a3e96b4447992ef790d4d14dcb3da8745471842f96d7c6cebf9db65592b3f",
}
MARKERS = [
    r"\b(?:ark-|sk-|sk_|ghp_|github_pat_)[A-Za-z0-9_-]{12,}",
    r"\b(?:AKIA|ASIA|AKLT)[A-Z0-9]{16,}",
    r"-----BEGIN (?:[A-Z0-9 ]* )?PRIVATE KEY-----",
    r"\b(?:postgres(?:ql)?|mysql|redis)://[^/\s]+:[^/\s]+@",
    r"\bBearer\s+[A-Za-z0-9_.=-]{12,}",
    r"""(?i)\b(?:[a-z0-9_]*(?:api_?key|access_?key|secret_?key|access_?token)|ark_?key|password|db_password|client_secret|sales_database_url)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']""",
    r"""(?im)^\s*(?:export\s+)?(?:ark_api_key|sales_database_url|api_key|access_token|client_secret|secret_key)\s*=\s*[^"'\s$#]{8,}""",
    r"\bep-[0-9]{8,}-[a-zA-Z0-9]{4,}",
    r"/[U]sers/[^/\s]+/",
]


def payload(name):
    p = ROOT / name
    if p.resolve() != p or not p.is_file() or p.stat().st_nlink != 1:
        raise SystemExit("发布文件缺失或存在链接，已中止 · " + name)
    data = p.read_bytes()
    if name in ASSETS:
        if hashlib.sha256(data).hexdigest() != ASSETS[name]:
            raise SystemExit("请先核验更新的二进制资产 · " + name)
    else:
        text = data.decode("utf-8")
        if any(re.search(pattern, text) for pattern in MARKERS):
            raise SystemExit("发现疑似私有配置，已中止 · " + name)
    return data


def build():
    dst = ROOT / "dist"
    if dst.resolve() != dst:
        raise SystemExit("发布目录不可为符号链接")
    dst.mkdir(mode=0o700, exist_ok=True)
    target = dst / "知序FDE-Mac项目.zip"
    files = sorted(PUBLIC + list(ASSETS))
    with tempfile.TemporaryDirectory(dir=dst) as tmp:
        partial = Path(tmp) / "release.zip"
        with zipfile.ZipFile(partial, "w") as z:
            for name in files:
                item = zipfile.ZipInfo("fde-project/" + name)
                mode = 0o755 if name.endswith((".sh", ".command")) else 0o644
                item.external_attr = (stat.S_IFREG | mode) << 16
                item.create_system = 3
                z.writestr(item, payload(name), compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(partial) as z:
            if z.testzip() or z.namelist() != ["fde-project/" + n for n in files]:
                raise SystemExit("压缩包校验失败")
        os.replace(partial, target)
    print(f"已核验 {len(files)} 个公开文件 · dist/{target.name}")


if __name__ == "__main__":
    build()
