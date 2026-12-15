"""Fictitious records for the isolated walkthrough."""

import secrets

from business import STAGES, deal, new, store, user
from intelligence import sync, task
from sources import add
from storage import now


def seed(t):
    if t.all("user"):
        return
    cfg = t.cfg()
    cfg.update(org="青禾工作室", start=8, end=21, weekends=True)
    t.put("cfg", "main", cfg)
    users = [
        user(t, dict(name=n, role=r, password=secrets.token_hex(16)))
        for n, r in [("林知夏", "主管"), ("陈予安", "销售"), ("周远", "销售")]
    ]
    who = users[0]["id"]
    t.put("cfg", "demo", who)
    rows = [
        (
            "陈嘉宁",
            "清野设计",
            "团队协作版",
            12800,
            2,
            "我们有 12 人，想看团队版报价，预算一万五以内。",
            "我稍后把正式报价和服务清单发给您。",
            "好，麻烦把数据迁移的费用单独列出来。",
            "发送团队版报价与服务清单",
            -18,
            "我方承诺",
        ),
        (
            "周明远",
            "拓维科技",
            "私有部署",
            68000,
            1,
            "希望本月能完成私有化部署，先看看方案。",
            "可以，方便确认一下你们的使用规模吗？",
            "大概 50 人，部署周期需要多久？",
            "回复私有化部署周期",
            14,
            "待回复",
        ),
        (
            "许安然",
            "白屿文化",
            "年度续约",
            9600,
            3,
            "续约今年需要重新审批，别打电话，微信说就行。",
            "没问题，我会整理好材料。",
            "下周有结果了告诉你。",
            "核实年度续约审批进度",
            78,
            "等待复查",
        ),
        (
            "顾言",
            "远桥咨询",
            "产品演示",
            24000,
            2,
            "想了解一下跨部门的数据权限。",
            "我今天下午安排产品演示。",
            "好的，演示时重点看角色权限。",
            "确认演示会议与参会名单",
            132,
            "我方承诺",
        ),
        (
            "沈知意",
            "森川家居",
            "基础版试用",
            3600,
            0,
            "有免费试用吗？",
            "",
            "我们需要五个人一起体验，能开通吗？",
            "回复试用名额与开通方式",
            220,
            "待回复",
        ),
        (
            "陆川",
            "一页建筑",
            "数据迁移服务",
            8400,
            1,
            "需要把现有客户数据一起迁过来。",
            "收到，我先检查文件字段。",
            "",
            "核查历史数据导入范围",
            320,
            "内部核实",
        ),
        (
            "韩若琳",
            "微澜数字",
            "顾问服务",
            16000,
            2,
            "下周再聊服务范围。",
            "好的，到时再确认。",
            "",
            "复查服务范围",
            1520,
            "等待复查",
        ),
        (
            "方启航",
            "映山传媒",
            "专业版",
            18800,
            4,
            "合同已盖章，请查收。",
            "收到，谢谢。",
            "",
            "登记签约结果",
            -300,
            "内部核实",
        ),
        (
            "徐晨",
            "朴素生活",
            "年度服务",
            6800,
            5,
            "预算暂缓，不要再联系。",
            "",
            "",
            "关闭商机",
            -600,
            "内部核实",
        ),
    ]
    for i, (name, org, product, amt, si, m1, m2, m3, title, delta, kind) in enumerate(
        rows
    ):
        c = new(who, name, org, "模拟授权")
        c.update(
            coverage="checked" if i != 5 else "partial",
            created=now() - 86400 * (25 - i),
        )
        x = deal(c, product, amt, STAGES[si])
        x.update(updated=now() - i * 7200, note="已确认范围后再核对报价。")
        if si >= 4:
            x["reason"] = "完成签约" if si == 4 else "预算暂停"
        if i == 0:
            deal(c, "数据迁移", 2600, "需求确认")
        for side, txt, mins in [
            ("customer", m1, 200 + i * 7),
            ("seller", m2, 96 + i),
            ("customer", m3, 40 + i * 3),
        ]:
            if txt:
                add(c, txt, side, now() - mins * 60, hist=True, src="演示会话")
        sync(c, cfg)
        c["job"] = {"status": "演示示例"}
        for j, f in enumerate(c["facts"]):
            if (j == 0 and i in (1, 2, 4, 5)) or (i == 0 and f["field"] == "预算"):
                continue
            f.update(
                status="已确认", value=f["quote"], locked=True, by=who, at=now() - 1800
            )
        if i == 0:
            c.update(
                summary="客户计划为 12 人团队采购协作版，预算 1.5 万元。报价中需单列数据迁移费用。",
                next="把团队版报价和迁移费用分开列示，附上服务清单。",
                draft="您好，团队版报价和服务清单我正在整理，数据迁移的费用会单独列出，方便您对照。",
            )
        ref = c["messages"][1 if kind == "我方承诺" else -1]["id"]
        q = task(c, title, now() + delta * 60, kind, ref, x["id"])
        if i > 6:
            q.update(status="已完成", result=x["reason"], done=now() + delta * 60 - 50)
        store(t, c, who, "建立客户档案")
