"""假使用者狀態管理與遊戲推薦引擎。

支援兩種推薦策略（自動偵測）：
1. 預訓練語意向量（Cosine Similarity）：讀取 backend/data/game_embeddings.json
2. 標籤重疊度（Jaccard Similarity）：若無向量檔則自動降級，確保可隨時啟動展示
"""

from __future__ import annotations

import json
import math
from copy import deepcopy
from pathlib import Path
from threading import Lock
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
USERS_PATH = BACKEND_DIR / "data" / "mock_users.json"
EMBEDDINGS_PATH = BACKEND_DIR / "data" / "game_embeddings.json"

_users_state: dict[int, dict[str, Any]] | None = None
_users_lock = Lock()
_embeddings_cache: dict[str, list[float]] | None = None
_embeddings_mtime: float | None = None


def _load_embeddings() -> dict[str, list[float]]:
    global _embeddings_cache, _embeddings_mtime
    try:
        mtime = EMBEDDINGS_PATH.stat().st_mtime
        if _embeddings_cache is not None and _embeddings_mtime == mtime:
            return _embeddings_cache
        raw = json.loads(EMBEDDINGS_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            vectors = {
                key: vector for key, vector in raw.items()
                if isinstance(vector, list) and vector
                and all(type(value) in (float, int) and math.isfinite(value) for value in vector)
                and any(vector)
            }
            _embeddings_cache = vectors
            _embeddings_mtime = mtime
            return vectors
    except (OSError, json.JSONDecodeError):
        pass
    return {}


def _init_users(games: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    global _users_state
    if _users_state is not None:
        return _users_state

    state: dict[int, dict[str, Any]] = {}
    if not USERS_PATH.is_file():
        _users_state = state
        return state

    raw_users = json.loads(USERS_PATH.read_text(encoding="utf-8"))
    valid_ids = {g["game_id"] for g in games}

    for u in raw_users:
        uid = int(u["user_id"])
        collected = {gid for gid in u.get("collected_game_ids", []) if gid in valid_ids}
        followed = {gid for gid in u.get("followed_game_ids", []) if gid in valid_ids}
        preferred = [str(t) for t in u.get("preferred_tags", [])]

        # 防呆：若初始收藏不足 3 款，依 preferred_tags 自動從現有遊戲庫挑選出幾款代表作
        if len(collected) < 3 and preferred:
            pref_lower = {t.lower() for t in preferred}
            scored = []
            for g in games:
                gid = g["game_id"]
                if gid in collected:
                    continue
                g_tags = {t.lower() for t in g.get("tags", [])} | {t.lower() for t in g.get("genres", [])}
                overlap = len(pref_lower & g_tags)
                if overlap > 0:
                    scored.append((overlap, g.get("rating") or 0, g.get("rating_count") or 0, gid))
            scored.sort(reverse=True)
            for _o, _r, _rc, gid in scored[: max(0, 3 - len(collected))]:
                collected.add(gid)

        state[uid] = {
            "user_id": uid,
            "username": u.get("username", f"user_{uid}"),
            "display_name": u.get("display_name", f"展示帳號 {uid}"),
            "bio": u.get("bio", ""),
            "preferred_tags": preferred,
            "collected_game_ids": collected,
            "followed_game_ids": followed,
        }

    _users_state = state
    return state


def list_users(games: list[dict[str, Any]]) -> list[dict[str, Any]]:
    with _users_lock:
        users = deepcopy(_init_users(games))
    return [
        {
            "user_id": u["user_id"],
            "username": u["username"],
            "display_name": u["display_name"],
            "bio": u["bio"],
            "preferred_tags": u["preferred_tags"],
            "collected_count": len(u["collected_game_ids"]),
            "followed_count": len(u["followed_game_ids"]),
        }
        for u in users.values()
    ]


def get_user(user_id: int, games: list[dict[str, Any]]) -> dict[str, Any] | None:
    with _users_lock:
        return deepcopy(_init_users(games).get(user_id))


def get_user_collections(user_id: int, games: list[dict[str, Any]]) -> list[dict[str, Any]] | None:
    user = get_user(user_id, games)
    if not user:
        return None
    collected = user["collected_game_ids"]
    followed = user["followed_game_ids"]
    target_ids = collected | followed

    results = []
    for g in games:
        gid = g["game_id"]
        if gid in target_ids:
            item = dict(g)
            item["is_collected"] = gid in collected
            item["is_followed"] = gid in followed
            results.append(item)
    return results


def toggle_user_action(
    user_id: int,
    game_id: int,
    action: str,
    games: list[dict[str, Any]],
) -> dict[str, Any] | None:
    with _users_lock:
        user = _init_users(games).get(user_id)
        if not user:
            return None

        target_set = user["collected_game_ids"] if action == "collect" else user["followed_game_ids"]
        added = game_id not in target_set
        if added:
            target_set.add(game_id)
        else:
            target_set.remove(game_id)
        is_collected = game_id in user["collected_game_ids"]
        is_followed = game_id in user["followed_game_ids"]

    if action == "collect":
        message = "已加入收藏" if added else "已取消收藏"
    else:
        message = "已追蹤遊戲" if added else "已取消追蹤"

    return {
        "game_id": game_id,
        "is_collected": is_collected,
        "is_followed": is_followed,
        "message": message,
    }


def _cosine_similarity(v1: list[float], v2: list[float]) -> float:
    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))
    if norm1 == 0.0 or norm2 == 0.0:
        return 0.0
    return dot / (norm1 * norm2)


