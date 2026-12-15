"""Beijing Ark general text models, docs/ark/model-list, 2026-12-15."""

import re

DEFAULT = "doubao-seed-2-1-lite-260915"
MODELS = {
    DEFAULT: "豆包 Seed 2.1 Lite · 260915",
    "doubao-seed-2-1-pro-260915": "豆包 Seed 2.1 Pro · 260915",
    "doubao-seed-2-1-turbo-260628": "豆包 Seed 2.1 Turbo · 260628",
    "doubao-seed-evolving": "豆包 Seed Evolving",
    "deepseek-v4-1-flash-261017": "DeepSeek V4.1 Flash · 261017",
    "deepseek-v4-pro-ga-260813": "DeepSeek V4 Pro GA · 260813",
    "glm-5-4-261123": "GLM 5.4 · 261123",
    "kimi-k3-1-pro-261024": "Kimi K3.1 Pro · 261024",
    "doubao-seed-2-1-pro-260628": "豆包 Seed 2.1 Pro · 260628",
    "doubao-seed-2-0-lite-260428": "豆包 Seed 2.0 Lite · 260428",
    "doubao-seed-2-0-mini-260428": "豆包 Seed 2.0 Mini · 260428",
    "deepseek-v4-1-flash-260910": "DeepSeek V4.1 Flash · 260910",
    "deepseek-v4-1-flash-economy-261017": "DeepSeek V4.1 Flash Economy · 261017",
    "deepseek-v4-flash-ga-260731": "DeepSeek V4 Flash GA · 260731",
    "glm-5-3-flash-260828": "GLM 5.3 Flash · 260828",
    "glm-5-2-260617": "GLM 5.2 · 260617",
}


def valid_model(value):
    return isinstance(value, str) and (
        value in MODELS
        or bool(re.fullmatch(r"ep-[a-zA-Z0-9][a-zA-Z0-9-]{3,90}", value))
    )
