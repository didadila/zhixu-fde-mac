import { Hints } from "./platform";
import React, { useState as S, useRef as R } from "react";
import {
  Sparkles,
  Plus,
  X,
  FileUp,
  ArrowRight,
  Settings2,
  CheckCheck,
  ClipboardList,
  SlidersHorizontal,
  BookOpen,
  Layers,
  ShieldCheck,
  ChevronRight,
  SearchCheck,
  FlaskConical,
} from "lucide-react";
export function ArkOptions({ data }) {
  return (
    <>
      {data.cfg.model.startsWith("ep-") && <option value={data.cfg.model}>{data.cfg.model}</option>}
      <optgroup label="火山方舟 · 标准 API">
        {Object.entries(data.arkModels).map(([id, name]) => (
          <option value={id} key={id} title={id}>
            {name}
          </option>
        ))}
      </optgroup>
    </>
  );
}
export function ArkSettings({ data }) {
  const [custom, set] = S(data.cfg.model.startsWith("ep-"));
  return (
    <>
      <label className="wide">
        火山方舟 · 工作区默认模型
        <select
          name="model"
          defaultValue={custom ? "custom" : data.cfg.model}
          onChange={(e) => set(e.target.value === "custom")}
        >
          <ArkOptions data={data} />
          <option value="custom">自定义推理接入点…</option>
        </select>
      </label>
      {custom && (
        <label className="wide">
          方舟推理接入点 ID
          <input
            name="endpoint"
            required
            placeholder="ep-…"
            defaultValue={data.cfg.model.startsWith("ep-") ? data.cfg.model : ""}
          />
        </label>
      )}
      {!data.demo && (
        <>
          <label className="wide">
            标准 API Key · {data.arkReady ? "当前服务已配置" : "尚未配置"}
            <input
              name="arkKey"
              type="password"
              autoComplete="off"
              placeholder={data.arkReady ? "留空保留现有密钥" : "仅保留至本次服务停止"}
            />
          </label>
          {data.arkReady && (
            <label className="tick wide">
              <input name="clearKey" type="checkbox" />
              清除本次服务的密钥
            </label>
          )}
        </>
      )}
      <small className="wide">
        {data.demo
          ? "演示区只支持单次输入密钥，后台不调用模型。"
          : "工作区成员可使用此密钥。仅获云端授权的客户参与持续分析，按方舟标准 API 计费。"}{" "}
        修改设置不会批量重算。
      </small>
    </>
  );
}
function Engine({ data, engine, set, auth }) {
  return (
    <div className="engine">
      <label>
        火山方舟 · 分析模型
        <select aria-label="分析引擎" value={engine} onChange={(e) => set(e.target.value)}>
          <ArkOptions data={data} />
          <option value="rules">离线试跑 · 仅本地规则</option>
        </select>
      </label>
      {engine !== "rules" ? (
        <>
          <label>
            标准 API Key · 仅本次使用
            <input
              ref={auth}
              type="password"
              autoComplete="off"
              required={!data.arkReady}
              placeholder={data.arkReady ? "留空使用工作区密钥" : "请输入方舟标准密钥，提交后清空"}
            />
          </label>
          <label key={engine} className="tick">
            <input name="external" type="checkbox" required />
            已确认授权，同意将业务指引、字段及最近至多 16 条对话发送至方舟北京，按标准 API 计费。
          </label>
        </>
      ) : (
        <small>仅检查关键词与规则，分析指引不会参与推理。</small>
      )}
    </div>
  );
}
function Result({ r }) {
  if (!r) return null;
  return (
    <div className="result">
      <div className="between">
        <h3>
          <SearchCheck size={18} />
          分析结果
        </h3>
        <span className="tag blue">{r.engine}</span>
      </div>
      <small>
        共 {r.count} 条 · 模型读取 {r.sent} 条 ·{" "}
        {{ text: "仅文字沟通", any: "未发现联系限制", stop: "暂停联系" }[r.pref]}
      </small>
      <Hints items={r.references} />
      {r.notice && <div className="alert">{r.notice}</div>}
      {r.summary && <p>{r.summary}</p>}
      <small>候选项包含规则和模型提取结果。悬停字段名可查看来源。</small>
      <div className="extracts">
        {r.facts.map((f, i) => (
          <div key={i}>
            <small title={f.engine}>{f.field}</small>
            <span>{f.quote}</span>
            <small>{f.speaker === "seller" ? "我方" : "客户"}</small>
          </div>
        ))}
      </div>
      {r.missing.length > 0 && <small>待补充 · {r.missing.join("、")}</small>}
      {r.next && (
        <div className="assist">
          <h4>内部核实建议</h4>
          <p>{r.next}</p>
        </div>
      )}
    </div>
  );
}
function request(engine, auth, fn) {
  const key = engine !== "rules" ? auth.current.value.trim() : "";
  if (auth.current) auth.current.value = "";
  return fn({
    engine: engine === "rules" ? "rules" : "ark",
    model: engine,
    key,
    external: engine !== "rules",
    consent: true,
  });
}
export function Intake({ api, data, close, done, initial, origin }) {
  const [id, setId] = S(initial || "general"),
    p = data.profiles.find((x) => x.id === id) || data.profiles[0];
  const [engine, choose] = S(data.cfg.model),
    [text, setText] = S(""),
    [mode, modeSet] = S("text"),
    [file, attach] = S(null);
  const [r, result] = S(null),
    [error, err] = S(""),
    [busy, wait] = S(false),
    [authd, authorize] = S(false),
    auth = R(null);
  async function pick(e) {
    const f = e.target.files[0];
    attach(null);
    err("");
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) return err("建档文件最多 4 MB，大文件请先建档再导入。");
    wait(true);
    try {
      const file = await new Promise((res, rej) => {
        let reader = new FileReader();
        reader.onload = () => res(reader.result.split(",")[1]);
        reader.onerror = rej;
        reader.readAsDataURL(f);
      });
      let q = await api("preflight", { file, consent: authd });
      attach({ ...q, file });
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    wait(true);
    err("");
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      if (r) {
        let v = await api("intakeConfirm", {
          ticket: r.ticket,
          originPost: origin?.id,
          ...fd,
          cloud: !!fd.cloud,
          watch: !!fd.watch,
          consent: true,
        });
        await done(v.id);
        return;
      }
      const input = mode === "text" ? { text } : { me: fd.me, peer: fd.peer, file: file.file };
      result(await request(engine, auth, (extra) => api("intake", { ...input, profileId: p.id, ...extra })));
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="overlay">
      <form className="modal smart" onSubmit={submit} role="dialog" aria-label="AI 建档">
        <div className="between">
          <h2>
            <Sparkles size={19} /> AI 建档
          </h2>
          <button type="button" aria-label="关闭" className="ico" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <p>
          {r
            ? "先核对身份和商机。确认后保留原话，候选事实仍需复核。"
            : "给一段对话或一个单聊文件，生成可核对的客户草稿。"}
        </p>
        {origin && (
          <p className="assist">
            内容来源 · {origin.platform} / {origin.title}
          </p>
        )}
        {!r ? (
          <fieldset disabled={busy}>
            <label>
              所属业务
              <select disabled={!!origin} value={id} onChange={(e) => setId(e.target.value)}>
                {data.profiles.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="tabs">
              {[
                ["text", "对话文本"],
                ["file", "上传单聊文件"],
              ].map(([v, k]) => (
                <button type="button" key={k} className={mode === v ? "on" : ""} onClick={() => modeSet(v)}>
                  {k}
                </button>
              ))}
            </div>
            {mode === "text" ? (
              <>
                <div className="between">
                  <small>每行一条，未标记的行按客户原话处理。</small>
                  <button className="btn link" type="button" onClick={() => setText(p.sample)}>
                    填入示例
                  </button>
                </div>
                <textarea
                  required
                  aria-label="客户对话"
                  placeholder={"客户：想了解三人版的报价，预算五千以内。\n我方：我明天发报价。"}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={5}
                />
              </>
            ) : null}
            <label className="tick">
              <input type="checkbox" checked={authd} required onChange={(e) => authorize(e.target.checked)} />
              已核实双方身份和处理授权，允许建档与后续本地分析
            </label>
            {mode === "file" && (
              <>
                <label>
                  单聊 ZIP / 聊天记录.txt / JSONL
                  <input required type="file" accept=".zip,.txt,.jsonl" disabled={!authd} onChange={pick} />
                </label>
                {!authd && <small>勾选授权后可在本机预览。</small>}
                {file && (
                  <div className="box">
                    <b>
                      {file.fmt} · {file.n} 条
                    </b>
                    　{file.names.join(" / ")}
                    {file.rows.slice(0, 2).map((x, i) => (
                      <small key={i}>
                        {x.label || x.side} · {x.text.slice(0, 80)}
                      </small>
                    ))}
                    {file.fmt === "ZIP" && (
                      <div className="fields">
                        <label>
                          我方显示名
                          <input name="me" required />
                        </label>
                        <label>
                          客户显示名
                          <input name="peer" required />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            <Engine key={p.id} {...{ data, engine, set: choose, auth }} />
          </fieldset>
        ) : (
          <>
            <div className="fields">
              <label>
                客户称呼
                <input name="name" defaultValue={r.name} required />
              </label>
              <label>
                机构（可选）
                <input name="org" defaultValue={r.org} />
              </label>
              <label className="wide">
                商机名称（可清空）
                <input name="deal" defaultValue={r.deal} />
              </label>
              <label className="wide">
                处理依据
                <input name="basis" required defaultValue="已确认可存档并本地分析本次咨询" />
              </label>
            </div>
            {!data.demo && (
              <label className="tick">
                <input type="checkbox" name="cloud" />
                已获持续云端分析授权。后续更新可按工作区模型将业务配置及最近至多 16
                条对话发送至方舟，可能产生费用。
              </label>
            )}
            {r.similar.length > 0 && <p className="alert">存在同名客户，请先确认身份。不会自动合并。</p>}
            {mode === "file" && (
              <label className="tick">
                <input type="checkbox" name="watch" defaultChecked />
                同时开启该客户的专属目录监听
              </label>
            )}
            <Result r={r} />
          </>
        )}
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="foot">
          <button
            className="btn"
            disabled={busy}
            type="button"
            onClick={() => (r ? (result(null), err("")) : close())}
          >
            {r ? "返回调整" : "取消"}
          </button>
          <button className="btn primary" disabled={busy || (!r && mode === "file" && !file)}>
            <Sparkles size={15} />
            {busy ? "处理中…" : r ? "确认建档" : "生成客户草稿"}
          </button>
        </div>
      </form>
    </div>
  );
}
function CreateBusiness({ api, close, done }) {
  const [busy, wait] = S(false),
    [error, err] = S("");
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    const profile = Object.fromEntries(new FormData(e.currentTarget));
    profile.fields ||= "需求=需要,希望,想要,了解";
    profile.sample ||= "客户：我想了解" + profile.name + "的费用和时间。";
    wait(true);
    try {
      const response = await api("saveProfile", { profile });
      await done(response.profile);
    } catch (e) {
      err(e.message);
      wait(false);
    }
  }
  return (
    <div className="overlay">
      <form
        role="dialog"
        className="modal smart"
        aria-label="创建业务"
        onSubmit={create}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) close();
        }}
      >
        <div className="between">
          <h2>
            <Layers size={19} />
            创建业务
          </h2>
          <button type="button" className="ico" aria-label="关闭" disabled={busy} onClick={close}>
            <X size={19} />
          </button>
        </div>
        <p>先说明你做什么、需要判断什么。创建后可继续配置并试跑，团队成员可见。</p>
        <fieldset disabled={busy}>
          <label>
            业务名称
            <input required autoFocus name="name" maxLength={40} placeholder="例如，企业设备租赁" />
          </label>
          <label>
            分析指引
            <textarea
              required
              name="prompt"
              rows={3}
              maxLength={1800}
              placeholder="例如，核对租用数量和交付日期。没有说明租期时先追问，不承诺库存。"
            />
          </label>
          <label>
            提取字段与关键词（可选）
            <textarea rows={2} name="fields" placeholder={"设备数量=台,套\n租期=个月,短租,长租"} />
            <small>每行一个字段，留空时先提取客户需求。</small>
          </label>
          <label>
            业务模块与表单字段（可选）
            <textarea rows={2} name="modules" placeholder="交付核验=设备型号,交付日期,签收结果" />
            <small>每行一个模块，保存后在「业务记录」中填写。</small>
          </label>
          <label>
            试跑对话（可选）
            <textarea rows={2} name="sample" placeholder="客户：我们需要租 3 台设备，先租两个月。" />
          </label>
        </fieldset>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="foot">
          <button className="btn" type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={busy}>
            <Plus size={16} />
            {busy ? "保存中…" : "创建并配置"}
          </button>
        </div>
      </form>
    </div>
  );
}
export function Studio({ data, api, load, intake, notify, initial, onBusiness }) {
  const admin = ["主管", "实施工程师"].includes(data.me.role),
    list = data.profiles;
  const [p, set] = S(list.find((x) => x.id === initial) || list[0]),
    [creating, create] = S(false),
    [engine, choose] = S(data.cfg.model),
    [r, result] = S(null),
    [busy, wait] = S(false),
    [error, err] = S(""),
    [dirty, touch] = S(false),
    auth = R();
  const builtin = ["general", "education"].includes(p.id);
  function edit(k, v) {
    touch(true);
    set({ ...p, [k]: v });
    result(null);
  }
  function use(x) {
    onBusiness?.(x.id);
    set(x);
    touch(false);
    result(null);
    err("");
  }
  async function save(asNew) {
    if (busy) return;
    wait(true);
    err("");
    try {
      const { profile } = await api("saveProfile", {
        profile: { ...p, name: asNew && list.some((x) => x.name === p.name) ? p.name + " · 副本" : p.name },
        profileId: asNew ? "" : p.id,
        version: p.version,
      });
      await load();
      use(profile);
      notify("已保存 · 可应用于新客户或已有档案");
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  async function trial(e) {
    e.preventDefault();
    wait(true);
    err("");
    result(null);
    try {
      result(await request(engine, auth, (extra) => api("tryProfile", { profile: p, ...extra })));
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {creating && (
        <CreateBusiness
          api={api}
          close={() => create(false)}
          done={async (x) => {
            await load();
            use(x);
            create(false);
            notify("业务已创建，可试跑或用于建档");
          }}
        />
      )}
      <div className="recipes">
        {admin && (
          <button className="newBusiness" disabled={busy} onClick={() => create(true)}>
            <Plus size={16} />
            创建业务
          </button>
        )}
        {list.map((x) => (
          <button key={x.id} onClick={() => use(x)} disabled={busy} className={x.id === p.id ? "active" : ""}>
            {x.id === "education" ? <BookOpen size={16} /> : <Layers size={16} />}
            {x.name}
            <small>{["general", "education"].includes(x.id) ? "模板" : "v" + x.version}</small>
          </button>
        ))}
      </div>
      <div className="studio">
        <section className="panel body">
          <div className="between">
            <h3>
              <SlidersHorizontal size={17} /> 配置业务方案
            </h3>
            <span className="tag blue">{builtin ? "内置 · 可另存" : dirty ? "未保存" : "团队共享"}</span>
          </div>
          <small>团队成员可见，请勿在方案和示例里保存客户资料或密钥。</small>
          <fieldset disabled={!admin || busy}>
            <label>
              业务名称
              <input value={p.name} onChange={(e) => edit("name", e.target.value)} />
            </label>
            <label>
              分析指引 · Prompt
              <textarea rows={5} value={p.prompt} onChange={(e) => edit("prompt", e.target.value)} />
            </label>
            <label>
              提取字段与关键词
              <textarea rows={6} value={p.fields} onChange={(e) => edit("fields", e.target.value)} />
              <small>每行一个字段，如「预算=上限,费用,以内」。关键词用于规则匹配，也会提交给模型。</small>
            </label>
            <label>
              业务模块与表单字段
              <textarea rows={5} value={p.modules} onChange={(e) => edit("modules", e.target.value)} />
              <small>例如「交付记录=产品,日期,客户反馈」。保存后在客户的业务记录中填写。</small>
            </label>
          </fieldset>
          <details>
            <summary>固定的分析约束</summary>
            <p>
              客户与销售分开识别。每条候选需对应一段原话。我方承诺只从销售发言提取。未确认的试听、履约和付款不能自动写入。指引不能开通权限或执行代码。
            </p>
          </details>
          <div className="foot">
            {admin && (
              <>
                <button className="btn" disabled={busy} onClick={() => save(true)}>
                  另存为新方案
                </button>
                {!builtin && (
                  <button disabled={busy} className="btn primary" onClick={() => save(false)}>
                    保存新版本
                  </button>
                )}
              </>
            )}
            <button
              hidden={data.contentOnly || !data.pages.includes(0)}
              disabled={busy || dirty}
              className="btn primary"
              onClick={() => intake(p.id)}
            >
              用于建档 <ArrowRight size={15} />
            </button>
          </div>
          {dirty && data.pages.includes(0) && <small>先保存方案即可用于建档。已绑定的客户保留原版本。</small>}
        </section>
        <form className="panel body" onSubmit={trial}>
          <h3>
            <FlaskConical size={17} /> 分析试跑
          </h3>
          <small>仅预览，不建档。请使用虚构或脱敏样本。</small>
          <fieldset disabled={busy}>
            <label>
              测试对话
              <textarea
                value={p.sample}
                rows={6}
                onChange={(e) => {
                  if (admin) edit("sample", e.target.value);
                  else {
                    set({ ...p, sample: e.target.value });
                    result(null);
                  }
                }}
              />
            </label>
            <Engine
              key={p.id}
              {...{
                data,
                engine,
                set: (v) => {
                  choose(v);
                  result(null);
                },
                auth,
              }}
            />
            <button className="btn primary" type="submit">
              <Sparkles size={16} />
              {busy ? "分析中…" : "试跑分析"}
            </button>
          </fieldset>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <Result r={r} />
        </form>
      </div>
    </>
  );
}

export function Records({ data, c, act, busy }) {
  const plan = c.profile || data.profiles[0],
    [selected, select] = S(plan.id),
    [kind, K] = S("");
  const defs = plan.modules
    .split("\n")
    .filter((x) => x.includes("="))
    .map((x) => {
      let [k, ...rest] = x.split("=");
      return [
        k.trim(),
        rest
          .join("=")
          .split(/[,，、]/)
          .map((s) => s.trim())
          .filter(Boolean),
      ];
    });
  const active = defs.find((x) => x[0] === kind) || defs[0];
  function submit(e) {
    e.preventDefault();
    let form = e.target;
    act("module", { kind: active[0], values: Object.fromEntries(new FormData(form)) }, c, () => form.reset());
  }
  return (
    <div className="records">
      <div className="box">
        <h4>
          已绑定 · {plan.name} v{plan.version}
        </h4>
        <p>{plan.prompt}</p>
        <div className="inline wrap">
          <select aria-label="绑定方案" value={selected} onChange={(e) => select(e.target.value)}>
            {data.profiles.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name} v{q.version}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => act("assignProfile", { profileId: selected }, c)}
          >
            应用并更新候选
          </button>
        </div>
        <small>
          已确认的事实和业务记录保留。
          {!c.ai
            ? "当前分析已关闭，请先从授权管理开启。"
            : c.cloud
              ? "后续消息将按该业务配置提交方舟分析。"
              : "仅本地规则生效，持续使用方舟请在编辑客户时单独授权。"}
        </small>
      </div>
      {active && (
        <>
          <div className="recipes">
            {defs.map(([k]) => (
              <button key={k} className={k === active[0] ? "active" : ""} onClick={() => K(k)}>
                {k}
              </button>
            ))}
          </div>
          <form key={active[0]} onSubmit={submit}>
            <div className="fields">
              {active[1].map((x) => (
                <label key={x}>
                  {x}
                  <input name={x} maxLength={280} />
                </label>
              ))}
            </div>
            <div className="between">
              <small>人工登记，不触发外发、收付款或自动匹配。</small>
              <button disabled={busy} className="btn primary">
                保存业务记录
              </button>
            </div>
          </form>
        </>
      )}
      <h3>已登记记录</h3>
      {(c.records || []).map((x) => (
        <div key={x.id} className="fact">
          <b>
            {x.kind} · {x.profile}
          </b>
          <small>{new Date(x.at * 1000).toLocaleString("zh-CN")}</small>
          {Object.entries(x.values)
            .filter(([k, v]) => v)
            .map(([k, v]) => (
              <p key={k}>
                {k}　{v}
              </p>
            ))}
        </div>
      ))}
      {!c.records?.length && <small>暂未添加业务记录。</small>}
    </div>
  );
}