def get_recommendations(
    user_id: int,
    games: list[dict[str, Any]],
    limit: int = 12,
) -> list[dict[str, Any]] | None:
    user = get_user(user_id, games)
    if not user:
        return None

    collected_ids = user["collected_game_ids"]
    followed_ids = user["followed_game_ids"]
    game_map = {g["game_id"]: g for g in games}

    # 收集使用者偏好標籤（供顯示 matched_tags）
    user_tags_lower: dict[str, str] = {}
    for gid in sorted(collected_ids):
        g = game_map.get(gid)
        if not g:
            continue
        for t in g.get("tags", []):
            user_tags_lower.setdefault(t.lower(), t)
    if not user_tags_lower:
        for t in user.get("preferred_tags", []):
            user_tags_lower.setdefault(t.lower(), t)

    # 檢查是否有預計算 Embedding
    embeddings = _load_embeddings()
    user_vec: list[float] | None = None
    if embeddings and collected_ids:
        vectors = [embeddings[str(gid)] for gid in sorted(collected_ids) if str(gid) in embeddings]
        if vectors:
            dimension = len(vectors[0])
            compatible = [vector for vector in vectors if len(vector) == dimension]
            user_vec = [sum(column) / len(compatible) for column in zip(*compatible)]

    candidates: list[tuple[float, dict[str, Any]]] = []
    for g in games:
        gid = g["game_id"]
        if gid in collected_ids:
            continue

        g_tags = g.get("tags", [])
        g_tags_lower = {t.lower() for t in g_tags}
        matched_tags = [user_tags_lower[tag] for tag in sorted(g_tags_lower & user_tags_lower.keys())]
        game_vec = embeddings.get(str(gid))

        if user_vec and any(user_vec) and game_vec and len(game_vec) == len(user_vec):
            sort_score = _cosine_similarity(user_vec, game_vec)
            mode = "embedding_cosine"
        else:
            union_size = len(user_tags_lower) + len(g_tags_lower) - len(matched_tags)
            sort_score = len(matched_tags) / union_size if union_size else 0.0
            mode = "tag_jaccard"

        item = dict(g)
        item["is_collected"] = False
        item["is_followed"] = gid in followed_ids
        item["matched_tags"] = matched_tags
        item["match_score"] = len(matched_tags)
        item["similarity_score"] = round(sort_score, 4)
        item["recommend_mode"] = mode

        candidates.append((sort_score, item))

    candidates.sort(key=lambda pair: (pair[0], pair[1].get("match_score", 0), pair[1].get("rating") or 0), reverse=True)
    return [item for _score, item in candidates[:limit]]
