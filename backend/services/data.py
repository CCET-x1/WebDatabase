"""遊戲資料載入層。

資料來源順序（只讀取，不修改任何既有檔案）：
1. 環境變數 GAMES_DATA_PATH 指定的 JSON 檔（正式部署請用這個，
   指向資料庫匯出的 JSON，後端就不依賴前端的展示快照）。
2. backend/data/games.json（若組員把資料放進後端自己的目錄）。
3. ../frontend/data/mock-games.json（repo 既有的 itch.io 爬取快照，
   讓後端放進 repo 後不需任何設定即可直接啟動展示）。

JSON 格式：遊戲物件陣列，或 {"data": [...]} / {"games": [...]}。
日後改接資料庫時，只需把 load_games() 換成 DB 查詢，
services/query.py 的篩選邏輯不用改。
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from .query import parse_release_date

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = BACKEND_DIR.parent

_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}


class DataUnavailable(Exception):
    """找不到或讀不到遊戲資料檔。"""


def resolve_data_path() -> Path:
    env_path = os.environ.get("GAMES_DATA_PATH", "").strip()
    if env_path:
        path = Path(env_path).expanduser()
        if not path.is_file():
            raise DataUnavailable(f"GAMES_DATA_PATH 指定的檔案不存在：{path}")
        return path
    for candidate in (
        BACKEND_DIR / "data" / "games.json",
        REPO_DIR / "frontend" / "data" / "mock-games.json",
    ):
        if candidate.is_file():
            return candidate
    raise DataUnavailable(
        "找不到遊戲資料：請設定環境變數 GAMES_DATA_PATH，"
        "或把資料放到 backend/data/games.json"
    )


def _normalize(raw: dict[str, Any]) -> dict[str, Any]:
    game = dict(raw)
    authors = game.get("authors")
    game["authors"] = (
        [a for a in authors if isinstance(a, dict) and isinstance(a.get("name"), str)]
        if isinstance(authors, list)
        else []
    )
    if not game.get("developer"):
        game["developer"] = "、".join(a["name"] for a in game["authors"]) or "未知開發者"
    for field_name in ("platforms", "tags", "genres", "languages", "tools"):
        value = game.get(field_name)
        game[field_name] = (
            [v for v in value if isinstance(v, str)] if isinstance(value, list) else []
        )
    price = game.get("price")
    if game.get("price_type") not in ("free", "pwyw", "fixed", "unknown"):
        game["price_type"] = (
            "free" if price == 0 else "fixed" if isinstance(price, (int, float)) and price > 0
            else "unknown"
        )
    game["currency"] = str(game.get("currency") or "USD").upper()
    released = parse_release_date(game.get("release_date"))
    game["release_date"] = released.isoformat() if released else None
    game["is_collected"] = bool(game.get("is_collected"))
    game["is_followed"] = bool(game.get("is_followed"))
    return game


def load_games() -> list[dict[str, Any]]:
    path = resolve_data_path()
    mtime = path.stat().st_mtime
    cached = _cache.get(str(path))
    if cached and cached[0] == mtime:
        return cached[1]
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DataUnavailable(f"遊戲資料讀取失敗（{path}）：{exc}") from exc
    if isinstance(payload, dict):
        payload = payload.get("data") or payload.get("games") or []
    if not isinstance(payload, list):
        raise DataUnavailable(f"遊戲資料格式不符（{path}）：應為遊戲物件陣列")
    games = [_normalize(g) for g in payload if isinstance(g, dict)]
    _cache[str(path)] = (mtime, games)
    return games


def get_games() -> list[dict[str, Any]]:
    """FastAPI dependency；測試可用 dependency_overrides 換成固定資料。"""
    return load_games()
