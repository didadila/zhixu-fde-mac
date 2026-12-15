import React, { useState as S } from "react";
import {
  Workflow,
  Blocks,
  BookOpen,
  PlugZap,
  Bot,
  ListChecks,
  ClipboardCheck,
  Plus,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  Database,
  ArrowUpRight,
  FolderKanban,
  SquarePen,
} from "lucide-react";
import "./platform.css";

export const extra = [
  ["业务对象", Blocks, "定义业务表单和状态，登记并推进自己的记录"],
  ["连接器", PlugZap, "查看数据来源、后台处理和连接状态"],
  ["自动化流程", Workflow, "把业务事件转为可追踪的内部待办"],
  ["Agent 与 Skill", Bot, "用关键词匹配工作指引，在本地验证命中结果"],
  ["企业知识", BookOpen, "按业务检索有来源的操作规范和服务说明"],
  ["任务与审批", ListChecks, "核对流程触发、审批和任务结果"],
  ["实施交付", ClipboardCheck, "按业务跟踪部署、试跑和验收进度"],
];
const events = ["客户建档", "登记业务记录", "商机赢单", "新增对象记录", "推进对象状态"];
const title = { object: "业务对象", doc: "知识条目", skill: "Skill", flow: "流程" };
const status = (s) => (
  <span
    className={
      "tag " +
      ({ 待审批: "orange", 待办: "blue", 已完成: "green", 启用: "green", 已过期: "orange" }[s] || "slate")
    }
  >
    {s}
  </span>
);
const objLabel = (r) => (r ? Object.values(r.values)[0] : "");
const time = (s) =>
  s
    ? new Date(s * 1000).toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Shanghai",
      })
    : "—";
