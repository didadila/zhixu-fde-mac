import React, { useEffect as E, useState as S } from "react";
import { ArkOptions } from "../ui/studio";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileText,
  Layers,
  Lightbulb,
  Newspaper,
  Plus,
  RefreshCw,
  Rss,
  Settings2,
  Sparkles,
  UsersRound,
  X,
  Copy,
  Target,
  PenLine,
  Video,
  CheckCircle2,
} from "lucide-react";
import "./growth.css";
import { Channels } from "./Channels";
import { Cards } from "./Cards";
const platforms = ["小红书", "抖音"];
const doors = ["https://creator.xiaohongshu.com/", "https://creator.douyin.com/"];
const tabs = ["选题日报", "素材库", "内容库", "发布复盘"];
const labels = {
  Lead: "登记线索",
  Source: "添加素材",
  Settings: "内容策略",
  Ideas: "生成选题",
  Draft: "生成草稿",
  Review: "AI 复核",
  Edit: "编辑草稿",
  Approve: "人工审核",
  Publish: "登记发布",
  Metrics: "更新表现",
  Link: "关联咨询",
  Detail: "作品详情",
  Remove: "移除素材",
  Sync: "同步订阅",
};
const time = (v) =>
  new Date(v * 1000 + 28800000).toISOString().slice(5, 16).replace("T", " ").replace("-", "/");
