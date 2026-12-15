import React, { useState as S, useEffect as E } from "react";
import {
  Radio,
  ArrowRight,
  Play,
  FolderOpen,
  RefreshCw,
  Plus,
  Upload,
  FileSpreadsheet,
  BookOpen,
  History,
  Monitor,
  CheckCircle2,
  Video,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import "./channels.css";

const clock = (t) =>
  t ? new Date(t * 1000 + 28800000).toISOString().slice(0, 16).replace("T", " ") : "—";
const num = (n) => (n == null ? "—" : n.toLocaleString("zh-CN"));
const file64 = (f) =>
  new Promise((resolve, reject) => {
    let r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = () => reject(Error("文件读取失败"));
    r.readAsDataURL(f);
  });
const Button = ({ icon: I, children, kind = "", ...rest }) => (
  <button type="button" className={"btn " + kind} {...rest}>
    {I && <I size={15} />}
    {children}
  </button>
);
const postspec = (p) => ({ postId: p.id, version: p.version });
const kinds = ["小红书", "抖音"];

export function Channels({ data, api, pid, show, focus, notify, visit }) {
  const [state, set] = S(null),
    [id, choose] = S(""),
    [tab, go] = S("发布任务"),
    [adding, add] = S(false),
    [busy, work] = S(""),
    [error, err] = S(""),
    [notice, say] = S(""),
    [initial, init] = S(focus?.platform || "小红书");
  const demo = data.demo;
  const call = (op, d = {}) => api("growthChannel", { profileId: pid, accountId: id, ...d, op });
  function select(key) {
    choose(key);
    add(false);
    err("");
    say("");
  }
  async function reload(key) {
    const r = await call("home");
    if (!alive.current) return;
    set(r);
    show({ posts: r.posts, lib: r.lib });
    const ac =
      (key === "demo" && r.accounts.find((a) => a.synthetic && a.platform === initial)) ||
      r.accounts.find(
        (a) => a.id === (key || id || r.jobs.find((j) => j.id === focus?.channelJob)?.accountId),
      ) ||
      r.accounts.find((a) => a.platform === initial) ||
      r.accounts[0];
    choose(ac?.id || "");
    if (!ac || (!state && focus && !r.accounts.some((a) => a.platform === initial))) add(true);
  }
  const alive = React.useRef(true);
  E(() => {
    alive.current = true;
    reload().catch((e) => err(e.message));
    return () => {
      alive.current = false;
    };
  }, []);
  async function run(op, d = {}, label = "处理中") {
    if (busy) return;
    work(label);
    err("");
    say("");
    try {
      const res = await call(op, d);
      if (!["preview", "list", "reveal"].includes(op)) {
        await reload(op === "add" ? res.id : op === "demo" ? "demo" : undefined);
        add(false);
        if (op === "demo") go("指标历史");
        if (op === "bind" || op === "existing") go("数据回收");
        const note = res.message || { add: "已添加账号", resume: "已恢复回流" }[op] || "";
        say(note);
      }
      return res;
    } catch (e) {
      err(e.message);
      if (["submit", "prepare", "release"].includes(op)) await reload().catch(() => {});
    } finally {
      work("");
    }
  }
  if (!state) return <p role="status">{error || "正在读取渠道…"}</p>;
  const { accounts, posts, jobs, snapshots } = state;
  const a = accounts.find((v) => v.id === id);
  const owned = posts.filter((p) => p.channelId === id);
  const queue = posts.filter(
    (p) =>
      p.platform === a?.platform &&
      !p.channelId &&
      ((p.state === "待发布" &&
        (!p.channelJob || jobs.find((j) => j.id === p.channelJob)?.accountId === id)) ||
        (p.state === "已发布" && p.account === a.name)),
  );
  const current = jobs.filter((j) => j.accountId === id);
  const pending = current.find((j) => posts.some((p) => p.channelJob === j.id));
  return (
    <fieldset className="hub" disabled={!!busy}>
      <div className="between wrap hubTop">
        <div>
          <h3>
            <Radio size={18} />
            渠道中心
          </h3>
          <small>
            {demo
              ? "演示空间仅用本地 Chrome 和虚构数据，无法连接真实账号。"
              : "账号按业务隔离。仅主管可启动专用窗口、提交或导入报表。"}
          </small>
        </div>
        <div className="inline wrap">
          {demo && (
            <Button
              icon={Play}
              kind="primary"
              onClick={() => run("demo", {}, "正在演练两个平台，约 5 秒")}
            >
              运行双平台演练
            </Button>
          )}
          <Button
            icon={Plus}
            onClick={() => {
              add(!adding);
              err("");
              say("");
            }}
          >
            {adding && accounts.length ? "收起表单" : "添加账号"}
          </Button>
          <Button
            icon={RefreshCw}
            aria-label="刷新渠道"
            onClick={() => reload().catch((e) => err(e.message))}
          >
            刷新
          </Button>
        </div>
      </div>
      {adding && (
        <form
          className="panel hubBox newAccount"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            init(f.platform);
            run("add", f);
          }}
        >
          <div className="hubFields">
            <label>
              发布平台
              <select name="platform" defaultValue={initial}>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              账号昵称
              <input name="name" placeholder="与报表作者一致" maxLength="60" required />
            </label>
            <label>
              平台账号标识
              <input name="handle" required maxLength="80" placeholder="小红书号或抖音号" />
            </label>
            <button type="submit" className="btn primary">
              保存账号
            </button>
          </div>
          <small>
            用于核对发布目标。无需在此填写密码、Cookie 或验证码。添加后仍需在专用窗口核对账号。
          </small>
        </form>
      )}
      {(busy || error || notice) && (
        <div className={"hubMsg " + (error ? "bad" : "")} role={error ? "alert" : "status"}>
          {busy || error || notice}
        </div>
      )}
      {a ? (
        <div className="hubGrid">
          <div className="accountList">
            {accounts.map((c) => (
              <button
                key={c.id}
                className={"panel account " + (c.id === id ? "chosen" : "")}
                onClick={() => select(c.id)}
              >
                <span className={"hubLogo " + (c.platform === kinds[0] ? "red" : "")}>
                  {c.platform === kinds[0] ? <BookOpen size={18} /> : <Video size={18} />}
                </span>
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.platform} · {c.handle}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <section className="panel hubBody" key={id}>
            <div className="between wrap">
              <div>
                <h3>
                  {a.name}
                  <span className="tag slate">{a.platform}</span>
                </h3>
                <small>
                  {owned.length} 篇已绑定 ·{" "}
                  {pending ? "1 个任务待核实" : queue.length + " 篇可处理"}
                  {a.nextRead && " · 下次回读 " + clock(a.nextRead)}
                </small>
              </div>
              {!demo && (
                <Button icon={Monitor} kind="link" onClick={() => run("close")}>
                  关闭专用会话
                </Button>
              )}
            </div>
            <div className="hubTabs">
              {["发布任务", "数据回收", "指标历史"].map((v) => (
                <button
                  className={tab === v ? "active" : ""}
                  key={v}
                  onClick={() => {
                    go(v);
                    say("");
                    err("");
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            {tab === "发布任务" && (
              <>
                {!pending && (
                  <details className="existing">
                    <summary>关联历史作品</summary>
                    <form
                      className="hubForm"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = Object.fromEntries(new FormData(e.currentTarget));
                        run("existing", {
                          title: f.caption,
                          url: f.link,
                          published: Date.parse(f.published + ":00+08:00") / 1000,
                          confirmed: true,
                        });
                      }}
                    >
                      <small>
                        只登记已在平台发布、内容库中尚无记录的作品。如本库已有稿件，请在下方核验原稿。
                      </small>
                      <label>
                        作品标题
                        <input name="caption" maxLength="100" required />
                      </label>
                      <label>
                        平台完整链接
                        <input type="url" name="link" required />
                      </label>
                      <label>
                        平台发布时间（北京时间）
                        <input type="datetime-local" name="published" required />
                      </label>
                      <label className="tick">
                        <input type="checkbox" required />
                        已核实作品归属 {a.name}（{a.handle}），确认从该账号回收数据。
                      </label>
                      <button className="btn primary" type="submit">
                        保存历史作品
                      </button>
                    </form>
                  </details>
                )}
                {queue.length > 0 ? (
                  <Queue key={pending?.id || "new"} {...{ queue, a, run, pending, demo, focus }} />
                ) : (
                  <div className="growEmpty">
                    <p>当前账号没有待处理的作品</p>
                    <small>可在上方关联已发布作品，或先在内容库审核一篇{a.platform}稿件。</small>
                    <Button kind="link" icon={ArrowRight} onClick={() => visit(2)}>
                      前往内容库
                    </Button>
                  </div>
                )}
                {current.length > 0 && (
                  <div className="hubLog">
                    <h4>
                      <History size={15} />
                      近期任务
                    </h4>
                    {current.slice(0, 8).map((j) => (
                      <div key={j.id}>
                        <div className="between wrap">
                          <b>{j.title}</b>
                          <span className="tag slate">{j.state}</span>
                        </div>
                        <small>
                          {clock(j.updated)} · {j.note}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {tab === "数据回收" && <Recover {...{ a, demo, run, owned, err }} />}
            {tab === "指标历史" && <HistoryView {...{ owned, run, demo, snapshots, data }} />}
          </section>
        </div>
      ) : (
        <div className="hubGrid emptyHub">
          {kinds.map((k, i) => (
            <section className="panel hubBox" key={k}>
              <h3>
                <span className={"hubLogo " + (i ? "" : "red")}>
                  {i ? <Video size={18} /> : <BookOpen size={18} />}
                </span>
                {k}
              </h3>
              <p>
                {i
                  ? "上传视频或图文，回收播放、点赞、评论和分享。"
                  : "准备图文笔记或视频，追踪曝光、阅读与收藏。"}
              </p>
              <small>审核稿件 → 核验作品 ID → 累计数据回流</small>
            </section>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function Queue({ queue, a, run, pending, demo, focus }) {
  const [id, set] = S(pending?.postId || focus?.id),
    [video, mode] = S(a.platform === "抖音"),
    [ok, check] = S(false),
    [files, choose] = S([]),
    [local, list] = S([]),
    [names, mark] = S([]),
    [error, err] = S("");
  const p = queue.find((p) => p.id === id) || queue[0],
    d = postspec(p);
  async function prep() {
    try {
      const f = Array.from(files);
      if (f.reduce((s, v) => s + v.size, 0) > 16 * 1024 * 1024)
        throw Error("超过 16 MB，请使用素材目录");
      err("");
      await run(
        "prepare",
        {
          ...d,
          video,
          confirmed: ok,
          names,
          files: await Promise.all(f.map(async (v) => ({ name: v.name, data: await file64(v) }))),
        },
        "正在准备稿件，请勿切换账号或关闭窗口",
      );
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <div className="hubForm">
      <label>
        选择作品
        <select
          value={p.id}
          disabled={!!pending}
          onChange={(e) => {
            set(e.target.value);
            check(false);
          }}
        >
          {queue.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title} · {x.state} · {x.id.slice(-5)}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>
          核对审核稿 · {p.reviewedBy} · {clock(p.reviewed)}
        </summary>
        <p>{p.body}</p>
        <small>{p.tags}</small>
      </details>
      {!pending && !demo && p.state === "待发布" && (
        <>
          <div className="hubStep">
            <h4>1　打开创作页</h4>
            <div className="inline wrap">
              <select
                aria-label="媒体类型"
                value={video ? "视频" : "图文"}
                onChange={(e) => {
                  mode(e.target.value === "视频");
                  choose([]);
                  mark([]);
                  check(false);
                }}
              >
                <option>图文</option>
                <option>视频</option>
              </select>
              <Button
                icon={ArrowUpRight}
                onClick={() => run("open", { video }, "正在打开专用 Chrome")}
              >
                打开专用窗口
              </Button>
            </div>
            <small>
              首次请在 Chrome 内登录，若登录后跳到首页，再点一次打开。确认当前是空白的
              {video ? "视频" : "图文"}创作页。
            </small>
          </div>
          <div className="hubStep">
            <h4>2　上传并填稿</h4>
            <input
              type="file"
              key={video ? "v" : "i"}
              aria-label="发布素材"
              multiple={!video}
              accept={video ? ".mp4,.mov" : ".png,.jpeg,.jpg"}
              onChange={(e) => {
                choose(e.target.files);
                mark([]);
                check(false);
              }}
            />
            <small>本地选择总计不超过 16 MB。大文件请放到本账号素材目录，最多 512 MB。</small>
            <div className="inline wrap">
              <Button
                kind="link"
                icon={FolderOpen}
                onClick={() => run("reveal", { kind: "media" })}
              >
                打开素材目录
              </Button>
              <Button
                kind="link"
                onClick={async () => {
                  const r = await run("list");
                  if (r) list(r.files);
                }}
              >
                读取目录
              </Button>
            </div>
            {local.map((n) => (
              <label key={n} className="tick">
                <input
                  type="checkbox"
                  disabled={!!files.length}
                  checked={names.includes(n)}
                  onChange={(e) => {
                    mark(e.target.checked ? [...names, n] : names.filter((x) => x !== n));
                    check(false);
                  }}
                />
                {n}
              </label>
            ))}
            <label className="tick">
              <input type="checkbox" checked={ok} onChange={(e) => check(e.target.checked)} />
              已确认专用窗口账号为 {a.name}（{a.handle}
              ），授权向平台上传所选素材及审核稿，可能产生草稿。
            </label>
            <Button
              icon={Upload}
              kind="primary"
              disabled={!ok || (!files.length && !names.length)}
              onClick={prep}
            >
              上传并自动填稿
            </Button>
            {error && <p role="alert">{error}</p>}
          </div>
        </>
      )}
      {pending && (
        <div className="hubStep">
          <h4>
            {pending.state} · {pending.files?.join("、")}
          </h4>
          <p>{pending.note}</p>
          {pending.state === "已填稿" && (
            <form
              className="hubForm"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "submit",
                  {
                    ...d,
                    job: pending.id,
                    confirmed: true,
                    disclosure: true,
                    ack: e.target.elements.ack.value,
                  },
                  "正在提交一次，请勿手动点击",
                );
              }}
            >
              <label className="tick">
                <input type="checkbox" required />
                已核对平台账号、素材、封面、正文、AI
                与商业声明、可见范围及上传完成状态，尚未手动发布。
              </label>
              <label>
                输入账号标识「{a.handle}」确认真实发布
                <input name="ack" required autoComplete="off" />
              </label>
              <button className="btn warn" type="submit">
                确认向{a.platform}提交一次
              </button>
            </form>
          )}
          <details>
            <summary>解除占用</summary>
            <p>请先在平台核实未提交且无待审作品。解除不会删除平台草稿。</p>
            <Button
              kind="warn"
              onClick={() => {
                if (confirm("已核实本次没有发布、没有审核中的作品，解除占用？"))
                  run("release", { ...d, job: pending.id, confirmed: true });
              }}
            >
              确认未发布，解除占用
            </Button>
          </details>
        </div>
      )}
      <form
        className="hubStep"
        key={p.id}
        onSubmit={(e) => {
          e.preventDefault();
          run("bind", { ...d, url: e.currentTarget.elements.url.value, confirmed: true });
        }}
      >
        <h4>
          <ShieldCheck size={16} />
          {p.state === "已发布" ? "绑定已登记作品" : "核验已发布作品"}
        </h4>
        <small>支持直接绑定已在平台手工发布的作品。短链接请先自行打开，再复制完整地址。</small>
        <input
          name="url"
          type="url"
          aria-label="完整作品链接"
          required
          defaultValue={p.url || ""}
          placeholder={
            a.platform === kinds[0]
              ? "https://www.xiaohongshu.com/explore/…"
              : "https://www.douyin.com/video/…"
          }
        />
        <label className="tick">
          <input type="checkbox" required />
          已在 {a.name} 的后台核实此作品、链接及可见状态
        </label>
        <button className="btn" type="submit">
          确认作品并绑定
        </button>
      </form>
    </div>
  );
}

function Recover({ a, run, owned, demo, err }) {
  const [ok, check] = S(false),
    [preview, save] = S(null);
  const header =
    a.platform === kinds[0]
      ? "_id,观看,点赞,评论,收藏,分享,曝光"
      : "作品ID,播放,点赞,评论,收藏,分享,封面展示次数";
  const csv = "\uFEFF" + header + ",账号\r\n";
  async function previewFile(e) {
    e.preventDefault();
    try {
      const form = e.currentTarget.elements;
      const f = form.report.files[0];
      if (f.size > 5 * 1024 * 1024) throw Error("请使用 5 MB 内的报表");
      const d = { file: await file64(f), stamp: Date.parse(form.asof.value + ":00+08:00") / 1000 };
      const res = await run("preview", d);
      if (res) save({ res, d });
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <div className="hubForm">
      {!owned.length && (
        <p className="assist">先到「发布任务」核验并绑定作品。没有 ID 的作品不会自动写入。</p>
      )}
      {a.last && (
        <section className="latest">
          <h4>
            <CheckCircle2 size={16} />
            最近一次处理
          </h4>
          <small>
            {clock(a.last.at)} · {a.last.source}
          </small>
          <p>{a.last.message}</p>
          {a.last.issues?.map((s) => (
            <small key={s}>{s}</small>
          ))}
        </section>
      )}
      {!demo && (
        <section className="hubStep">
          <h4>
            <Monitor size={16} />
            创作者后台 · 试用
          </h4>
          <small>
            只读取后台本次加载的作品列表，不能保证覆盖全部历史作品。按账号已绑定的 ID
            回写。记录观测时间，平台统计可能延迟。
          </small>
          <Button icon={ArrowUpRight} onClick={() => run("open", { video: a.platform === "抖音" })}>
            打开专用窗口
          </Button>
          <label className="tick">
            <input type="checkbox" checked={ok} onChange={(e) => check(e.target.checked)} />
            已在专用 Chrome 确认 {a.name} 的账号、取数权限和累计统计口径，允许读取并回写。
          </label>
          <div className="inline wrap">
            <Button
              disabled={!ok || !owned.length}
              kind="primary"
              onClick={() => run("read", { confirmed: true }, "正在读取创作者后台")}
            >
              立即回收
            </Button>
            {a.nextRead ? (
              <Button onClick={() => run("stop")}>停止定时读取</Button>
            ) : (
              <Button
                disabled={!ok || !owned.length}
                onClick={() => run("schedule", { confirmed: true }, "正在验证首次回读")}
              >
                读取并每 6 小时同步
              </Button>
            )}
          </div>
          <small>
            定时读取仅限本次工作台登录及 Chrome
            会话。出现异常、登录过期或未匹配时暂停。定时任务不发布内容。
          </small>
        </section>
      )}
      <section className="hubStep">
        <div className="between wrap">
          <h4>
            <FileSpreadsheet size={16} />
            导入累计报表
          </h4>
          <a
            download={a.platform + "-累计报表模板.csv"}
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
          >
            下载模板
          </a>
        </div>
        <small>
          使用 CSV 或 XLSX 首张表，5 MB 内。作品 ID
          必须是完整文本，不能使用科学计数法。表内不含作者时请自行确认归属。
        </small>
        <form className="hubForm" onSubmit={previewFile} onChange={() => save(null)}>
          <input aria-label="报表文件" type="file" name="report" accept=".csv,.xlsx" required />
          <label>
            统计截至时间（北京时间）
            <input type="datetime-local" required name="asof" />
          </label>
          <button className="btn" type="submit">
            预览报表
          </button>
        </form>
        {preview && (
          <div className="latest">
            <b>{preview.res.message}</b>
            {preview.res.issues.map((s) => (
              <small key={s}>{s}</small>
            ))}
            {preview.res.counts["可更新"] > 0 && (
              <form
                className="hubForm"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await run("import", { ...preview.d, confirmed: true })) save(null);
                }}
              >
                <label className="tick">
                  <input type="checkbox" required />
                  确认是 {a.name} 的累计数据，且统计时间准确
                </label>
                <button className="btn primary">确认回写</button>
              </form>
            )}
          </div>
        )}
      </section>
      {!demo && (
        <section className="hubStep">
          <h4>
            <FolderOpen size={16} />
            自动接收本地报表
          </h4>
          <small>
            把累计报表放到专用目录。文件名用北京时间的统计时点，如 20261201-180000.csv。服务每 10
            秒检查一次，文件稳定后处理，重启仍生效。错误文件修正后重新保存。
          </small>
          <div className="inline wrap">
            <Button onClick={() => run("reveal", { kind: "reports" })}>打开报表目录</Button>
            <Button
              kind={a.watch ? "" : "primary"}
              onClick={() => run("watch", { enabled: !a.watch })}
            >
              {a.watch ? "停止目录监听" : "启用目录监听"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function HistoryView({ owned, snapshots, run, demo, data }) {
  const [key, set] = S("");
  const p = owned.find((x) => x.id === key) || owned[0];
  if (!p) return <div className="growEmpty">绑定作品并回收数据后，在这里查看历史指标。</div>;
  const rows = snapshots.filter((s) => s.postId === p.id),
    v = p.lastMetric?.values || {};
  return (
    <div className="hubForm">
      <label>
        已绑定作品
        <select value={p.id} onChange={(e) => set(e.target.value)}>
          {owned.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title} · {o.remote}
            </option>
          ))}
        </select>
      </label>
      <small>
        {p.platform} · {p.remote} ·{" "}
        {p.lastMetric ? "最近回流 " + clock(p.lastMetric.at) : "尚未收到快照"}
      </small>
      {p.holdMetrics && (
        <div className="latest">
          <p>手工调整后已暂停回流，后续数据需晚于调整时间。</p>
          <Button onClick={() => run("resume", { ...postspec(p), confirmed: true })}>
            允许新报表更新指标
          </Button>
        </div>
      )}
      <div className="hubNumbers">
        {[
          ["曝光", v.impressions],
          [p.platform === "抖音" ? "播放" : "观看", p.views],
          ["点赞", p.likes],
          ["评论", v.comments],
          ["收藏", v.favorites],
          ["分享", v.shares],
        ].map(([name, value]) => (
          <div key={name}>
            <small>{name}</small>
            <b>{num(value)}</b>
          </div>
        ))}
      </div>
      <section className="latest">
        <h4>内容反馈</h4>
        <p>
          点赞率 {p.views ? ((p.likes * 100) / p.views).toFixed(2) + "%" : "—"}　有效线索{" "}
          {p.stats.valid}
          {!data.contentOnly ? "　关联咨询 " + p.stats.leads + "　赢单 " + p.stats.won : ""}
        </p>
        <small>
          观看与点赞取作品当前值，其他互动取最近回流。未知计数显示为横线。各项线索独立统计。
        </small>
        {!demo && p.lastMetric && (
          <Button
            kind="link"
            icon={Sparkles}
            disabled={!data.arkReady || p.holdMetrics}
            onClick={() => {
              if (
                confirm(
                  "将向工作区方舟模型发送标题、平台、最近回流指标及汇总线索与成交统计，可能计费。确认继续？",
                )
              )
                run("analysis", { ...postspec(p), confirmed: true }, "正在生成方舟复盘");
            }}
          >
            {data.arkReady ? "用方舟分析这篇作品" : "需先在工作区配置方舟"}
          </Button>
        )}
        {p.channelAdvice && (
          <>
            <small>方舟复盘 · {clock(p.adviceAt)}</small>
            <p>{p.channelAdvice}</p>
          </>
        )}
      </section>
      <h4>
        <History size={16} />
        累计指标快照
      </h4>
      <small>展示业务最近 300 次回流中的本作品记录。后台观测时间与报表截至时间分别标注。</small>
      <div className="hubScroll">
        <table>
          <thead>
            <tr>
              {["时间 / 来源", "曝光", "观看或播放", "点赞", "评论", "收藏", "分享"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.at}>
                <td>
                  {clock(r.at)}
                  <small>{r.source}</small>
                </td>
                {["impressions", "views", "likes", "comments", "favorites", "shares"].map((k) => (
                  <td key={k}>{num(r.values[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
