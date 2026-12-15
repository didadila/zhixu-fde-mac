"""A local reminder record is keyed by task, owner, deadline and urgency."""

from storage import now


def tick(db):
    with db.tx() as t:
        ts = now()
        for c in t.all("client"):
            if not c["consent"]:
                continue
            for item in c["tasks"]:
                delta = item["due"] - ts
                if item["status"] != "待办" or delta > 1800:
                    continue
                level = "已逾期" if delta <= 0 else "即将到期"
                key = ":".join([item["id"], item["owner"], str(item["due"]), level])
                if t.get("alert", key):
                    continue
                t.put(
                    "alert",
                    key,
                    dict(
                        client=c["id"],
                        task=item["id"],
                        owner=item["owner"],
                        at=ts,
                        due=item["due"],
                        level=level,
                    ),
                )
