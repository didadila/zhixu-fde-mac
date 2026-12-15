import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";

const themes = [
  ["松石", "#f3f7ef", "#123e38", "#198878", "#c4e8d5"],
  ["靛蓝", "#f6f6ff", "#171949", "#4858c8", "#d3daff"],
  ["杏橘", "#fff6e9", "#512b1c", "#be5323", "#ffdbb3"],
];
function wrap(c, s, width) {
  const lines = [];
  for (const line of s.split("\n")) {
    let part = "";
    for (const letter of line) {
      if (part && c.measureText(part + letter).width > width && !/[。，！？、：；]/.test(letter)) {
        lines.push(part);
        part = "";
      }
      part += letter;
    }
    lines.push(part);
  }
  return lines;
}
function draw(canvas, p, theme, index) {
  const cover = index === 0,
    short = p.platform === "抖音";
  const [, bg, ink, accent, tint] = themes[theme];
  const H = short ? 1920 : 1440;
  canvas.width = 1080;
  canvas.height = H;
  const c = canvas.getContext("2d");
  const font = (size, weight = 500) => {
    c.font = weight + " " + size + "px 'PingFang SC','Microsoft YaHei', sans-serif";
  };
  font(48);
  let body = wrap(c, p.body, 838);
  const pages = [[]];
  if (!short) {
    while (body.length) {
      while (body.length && body[0] === "") body.shift();
      if (body.length) pages.push(body.splice(0, 13));
    }
  }
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, H);
  c.fillStyle = tint;
  c.beginPath();
  c.arc(995, 42, 306, 0, 7);
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = accent;
  c.beginPath();
  c.arc(995, 42, 257, 0, 7);
  c.stroke();
  c.fillStyle = ink;
  font(32, 600);
  c.fillText(
    cover ? (short ? "视频导读" : "阅读笔记") : "阅读笔记    /    " + p.title.slice(0, 13),
    95,
    133,
  );
  c.fillStyle = accent;
  c.fillRect(95, 183, 65, 9);
  if (cover) {
    let size = 112,
      lines;
    do {
      font(size, 700);
      lines = wrap(c, p.title, 830);
      if (size * lines.length * 1.36 < H * 0.53) break;
      size -= 4;
    } while (size > 36);
    c.fillStyle = ink;
    const start = (H - (lines.length - 1) * size * 1.36) / 2;
    lines.forEach((line, i) => c.fillText(line, 92, start + i * size * 1.36));
    c.fillStyle = accent;
    c.fillRect(95, H - 224, 880, 3);
    font(35, 600);
    c.fillText(p.tags.split(/\s+/)[0].slice(0, 16), 95, H - 132);
  } else {
    font(48);
    c.fillStyle = ink;
    pages[index]?.forEach((line, i) => c.fillText(line, 95, 294 + i * 77));
  }
  if (!short) {
    c.fillStyle = accent;
    font(32, 600);
    c.textAlign = "right";
    c.fillText(
      String(index + 1).padStart(2, "0") + "  /  " + String(pages.length).padStart(2, "0"),
      982,
      H - 130,
    );
  }
  return pages.length;
}

export function Cards({ post }) {
  const ref = useRef(),
    [theme, set] = useState(0),
    [page, show] = useState(0),
    [total, count] = useState(1);
  useEffect(() => count(draw(ref.current, post, theme, page)), [post, page, theme]);
  function download() {
    const a = document.createElement("a");
    a.href = ref.current.toDataURL("image/png");
    a.download = post.platform + "-" + post.id + "-" + String(page + 1).padStart(2, "0") + ".png";
    a.click();
  }
  return (
    <details className="artwork">
      <summary>{post.platform === "抖音" ? "制作竖版封面 · 9:16" : "制作图文卡片 · 3:4"}</summary>
      <div className="paper">
        <canvas ref={ref} aria-label="图片预览" />
        <div>
          <label>
            配色
            <select aria-label="卡片配色" value={theme} onChange={(e) => set(+e.target.value)}>
              {themes.map(([name], i) => (
                <option value={i} key={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {total > 1 && (
            <div className="inline">
              <button
                type="button"
                className="ico"
                aria-label="上一张"
                disabled={!page}
                onClick={() => show(page - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              {page + 1} / {total}
              <button
                type="button"
                className="ico"
                aria-label="下一张"
                disabled={page + 1 === total}
                onClick={() => show(page + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          <button type="button" className="btn" onClick={download}>
            <Download size={14} />
            下载当前 PNG
          </button>
          <small>下载前请核对分页与文字。图片在浏览器本地生成。</small>
        </div>
      </div>
    </details>
  );
}