function B({ children, primary = false, icon: Icon, ...args }) {
  return (
    <button type="button" className={"btn" + (primary ? " primary" : "")} {...args}>
      {Icon && <Icon size={15} />}
      {children}
    </button>
  );
}
function Empty({ children }) {
  return (
    <div className="empty">
      <FolderKanban size={23} />
      {children}
    </div>
  );
}
export function Hints({ items }) {
  if (!items?.length) return null;
  return (
    <div className="fdHints">
      {items.map((x) => (
        <details key={x.id}>
          <summary>
            {x.agent || "知识"} · {x.name}
          </summary>
          <p>{x.body}</p>
          <small>
            {x.source || "团队操作指引"} · v{x.version}
            {x.until ? " · 有效至 " + x.until : ""}
          </small>
        </details>
      ))}
    </div>
  );
}
export function RolePanel({ data, nav, act, busy }) {
  const [role, choose] = S("销售");
  if (!data.matrix) return null;
  const current = data.matrix[role],
    options = data.optional[role];
  return (
    <section className="panel body fdRights">
      <div className="between">
        <h3>
          <ShieldCheck size={18} />
          角色面板
        </h3>
        <select className="mini" value={role} aria-label="配置角色" onChange={(e) => choose(e.target.value)}>
          {Object.keys(data.matrix).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <p>勾选这个角色可用的功能，灰色项为固定入口。主管保留全部管理权限。</p>
      <form
        key={role + current.join(",")}
        onSubmit={(e) => {
          e.preventDefault();
          act("fdePanels", {
            role,
            previous: current,
            selected: new FormData(e.target).getAll("enabled").map(Number),
          });
        }}
      >
        <div className="fdChoices">
          {nav.map(([n], i) =>
            current.includes(i) || options.includes(i) ? (
              <label key={i} className="tick">
                <input
                  type="checkbox"
                  value={i}
                  name="enabled"
                  disabled={!options.includes(i)}
                  defaultChecked={current.includes(i)}
                />
                {n}
              </label>
            ) : null,
          )}
        </div>
        <small>
          更改对同角色所有账号生效。已配置的后台流程独立运行，需在对应页面停用。销售使用业务对象时需同时开启任务与审批。
        </small>
        <div className="foot">
          <button className="btn primary" disabled={busy}>
            保存角色面板
          </button>
        </div>
      </form>
    </section>
  );
}

export function Platform({ data, p, go, api, load, notify, business, filterBusiness }) {
  const pid = business || "general",
    choose = filterBusiness;
  const list = data.profiles || [];
  return (
    <div className="fde">
      {![7, 11].includes(p) && (
        <div className="fdToolbar">
          <label>
            当前业务
            <select aria-label="当前业务" value={pid} onChange={(e) => choose(e.target.value)}>
              {list.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {data.pages.includes(4) && (
            <B icon={SquarePen} onClick={() => go(4)}>
              配置业务
            </B>
          )}
        </div>
      )}
      <Page key={pid + p + data.me.id} {...{ data, p, pid, go, api, load, notify }} />
    </div>
  );
}
function Page({ data, p, pid, go, api, load, notify }) {
  const { defs, records, runs, health: h, delivery, checks } = data.platform;
  const role = data.me.role,
    admin = role === "主管",
    build = admin || role === "实施工程师",
    sales = admin || role === "销售";
  const kind = { 6: "object", 8: "flow", 9: "skill", 10: "doc" }[p];
  const here = defs.filter((x) => x.profileId === pid);
  const objects = here.filter((x) => x.kind === "object" && x.active);
  const [edit, open] = S(null),
    [event, setEvent] = S(events[0]),
    [busy, wait] = S(false),
    [error, err] = S(""),
    [trial, result] = S(null),
    [query, search] = S(""),
    [tab, select] = S("全部");
  const docs = here.filter(
    (x) =>
      x.kind === kind &&
      [x.name, x.source, x.body, x.terms, x.agent]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const ref = (id) => here.find((x) => x.id === id)?.name || "未授权的对象";
  const canWrite = (x) => build && (x.kind !== "flow" || x.approval || admin);
  const jump = (i, label) =>
    data.pages.includes(i) && (
      <B icon={ArrowUpRight} onClick={() => go(i)}>
        {label}
      </B>
    );
  function start(x) {
    err("");
    open(x);
    setEvent(x.event || events[0]);
  }
  async function run(action, d, done) {
    if (busy) return;
    wait(true);
    err("");
    try {
      const out = await api("fde" + action, { profileId: pid, ...d, requestId: crypto.randomUUID() });
      if (action === "Trial") {
        result(out);
        return;
      }
      await load();
      open(null);
      notify(out.message || "已保存");
      if (done) done(out);
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  function save(e) {
    e.preventDefault();
    const fd = new FormData(e.target),
      d = Object.fromEntries(fd);
    if (edit.record)
      return run("Record", {
        object: edit.id,
        parent: d.parent || "",
        values: Object.fromEntries(edit.fields.map((f, i) => [f.name, d["f" + i]])),
      });
    return run(
      "Save",
      { kind, id: edit.id, version: edit.version, ...d, approval: d.approval !== "auto" },
      () => {
        search("");
        result(null);
      },
    );
  }
  const form = edit && (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) open(null);
      }}
    >
      <form
        onSubmit={save}
        className="modal"
        role="dialog"
        aria-label={edit.record ? "新增记录" : "配置" + title[kind]}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) open(null);
        }}
      >
        <h2>{edit.record ? "登记 · " + edit.name : (edit.id ? "编辑" : "新建") + title[kind]}</h2>
        <small>
          {data.profiles?.find((x) => x.id === pid)?.name} ·{" "}
          {edit.record ? "仅本人可见，请勿录入未授权的客户信息" : "配置由团队复用，请勿填写客户资料或密钥"}
        </small>
        <div className="fields">
          {edit.record ? (
            <>
              {edit.parent && (
                <label className="wide">
                  关联{ref(edit.parent)}
                  <select name="parent" required>
                    <option value="">请选择本人已有记录</option>
                    {records
                      .filter((r) => r.object === edit.parent)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {objLabel(r)} · {r.id.slice(-5)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {edit.fields.map((f, i) => (
                <label key={i}>
                  {f.name}
                  <input
                    name={"f" + i}
                    type={{ 日期: "date", 金额: "number", 数字: "number" }[f.type] || "text"}
                    step={f.type === "金额" ? "0.01" : "any"}
                    min={f.type === "金额" ? 0 : undefined}
                    required
                    maxLength={240}
                  />
                </label>
              ))}
            </>
          ) : (
            <>
              <label className="wide">
                名称
                <input name="name" required maxLength={48} defaultValue={edit.name} />
              </label>
              {kind === "object" && (
                <>
                  <label className="wide">
                    字段定义
                    <textarea
                      rows={4}
                      name="schema"
                      required
                      placeholder={"设备名称=文本\n租金=金额\n数量=数字\n交付日=日期"}
                    />
                    <small>每行一个必填字段，支持文本、金额、数字和日期。保存后字段结构固定。</small>
                  </label>
                  <label className="wide">
                    状态顺序
                    <input name="steps" required defaultValue="待确认,处理中,已完成" />
                  </label>
                  <label className="wide">
                    关联上级对象
                    <select name="parent">
                      <option value="">独立对象</option>
                      {objects.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {kind === "flow" && (
                <>
                  <label className="wide">
                    触发事件
                    <select name="event" value={event} onChange={(e) => setEvent(e.target.value)}>
                      {events.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  {events.slice(3).includes(event) && (
                    <label className="wide">
                      触发对象
                      <select name="object" defaultValue={edit.object} required>
                        <option value="">请选择已启用对象</option>
                        {objects.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                      {!objects.length && <small>请先在业务对象中配置并启用对象。</small>}
                    </label>
                  )}
                  <label className="wide">
                    内部待办内容
                    <input
                      name="title"
                      required
                      defaultValue={edit.title}
                      placeholder="例如 核实报价单的服务范围"
                      maxLength={100}
                    />
                  </label>
                  <label>
                    执行条件
                    <select name="approval" defaultValue={edit.approval === false ? "auto" : "ask"}>
                      <option value="ask">主管批准后创建</option>
                      {admin && <option value="auto">自动创建内部待办</option>}
                    </select>
                  </label>
                  <label>
                    完成时限（小时）
                    <input
                      type="number"
                      name="hours"
                      defaultValue={edit.hours || 24}
                      required
                      min={1}
                      max={720}
                    />
                  </label>
                  <small className="wide">
                    只处理启用后发生的事件。流程变更后旧审批需驳回，不会对外发送消息。
                  </small>
                </>
              )}
              {["doc", "skill"].includes(kind) && (
                <>
                  {kind === "skill" && (
                    <label className="wide">
                      Agent 名称
                      <input required name="agent" defaultValue={edit.agent || "销售助理"} />
                    </label>
                  )}
                  <label className="wide">
                    命中关键词
                    <input name="terms" required defaultValue={edit.terms} placeholder="询价,报价,费用" />
                    <small>用逗号分隔，匹配任意一个就会展示。</small>
                  </label>
                  <label className="wide">
                    {kind === "skill" ? "执行指引" : "知识正文"}
                    <textarea name="body" rows={5} required maxLength={3000} defaultValue={edit.body} />
                  </label>
                  {kind === "doc" && (
                    <>
                      <label>
                        引用来源
                        <input required name="source" defaultValue={edit.source} />
                      </label>
                      <label>
                        有效至（选填）
                        <input type="date" name="until" defaultValue={edit.until} />
                      </label>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="foot">
          <B disabled={busy} onClick={() => open(null)}>
            取消
          </B>
          <button className="btn primary" disabled={busy}>
            {edit.record ? "保存记录" : edit.id ? "保存新版本" : "保存并启用"}
          </button>
        </div>
      </form>
    </div>
  );
  const action = (r, mode, primary) => (
    <B
      key={mode}
      primary={primary}
      disabled={busy}
      onClick={() => run("Decision", { id: r.id, version: r.version, mode })}
    >
      {mode}
    </B>
  );
  function approvals() {
    const pending = runs.filter((x) => x.status === "待审批").length;
    const stats = [
      ["触发总数", runs.length],
      ["待审批", pending],
      ["待办", runs.filter((x) => x.status === "待办").length],
      ["已完成", runs.filter((x) => x.status === "已完成").length],
    ];
    return (
      <>
        <div className="metrics">
          {stats.map(([n, v]) => (
            <button key={n} className="panel metric" onClick={() => select(n === "触发总数" ? "全部" : n)}>
              <div>
                {n}
                <strong>{v}</strong>
              </div>
              <ListChecks size={21} />
            </button>
          ))}
        </div>
        <section className="panel body">
          <div className="between">
            <h3>{admin ? "团队流程" : sales ? "我的流程" : "流程运行摘要"}</h3>
            <select aria-label="筛选任务" value={tab} onChange={(e) => select(e.target.value)}>
              {["全部", "待审批", "待办", "已完成", "已驳回", "已取消"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <small>
            {admin
              ? "审批后为原负责人创建内部待办。主管只能查看本人负责的原始记录。"
              : sales
                ? "仅显示自己的任务。客户待办在今日跟进处理。"
                : "仅显示触发类型、版本、时间和状态。"}
          </small>
          {runs
            .filter((r) => tab === "全部" || r.status === tab)
            .map((r) => {
              const c = !r.object && data.clients.find((c) => c.id === r.target);
              const rec = records.find((x) => x.id === r.target);
              return (
                <div className="line" key={r.id}>
                  <div>
                    <b>
                      {r.name || r.event} · v{r.revision}
                    </b>
                    {r.title && <p>{r.title}</p>}
                    <small>
                      {time(r.at)} · {r.event}
                      {r.owner && " · " + (data.users.find((x) => x.id === r.owner)?.name || "原负责人")}
                      {c && " · " + c.name}
                      {rec && " · " + objLabel(rec)}
                      {r.due
                        ? " · " + time(r.due) + " 前"
                        : r.hours
                          ? " · 批准后 " + r.hours + " 小时内"
                          : ""}
                    </small>
                  </div>
                  <div className="inline wrap">
                    {status(r.status)}
                    {admin && r.status === "待审批" && (
                      <>
                        {action(r, "驳回")}
                        {action(r, "批准", true)}
                      </>
                    )}
                    {r.status === "待办" &&
                      r.owner === data.me.id &&
                      (r.object ? action(r, "完成", true) : c && <B onClick={() => go(1, c)}>查看客户</B>)}
                  </div>
                </div>
              );
            })}
          {!runs.some((r) => tab === "全部" || r.status === tab) && <Empty>当前没有符合条件的流程任务</Empty>}
        </section>
      </>
    );
  }
  function connectors() {
    const rows = [
      [
        "授权文件监听",
        h.watches + " 个目录 · " + h.gaps + " 项待复核",
        "最近扫描 " + time(h.scan),
        "scan",
        2,
      ],
      [
        "方舟持续分析",
        data.arkReady ? "已配置工作区密钥" : "当前未配置密钥",
        Object.entries(h.jobs)
          .map(([k, n]) => k + " " + n)
          .join(" · ") || "暂无分析任务",
        "model",
      ],
      [
        "小红书 / 抖音",
        Object.entries(h.channels)
          .map(([k, n]) => k + " " + n)
          .join(" · ") || "未登记正式账号",
        "账号登记不能证明登录有效。请在渠道中心核验。",
        "",
        5,
      ],
      ["公开订阅", h.sources + " 个已配置来源", "同步结果见内容获客的素材库。", "", 5],
    ];
    return (
      <section className="panel body">
        <h3>
          <Database size={18} />
          本机连接状态
        </h3>
        <p>主管可以暂停后续扫描或模型队列。正在处理的任务和手动操作不受影响。</p>
        {rows.map(([n, metric, desc, key, to]) => (
          <div key={n} className="line">
            <div>
              <b>{n}</b>
              <p>{metric}</p>
              <small>{desc}</small>
            </div>
            <div className="inline wrap">
              {key && status(h.sync[key] ? "已暂停" : "启用")}
              {key && admin && (
                <B disabled={busy} onClick={() => run("Control", { name: key, paused: !!h.sync[key] })}>
                  {h.sync[key] ? "恢复" : "暂停"}
                </B>
              )}
              {to && jump(to, "打开")}
            </div>
          </div>
        ))}
        <small>
          {data.issues.join(" · ") || "尚未检测到后台报错"} · 状态仅反映本机服务，刷新间隔约 12 秒
        </small>
      </section>
    );
  }
  function project() {
    const item = delivery.find((x) => x.profileId === pid) || { version: 0, done: [], note: "" };
    return (
      <div className="fdGrid">
        <form
          key={item.version}
          className="panel body"
          onSubmit={(e) => {
            e.preventDefault();
            let fd = new FormData(e.target);
            run("Delivery", { version: item.version, note: fd.get("note"), done: fd.getAll("done") });
          }}
        >
          <div className="between">
            <h3>实施验收</h3>
            <b>
              {item.done.length} / {checks.length}
            </b>
          </div>
          <progress max={checks.length} value={item.done.length} />
          <small>由实施人员或主管按实际验收结果勾选</small>
          {checks.map((x) => (
            <label className="line tick" key={x}>
              <input name="done" type="checkbox" value={x} defaultChecked={item.done.includes(x)} />
              {x}
            </label>
          ))}
          <textarea
            name="note"
            placeholder="记录流程范围、问题与下一步。不要填写客户资料、密钥或原话。"
            defaultValue={item.note}
            aria-label="交付备注"
            rows={4}
            maxLength={600}
          />
          <div className="between">
            <small>{item.at ? "上次保存 " + time(item.at) : "尚未保存"}</small>
            <button className="btn primary" disabled={busy}>
              保存验收记录
            </button>
          </div>
        </form>
        <section className="panel body">
          <h3>当前业务配置</h3>
          <small>已启用且在有效期内</small>
          {[
            [6, "object"],
            [8, "flow"],
            [9, "skill"],
            [10, "doc"],
          ].map(
            ([i, k]) =>
              data.pages.includes(i) && (
                <button key={k} className="line" onClick={() => go(i)}>
                  {extra[i - 6][0]}
                  <span className="inline">
                    {here.filter((x) => x.kind === k && x.fresh).length} 项 <ChevronRight size={15} />
                  </span>
                </button>
              ),
          )}
          <p>试跑结果只用于核对配置。上线前另行验证真实数据来源和权限。</p>
          {jump(4, "编辑分析方案")}
        </section>
      </div>
    );
  }
  return (
    <>
      {error && !edit && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {p === 7 ? (
        connectors()
      ) : p === 11 ? (
        approvals()
      ) : p === 12 ? (
        project()
      ) : (
        <div className={p === 9 ? "fdGrid" : ""}>
          <section className="panel body">
            <div className="between">
              <h3>
                {title[kind]} <span className="tag slate">{docs.length}</span>
              </h3>
              {build && (
                <B primary icon={Plus} onClick={() => start({})}>
                  新建{title[kind]}
                </B>
              )}
            </div>
            {p === 10 && (
              <input
                className="fdSearch"
                aria-label="检索知识"
                placeholder="搜索标题、正文、来源或关键词"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {p === 6 && (
              <small>{sales ? "只能查看本人登记的记录。" : "可配置结构，业务记录仅对登记人可见。"}</small>
            )}
            {p === 9 && <small>仅做本地匹配，展示团队指引。指引不会调用外部工具。</small>}
            {docs.map((x) => (
              <article className="fdItem" key={x.id}>
                <div className="between">
                  <h4>
                    {x.name} {status(!x.active ? "停用" : x.fresh ? "启用" : "已过期")}
                  </h4>
                  <div className="inline wrap">
                    {sales && x.active && kind === "object" && (
                      <B icon={Plus} onClick={() => start({ ...x, record: true })}>
                        新增记录
                      </B>
                    )}
                    {canWrite(x) && (
                      <>
                        {x.kind !== "object" && <B onClick={() => start(x)}>编辑</B>}
                        <B
                          disabled={busy}
                          onClick={() =>
                            run("Toggle", { kind, id: x.id, version: x.version }, () => result(null))
                          }
                        >
                          {x.active ? "停用" : "启用"}
                        </B>
                      </>
                    )}
                  </div>
                </div>
                {canWrite(x) && kind !== "object" && data.platform.history?.some((v) => v.id === x.id) && (
                  <details className="fdHistory">
                    <summary>查看历史版本</summary>
                    {data.platform.history
                      .filter((v) => v.id === x.id)
                      .map((v) => (
                        <div className="line" key={v.version}>
                          <div>
                            <b>
                              v{v.version} · {v.name}
                            </b>
                            <p>{v.body || v.title}</p>
                            <small>
                              {v.terms || v.event} ·{" "}
                              {v.source || v.agent || (v.approval ? "主管审批" : "自动执行")} · {time(v.at)}
                            </small>
                          </div>
                          <B
                            disabled={busy}
                            onClick={() => {
                              if (window.confirm("恢复这版内容为新版本？将保留当前启停状态。"))
                                run(
                                  "Restore",
                                  { kind, id: x.id, version: x.version, revision: v.version },
                                  () => result(null),
                                );
                            }}
                          >
                            恢复此版
                          </B>
                        </div>
                      ))}
                  </details>
                )}
                {kind === "object" ? (
                  <>
                    <p>{x.fields.map((f) => f.name + " · " + f.type).join("　")}</p>
                    <small>
                      {x.parent && "上级 " + ref(x.parent) + "　"}
                      {x.steps.join(" → ")}
                    </small>
                    {records
                      .filter((r) => r.object === x.id)
                      .map((r) => (
                        <div className="fdRow between" key={r.id}>
                          <div>
                            <b>
                              {objLabel(r)} · {x.steps[r.step]}
                            </b>
                            <small>
                              {Object.entries(r.values)
                                .map(([k, v]) => k + " " + v)
                                .join("　")}{" "}
                              {r.parent && " / " + objLabel(records.find((a) => a.id === r.parent))}
                            </small>
                          </div>
                          {x.active && r.step < x.steps.length - 1 && (
                            <B
                              disabled={busy}
                              icon={ArrowRight}
                              onClick={() => run("Advance", { id: r.id, version: r.version, object: x.id })}
                            >
                              {x.steps[r.step + 1]}
                            </B>
                          )}
                        </div>
                      ))}
                  </>
                ) : kind === "flow" ? (
                  <>
                    <div className="fdStrip">
                      {[
                        x.event + (x.object ? " · " + ref(x.object) : ""),
                        x.approval ? "主管审批" : "自动执行",
                        "创建内部待办",
                      ].map((n, i) => (
                        <React.Fragment key={n}>
                          {i > 0 && <ArrowRight size={15} />}
                          <b>{n}</b>
                        </React.Fragment>
                      ))}
                    </div>
                    <p>
                      {x.title} · {x.hours} 小时内
                    </p>
                  </>
                ) : (
                  <>
                    <p>{x.body}</p>
                    <small>
                      {x.agent || x.source}
                      {x.until ? " · 有效至 " + x.until : ""}　关键词 {x.terms}
                    </small>
                  </>
                )}
                <small>
                  v{x.version} · {time(x.at)} 更新
                </small>
              </article>
            ))}
            {!docs.length && (
              <Empty>
                {query
                  ? "未找到相关知识"
                  : build
                    ? "还没有" + title[kind] + "，点击右上角新建"
                    : "此业务暂无可用" + title[kind]}
              </Empty>
            )}
          </section>
          {p === 9 && (
            <form
              className="panel body"
              onSubmit={(e) => {
                e.preventDefault();
                run("Trial", { text: new FormData(e.target).get("text") });
              }}
            >
              <h3>本地试跑</h3>
              <small>使用脱敏对话核对提取结果和引用，不保存输入。</small>
              <textarea
                name="text"
                required
                aria-label="试跑对话"
                rows={5}
                defaultValue="客户：希望了解报价和迁移费用，预算两万元。"
                onChange={() => result(null)}
              />
              <button disabled={busy} className="btn primary">
                试跑匹配
              </button>
              {trial && (
                <div className="fdTrial">
                  <h4>命中 {trial.hits.length} 项指引与知识</h4>
                  <Hints items={trial.hits} />
                  {trial.facts.map((x, i) => (
                    <small key={i}>
                      {x.field} · {x.quote}
                    </small>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}
      {form}
    </>
  );
}
