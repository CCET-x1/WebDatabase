"""遊戲查詢 API：GET /api/games、GET /api/games/{game_id}。

相容性（不改變既有前端程式即可切換 Live API）：
- 未帶 page / page_size / limit 時，依 API_SPEC.md 回傳純陣列（全部符合者）。
- 有帶分頁參數時，回傳 {"data": [...], "pagination": {...}}，
  前端 api.js 的分頁探測邏輯可直接使用。
- 既有參數 keyword / tags / platforms / max_price / min_rating / sort_by
  語意與前端 Mock 完全一致；其餘為新增的多條件篩選，前端不送也不受影響。
"""

from __future__ import annotations

from datetime import date
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..services.data import get_games
from ..services.query import SORT_OPTIONS, GameQuery, paginate, parse_multi, query_games

router = APIRouter(tags=["games"])

MatchMode = Query(default=None, pattern="^(any|all)$",
                  description="any=任一符合（OR），all=全部符合（AND）")


def _bad_request(message: str) -> HTTPException:
    return HTTPException(status_code=400, detail=message)


@router.get("/games", summary="遊戲多條件查詢")
def list_games(
    keyword: Optional[str] = Query(default=None, description="關鍵字：標題/開發者/描述/標籤部分比對"),
    developer: Optional[str] = Query(default=None, description="開發者名稱部分比對"),
    tags: Optional[list[str]] = Query(default=None, description="標籤，逗號分隔或重複參數；預設 AND"),
    tags_match: Optional[str] = MatchMode,
    platforms: Optional[list[str]] = Query(default=None, description="平台，逗號分隔；預設 OR"),
    platforms_match: Optional[str] = MatchMode,
    languages: Optional[list[str]] = Query(default=None, description="語言，逗號分隔；預設 OR"),
    languages_match: Optional[str] = MatchMode,
    genres: Optional[list[str]] = Query(default=None, description="類型，逗號分隔；預設 AND"),
    genres_match: Optional[str] = MatchMode,
    tools: Optional[list[str]] = Query(default=None, description="開發工具，逗號分隔；預設 OR"),
    tools_match: Optional[str] = MatchMode,
    status: Optional[list[str]] = Query(default=None, description="狀態，如 Released,Prototype"),
    price_type: Optional[list[str]] = Query(default=None, description="free / pwyw / fixed / unknown"),
    currency: Optional[list[str]] = Query(default=None, description="幣別，如 USD,EUR"),
    min_price: Optional[float] = Query(default=None, ge=0, description="最低價格（含）"),
    max_price: Optional[float] = Query(default=None, ge=0, description="最高價格（含）"),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5, description="最低評分（含）；0 視為未設定"),
    max_rating: Optional[float] = Query(default=None, ge=0, le=5, description="最高評分（含）"),
    min_rating_count: Optional[int] = Query(default=None, ge=0, description="最少評分人數（含）"),
    max_rating_count: Optional[int] = Query(default=None, ge=0, description="最多評分人數（含）"),
    release_from: Optional[date] = Query(default=None, description="發行日起（含），YYYY-MM-DD"),
    release_to: Optional[date] = Query(default=None, description="發行日迄（含），YYYY-MM-DD"),
    sort_by: str = Query(default="rating_desc", description=f"排序：{', '.join(SORT_OPTIONS)}"),
    page: Optional[int] = Query(default=None, ge=1, description="頁碼（從 1 開始）；帶分頁參數才回分頁物件"),
    page_size: Optional[int] = Query(default=None, ge=1, le=100, description="每頁筆數，預設 20，上限 100"),
    limit: Optional[int] = Query(default=None, ge=1, le=100, description="page_size 的別名"),
    games: list[dict[str, Any]] = Depends(get_games),
):
    if sort_by not in SORT_OPTIONS:
        raise _bad_request(f"不支援的 sort_by：{sort_by}（可用：{', '.join(SORT_OPTIONS)}）")
    if min_price is not None and max_price is not None and min_price > max_price:
        raise _bad_request("min_price 不可大於 max_price")
    if min_rating is not None and max_rating is not None and min_rating > max_rating:
        raise _bad_request("min_rating 不可大於 max_rating")
    if (min_rating_count is not None and max_rating_count is not None
            and min_rating_count > max_rating_count):
        raise _bad_request("min_rating_count 不可大於 max_rating_count")
    if release_from is not None and release_to is not None and release_from > release_to:
        raise _bad_request("release_from 不可晚於 release_to")

    query = GameQuery(
        keyword=keyword.strip() if keyword and keyword.strip() else None,
        developer=developer.strip() if developer and developer.strip() else None,
        tags=parse_multi(tags), tags_match=tags_match or "all",
        platforms=parse_multi(platforms), platforms_match=platforms_match or "any",
        languages=parse_multi(languages), languages_match=languages_match or "any",
        genres=parse_multi(genres), genres_match=genres_match or "all",
        tools=parse_multi(tools), tools_match=tools_match or "any",
        status=parse_multi(status),
        price_type=parse_multi(price_type),
        currency=[c.upper() for c in parse_multi(currency)],
        min_price=min_price, max_price=max_price,
        min_rating=min_rating, max_rating=max_rating,
        min_rating_count=min_rating_count, max_rating_count=max_rating_count,
        release_from=release_from, release_to=release_to,
        sort_by=sort_by,
    )
    result = query_games(games, query)

    if page is None and page_size is None and limit is None:
        return result  # API_SPEC.md 既有契約：純陣列
    return paginate(result, page or 1, page_size or limit or 20)


@router.get("/games/{game_id}", summary="單一遊戲詳細資料")
def get_game(game_id: int, games: list[dict[str, Any]] = Depends(get_games)):
    for game in games:
        if game.get("game_id") == game_id:
            return game
    raise HTTPException(
        status_code=404,
        detail={"code": "GAME_NOT_FOUND", "message": "找不到指定遊戲",
                "details": {"game_id": game_id}},
    )
