"""統計與輔助查詢：GET /api/stats、GET /api/filters、GET /api/health。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from ..services.data import get_games
from ..services.query import build_filters, build_stats

router = APIRouter(tags=["stats"])


@router.get("/stats", summary="儀表板統計")
def stats(games: list[dict[str, Any]] = Depends(get_games)):
    """欄位與口徑同前端 Mock：summary / top_tags / price_dist / rating_scatter，
    free_ratio 為百分比（0–100）。前端連線測試也以 summary 是否存在判斷。"""
    return build_stats(games)


@router.get("/filters", summary="可用篩選選項與筆數")
@router.get("/facets", summary="可用篩選選項與筆數（/filters 別名）", include_in_schema=False)
def filters(games: list[dict[str, Any]] = Depends(get_games)):
    return build_filters(games)


@router.get("/health", summary="健康檢查")
def health(games: list[dict[str, Any]] = Depends(get_games)):
    return {"status": "ok", "total_games": len(games)}
