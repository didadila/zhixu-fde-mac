"""One source of truth for navigation and action scopes."""

from storage import require

ROLES = ["销售", "内容运营", "实施工程师", "运维", "主管"]
SALES = {"主管", "销售"}
BUILD = {"主管", "实施工程师"}
CONTENT = {"主管", "内容运营"}
OPS = {"主管", "实施工程师", "运维"}
PAGES = {
    "主管": [0, 1, 2, 5, 6, 10, 11, 3, 4, 8, 9, 7, 12],
    "销售": [0, 1, 2, 6, 10, 11, 3],
    "内容运营": [5, 10],
    "实施工程师": [12, 4, 6, 8, 9, 10, 7, 11],
    "运维": [11, 7, 3],
}
SOLO = {"主管": [5, 4, 3], "内容运营": [5], "销售": [5], "运维": [3], "实施工程师": [4]}


def pages(role, content=False):
    return (SOLO if content else PAGES)[role]


def check(ok):
    require(ok, "当前角色没有此权限", 403)


# Optional surfaces are bounded. Core pages and data boundaries cannot be granted by an editor.
OPTIONAL = {
    "销售": [5, 6, 10, 11],
    "实施工程师": [6, 7, 8, 9, 10, 11],
    "运维": [7],
    "内容运营": [10],
}


def panels(t, role, content=False):
    if content or role not in OPTIONAL:
        return pages(role, content)
    core = pages(role)
    selected = t.get("fdePanels", role, core)
    return [i for i in core if i not in OPTIONAL[role] or i in selected] + (
        [5] if role == "销售" and 5 in selected else []
    )
