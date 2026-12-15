import React, { useState as S, useEffect as E, useRef as R } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  UsersRound,
  ArrowRightLeft,
  ChartNoAxesCombined,
  Settings2,
  Search,
  Bell,
  Plus,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Clock3,
  Send,
  CalendarCheck2,
  MessageSquareText,
  ClipboardList,
  Sparkles,
  CheckCheck,
  Check,
  MoreHorizontal,
  ArrowUpRight,
  ArrowRight,
  FilePlus2,
  Copy,
  Database,
  FileText,
  ShieldCheck,
  LockKeyhole,
  LogOut,
  PanelLeft,
  MousePointer2,
  Download,
  X,
  UserPlus,
  CalendarDays,
  BriefcaseBusiness,
  RefreshCw,
  UploadCloud,
  CloudOff,
  Pause,
  Play,
  Trash2,
  LoaderCircle,
  Undo2,
  ArrowDownToLine,
  CircleAlert,
  UserRound,
  Layers,
  Timer,
  SlidersHorizontal,
  CheckCircle2,
  FileCheck2,
  ClipboardCheck,
  Monitor,
  CornerDownRight,
  FileSearch,
} from "lucide-react";
import "./style.css";
import { Platform, RolePanel, Hints, extra } from "./platform";
import { Growth } from "../growth/Content";
import { Newspaper } from "lucide-react";
const api = async (action, d = {}) => {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Desk": "salesdesk" },
    body: JSON.stringify({ ...d, action }),
  });
  const out = await r.json();
  if (!r.ok) throw new Error(out.error || "服务连接失败");
  return out;
};
const fmt = (ts, mode = "short") => {
  if (!ts) return "—";
  const t = new Date(ts * 1000 + 28800000).toISOString();
  if (mode == "local") return t.slice(0, 16);
  if (mode == "date") return t.slice(5, 10).replace("-", "/");
  if (mode == "time") return t.slice(11, 16);
  return t.slice(5, 16).replace("T", " ").replace("-", "/");
};
const stamp = (str) => Date.parse(str + ":00+08:00") / 1000;
const money = (x) => "¥" + Number(x).toLocaleString("zh-CN");
const array = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const pref = { text: "仅限文字", stop: "暂停联系", any: "正常联系" };
function blocked(c) {
  return c.pref === "stop" || !c.consent;
}
function safe(c) {
  return !blocked(c) && c.coverage === "checked" && !c.pending.length;
}
const openFacts = (c) => (blocked(c) ? [] : c.facts.filter((f) => f.status === "待确认"));
const openTasks = (c) => c.tasks.filter((t) => t.status === "待办");
const colors = ["#5165ec", "#14967f", "#be7635", "#845acb", "#377faf", "#b06080"];
const nav = [
  ["今日跟进", LayoutDashboard],
  ["客户与商机", UsersRound],
  ["导入与复核", ArrowRightLeft],
  ["团队与复盘", ChartNoAxesCombined],
  ["业务定制", SlidersHorizontal],
  ["内容获客", Newspaper],
  ...extra,
];
const kicon = {
  待回复: MessageSquareText,
  我方承诺: CalendarCheck2,
  内部核实: ClipboardList,
  等待复查: Clock3,
  待确认: FileCheck2,
  导入异常: CircleAlert,
};
const kcolor = {
  待回复: "blue",
  我方承诺: "purple",
  内部核实: "slate",
  等待复查: "orange",
  待确认: "green",
  导入异常: "red",
};
function Av({ name = "", big }) {
  let co = colors[(name.charCodeAt(0) || 0) % colors.length];
  return (
    <span className={"av " + (big ? "big" : "")} style={{ color: co, background: co + "16" }}>
      {name.slice(-2)}
    </span>
  );
}
function Tag({ children, col = "slate" }) {
  return <span className={"tag " + col}>{children}</span>;
}
function Btn({ children, icon: I, className = "", ...rest }) {
  return (
    <button type="button" className={"btn " + className} {...rest}>
      {I && <I size={16} />}
      {children}
    </button>
  );
}
function Empty({ children }) {
  return (
    <div className="empty">
      <Layers size={25} />
      {children}
    </div>
  );
}
function In({ label, options, area, wide, ...p }) {
  return (
    <label className={wide ? "wide" : ""}>
      {label}
      {options ? (
        <select {...p}>
          {options.map((x) => {
            let [v, l] = Array.isArray(x) ? x : [x, x];
            return (
              <option key={v} value={v}>
                {l}
              </option>
            );
          })}
        </select>
      ) : area ? (
        <textarea rows={3} {...p} />
      ) : (
        <input {...p} />
      )}
    </label>
  );
}
function Tick({ label, ...p }) {
  return (
    <label className="tick wide">
      <input type="checkbox" value="yes" {...p} />
      {label}
    </label>
  );
}
function Brand() {
  return (
    <div className="brand">
      <img src="/icon.svg" width="37" />
      <div>
        知序<small>FDE 工作台</small>
      </div>
    </div>
  );
}
import { Studio, Intake, Records, ArkSettings } from "./studio";
import "./studio.css";
function App() {
  const [intake, startIntake] = S("");
  const [data, D] = S(null),
    [page, P] = S(location.hash === "#channels" ? 5 : 0),
    [tab, T] = S("全部"),
    [sel, A] = S(""),
    [focus, F] = S(""),
    [query, Q] = S(""),
    [modal, M] = S(null),
    [toast, N] = S(""),
    [busy, B] = S(false),
    [drawer, W] = S(false),
    [ev, V] = S(null),
    [business, filterBusiness] = S(""),
    [draft, H] = S(""),
    [detail, G] = S(0),
    [imp, I] = S(null),
    [menu, U] = S(false),
    [history, Y] = S(false),
    [stage, J] = S("全部");
  const search = R(),
    notice = R(),
    seq = R(0),
    ref = R(null);
  function notify(s) {
    N(s);
    clearTimeout(notice.current);
    notice.current = setTimeout(() => N(""), 3600);
  }
  async function load() {
    let id = ++seq.current;
    try {
      let x = await api("state");
      if (!x.me && x.demo) {
        await api("demo");
        x = await api("state");
      }
      if (seq.current === id) {
        if (
          ref.current?.me &&
          (ref.current.me.id !== x.me?.id ||
            ref.current.me.role !== x.me?.role ||
            String(ref.current.pages) !== String(x.pages))
        ) {
          M(null);
          U(false);
          startIntake("");
          I(null);
          Q("");
          W(false);
          V(null);
          P(x.pages?.[0] || 0);
          filterBusiness("");
          F("");
          A("");
          T("全部");
        }
        D(x);
        ref.current = x;
        M((m) =>
          m?.c &&
          !x.clients?.some((v) => v.id === m.c.id && (!m.c.consent || v.consent) && v.owner === m.c.owner)
            ? null
            : m,
        );
      }
    } catch (e) {
      notify(e.message);
    }
  }
  E(() => {
    load();
    let h = setInterval(() => {
      if (!document.hidden) load();
    }, 12000);
    function key(e) {
      if (e.key === "Escape") {
        M(null);
        U(false);
        startIntake("");
        W(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    }
    const refresh = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(h);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const cs = data?.clients || [],
    now = data?.clock || Math.floor(Date.now() / 1000),
    users = data?.users || [],
    me = data?.me || {};
  const name = (id) => users.find((x) => x.id === id)?.name || "系统";
  const owns = (c) => c?.owner === me.id;
  const admin = me.role === "主管",
    ops = me.role === "运维";
  const matches = (c) =>
    [c.name, c.org, ...c.deals.map((d) => d.name)]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim());
  const filtered = cs.filter(
      (x) =>
        matches(x) && (!business || page >= 3 || (x.profile?.id || x.businessId || "general") === business),
    ),
    active = filtered.filter((c) => c.consent);
  const tasks = active.flatMap((c) => openTasks(c).map((t) => ({ ...t, c }))).sort((a, b) => a.due - b.due);
  const facts = active.flatMap((c) =>
    openFacts(c).map((f) => ({ ...f, id: f.id, c, title: f.field + " · " + f.quote, kind: "待确认" })),
  );
  const anomalies = active.flatMap((c) =>
    c.pending.map((p) => ({ ...p, c, title: p.name, kind: "导入异常" })),
  );
  const late = tasks.filter((t) => t.due < now);
  let list =
    tab === "待确认"
      ? facts
      : tab === "逾期"
        ? late
        : tab === "导入异常"
          ? anomalies
          : tab === "全部"
            ? tasks
            : tasks.filter((t) => t.kind === tab);
  const current = list.find((t) => t.id === sel) || list[0];
  const visible = filtered.filter((x) =>
    page === 2 ? owns(x) && x.consent : stage === "全部" || x.deals.some((d) => d.stage === stage),
  );
  const c = page === 0 ? current?.c : visible.find((x) => x.id === focus) || visible[0];
  E(() => {
    H(c?.draft || "");
    G(0);
    Y(false);
  }, [c?.id, c?.draft, page]);
  E(() => {
    V(null);
    if (!c || !c.consent || !owns(c) || page >= 3) return;
    let live = true;
    api("evidence", { id: c.id })
      .then((r) => {
        if (live) V({ ...r, id: c.id });
      })
      .catch((e) => notify(e.message));
    return () => {
      live = false;
    };
  }, [c?.id, c?.version, page, me.id]);
  const msgs = ev && c && ev.id === c.id && ev?.version === c?.version ? ev.messages : [];
  function go(p, client, kind) {
    document.querySelector("main")?.scrollIntoView({ block: "start" });
    if (client && (!client.profile || (business && client.profile.id !== business))) filterBusiness("");
    if (p !== 5 && location.hash === "#channels") window.history.replaceState(null, "", location.pathname);
    P(p);
    F(client?.id || "");
    Q("");
    T(kind || "全部");
    A("");
    U(false);
    W(false);
    J("全部");
    G(0);
  }
  function show(type, cl = c, obj = {}) {
    M({
      type,
      c: ["新建客户", "设置", "修改密码", "加密备份", "添加成员"].includes(type) ? null : cl,
      o: obj,
    });
    U(false);
    I(null);
  }
  async function act(a, params = {}, cl = null, after) {
    if (busy) return;
    B(true);
    try {
      let out = await api(a, {
        ...(cl ? { id: cl.id, version: cl.version } : {}),
        ...params,
        requestId: crypto.randomUUID(),
      });
      M(null);
      U(false);
      await load();
      notify(
        out.message ||
          { login: "已登录", setup: "工作区已创建", backup: "已生成加密快照", logout: "已退出" }[a] ||
          "已保存",
      );
      if (after) after(out);
    } catch (e) {
      notify(e.message);
      await load();
    } finally {
      B(false);
    }
  }
  function copy(s) {
    navigator.clipboard
      .writeText(s)
      .then(() => notify("已复制，发送前请核对内容"))
      .catch(() => notify("请选中文本后手动复制"));
  }
  function confirm(type, cl, o, text) {
    show("确认操作", cl, { action: type, params: o, text });
  }
  if (!data) return <center className="loading">{toast || "正在打开工作区…"}</center>;
  if (!data.me)
    return (
      <div className="auth">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            act(data.setup ? "setup" : "login", Object.fromEntries(new FormData(e.target)), null, () =>
              go(location.hash === "#channels" ? 5 : 0),
            );
          }}
        >
          <Brand />
          <h2>
            {data.contentOnly
              ? data.setup
                ? "创建独立内容库"
                : "登录独立内容库"
              : data.setup
                ? "创建本地工作区"
                : "登录工作区"}
          </h2>
          <p>{data.setup ? "首个账号将负责管理成员及工作区设置。" : "输入你的成员名及密码。"}</p>
          {data.setup && <In label="团队名称" name="org" required />}
          <In label="成员名" name="name" autoComplete="username" required />
          <In label="密码" placeholder="至少 10 位" type="password" name="password" required minLength={10} />
          {data.setup && <small>默认使用火山方舟，创建后可在工作区设置中配置密钥。</small>}
          <button className="btn primary" disabled={busy}>
            {data.setup ? "创建并进入" : "登录"} <ArrowRight size={16} />
          </button>
          <small>{toast || "数据保存在本机 · 不会自动发送消息"}</small>
        </form>
      </div>
    );
  const cfg = data.cfg;
  const opts = users.filter((x) => x.active && ["主管", "销售"].includes(x.role)).map((x) => [x.id, x.name]);
  function due(t) {
    if (!t.due) return <span className="mut">待处理</span>;
    let delta = Math.ceil((t.due - now) / 60),
      f = Math.abs(delta);
    let d = f < 60 ? f + " 分钟" : f < 1440 ? Math.floor(f / 60) + " 小时" : Math.floor(f / 1440) + " 天";
    return (
      <span className={"due " + (delta < 0 ? "danger" : delta < 31 ? "soon" : "")} title={fmt(t.due)}>
        <Clock3 size={12} />
        {delta < 0
          ? "逾期 " + d
          : !delta
            ? "现在到期"
            : delta < 60
              ? d + "后"
              : fmt(t.due, "date") === fmt(now, "date")
                ? "今天 " + fmt(t.due, "time")
                : fmt(t.due)}
      </span>
    );
  }
  function taskButtons(t, cl) {
    if (!t?.due || t.status !== "待办") return null;
    return (
      <div className="actions">
        <Btn className="primary" icon={Check} onClick={() => show("完成跟进", cl, t)}>
          完成跟进
        </Btn>
        <Btn icon={Timer} onClick={() => show("延期", cl, t)}>
          延期
        </Btn>
        <Btn className="link" onClick={() => show("取消待办", cl, t)}>
          取消待办
        </Btn>
      </div>
    );
  }
  function evidence(cl, mid) {
    let m = msgs.find((x) => x.id === mid);
    return m ? (
      <div className="quote">
        <small>
          {m.side === "seller" ? "我方" : cl.name} · {fmt(m.ts)} · {m.src}
        </small>
        <div>{m.text}</div>
      </div>
    ) : null;
  }
  function alerts(cl) {
    if (!cl.consent) return <p className="alert">已撤销授权，业务内容已清理。</p>;
    if (cl.pref === "stop") return <p className="alert">客户已暂停联系，仅保留内部履约核实。</p>;
    if (!cl.shared && !safe(cl))
      return (
        <p className="alert">
          仅有部分记录，请先核对原渠道。 <button onClick={() => show("核对覆盖", cl)}>核对记录</button>
        </p>
      );
    return null;
  }
  function fact(f, cl) {
    return (
      <div className="fact" key={f.id}>
        <div className="between">
          <b>{f.field}</b>
          <Tag col={f.status === "待确认" ? "orange" : "green"}>{f.status}</Tag>
        </div>
        <p>{f.value || f.quote}</p>
        <div className="between">
          <small>
            {f.engine} · {f.field === "我方承诺" ? "我方" : "客户"}原话
          </small>
          {!blocked(cl) &&
            (f.locked ? (
              <Btn icon={LockKeyhole} className="link" onClick={() => show("解锁字段", cl, f)}>
                已锁定
              </Btn>
            ) : (
              <Btn className="link" onClick={() => show("复核事实", cl, f)}>
                核对原文 <ChevronRight size={13} />
              </Btn>
            ))}
        </div>
      </div>
    );
  }
  function analysis(cl) {
    if (!cl.consent || cl.shared) return null;
    return (
      <>
        <div className="assist">
          <div className="between">
            <h3>
              <Sparkles size={17} /> AI 跟进建议
            </h3>
            <button title="重新分析" onClick={() => act("analyze", {}, cl)} disabled={blocked(cl) || !cl.ai}>
              <RefreshCw size={14} />
            </button>
          </div>
          <p>
            {cl.summary ||
              (blocked(cl)
                ? "已暂停分析"
                : cl.ai
                  ? "等待更多已授权的对话记录。"
                  : "分析已关闭，可从客户档案开启。")}
          </p>
          {cl.next && (
            <div className="next">
              <CornerDownRight size={15} />
              {cl.next}
            </div>
          )}
          <small>{cl.job.model || cl.job.status} · 请核对原话</small>
        </div>
        <Hints items={cl.references} />
        {safe(cl) && cl.draft && (
          <div className="draft">
            <div className="between">
              <h4>回复草稿</h4>
              <Btn icon={Copy} className="link" disabled={!draft.trim()} onClick={() => copy(draft)}>
                复制
              </Btn>
            </div>
            <textarea aria-label="回复草稿" value={draft} onChange={(e) => H(e.target.value)} />
          </div>
        )}
      </>
    );
  }
  function timeline(cl) {
    if (!cl.consent || cl.shared) return <Empty>无原文权限</Empty>;
    return (
      <div className="timeline">
        <div className="between">
          <h4>沟通记录 · {msgs.length}</h4>
          <Btn className="link" icon={Plus} onClick={() => show("登记沟通", cl)}>
            登记沟通
          </Btn>
        </div>
        {[...msgs].reverse().map((m) => (
          <div className="event" key={m.id}>
            <div className="between">
              <small>
                {m.side === "seller" ? "我方" : cl.name} · {fmt(m.ts)} · {m.src}
                {m.history ? " · 历史" : ""}
              </small>
              <button
                title="撤回证据"
                onClick={() =>
                  confirm(
                    "recall",
                    cl,
                    { ref: m.id },
                    "撤回此消息并清理相关事实？已确认承诺将保留为内部核实事项。",
                  )
                }
              >
                <Undo2 size={13} />
              </button>
            </div>
            <p>{m.text}</p>
          </div>
        ))}
        {!msgs.length && <Empty>尚无可见消息</Empty>}
      </div>
    );
  }
  function today() {
    const metrics = [
      ["待跟进", tasks, "全部", ClipboardList, "blue"],
      ["待回复", tasks.filter((t) => t.kind === "待回复"), "待回复", MessageSquareText, "green"],
      ["我方承诺", tasks.filter((t) => t.kind === "我方承诺"), "我方承诺", CalendarCheck2, "purple"],
      ["待确认", facts, "待确认", FileCheck2, "orange"],
    ];
    return (
      <>
        <div className="metrics">
          {metrics.map(([l, rows, key, Icon, color]) => (
            <button
              className={"metric panel " + (tab === key ? "selected" : "")}
              key={l}
              onClick={() => {
                T(key);
                A("");
              }}
            >
              <div>
                <div className="mlabel">{l}</div>
                <strong>{rows.length}</strong>
                <span className="metric-info">
                  {l === "待跟进" ? (
                    <span className={late.length ? "danger" : ""}>{late.length} 项已逾期</span>
                  ) : l === "待确认" ? (
                    "来自 " + new Set(rows.map((r) => r.c.id)).size + " 位客户"
                  ) : (
                    rows.filter((t) => fmt(t.due, "date") === fmt(now, "date")).length + " 项今日到期"
                  )}
                </span>
              </div>
              <div className={"metricicon " + color}>
                <Icon size={23} />
              </div>
            </button>
          ))}
        </div>
        <div className="columns">
          <section className="panel queue">
            <div className="between pad">
              <h3>
                跟进队列 <span className="number">{list.length}</span>
              </h3>
              <div className="inline">
                <Btn
                  className={"link " + (tab === "逾期" ? "danger" : "")}
                  onClick={() => T(tab === "逾期" ? "全部" : "逾期")}
                >
                  仅逾期
                </Btn>
                <select
                  aria-label="任务类型"
                  className="mini"
                  value={tab}
                  onChange={(e) => {
                    T(e.target.value);
                    A("");
                  }}
                >
                  {["全部", "待回复", "我方承诺", "等待复查", "内部核实", "待确认", "逾期", "导入异常"].map(
                    (x) => (
                      <option value={x} key={x}>
                        {x === "全部" ? "全部类型" : x}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
            <div className="qhead">
              <div>客户</div>
              <div>下一步</div>
              <div>截止时间</div>
            </div>
            {list.map((t) => (
              <button
                key={t.id}
                className={"qrow " + (t.id === current?.id ? "picked" : "")}
                onClick={() => {
                  A(t.id);
                  G(0);
                  if (window.innerWidth < 826)
                    setTimeout(
                      () => document.querySelector(".detail")?.scrollIntoView({ behavior: "smooth" }),
                      30,
                    );
                }}
              >
                <div className="person">
                  <Av name={t.c.name} />
                  <div>
                    <b>{t.c.name}</b>
                    <small>{t.c.org || "个人客户"}</small>
                  </div>
                </div>
                <div className="subject">
                  <span>{t.title}</span>
                  <Tag col={kcolor[t.kind]}>{t.kind}</Tag>
                </div>
                <div>{due(t)}</div>
              </button>
            ))}
            {!list.length && (
              <Empty>
                当前没有匹配事项<Btn onClick={() => go(1)}>查看客户</Btn>
              </Empty>
            )}
          </section>
          <section className="panel detail">
            {c ? (
              <>
                <div className="between">
                  <div className="person">
                    <Av name={c.name} big />
                    <div>
                      <h3>{c.name}</h3>
                      <small>
                        {c.org || "个人客户"} · {name(current.owner || c.owner)}负责
                      </small>
                    </div>
                  </div>
                  <Btn className="link" onClick={() => go(1, c)}>
                    客户档案 <ArrowUpRight size={14} />
                  </Btn>
                </div>
                {alerts(c)}
                <div className="taskhero">
                  <div className="inline">
                    <Tag col={kcolor[current.kind]}>{current.kind}</Tag>
                    {due(current)}
                  </div>
                  <h3>{current.title}</h3>
                  {evidence(c, current.ref)}
                  {current.kind === "待确认" ? (
                    <Btn className="primary" onClick={() => show("复核事实", c, current)}>
                      开始复核
                    </Btn>
                  ) : current.kind === "导入异常" ? (
                    <Btn onClick={() => go(2, c)}>处理异常</Btn>
                  ) : (
                    taskButtons(current, c)
                  )}
                </div>
                {!c.shared && (
                  <>
                    <div className="tabs">
                      {["智能建议", "沟通记录", "待确认 " + openFacts(c).length].map((x, i) => (
                        <button className={detail === i ? "on" : ""} key={i} onClick={() => G(i)}>
                          {x}
                        </button>
                      ))}
                    </div>
                    {detail === 0 ? (
                      analysis(c)
                    ) : detail === 1 ? (
                      timeline(c)
                    ) : openFacts(c).length ? (
                      openFacts(c).map((x) => fact(x, c))
                    ) : (
                      <Empty>暂无待确认信息</Empty>
                    )}
                  </>
                )}
              </>
            ) : (
              <Empty>选择一条跟进事项</Empty>
            )}
          </section>
        </div>
      </>
    );
  }

  function personList(imports) {
    let rows = filtered.filter((x) =>
      imports ? owns(x) && x.consent : stage === "全部" || x.deals.some((d) => d.stage === stage),
    );
    return (
      <section className="panel plist">
        <div className="between pad">
          <h3>
            {imports ? "授权会话" : "客户"} <span className="number">{rows.length}</span>
          </h3>
          {!imports && (
            <select
              className="mini"
              aria-label="阶段"
              value={stage}
              onChange={(e) => {
                J(e.target.value);
                F(filtered.find((x) => x.deals.some((d) => d.stage === e.target.value))?.id || "");
              }}
            >
              {["全部", ...data.stages].map((x) => (
                <option key={x} value={x}>
                  {x === "全部" ? "所有阶段" : x}
                </option>
              ))}
            </select>
          )}
        </div>
        {rows.map((x) => (
          <button
            key={x.id}
            className={"pitem " + (x.id === c?.id ? "picked" : "")}
            onClick={() => {
              F(x.id);
              G(0);
              if (window.innerWidth < 826)
                setTimeout(() => document.querySelector(".body")?.scrollIntoView({ behavior: "smooth" }), 30);
            }}
          >
            <div className="person">
              <Av name={x.name} />
              <div>
                <b>{x.name}</b>
                <small>{x.org || "个人客户"}</small>
              </div>
            </div>
            <Tag col={x.pending.length ? "red" : openFacts(x).length ? "orange" : "slate"}>
              {imports
                ? x.pending.length
                  ? "异常"
                  : openFacts(x).length
                    ? openFacts(x).length + " 待核"
                    : "已核对"
                : x.shared
                  ? "协作"
                  : !x.consent
                    ? "已撤销"
                    : x.deals[0]?.stage || "新客户"}
            </Tag>
          </button>
        ))}
        {!rows.length && <Empty>暂无匹配的客户</Empty>}
      </section>
    );
  }
  function clients() {
    return (
      <div className="two">
        {personList(false)}
        <section className="panel body">
          {!c ? (
            <Empty>
              新建客户后开始跟进
              <Btn icon={Plus} onClick={() => show("新建客户")}>
                新建客户
              </Btn>
            </Empty>
          ) : (
            <>
              <div className="between wrap">
                <div className="person">
                  <Av big name={c.name} />
                  <div>
                    <h2>
                      {c.name}{" "}
                      <Tag col={blocked(c) ? "red" : "green"}>{c.shared ? "商机协作" : pref[c.pref]}</Tag>
                    </h2>
                    <small>
                      {c.org || "个人客户"} · {name(c.owner)}负责 · {fmt(c.created, "date")} 建档
                    </small>
                    {c.consent && c.originTitle && <small>内容来源 · {c.originTitle}</small>}
                  </div>
                </div>
                {owns(c) && c.consent && (
                  <div className="inline">
                    <Btn icon={ArrowRightLeft} onClick={() => show("转交客户", c)}>
                      转交
                    </Btn>
                    <Btn className="primary" icon={Plus} onClick={() => show("登记沟通", c)}>
                      登记沟通
                    </Btn>
                  </div>
                )}
              </div>
              {alerts(c)}
              {!c.consent ? (
                <Btn className="warn" icon={Trash2} onClick={() => show("删除档案", c)}>
                  清除剩余档案
                </Btn>
              ) : (
                <>
                  <div className="tabs">
                    {(c.shared
                      ? ["商机与任务"]
                      : ["商机与任务", "需求档案", "沟通记录", "活动记录", "授权管理", "业务记录"]
                    ).map((t, i) => (
                      <button key={i} onClick={() => G(i)} className={detail === i ? "on" : ""}>
                        {t}
                      </button>
                    ))}
                  </div>
                  {detail === 0 && (
                    <>
                      <div className="between">
                        <h3>销售商机</h3>
                        {owns(c) && (
                          <Btn icon={Plus} className="link" onClick={() => show("新建商机", c)}>
                            新建商机
                          </Btn>
                        )}
                      </div>
                      <div className="dealgrid">
                        {c.deals.map((d) => (
                          <div key={d.id} className="deal">
                            <div className="between">
                              <b>{d.name}</b>
                              <Tag col={d.stage === "已赢单" ? "green" : "blue"}>{d.stage}</Tag>
                            </div>
                            <h2>{money(d.amount)}</h2>
                            <small>{d.note || d.reason || "暂无备注"}</small>
                            <div className="between">
                              <small>
                                {name(d.owner)}负责 {d.collab && " · " + name(d.collab) + "协作"}
                              </small>
                              {(owns(c) || d.owner === me.id) && (
                                <Btn className="link" onClick={() => show("编辑商机", c, d)}>
                                  编辑商机
                                </Btn>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="between">
                        <h3>跟进任务</h3>
                        <div className="inline">
                          <Btn className="link" onClick={() => Y(!history)}>
                            {history ? "返回待办" : "查看历史"}
                          </Btn>
                          {(owns(c) || c.deals.some((d) => d.owner === me.id)) && (
                            <Btn icon={Plus} className="link" onClick={() => show("新建任务", c)}>
                              新建任务
                            </Btn>
                          )}
                        </div>
                      </div>
                      {c.tasks
                        .filter((x) => (history ? x.status !== "待办" : x.status === "待办"))
                        .map((x) => (
                          <div className="line wrap" key={x.id}>
                            <div>
                              <b>{x.title}</b>
                              <small>
                                {name(x.owner)} · {x.kind} · {fmt(x.due)} {x.result && " · " + x.result}
                              </small>
                            </div>
                            {history ? <Tag>{x.status}</Tag> : taskButtons(x, c)}
                          </div>
                        ))}
                      {!c.tasks.length && <Empty>暂无跟进任务</Empty>}
                    </>
                  )}
                  {detail === 1 && (
                    <>
                      <div className="grid2">
                        <div>{analysis(c)}</div>
                        <div>
                          {c.facts.filter((f) => f.status !== "已驳回").map((f) => fact(f, c))}
                          {!c.facts.length && <Empty>暂无已提取的信息</Empty>}
                        </div>
                      </div>
                    </>
                  )}
                  {detail === 2 && timeline(c)}
                  {detail === 3 &&
                    c.log.map((l, i) => (
                      <div className="line" key={i}>
                        <div>
                          <b>{l.event}</b>
                          <p>{l.note}</p>
                        </div>
                        <small>
                          {name(l.actor)} · {fmt(l.at)}
                        </small>
                      </div>
                    ))}
                  {detail === 5 && owns(c) && (
                    <Records
                      key={c.id + (c.profile?.name || "") + c.profile?.version}
                      {...{ data, c, act, busy }}
                    />
                  )}
                  {detail === 4 && (
                    <>
                      <div className="line">
                        <div>
                          <b>档案与分析</b>
                          <small>
                            {c.basis} ·{" "}
                            {c.ai ? (c.cloud ? "已授权方舟持续分析" : "仅本地规则") : "分析未开启"}
                          </small>
                        </div>
                        <Btn onClick={() => show("编辑客户", c)}>编辑客户</Btn>
                      </div>
                      <div className="line">
                        <div>
                          <b>联系偏好</b>
                          <small>{pref[c.pref]}</small>
                        </div>
                        <Btn onClick={() => show("联系偏好", c)}>调整偏好</Btn>
                      </div>
                      <div className="line">
                        <div>
                          <b>渠道绑定</b>
                          <small>
                            {[c.source.peer, c.source.external].filter(Boolean).join(" · ") || "尚未绑定"}
                          </small>
                        </div>
                        <div className="inline">
                          <Btn onClick={() => go(2, c)}>导入记录</Btn>
                          {(c.source.peer || c.source.external) && (
                            <Btn onClick={() => show("解除绑定", c)}>解除绑定</Btn>
                          )}
                        </div>
                      </div>
                      <div className="line">
                        <div>
                          <b>撤销处理授权</b>
                          <small>停止监听、清除客户业务数据并回收协作权限。</small>
                        </div>
                        <Btn
                          className="warn"
                          onClick={() =>
                            confirm(
                              "withdraw",
                              c,
                              {},
                              "确认撤销授权？将清除该客户的消息、事实、任务和商机，仅保留姓名及必要的状态和操作记录。原始文件和旧备份需另行清理。",
                            )
                          }
                        >
                          撤销授权
                        </Btn>
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </div>
    );
  }
  function imports() {
    return (
      <div className="two">
        {personList(true)}
        <section className="panel body">
          {!c || !owns(c) || !c.consent ? (
            <Empty>选择获授权的客户以导入记录</Empty>
          ) : (
            <>
              <div className="between">
                <h2>
                  {c.name}{" "}
                  <Tag col={safe(c) ? "green" : "orange"}>
                    {c.coverage === "checked" ? "已人工核对" : "部分覆盖"}
                  </Tag>
                </h2>
                <Btn className="primary" icon={UploadCloud} onClick={() => show("导入记录", c)}>
                  导入记录
                </Btn>
              </div>
              <p>仅支持已授权的单聊文件，无法自动读取全部微信历史。</p>
              <div className="box">
                <div className="between">
                  <h3>
                    <Database size={17} /> 自动增量导入
                  </h3>
                  <Btn icon={c.source.watch ? Pause : Play} onClick={() => act("watch", {}, c)}>
                    {c.source.watch ? "暂停监听" : "开启监听"}
                  </Btn>
                </div>
                <p>
                  {c.source.watch
                    ? "点击复制目录路径，将同一会话的新文件保存到这里，请勿混入其他客户资料。"
                    : "先导入原生 ZIP 或 JSONL 并绑定双方身份，开启后服务运行期间自动检查专属目录。Mac 前台测试可运行随附的「采集会话.command」。"}
                </p>
                {c.path && (
                  <button className="path" onClick={() => copy(c.path)}>
                    {c.path}
                    <Copy size={14} />
                  </button>
                )}
                <small>
                  最近检查 {fmt(c.checked)}　最早消息 {fmt(c.first)}　最新消息 {fmt(c.last)}　已收录 {c.count}{" "}
                  条
                </small>
              </div>
              {c.pending.map((f) => (
                <div key={f.id} className="alert">
                  {f.name}{" "}
                  {f.ax ? (
                    <button
                      onClick={async () => {
                        try {
                          let result = await api("axReview", { id: c.id, ref: f.id });
                          show("导入记录", c, { ax: true });
                          I(result);
                        } catch (e) {
                          notify(e.message);
                        }
                      }}
                    >
                      核对发言人
                    </button>
                  ) : (
                    "未能自动对齐。请重新导入该文件，核对后指定跳过条数。"
                  )}
                  　<button onClick={() => show("跳过异常", c, f)}>跳过</button>
                </div>
              ))}
              <div className="between">
                <h3>待确认信息 · {openFacts(c).length}</h3>
                <Btn className="link" onClick={() => show("核对覆盖", c)}>
                  核对消息覆盖
                </Btn>
              </div>
              <div className="grid2">{openFacts(c).map((f) => fact(f, c))}</div>
              {!openFacts(c).length && <Empty>暂无待确认信息</Empty>}
              <h3>导入历史</h3>
              {c.batches.map((b) => (
                <div className="line" key={b.id}>
                  <div>
                    <b>
                      {b.fmt}　{b.id.slice(0, 9)}
                    </b>
                    <small>
                      {fmt(b.at)} · {b.n} 条 · 新增 {b.added} 条
                    </small>
                  </div>
                  <Tag>{b.status}</Tag>
                </div>
              ))}
              {!c.batches.length && <p>当前客户暂无文件导入记录。</p>}
            </>
          )}
        </section>
      </div>
    );
  }
  function reports() {
    let s = data.stats;
    return (
      <>
        <div className="metrics">
          {(ops
            ? [
                ["监听来源", s.watched],
                ["存在缺口", s.gaps],
              ]
            : [
                ["已赢金额", money(s.won)],
                ["已完成任务", s.finished],
                ["按期完成", s.onTime + " / " + s.finished],
                ["事实修正", s.corrected + " / " + s.reviewed],
              ]
          ).map(([l, n]) => (
            <div className="metric panel" key={l}>
              <div>
                {l}
                <strong>{n}</strong>
              </div>
            </div>
          ))}
        </div>
        <div className="grid2">
          {!ops && (
            <section className="panel body">
              <h3>商机分布</h3>
              {data.stages.map((x, i) => (
                <div className="bar" key={x}>
                  {x}
                  <div>
                    <i
                      style={{
                        width: (s.stages[i] * 100) / Math.max(...s.stages, 1) + "%",
                        background: colors[i],
                      }}
                    />
                  </div>
                  <b>{s.stages[i]}</b>
                </div>
              ))}
              <small>
                超过七天无商机更新 {s.stalled} 项 · 逾期 {s.overdue} 项
              </small>
            </section>
          )}
          {admin && (
            <section className="panel body">
              <div className="between">
                <h3>成员与权限</h3>
                <Btn icon={UserPlus} disabled={data.demo} onClick={() => show("添加成员")}>
                  添加成员
                </Btn>
              </div>
              {users.map((x) => (
                <div className="line" key={x.id}>
                  <div className="person">
                    <Av name={x.name} />
                    <div>
                      <b>
                        {x.name} · {x.role}
                      </b>
                      <small>
                        {x.count} 位客户 · {x.open} 项待办
                      </small>
                    </div>
                  </div>
                  {me.id !== x.id && !data.demo && (
                    <div className="inline wrap">
                      <select
                        className="mini"
                        value={x.role}
                        aria-label={"修改角色 · " + x.name}
                        onChange={(e) =>
                          confirm(
                            "role",
                            null,
                            { uid: x.id, previous: x.role, role: e.target.value },
                            "将 " + x.name + " 调整为" + e.target.value + "？当前会话将失效，需要重新登录。",
                          )
                        }
                      >
                        {data.roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <Btn
                        className="link"
                        onClick={() => confirm("toggle", null, { uid: x.id }, "确认变更此成员的登录权限？")}
                      >
                        {x.active ? "停用" : "启用"}
                      </Btn>
                    </div>
                  )}
                </div>
              ))}
              <p>
                主管默认只看团队汇总。调整角色后需重新登录。转为非销售角色前先移交客户及商机，独立对象记录保留在原账号。
              </p>
            </section>
          )}
          {admin && <RolePanel {...{ data, nav, act, busy }} />}
          <section className="panel body">
            <h3>系统运行</h3>
            <div className="line">
              存储方式<Tag col="green">{data.database} · 加密</Tag>
            </div>
            <div className="line">
              分析引擎<Tag>方舟 · {data.arkModels[cfg.model] || cfg.model}</Tag>
            </div>
            <div className="line">
              监听中 / 有异常的客户
              <b>
                {s.watched} / {s.gaps}
              </b>
            </div>
            <div className="line">
              服务时段
              <b>
                {cfg.start}:00 – {cfg.end}:00 · {cfg.weekends ? "每天" : "工作日"}
              </b>
            </div>
            <p>
              {data.issues.join(" ") || "当前无后台任务异常"} · 首响目标 {cfg.sla} 分钟
            </p>
            {admin && (
              <div className="inline">
                <Btn icon={Settings2} onClick={() => show("设置")}>
                  工作区设置
                </Btn>
                <Btn icon={Download} disabled={data.demo} onClick={() => show("加密备份")}>
                  加密备份
                </Btn>
              </div>
            )}
          </section>
          {(admin || ops) && (
            <section className="panel body">
              <h3>操作审计</h3>
              <div className="scroll">
                {data.audit.map((x, i) => (
                  <div className="line" key={i}>
                    <div>
                      {x.action}
                      <small>
                        {name(x.actor)} · {x.client?.slice(-6)}
                      </small>
                    </div>
                    <small>{fmt(x.at)}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </>
    );
  }

  async function pick(e, cl) {
    const file = e.target.files[0];
    I(null);
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      notify("单个文件不得超过 16 MB");
      return;
    }
    try {
      const file64 = await new Promise((yes, no) => {
        let r = new FileReader();
        r.onload = () => yes(r.result.split(",")[1]);
        r.onerror = no;
        r.readAsDataURL(file);
      });
      let result = await api("preview", { id: cl.id, file: file64 });
      I({ ...result, file: file64 });
    } catch (e) {
      notify(e.message);
    }
  }
  function dialog() {
    if (!modal) return null;
    const { type: t, c: x, o } = modal;
    const fields = (...types) => types.includes(t);
    const timeField = (l, key, v) => (
      <In
        label={l}
        type="datetime-local"
        name={key}
        defaultValue={v ? fmt(v, "local") : undefined}
        required
      />
    );
    const reason = (l = "原因", v = "", required = true) => (
      <In label={l} name="reason" area wide required={required} defaultValue={v} />
    );
    const creating = t === "新建客户",
      editing = t === "编辑客户";
    function submit(e) {
      e.preventDefault();
      let d = Object.fromEntries(new FormData(e.target));
      if (d.model === "custom") d.model = d.endpoint.trim();
      if (d.cloud && !d.ai) return notify("请同时勾选允许分析对话");
      for (let k of [
        "ai",
        "cloud",
        "consent",
        "weekends",
        "evidence",
        "history",
        "checked",
        "resolve",
        "latest",
      ])
        if (k in d) d[k] = true;
      for (let k of ["due", "ts", "nextDue"]) if (d[k]) d[k] = stamp(d[k]);
      if (t === "确认操作") return act(o.action, o.params, x);
      if (creating) return act("create", d, null, (r) => go(1, { id: r.id }));
      if (t === "导入记录") {
        if (!imp) return notify("请先选择文件");
        d.file = imp.file;
        if (imp.fmt === "AX") d.sides = imp.rows.map((r, i) => d["side" + i]);
      }
      if (t === "复核事实") d.ref = o.id;
      if (fields("延期", "取消待办", "完成跟进")) {
        d.task = o.id;
        d.mode = { 完成跟进: "已完成", 延期: "延期", 取消待办: "已取消" }[t];
        if (d.nextTitle && !d.nextDue) return notify("请注明下次跟进时间");
      }
      if (t === "编辑商机") d.deal = o.id;
      if (fields("跳过异常", "解锁字段")) d.ref = o.id;
      if (t === "加密备份")
        return act("backup", d, null, (r) => {
          const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.file), (c) => c.charCodeAt(0))]));
          const a = document.createElement("a");
          a.download = "salesdesk-" + now + ".sdb";
          a.href = url;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        });
      const map = {
        编辑客户: "profile",
        新建任务: "newTask",
        登记沟通: "message",
        新建商机: "deal",
        编辑商机: "deal",
        转交客户: "transfer",
        核对覆盖: "coverage",
        联系偏好: "preference",
        延期: "taskAction",
        完成跟进: "taskAction",
        取消待办: "taskAction",
        导入记录: "import",
        跳过异常: "dismiss",
        解除绑定: "unlink",
        解锁字段: "unlock",
        复核事实: "review",
        设置: "settings",
        添加成员: "member",
        修改密码: "password",
        删除档案: "erase",
      };
      act(map[t], d, fields("设置", "添加成员", "修改密码") ? null : x);
    }
    return (
      <div
        className="overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) M(null);
        }}
      >
        <form className="modal" role="dialog" aria-label={t} onSubmit={submit}>
          <div className="between">
            <h2>{t}</h2>
            <button type="button" className="ico" aria-label="关闭" onClick={() => M(null)}>
              <X size={21} />
            </button>
          </div>
          <div className="fields">
            {fields("新建客户", "编辑客户") && (
              <>
                <In label="客户姓名" name="name" required defaultValue={editing ? x.name : ""} />
                <In label="公司或机构" name="org" defaultValue={editing ? x.org : ""} />
                {creating && (
                  <>
                    <In
                      name="profileId"
                      label="所属业务"
                      defaultValue={business || "general"}
                      options={data.profiles.map((x) => [x.id, x.name])}
                      wide
                    />
                    <In label="首次商机（选填）" name="deal" />
                    <In label="预估金额（元）" type="number" min="0" step="0.01" name="amount" />
                    <In
                      label="授权依据与范围"
                      name="basis"
                      placeholder="如客户已同意存档与分析本次咨询"
                      wide
                      required
                    />
                    <Tick label="已核对客户身份并获得处理授权" name="consent" required />
                  </>
                )}
                <Tick name="ai" defaultChecked={editing && x.ai} label="允许分析对话，默认仅用本地规则" />
                {!data.demo && (
                  <Tick
                    name="cloud"
                    defaultChecked={editing && x.cloud}
                    label="另已获持续云端分析授权，允许将业务配置及最近至多 16 条对话发送至火山方舟，按标准 API 计费"
                  />
                )}
              </>
            )}
            {t === "登记沟通" && (
              <>
                <In
                  label="发言人"
                  name="side"
                  options={[
                    ["customer", x.name],
                    ["seller", "我方"],
                  ]}
                />
                {timeField("沟通时间", "ts", now)}
                <In area wide label="消息正文" name="text" required autoFocus />
                <Tick label="历史记录，不触发首响计时" name="history" />
                <Tick label="我已对照原渠道核实最新消息和双方身份" name="checked" defaultChecked={safe(x)} />
              </>
            )}
            {fields("新建商机", "编辑商机") && (
              <>
                <In label="商机名称" name="name" defaultValue={o.name} required />
                <In
                  label="金额（元）"
                  name="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={o.amount || 0}
                  required
                />
                <In label="销售阶段" options={data.stages} name="stage" defaultValue={o.stage} />
                <In label="赢单或流失原因（关闭时必填）" name="reason" defaultValue={o.reason} />
                {owns(x) && (
                  <>
                    <In label="商机负责人" options={opts} name="assignee" defaultValue={o.owner || me.id} />
                    <In
                      label="协作人"
                      name="collab"
                      options={[["", "不共享"], ...opts]}
                      defaultValue={o.collab}
                    />
                  </>
                )}
                <In label="共享摘要" area wide name="note" defaultValue={o.note} />
                <p className="wide">共享范围包括客户姓名、商机金额、摘要和关联任务，不包含历史会话。</p>
              </>
            )}
            {t === "新建任务" && (
              <>
                <In label="任务内容" wide name="title" required />
                <In name="kind" label="任务类型" options={["内部核实", "我方承诺", "等待复查"]} />
                {timeField("到期时间", "due", now + 3600)}
                <In
                  label="关联商机"
                  wide
                  name="deal"
                  options={[
                    ...(owns(x) ? [["", "仅关联客户"]] : []),
                    ...x.deals.filter((d) => owns(x) || d.owner === me.id).map((d) => [d.id, d.name]),
                  ]}
                />
              </>
            )}
            {fields("延期", "取消待办", "完成跟进") && (
              <>
                <div className="wide box">
                  {x.name} · {o.title}
                  <small>原期限 {fmt(o.due)}</small>
                </div>
                {reason(t === "完成跟进" ? "跟进结果与完成依据" : t + "原因")}
                {t === "延期" && timeField("新的期限", "due", Math.max(now, o.due) + 86400)}
                {t === "完成跟进" && (
                  <>
                    <In name="nextTitle" label="下一步（可选）" />
                    <In name="nextDue" type="datetime-local" label="下次核实时间" />
                  </>
                )}
              </>
            )}
            {t === "复核事实" && (
              <>
                <div className="wide">{evidence(x, o.ref) || <p>请先加载原话</p>}</div>
                <In
                  name="value"
                  label={o.field + " · 核对后锁定"}
                  defaultValue={o.value || o.quote}
                  wide
                  required
                  area
                />
                {o.field === "我方承诺" && timeField("核对并选择承诺期限", "due", o.due)}
                <In label="更正说明（选填）" name="reason" wide />
              </>
            )}
            {t === "解锁字段" && reason("解锁原因")}
            {t === "转交客户" && (
              <>
                <In
                  label="新负责人"
                  wide
                  name="target"
                  options={opts.filter(([v]) => v !== me.id)}
                  required
                />
                <div className="wide box">
                  将移交 {x.deals.length} 个商机与 {openTasks(x).length}{" "}
                  项待办，保留期限和联系限制。移交后原成员失去访问权限，目录监听暂停。
                  <p>
                    {openTasks(x)
                      .map((q) => q.title)
                      .join(" / ")}
                  </p>
                </div>
                {reason("获准移交的摘要")}
                <Tick label="已单独获得共享历史会话和事实的授权" name="evidence" />
                <p className="wide">
                  未勾选时新负责人看不到原始对话和历史事实，关联任务标题、商机及备注仍会移交。
                </p>
              </>
            )}
            {t === "导入记录" && (
              <>
                {!o.ax && (
                  <In
                    label="微信原生 ZIP、聊天记录.txt 或 JSONL（16 MB 内）"
                    type="file"
                    accept=".txt,.zip,.jsonl"
                    onChange={(e) => pick(e, x)}
                    wide
                    required
                  />
                )}
                {imp && (
                  <>
                    <div className="box wide">
                      <b>
                        {imp.fmt} · {imp.n} 条
                      </b>
                      <p>{imp.names.join(" / ")}</p>
                      {imp.fmt !== "AX" &&
                        imp.rows.slice(0, 3).map((r, i) => (
                          <small key={i}>
                            {r.label || r.side} · {r.text.slice(0, 60)}
                          </small>
                        ))}
                    </div>
                    {imp.fmt === "ZIP" && (
                      <>
                        <In
                          name="me"
                          required
                          label="我方显示名"
                          defaultValue={x.source.me}
                          placeholder="与文件完全一致"
                        />
                        <In
                          name="peer"
                          required
                          label="客户显示名"
                          defaultValue={x.source.peer}
                          placeholder="与文件完全一致"
                        />
                        <Tick name="resolve" label="无法自动对齐时，使用人工核实的跳过条数" />
                        <In
                          name="offset"
                          type="number"
                          label="跳过开头的消息数"
                          min="0"
                          max={imp.n}
                          defaultValue={0}
                        />
                      </>
                    )}
                    {imp.fmt === "AX" && (
                      <p className="alert wide">
                        采集时间为观测时刻，仅含可见标签。请跳过已入库的基线、占位符和不确定的消息。
                      </p>
                    )}
                    {imp.fmt === "AX" &&
                      imp.rows.map((r, i) => (
                        <In
                          key={i}
                          label={r.text}
                          wide
                          name={"side" + i}
                          required
                          options={[
                            ["", "核实发言人"],
                            ["seller", "我方"],
                            ["customer", "客户"],
                            ["skip", "跳过"],
                          ]}
                        />
                      ))}
                    <Tick required label={"已确认以上内容仅来自 " + x.name + " 的授权单聊，且身份对应正确"} />
                  </>
                )}
              </>
            )}
            {t === "核对覆盖" && (
              <>
                <In
                  wide
                  label="当前覆盖"
                  name="value"
                  options={[
                    ["checked", "已对照原渠道核实最新对话"],
                    ["partial", "部分记录或存在缺口"],
                  ]}
                />
                <Tick name="latest" label="最后一条客户消息仍需回复，纳入首响计时" />
                <Tick required label="已确认消息顺序和双方身份，后续导入需要重新核对" />
              </>
            )}
            {t === "跳过异常" && reason("忽略该文件的原因")}
            {t === "解除绑定" && <In wide label="解除授权来源的原因（将停止监听）" name="basis" required />}
            {t === "联系偏好" && (
              <>
                <In
                  wide
                  label="允许的联系范围"
                  name="value"
                  defaultValue={x.pref}
                  options={Object.entries(pref)}
                />
                {reason("最新偏好及依据")}
              </>
            )}
            {t === "设置" && (
              <>
                <In wide name="org" label="团队名称" defaultValue={cfg.org} required />
                <In
                  name="start"
                  label="开始时间（北京时间，整点）"
                  type="number"
                  min="0"
                  max="22"
                  defaultValue={cfg.start}
                />
                <In
                  name="end"
                  label="结束时间（整点）"
                  type="number"
                  min="1"
                  max="23"
                  defaultValue={cfg.end}
                />
                <In name="sla" label="首次回复目标（分钟）" type="number" defaultValue={cfg.sla} required />
                <Tick name="weekends" label="周六日计入工作时间" defaultChecked={cfg.weekends} />
                <ArkSettings data={data} />
              </>
            )}
            {t === "添加成员" && (
              <>
                <In name="name" label="成员名" required />
                <In name="role" label="角色" options={data.roles} />
                <In
                  name="password"
                  wide
                  type="password"
                  minLength={10}
                  required
                  label="初始密码（至少 10 位）"
                />
              </>
            )}
            {t === "修改密码" && (
              <>
                <In name="current" type="password" label="原密码" required />
                <In name="password" type="password" minLength={10} label="新密码（至少 10 位）" required />
              </>
            )}
            {t === "删除档案" && (
              <In wide name="confirm" label={"输入客户姓名「" + x.name + "」确认删除"} required />
            )}
            {t === "加密备份" && (
              <>
                <In type="password" name="password" label="主管密码" required />
                <In type="password" name="secret" label="新快照口令（至少 12 位）" minLength={12} required />
                <p className="wide">快照包括全部成员、客户与授权数据。请妥善保管，口令遗失无法找回。</p>
              </>
            )}
            {t === "确认操作" && <p className="wide">{o.text}</p>}
          </div>
          <div className="foot">
            {t === "复核事实" && (
              <Btn
                className="warn"
                disabled={busy}
                onClick={() => act("review", { ref: o.id, reject: true }, x)}
              >
                驳回
              </Btn>
            )}
            <Btn onClick={() => M(null)}>取消</Btn>
            <button className="btn primary" disabled={busy || (t === "导入记录" && !imp)}>
              {busy ? "处理中…" : t === "复核事实" ? "确认并锁定" : t === "导入记录" ? "确认导入" : "确认"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const pages = data.pages,
    p = pages.includes(page) ? page : pages[0],
    pageName = (i) =>
      i === 3 && !admin
        ? ops
          ? "运行审计"
          : "团队与复盘"
        : i === 11 && !pages.includes(0)
          ? "运行摘要"
          : nav[i][0],
    sales = pages.includes(0),
    date = new Date(now * 1000).toLocaleDateString("zh-CN", {
      month: "long",
      day: "numeric",
      weekday: "long",
      timeZone: "Asia/Shanghai",
    });
  return (
    <div className="shell">
      {drawer && <div className="shade" onClick={() => W(false)} />}
      <aside className={drawer ? "shown" : ""}>
        <Brand />
        <div className="workspace">
          <div>
            <Layers size={17} />
            {cfg.org}
          </div>
          <small>
            {data.demo ? "演示空间" : data.contentOnly ? "独立内容库" : "本地工作区"} · {me.role}
          </small>
        </div>
        {!ops && p < 3 && (
          <label className="businessFilter">
            当前业务
            <select
              aria-label="筛选业务"
              value={business}
              onChange={(e) => {
                filterBusiness(e.target.value);
                go(p);
              }}
            >
              <option value="">全部业务</option>
              {data.profiles.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {[
          [
            me.role === "实施工程师" ? "实施工作台" : ops ? "运行管理" : "工作台",
            admin ? [0, 1, 2, 5, 6, 10, 11, 3] : pages,
          ],
          ["实施配置", admin ? [4, 8, 9, 7, 12] : []],
        ].map(([title, ids]) => {
          const visible = ids.filter((i) => pages.includes(i));
          return (
            visible.length > 0 && (
              <React.Fragment key={title}>
                <small className="sectionkey">{title}</small>
                {visible.map((i) => {
                  const Icon = nav[i][1],
                    n = pageName(i);
                  return (
                    <button
                      aria-label={n}
                      className={"nav " + (p === i ? "on" : "")}
                      key={i}
                      onClick={() => go(i)}
                    >
                      <Icon size={19} />
                      {n}
                      {i === 2 && anomalies.length > 0 && <em>{anomalies.length}</em>}
                      {i === 11 && admin && data.platform?.runs.some((x) => x.status === "待审批") && (
                        <em>{data.platform.runs.filter((x) => x.status === "待审批").length}</em>
                      )}
                    </button>
                  );
                })}
              </React.Fragment>
            )
          );
        })}
        <div className="push" />
        {admin && (
          <button className="nav" onClick={() => show("设置")}>
            <Settings2 size={18} />
            工作区设置
          </button>
        )}
        <div className="connect">
          <i />
          {data.issues.length ? "后台任务异常" : "本地服务在线"}
          <small>
            方舟 · {data.arkReady ? "密钥已配置" : "未配置密钥"} · {data.database}
          </small>
        </div>
      </aside>
      <main>
        <header>
          <button className="ico mobile" onClick={() => W(true)} aria-label="菜单">
            <PanelLeft size={21} />
          </button>
          <div className="crumb">
            工作台 <ChevronRight size={14} /> <b>{pageName(p)}</b>
          </div>
          <div className="push" />
          {data.demo && (
            <label className="fdRole">
              <span>演示角色</span>
              <select
                aria-label="演示角色"
                disabled={busy}
                value={me.role}
                onChange={(e) => act("demo", { role: e.target.value }, null, () => go(0))}
              >
                {data.roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
          )}
          {sales && (
            <div className="search">
              <Search size={16} />
              <input
                placeholder="搜索客户、商机"
                ref={search}
                value={query}
                onChange={(e) => {
                  Q(e.target.value);
                  if (page !== 1) {
                    P(1);
                    F("");
                  }
                  J("全部");
                }}
              />
              {query ? (
                <button onClick={() => Q("")}>
                  <X size={14} />
                </button>
              ) : (
                <kbd>⌘ K</kbd>
              )}
            </div>
          )}
          {sales && (
            <button className="ico bell" title="跟进提醒" onClick={() => U(menu === "bell" ? false : "bell")}>
              <Bell size={20} />
              {late.length + anomalies.length + data.alerts.length > 0 && <i />}
            </button>
          )}
          <button className="profile" onClick={() => U(menu === "me" ? false : "me")}>
            <Av name={me.name} />
            <b>{me.name}</b>
            <ChevronDown size={13} />
          </button>
          {menu && (
            <div className="popover panel">
              {menu === "bell" ? (
                <>
                  <h4>工作提醒</h4>
                  {[...late, ...anomalies, ...tasks.filter((t) => t.due >= now && t.due < now + 1800)].map(
                    (q) => (
                      <button
                        key={q.id}
                        onClick={() => {
                          go(0, null, q.kind === "导入异常" ? q.kind : "全部");
                          A(q.id);
                        }}
                      >
                        {q.c.name} · {q.title}
                        {due(q)}
                      </button>
                    ),
                  )}
                  <small>
                    逾期 {late.length} 项 · 导入异常 {anomalies.length} 项
                  </small>
                </>
              ) : (
                <>
                  <h4>
                    {me.name} · {me.role}
                  </h4>
                  {admin && <button onClick={() => show("设置")}>工作区设置</button>}
                  {!data.demo && (
                    <>
                      <button onClick={() => show("修改密码")}>修改密码</button>
                      <button onClick={() => act("logout", {}, null, () => go(0))}>退出登录</button>
                    </>
                  )}
                  {data.demo && <small>独立演示库，请勿录入真实资料。</small>}
                </>
              )}
            </div>
          )}
        </header>
        <div className="content">
          <div className="heading">
            <div>
              <h1>{pageName(p)}</h1>
              <div className="sub">
                {p === 0 ? (
                  <>
                    <CalendarDays size={15} />
                    {date}
                    <span>·</span>
                    {late.length ? "有 " + late.length + " 项跟进已逾期" : "当前没有逾期事项"}
                  </>
                ) : p === 1 ? (
                  "管理客户需求、跟进记录和销售进度"
                ) : p === 2 ? (
                  "核对消息来源和 AI 提取的候选信息"
                ) : p === 5 ? (
                  "从选题到发布，追踪每篇作品带来的咨询和商机"
                ) : p === 4 ? (
                  "创建自己的业务，配置分析指引、提取字段和记录表单"
                ) : p >= 6 ? (
                  p === 11 && !sales ? (
                    "只读运行状态，不展示客户详情和任务内容"
                  ) : (
                    nav[p][2]
                  )
                ) : ops ? (
                  "本机运行状态与审计记录"
                ) : (
                  (admin ? "团队" : "个人") + "累计数据 · 金额单位为人民币"
                )}
              </div>
            </div>
            {!ops && p < 3 && (
              <div className="inline">
                {p === 0 && (
                  <Btn icon={ArrowDownToLine} onClick={() => go(2, c)}>
                    导入记录
                  </Btn>
                )}
                <Btn icon={Plus} onClick={() => show("新建客户")}>
                  新建客户
                </Btn>
                <Btn icon={Sparkles} className="primary" onClick={() => startIntake(business || "general")}>
                  AI 建档
                </Btn>
              </div>
            )}
          </div>
          {p === 0 ? (
            today()
          ) : p === 1 ? (
            clients()
          ) : p === 2 ? (
            imports()
          ) : p === 5 ? (
            <Growth key={me.id} {...{ data, api, load, notify, initial: business, intake: startIntake }} />
          ) : p >= 6 ? (
            <Platform
              key={me.id + ":" + p}
              {...{ data, p, go, api, load, notify, business, filterBusiness }}
            />
          ) : p === 4 ? (
            <Studio
              key={me.id + cfg.model}
              onBusiness={filterBusiness}
              {...{ data, api, load, notify, initial: business, intake: startIntake }}
            />
          ) : (
            reports()
          )}
        </div>
      </main>
      {dialog()}
      {intake && (
        <Intake
          {...{ data, api, initial: intake.profileId || intake, origin: intake.post }}
          close={() => startIntake("")}
          done={async (id) => {
            startIntake("");
            await load();
            go(1, { id });
            notify("客户已建档 · 请在需求档案中复核原话");
          }}
        />
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
