"""遊戲多條件查詢的純函式邏輯（不依賴 FastAPI，可獨立測試）。

篩選語意與現有前端 Mock 模式及 API_SPEC.md 對齊：
- 不同條件之間一律 AND（全部都要符合）。
- tags / genres：預設 AND（需全部包含），可用 *_match=any 改成 OR。
- platforms / languages / tools / status / price_type / currency：預設 OR
  （任一符合），清單型可用 *_match=all 改成 AND。
- keyword：title / developer / authors / description / tags 部分比對，不分大小寫。
- 價格上下限：未指定 currency 時只比 USD（與前端價格區間一致，不同幣別
  不直接比較）；有指定 currency 時，上下限套用到所選幣別。
- price / rating 為 null 時，凡是設了對應上下限就排除（未知值不假裝符合）。
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime
from math import ceil
from typing import Any, Iterable, Optional

Game = dict[str, Any]

SORT_OPTIONS = (
    "rating_desc",        # 評分高到低（預設，同分以評分人數多者優先）
    "rating_asc",         # 評分低到高
    "popularity_desc",    # 評分人數多到少
    "rating_count_asc",   # 評分人數少到多
    "price_asc",          # 價格低到高（可比較幣別優先，其餘排最後）
    "price_desc",         # 價格高到低（同上）
    "newest",             # game_id 大到小（與前端 Mock 一致）
    "title_asc",
    "title_desc",
    "release_date_desc",  # 發行日新到舊，null 排最後
    "release_date_asc",
)


@dataclass
class GameQuery:
    keyword: Optional[str] = None
    developer: Optional[str] = None
    tags: list[str] = field(default_factory=list)
    tags_match: str = "all"
    platforms: list[str] = field(default_factory=list)
    platforms_match: str = "any"
    languages: list[str] = field(default_factory=list)
    languages_match: str = "any"
    genres: list[str] = field(default_factory=list)
    genres_match: str = "all"
    tools: list[str] = field(default_factory=list)
    tools_match: str = "any"
    status: list[str] = field(default_factory=list)
    price_type: list[str] = field(default_factory=list)
    currency: list[str] = field(default_factory=list)
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    min_rating: Optional[float] = None
    max_rating: Optional[float] = None
    min_rating_count: Optional[int] = None
    max_rating_count: Optional[int] = None
    release_from: Optional[date] = None
    release_to: Optional[date] = None
    sort_by: str = "rating_desc"


def parse_multi(values: Optional[Iterable[str]]) -> list[str]:
    """把 ['Horror,Romance'] 或 ['Horror', 'Romance'] 正規化成清單。

    去空白、去空值、不分大小寫去重（保留第一次出現的寫法）。
    """
    result: list[str] = []
    seen: set[str] = set()
    for value in values or []:
        for part in str(value).split(","):
            item = part.strip()
            if item and item.casefold() not in seen:
                seen.add(item.casefold())
                result.append(item)
    return result


def parse_release_date(value: Any) -> Optional[date]:
    """接受 'YYYY-MM-DD' 與完整 ISO 時間字串，其餘回 None。"""
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        pass
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _fold_set(values: Iterable[Any]) -> set[str]:
    return {str(v).casefold() for v in values if isinstance(v, str) and v.strip()}


def _match_list(game_values: Any, wanted: list[str], mode: str) -> bool:
    if not wanted:
        return True
    have = _fold_set(game_values if isinstance(game_values, list) else [])
    need = _fold_set(wanted)
    return need <= have if mode == "all" else bool(need & have)


def _match_scalar(value: Any, wanted: list[str]) -> bool:
    if not wanted:
        return True
    return isinstance(value, str) and value.casefold() in _fold_set(wanted)


def _within(value: Any, low: Optional[float], high: Optional[float]) -> bool:
    if low is None and high is None:
        return True
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    return (low is None or value >= low) and (high is None or value <= high)


def _matches_keyword(game: Game, keyword: str) -> bool:
    kw = keyword.casefold()
    authors = game.get("authors") or []
    haystacks = [
        game.get("title") or "",
        game.get("developer") or "",
        game.get("description") or "",
        *[a.get("name", "") for a in authors if isinstance(a, dict)],
        *[t for t in (game.get("tags") or []) if isinstance(t, str)],
    ]
    return any(kw in str(h).casefold() for h in haystacks)


def _matches_developer(game: Game, developer: str) -> bool:
    needle = developer.casefold()
    authors = game.get("authors") or []
    names = [game.get("developer") or ""]
    names += [a.get("name", "") for a in authors if isinstance(a, dict)]
    return any(needle in str(n).casefold() for n in names)


def matches(game: Game, query: GameQuery) -> bool:
    if query.keyword and not _matches_keyword(game, query.keyword):
        return False
    if query.developer and not _matches_developer(game, query.developer):
        return False
    if not _match_list(game.get("tags"), query.tags, query.tags_match):
        return False
    if not _match_list(game.get("platforms"), query.platforms, query.platforms_match):
        return False
    if not _match_list(game.get("languages"), query.languages, query.languages_match):
        return False
    if not _match_list(game.get("genres"), query.genres, query.genres_match):
        return False
    if not _match_list(game.get("tools"), query.tools, query.tools_match):
        return False
    if not _match_scalar(game.get("status"), query.status):
        return False
    if not _match_scalar(game.get("price_type"), query.price_type):
        return False
    if not _match_scalar(game.get("currency"), query.currency):
        return False

    # 價格：有上下限時，未指定幣別只比 USD；指定幣別則比所選幣別。
    if query.min_price is not None or query.max_price is not None:
        allowed = _fold_set(query.currency) if query.currency else {"usd"}
        if str(game.get("currency") or "USD").casefold() not in allowed:
            return False
        if not _within(game.get("price"), query.min_price, query.max_price):
            return False

    # min_rating=0 視為未設定（與前端一致，含未知評分）。
    min_rating = query.min_rating if query.min_rating and query.min_rating > 0 else None
    if not _within(game.get("rating"), min_rating, query.max_rating):
        return False
    if not _within(game.get("rating_count"), query.min_rating_count, query.max_rating_count):
        return False

    if query.release_from is not None or query.release_to is not None:
        released = parse_release_date(game.get("release_date"))
        if released is None:
            return False
        if query.release_from and released < query.release_from:
            return False
        if query.release_to and released > query.release_to:
            return False
    return True


def _game_id(game: Game) -> float:
    value = game.get("game_id")
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else float("inf")


def sort_games(games: list[Game], sort_by: str, comparable_currency: str = "USD") -> list[Game]:
    """穩定排序：先以 game_id 升冪為底，null / 不可比較者一律排最後。"""
    ordered = sorted(games, key=_game_id)

    def split(predicate) -> tuple[list[Game], list[Game]]:
        yes = [g for g in ordered if predicate(g)]
        no = [g for g in ordered if not predicate(g)]
        return yes, no

    def num(game: Game, key: str) -> Optional[float]:
        value = game.get(key)
        return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None

    if sort_by in ("rating_desc", "rating_asc"):
        rated, unrated = split(lambda g: num(g, "rating") is not None)
        rated.sort(
            key=lambda g: (num(g, "rating"), num(g, "rating_count") or 0),
            reverse=(sort_by == "rating_desc"),
        )
        return rated + unrated
    if sort_by in ("popularity_desc", "rating_count_asc"):
        counted, rest = split(lambda g: num(g, "rating_count") is not None)
        counted.sort(
            key=lambda g: (num(g, "rating_count"), num(g, "rating") or 0),
            reverse=(sort_by == "popularity_desc"),
        )
        return counted + rest
    if sort_by in ("price_asc", "price_desc"):
        def comparable(g: Game) -> bool:
            return (
                num(g, "price") is not None
                and str(g.get("currency") or "USD").casefold() == comparable_currency.casefold()
            )

        priced, rest = split(comparable)
        priced.sort(key=lambda g: num(g, "price"), reverse=(sort_by == "price_desc"))
        return priced + rest
    if sort_by == "newest":
        return sorted(ordered, key=_game_id, reverse=True)
    if sort_by in ("title_asc", "title_desc"):
        return sorted(
            ordered,
            key=lambda g: str(g.get("title") or "").casefold(),
            reverse=(sort_by == "title_desc"),
        )
    if sort_by in ("release_date_desc", "release_date_asc"):
        dated, undated = split(lambda g: parse_release_date(g.get("release_date")) is not None)
        dated.sort(
            key=lambda g: parse_release_date(g.get("release_date")),
            reverse=(sort_by == "release_date_desc"),
        )
        return dated + undated
    raise ValueError(f"不支援的 sort_by：{sort_by}（可用：{', '.join(SORT_OPTIONS)}）")


def query_games(games: list[Game], query: GameQuery) -> list[Game]:
    if query.sort_by not in SORT_OPTIONS:
        raise ValueError(f"不支援的 sort_by：{query.sort_by}（可用：{', '.join(SORT_OPTIONS)}）")
    comparable = query.currency[0] if len(query.currency) == 1 else "USD"
    return sort_games([g for g in games if matches(g, query)], query.sort_by, comparable)


def paginate(games: list[Game], page: int, page_size: int) -> dict[str, Any]:
    total = len(games)
    start = (page - 1) * page_size
    return {
        "data": games[start : start + page_size],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": ceil(total / page_size) if total else 0,
        },
    }


def build_stats(games: list[Game]) -> dict[str, Any]:
    """儀表板統計，欄位與計算口徑與前端 Mock buildMockStats 一致。"""
    tag_counts: Counter[str] = Counter()
    price_counts = [0] * 7
    rated: list[Game] = []
    for game in games:
        for tag in set(game.get("tags") or []):
            if isinstance(tag, str):
                tag_counts[tag] += 1
        if isinstance(game.get("rating"), (int, float)):
            rated.append(game)
        price, price_type = game.get("price"), game.get("price_type")
        if price_type == "free":
            index = 0
        elif price_type == "pwyw":
            index = 1
        elif not isinstance(price, (int, float)):
            index = 5
        elif str(game.get("currency") or "USD").upper() != "USD":
            index = 6
        elif price <= 5:
            index = 2
        elif price <= 15:
            index = 3
        else:
            index = 4
        price_counts[index] += 1

    top_tags = sorted(tag_counts.items(), key=lambda kv: (-kv[1], kv[0].casefold()))[:10]
    total = len(games)
    return {
        "summary": {
            "total_games": total,
            # 百分比 0–100（與前端 Mock 一致，不是 0–1）
            "free_ratio": price_counts[0] * 100 / total if total else 0,
            "avg_rating": (
                sum(g["rating"] for g in rated) / len(rated) if rated else None
            ),
            "total_tags": len(tag_counts),
        },
        "top_tags": {
            "labels": [tag for tag, _ in top_tags],
            "counts": [count for _, count in top_tags],
        },
        "price_dist": {
            "labels": ["完全免費", "隨喜付費", "USD $5 以下", "USD $5～$15",
                       "USD $15 以上", "未知價格", "其他幣別"],
            "counts": price_counts,
        },
        "rating_scatter": [
            {
                "game_id": g.get("game_id"),
                "x": g.get("rating_count"),
                "y": g.get("rating"),
                "title": g.get("title"),
            }
            for g in rated
        ],
    }


def _facet_counts(games: list[Game], field_name: str, *, is_list: bool) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    for game in games:
        values = game.get(field_name)
        if is_list:
            values = set(values) if isinstance(values, list) else set()
        else:
            values = {values} if isinstance(values, str) and values else set()
        for value in values:
            if isinstance(value, str) and value:
                counts[value] += 1
    return [
        {"value": value, "count": count}
        for value, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0].casefold()))
    ]


def build_filters(games: list[Game]) -> dict[str, Any]:
    """篩選選項清單（含每項命中筆數），供前端選單或 API 使用者查可用值。"""
    prices = [g["price"] for g in games if isinstance(g.get("price"), (int, float))]
    ratings = [g["rating"] for g in games if isinstance(g.get("rating"), (int, float))]
    return {
        "total_games": len(games),
        "tags": _facet_counts(games, "tags", is_list=True),
        "platforms": _facet_counts(games, "platforms", is_list=True),
        "languages": _facet_counts(games, "languages", is_list=True),
        "genres": _facet_counts(games, "genres", is_list=True),
        "tools": _facet_counts(games, "tools", is_list=True),
        "status": _facet_counts(games, "status", is_list=False),
        "price_type": _facet_counts(games, "price_type", is_list=False),
        "currency": _facet_counts(games, "currency", is_list=False),
        "price_range": {"min": min(prices) if prices else None,
                        "max": max(prices) if prices else None},
        "rating_range": {"min": min(ratings) if ratings else None,
                         "max": max(ratings) if ratings else None},
        "sort_options": list(SORT_OPTIONS),
    }