function Button({ children, kind = "", icon: I, ...rest }) {
  return (
    <button type="button" className={"btn " + kind} {...rest}>
      {I && <I size={15} />}
      {children}
    </button>
  );
}
function Source({ item: r }) {
  return (
    <div className="evidence">
      <span>{r.label}</span>
      {r.url ? (
        <a target="_blank" rel="noreferrer" href={r.url}>
          {r.title} <ArrowUpRight size={13} />
        </a>
      ) : (
        r.title
      )}
    </div>
  );
}
function Empty({ children, action, label }) {
  return (
    <div className="panel growEmpty">
      <BookOpen size={28} />
      <p>{children}</p>
      {action && (
        <Button kind="primary" onClick={action}>
          {label}
        </Button>
      )}
    </div>
  );
}
function Platform({ value }) {
  return (
    <span className={"channel " + (value === "小红书" ? "note" : "")}>
      {value === "小红书" ? <Newspaper size={14} /> : <Video size={14} />}
      {value}
    </span>
  );
}
function Model({ data, kind }) {
  const [model, set] = S(data.cfg.model);
  return (
    <div className="engine">
      <label>
        生成方式
        <select name="model" value={model} onChange={(e) => set(e.target.value)}>
          <ArkOptions data={data} />
          {kind === "Draft" && <option value="manual">导入自有文稿 · 不调用模型</option>}
          {kind !== "Review" && <option value="rules">本地模板 · 不调用模型</option>}
        </select>
      </label>
      {model === "manual" ? (
        <>
          <label>
            现成稿件正文
            <textarea name="body" required rows={6} maxLength={5000} />
          </label>
          <label>
            话题
            <input name="tags" maxLength={180} />
          </label>
          <small>选题将用作标题，保存后可继续编辑。</small>
        </>
      ) : model === "rules" ? (
        <small>离线模板只提供基本结构，请结合来源补充内容。自定义写作指引仅在使用方舟时生效。</small>
      ) : (
        <>
          <label>
            方舟标准 API Key
            <input
              name="key"
              type="password"
              autoComplete="off"
              required={!data.arkReady}
              placeholder={data.arkReady ? "留空使用工作区密钥" : "仅本次使用，不保存"}
            />
          </label>
          <label key={model} className="tick">
            <input name="external" type="checkbox" required />
            同意发送业务定位和
            {kind === "Ideas"
              ? "最近最多 12 份素材的标题与摘要"
              : kind === "Draft"
                ? "本次选题、素材摘要与创作要求"
                : "稿件和素材摘要"}
            至方舟，可能产生费用。
          </label>
        </>
      )}
    </div>
  );
}
function exportDraft(post) {
  const blob = new Blob(["# " + post.title + "\n\n" + post.body + "\n\n" + post.tags + "\n"], {
    type: "text/markdown;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = post.platform + "-" + post.id + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Growth({ data, api, load, notify, initial, intake }) {
  const [focus, focusOn] = S(null),
    [channelKey, bump] = S(0);
  const [pid, setPid] = S(initial || "general"),
    [tab, go] = S(location.hash === "#channels" && data.me.role === "主管" ? 4 : 0),
    [state, show] = S(null),
    [error, err] = S(""),
    [busy, wait] = S(false),
    [dialog, open] = S(null),
    [filter, choose] = S("全部");
  const admin = data.me.role === "主管";
  const home = () => api("growthHome", { profileId: pid });
  E(() => {
    let live = true;
    show(null);
    err("");
    home()
      .then((x) => {
        if (live) show(x);
      })
      .catch((e) => {
        if (live) err(e.message);
      });
    return () => {
      live = false;
    };
  }, [pid]);
  E(() => {
    function esc(e) {
      if (dialog && !busy && e.key === "Escape") close();
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [dialog, busy]);
  const lib = state?.lib,
    posts = state?.posts || [],
    published = posts.filter((x) => x.state === "已发布");
  const sum = (k) => published.reduce((t, x) => t + x.stats[k], 0);
  const { kind, item: x } = dialog || {};
  function close() {
    open(null);
    err("");
  }
  function pop(kind, item = {}) {
    err("");
    open({ kind, item });
  }
  function visit(tab) {
    if (tab === 4 || location.hash === "#channels")
      window.history.replaceState(null, "", location.pathname + (tab === 4 ? "#channels" : ""));
    go(tab);
    if (tab !== 4) focusOn(null);
    choose("全部");
    close();
  }
  async function refresh() {
    try {
      wait(true);
      err("");
      show(await home());
      bump((v) => v + 1);
      await load();
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form));
    if (form.elements.key?.type === "password") form.elements.key.value = "";
    for (const name of ["external", "daily", "confirmed", "facts", "privacy"]) d[name] = !!d[name];
    const link = d.clientId && data.clients.find((c) => c.id === d.clientId);
    if (link) {
      d.clientVersion = link.version;
      d.remove = link.originPost === x.id;
    }
    wait(true);
    err("");
    try {
      const out = await api("growth" + kind, {
        ...d,
        profileId: pid,
        postId: x.id,
        sourceId: x.sourceId || x.id,
        version: x.version || lib.version,
        libraryVersion: lib.version,
      });
      const result = await home();
      show(result);
      if (kind === "Link") await load();
      if (out.id) {
        visit(["Publish", "Metrics"].includes(kind) ? 3 : 2);
        if (["Draft", "Edit", "Review", "Approve"].includes(kind))
          pop(
            "Detail",
            result.posts.find((x) => x.id === out.id),
          );
      } else visit({ Source: 1, Sync: 1, Remove: 1, Ideas: 0, Link: 3, Lead: 3 }[kind] ?? tab);
      notify(out.message || labels[kind] + "成功");
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  async function exportLeads() {
    try {
      const { entries } = await api("growthExport", { profileId: pid });
      if (!entries.length) return notify("暂无可导出的线索");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([entries.map((x) => JSON.stringify(x)).join("\n") + "\n"], {
          type: "application/x-ndjson",
        }),
      );
      a.download = "leads-" + pid + ".jsonl";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      err(e.message);
    }
  }
  const source = (id) => lib?.sources.find((r) => r.id === id);
  const editable = (x) => admin || x.owner === data.me.id;
  const eligible = data.clients.filter(
    (c) =>
      c.owner === data.me.id &&
      c.consent &&
      (c.originPost === x?.id || (!c.originPost && (c.profile?.id || "general") === pid)),
  );
  const guidance = lib?.topics || [];
  const visible = posts.filter((p) => filter === "全部" || p.state === filter);
  function detail(p) {
    const mutable = editable(p),
      draft = p.state === "草稿",
      ready = p.state === "待发布";
    return (
      <>
        <div className="inline wrap">
          <Platform value={p.platform} />
          <span className="tag blue">{p.state}</span>
          <small>
            {p.author} · {p.engine} · v{p.version}
          </small>
        </div>
        <article className="copytext">
          <h2>{p.title}</h2>
          <p>{p.body}</p>
          <strong>{p.tags}</strong>
        </article>
        <Source item={p.source} />
        <p className="sourceText">{p.source.text}</p>
        <section className="checks">
          <h4>
            <ClipboardCheck size={16} />
            本地检查
          </h4>
          {!p.errors.length && !p.notes.length && (
            <small>未命中预设风险词，仍需人工核对事实、原创性和利益披露。</small>
          )}
          {p.errors.map((v) => (
            <p key={v} className="danger">
              {v}
            </p>
          ))}
          {p.notes.map((v) => (
            <p key={v} className="soon">
              {v}
            </p>
          ))}
          {p.advice && (
            <>
              <h4>AI 复核 · {p.reviewModel}</h4>
              <p>{p.advice}</p>
            </>
          )}
          {p.reviewedBy && (
            <small>
              由 {p.reviewedBy} 于 {time(p.reviewed)} 人工审核通过
            </small>
          )}
        </section>
        <details>
          <summary>操作记录</summary>
          {p.history.map((h, i) => (
            <small key={i}>
              {time(h.at)} · {h.by} · {h.event}
            </small>
          ))}
        </details>
        {!draft && !p.historical && <Cards post={p} />}
        {!draft && (
          <div className="inline wrap export">
            <Button
              icon={Copy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText([p.title, p.body, p.tags].join("\n\n"));
                  notify("已复制文案");
                } catch {
                  err("复制失败，请选中正文复制");
                }
              }}
            >
              复制文案
            </Button>
            <Button icon={Download} onClick={() => exportDraft(p)}>
              导出文稿
            </Button>
            {ready ? (
              <a href={doors[platforms.indexOf(p.platform)]} rel="noreferrer" target="_blank">
                打开{p.platform}创作平台 <ArrowUpRight size={15} />
              </a>
            ) : (
              <a href={p.url} target="_blank" rel="noreferrer">
                查看原作品 <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        )}
        <div className="foot wrap">
          {mutable && !p.channelJob && (draft || ready) && (
            <Button onClick={() => pop("Edit", p)} icon={PenLine}>
              编辑草稿
            </Button>
          )}
          {draft && mutable && (
            <>
              <Button icon={Sparkles} disabled={!!p.errors.length} onClick={() => pop("Review", p)}>
                AI 复核
              </Button>
              <Button
                kind="primary"
                icon={Check}
                disabled={!!p.errors.length}
                onClick={() => pop("Approve", p)}
              >
                人工审核
              </Button>
            </>
          )}
          {ready && admin && (
            <Button
              onClick={() => {
                focusOn(p);
                visit(4);
              }}
            >
              {p.channelJob ? "核验发布任务" : "前往渠道发布"}
            </Button>
          )}
          {ready && mutable && !p.channelJob && (
            <Button kind="primary" onClick={() => pop("Publish", p)}>
              登记发布
            </Button>
          )}
          {p.state === "已发布" && data.pages.includes(0) && (
            <Button kind="primary" onClick={() => pop("Link", p)}>
              关联咨询
            </Button>
          )}
          {!mutable && <small>仅作者和主管能修改作品。</small>}
        </div>
      </>
    );
  }
  function modal() {
    if (!dialog) return null;
    const model = ["Ideas", "Draft", "Review"].includes(kind);
    const submitTitle = {
      Lead: "保存线索",
      Settings: "保存策略",
      Source: "保存素材",
      Draft: "生成草稿",
      Ideas: "生成选题",
      Approve: "审核通过",
      Edit: "保存修改",
      Review: "开始复核",
      Publish: "确认登记",
      Metrics: "保存数据",
      Link: "确认关联变更",
      Remove: "确认移除",
      Sync: "开始同步",
    }[kind];
    return (
      <div className="overlay">
        <form
          key={kind + (x.record?.id || "")}
          className="modal smart growModal"
          role="dialog"
          aria-label={labels[kind]}
          onSubmit={submit}
        >
          <div className="between">
            <h2>{labels[kind]}</h2>
            <button type="button" disabled={busy} aria-label="关闭" className="ico" onClick={close}>
              <X size={20} />
            </button>
          </div>
          {kind === "Detail" ? (
            detail(x)
          ) : (
            <>
              <fieldset disabled={busy}>
                {kind === "Settings" && (
                  <>
                    <label>
                      目标读者
                      <input required maxLength={150} name="audience" defaultValue={lib.audience} />
                    </label>
                    <label>
                      内容定位与写作指引
                      <textarea required rows={4} name="style" maxLength={1000} defaultValue={lib.style} />
                    </label>
                    <label>
                      公开 RSS / Atom 地址（可选）
                      <input type="url" name="feed" placeholder="https://…" defaultValue={lib.feed} />
                    </label>
                    <small>使用无需登录的直接 HTTPS 地址，团队共享。同步时会在此电脑访问该地址。</small>
                    <label className="tick">
                      <input type="checkbox" name="daily" defaultChecked={lib.daily} />
                      每天北京时间 08:00 同步订阅并生成本地模板日报
                    </label>
                    <small>服务运行时执行，当天重启会补跑。不自动调用付费模型或对外发布。</small>
                  </>
                )}
                {kind === "Source" && (
                  <>
                    <p>只添加可使用的公开资料或自己的笔记。素材会在业务内共享。</p>
                    <label>
                      素材标题
                      <input
                        name="title"
                        required
                        maxLength={100}
                        placeholder="例如，比较两份报价时要核实什么"
                      />
                    </label>
                    <label>
                      来源名称
                      <input required name="label" maxLength={60} placeholder="出版方、公开报告或自有笔记" />
                    </label>
                    <label>
                      原文链接（可选）
                      <input name="url" type="url" placeholder="https://…" />
                    </label>
                    <label>
                      证据摘录或原创摘要
                      <textarea
                        name="text"
                        required
                        maxLength={800}
                        rows={6}
                        placeholder="写下可核实的观点和依据，请勿填入客户隐私。"
                      />
                    </label>
                  </>
                )}
                {kind === "Sync" && <p>从 {lib.feed} 读取最多 12 条公开摘要。相同链接自动跳过。</p>}
                {kind === "Remove" && <p>确认移除「{x.title}」及其关联选题？已建稿件会保留来源快照。</p>}
                {kind === "Ideas" && (
                  <>
                    <p>
                      从最近 {Math.min(lib.sources.length, 12)} 份素材中生成最多 3
                      个问题，更新当前日报。已生成的作品保留。
                    </p>
                    <small>目标读者 · {lib.audience}</small>
                  </>
                )}
                {kind === "Draft" && (
                  <>
                    <Source item={source(x.sourceId)} />
                    <label>
                      发布渠道
                      <select name="platform" defaultValue="小红书">
                        <option value="小红书">小红书 · 图文笔记</option>
                        <option value="抖音">抖音 · 口播脚本</option>
                      </select>
                    </label>
                    <label>
                      选题
                      <input name="title" required maxLength={100} defaultValue={x.title} />
                    </label>
                    <label>
                      切入角度
                      <textarea rows={2} name="angle" required maxLength={400} defaultValue={x.angle} />
                    </label>
                    <label>
                      本次创作要求（可选）
                      <textarea
                        name="guidance"
                        maxLength={500}
                        placeholder="例如，用三个问题开场，结尾邀请读者分享经验。"
                      />
                    </label>
                  </>
                )}
                {kind === "Edit" && (
                  <>
                    <label>
                      标题
                      <input name="title" required maxLength={100} defaultValue={x.title} />
                    </label>
                    <label>
                      正文或口播脚本
                      <textarea name="body" required rows={12} maxLength={5000} defaultValue={x.body} />
                    </label>
                    <label>
                      话题
                      <input name="tags" maxLength={180} defaultValue={x.tags} />
                    </label>
                    <small>保存后回到草稿状态，需重新审核。</small>
                  </>
                )}
                {kind === "Review" && (
                  <p>逐句比对《{x.title}》与原素材，查看事实依据、雷同内容和风险建议。最终由人审核。</p>
                )}
                {kind === "Approve" && (
                  <>
                    <p>《{x.title}》</p>
                    {[
                      "已逐项核对事实与来源，确认有权使用文字和素材",
                      "已检查个人信息、效果承诺与焦虑营销",
                      "已核实商业关系、广告与 AI 内容标识要求",
                    ].map((v, i) => (
                      <label className="tick" key={i}>
                        <input type="checkbox" name={["facts", "privacy", "confirmed"][i]} required />
                        {v}
                      </label>
                    ))}
                  </>
                )}
                {kind === "Publish" && (
                  <>
                    <p>
                      仅记录已在{x.platform}发布的《{x.title}》，不会代发。
                    </p>
                    <label>
                      发布账号
                      <input required name="account" maxLength={60} />
                    </label>
                    <label>
                      作品链接
                      <input required name="url" type="url" placeholder="https://…" />
                    </label>
                    <label className="tick">
                      <input name="confirmed" type="checkbox" required />
                      我已核对发布内容、账号和作品链接
                    </label>
                  </>
                )}
                {kind === "Metrics" && (
                  <>
                    <p>《{x.title}》 · 填写平台当前累计数据</p>
                    <label>
                      浏览量
                      <input name="views" type="number" required min="0" defaultValue={x.views} />
                    </label>
                    <label>
                      制作工时（分钟）
                      <input type="number" min="0" required name="minutes" defaultValue={x.minutes || 0} />
                    </label>
                    <label>
                      总投入（元，含折算工时）
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        name="cost"
                        defaultValue={x.cost || 0}
                      />
                    </label>
                    <label>
                      点赞量
                      <input name="likes" type="number" required min="0" defaultValue={x.likes} />
                    </label>
                  </>
                )}
                {kind === "Lead" && (
                  <>
                    <p>
                      《{x.title}》 · {x.account}
                    </p>
                    <label>
                      匿名线索编号
                      <input
                        name="code"
                        required
                        maxLength={50}
                        placeholder="例如 LEAD-001，勿填写姓名或电话"
                        defaultValue={x.record?.code || ""}
                        readOnly={!!x.record}
                      />
                    </label>
                    <input type="hidden" name="leadId" value={x.record?.id || ""} />
                    <label>
                      有效性
                      <select name="quality" defaultValue={x.record?.quality || "待核实"}>
                        <option>待核实</option>
                        <option>有效</option>
                        <option>无效</option>
                      </select>
                    </label>
                    <label className="tick">
                      <input name="confirmed" required type="checkbox" />
                      已核实作品来源，允许记录和导出该匿名编号
                    </label>
                    <small>独立线索用于统计咨询成本，不会自动创建客户或授予联系权限。</small>
                    {x.inquiries.map((r) => (
                      <div key={r.id} className="between">
                        <span>
                          {r.code} · {r.quality}
                        </span>
                        {r.owner === data.me.id && (
                          <Button kind="link" onClick={() => pop("Lead", { ...x, record: r })}>
                            更改有效性
                          </Button>
                        )}
                      </div>
                    ))}
                  </>
                )}
                {kind === "Link" && (
                  <>
                    <p>《{x.title}》</p>
                    <Button
                      kind="primary"
                      icon={Sparkles}
                      onClick={() => {
                        close();
                        intake({ profileId: pid, post: x });
                      }}
                    >
                      为新咨询 AI 建档
                    </Button>
                    <label>
                      或选择我负责的已有客户
                      <select name="clientId" required defaultValue="">
                        <option value="">选择客户及操作</option>
                        {eligible.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.originPost ? "解除关联" : "关联"} · {c.name} {c.org}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>
                      只列出同业务且未归因的已授权客户及本人已关联的客户。仅在来源已核实时操作，每位客户只关联一篇作品。
                    </small>
                  </>
                )}
                {model && <Model data={data} kind={kind} />}
              </fieldset>
              <div className="foot">
                <Button disabled={busy} onClick={close}>
                  取消
                </Button>
                <button
                  type="submit"
                  disabled={busy || (kind === "Link" && !eligible.length)}
                  className="btn primary"
                >
                  {busy ? "处理中…" : submitTitle}
                </button>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    );
  }
  const date = lib?.day?.slice(5).replace("-", " / ");
  function row(p, stats = false) {
    return (
      <div key={p.id} className="piece">
        <div className="pieceTitle">
          <Platform value={p.platform} />
          <button onClick={() => pop("Detail", p)}>{p.title}</button>
          <small>
            {stats ? p.account : p.author} · {time(stats ? p.published : p.updated)}{" "}
            {stats ? (p.historical ? "发布" : "登记") : "更新"}
          </small>
          {stats && (
            <small>
              {p.minutes || 0} 分钟 · 投入 ¥{p.cost || 0} · 有效线索 {p.stats.valid} · 单条成本{" "}
              {p.stats.valid && p.cost != null ? "¥" + (p.cost / p.stats.valid).toFixed(2) : "—"}
            </small>
          )}
        </div>
        {stats ? (
          <div className="pieceStats">
            {[
              ["浏览", p.views],
              ["点赞", p.likes],
              ...(!data.pages.includes(0)
                ? [["线索", p.inquiries.length]]
                : [
                    ["咨询", p.stats.leads],
                    ["商机", p.stats.deals],
                    ["赢单", p.stats.won],
                  ]),
            ].map(([k, v]) => (
              <div key={k}>
                <b>{v}</b>
                <small>{k}</small>
              </div>
            ))}
          </div>
        ) : (
          <span className={"tag " + { 草稿: "slate", 待发布: "orange", 已发布: "green" }[p.state]}>
            {p.state}
          </span>
        )}
        <div className="inline wrap">
          {stats && editable(p) && (
            <Button kind="link" onClick={() => pop("Metrics", p)}>
              更新表现
            </Button>
          )}
          {stats ? (
            <>
              <Button onClick={() => pop("Lead", p)}>登记线索</Button>
              {data.pages.includes(0) && <Button onClick={() => pop("Link", p)}>关联咨询</Button>}
            </>
          ) : (
            <Button onClick={() => pop("Detail", p)}>
              查看作品
              <ChevronRight size={14} />
            </Button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="grow">
      <div className="growthBar">
        <div className="inline">
          <Layers size={17} />
          <select
            aria-label="内容业务"
            value={pid}
            disabled={busy}
            onChange={(e) => {
              setPid(e.target.value);
              visit(0);
            }}
          >
            {data.profiles.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {admin && lib && (
            <Button kind="link" icon={Settings2} onClick={() => pop("Settings")}>
              内容策略
            </Button>
          )}
        </div>
        <div className="inline">
          <button className="ico" aria-label="刷新内容" onClick={refresh} disabled={busy}>
            <RefreshCw size={16} />
          </button>
          {lib && (
            <>
              <Button icon={Plus} onClick={() => pop("Source")}>
                添加素材
              </Button>
              <Button
                icon={Sparkles}
                kind="primary"
                disabled={!lib.sources.length}
                onClick={() => pop("Ideas")}
              >
                生成选题
              </Button>
            </>
          )}
        </div>
      </div>
      {error && !dialog && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {lib && (
        <>
          <div className="tabs">
            {(admin ? [0, 1, 2, 4, 3] : [0, 1, 2, 3]).map((i) => (
              <button key={i} className={tab === i ? "on" : ""} onClick={() => visit(i)}>
                {i === 4 ? "渠道中心" : tabs[i]}
                {i > 0 && i !== 4 && (
                  <span>{[0, lib.sources.length, posts.length, published.length][i]}</span>
                )}
              </button>
            ))}
          </div>
          {tab === 0 && (
            <>
              <div className="between wrap">
                <div>
                  <h3>
                    <Lightbulb size={18} />
                    {guidance.length ? "值得讨论的 " + guidance.length + " 个问题" : "今日选题"}
                  </h3>
                  <small>面向 {lib.audience}</small>
                </div>
                <div className="inline">
                  <small>
                    {date && date + " · "}
                    {lib.engine || "待生成"}
                  </small>
                  {lib.daily && <span className="tag green">08:00 更新</span>}
                </div>
              </div>
              {!guidance.length ? (
                <Empty
                  action={() => pop(lib.sources.length ? "Ideas" : "Source")}
                  label={lib.sources.length ? "生成第一份日报" : "添加第一份素材"}
                >
                  {lib.sources.length
                    ? "素材已就绪。生成带有原文依据的选题，再选择适合的渠道。"
                    : "从一条自有笔记、公开文章摘要或订阅开始。可在「内容策略」中调整读者和写作方向。"}
                </Empty>
              ) : (
                <div className="ideas">
                  {guidance.map((t, i) => (
                    <section key={t.sourceId} className="panel">
                      <div className="topicHead">
                        <div className="ordinal">0{i + 1}</div>
                        <h3>{t.title}</h3>
                      </div>
                      <div className="topicMain">
                        <h4>切入角度</h4>
                        <p>{t.angle}</p>
                        <blockquote>{t.quote}</blockquote>
                        <Source item={source(t.sourceId)} />
                        <Button kind="createDraft" onClick={() => pop("Draft", t)}>
                          开始创作
                          <ArrowRight size={15} />
                        </Button>
                      </div>
                    </section>
                  ))}
                </div>
              )}
              <div className="panel recent">
                <div className="between">
                  <h3>
                    <FileText size={17} />
                    最近作品
                  </h3>
                  <Button kind="link" onClick={() => visit(2)}>
                    全部作品 <ChevronRight size={15} />
                  </Button>
                </div>
                {posts.length ? (
                  posts.slice(0, 3).map((x) => row(x))
                ) : (
                  <div className="firstStep">
                    选择一个选题开始创作，将自动保存为小红书笔记或抖音口播草稿。
                  </div>
                )}
              </div>
              {lib.status && <small>{lib.status}</small>}
            </>
          )}
          {tab === 1 && (
            <>
              <div className="between wrap">
                <div>
                  <h3>
                    <BookOpen size={17} />
                    业务素材 · {lib.sources.length} / 100
                  </h3>
                  <small>{lib.status || "最近 12 份素材参与选题，可单独选择任意一份创作。"}</small>
                </div>
                {admin && (
                  <Button icon={Rss} onClick={() => pop(lib.feed ? "Sync" : "Settings")}>
                    {lib.feed ? "同步订阅" : "配置订阅"}
                  </Button>
                )}
              </div>
              {!lib.sources.length && (
                <Empty action={() => pop("Source")} label="添加素材">
                  这个业务还没有素材
                </Empty>
              )}
              {lib.sources.map((r) => (
                <div key={r.id} className="panel refItem">
                  <Source item={r} />
                  <p>{r.text}</p>
                  <div className="between wrap">
                    <small>{time(r.at)} 收录</small>
                    <div className="inline">
                      {admin && (
                        <Button kind="link" onClick={() => pop("Remove", r)}>
                          移除
                        </Button>
                      )}
                      <Button
                        onClick={() =>
                          pop("Draft", {
                            sourceId: r.id,
                            title: r.title,
                            angle: "围绕读者最关心的问题，给出可执行的建议。",
                          })
                        }
                      >
                        开始创作
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
          {tab === 2 && (
            <>
              <div className="recipes">
                {["全部", "草稿", "待发布", "已发布"].map((f) => (
                  <button className={filter === f ? "active" : ""} onClick={() => choose(f)} key={f}>
                    {f}
                  </button>
                ))}
              </div>
              {visible.length ? (
                <div className="panel recent">{visible.map((x) => row(x))}</div>
              ) : (
                <Empty label="查看选题" action={() => visit(0)}>
                  当前没有符合条件的作品
                </Empty>
              )}
            </>
          )}
          {tab === 4 && admin && (
            <Channels key={pid + channelKey} {...{ data, api, pid, show, focus, notify, visit }} />
          )}
          {tab === 3 && (
            <>
              <div className="between wrap">
                <h3>作品表现</h3>
                <Button icon={Download} onClick={exportLeads}>
                  导出线索 JSONL
                </Button>
              </div>
              <div className="growStats">
                {(!data.pages.includes(0)
                  ? [
                      ["已发布", published.length, Newspaper],
                      ["登记线索", published.reduce((a, p) => a + p.inquiries.length, 0), UsersRound],
                      ["有效线索", sum("valid"), Target],
                      [
                        "总投入",
                        "¥" + published.reduce((a, p) => a + (p.cost || 0), 0).toFixed(2),
                        CheckCircle2,
                      ],
                    ]
                  : [
                      ["已发布", published.length, Newspaper],
                      ["关联咨询", sum("leads"), UsersRound],
                      ["赢单商机", sum("won"), Target],
                      [
                        "赢单金额",
                        "¥" + Number(sum("amount").toFixed(2)).toLocaleString("zh-CN"),
                        CheckCircle2,
                      ],
                    ]
                ).map(([k, v, I]) => (
                  <div key={k} className="panel">
                    <h4>
                      <I size={16} />
                      {k}
                    </h4>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              <small>
                独立登记的线索按账号和匿名编号去重。单条成本为作品总投入除以有效线索数。浏览和点赞支持渠道回流或手工调整。
              </small>
              {data.pages.includes(0) && (
                <small>
                  关联咨询按{admin ? "团队" : "本人负责的"}
                  已授权客户去重，每人只计一个来源。赢单金额为关联客户名下全部已赢单商机金额，不能据此判定新增收入。关联咨询与独立线索不相加。
                </small>
              )}
              {published.length ? (
                <div className="panel recent">{published.map((x) => row(x, true))}</div>
              ) : (
                <Empty label="查看作品" action={() => visit(2)}>
                  在创作平台发布后，回到已审核的作品登记链接，即可登记线索。
                </Empty>
              )}
            </>
          )}
          {modal()}
        </>
      )}
    </div>
  );
}
