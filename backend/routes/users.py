"""假使用者、收藏切換與個人推薦 API 路由。"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from ..services import recommender
from ..services.data import get_games

router = APIRouter(tags=["users"])


class CollectionToggleBody(BaseModel):
    game_id: int
    action: Literal["collect", "follow"]


@router.get("/users")
def list_demo_users(games: list[dict] = Depends(get_games)):
    """取得展示用假使用者清單，方便前端切換帳號 Demo。"""
    return recommender.list_users(games)


@router.get("/users/{user_id}/collections")
def get_collections(user_id: int, games: list[dict] = Depends(get_games)):
    """取得指定假使用者的收藏與追蹤清單。"""
    results = recommender.get_user_collections(user_id, games)
    if results is None:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "找不到指定使用者",
                "details": {"user_id": user_id},
            },
        )
    return results


@router.post("/users/{user_id}/collections")
def toggle_collection(
    user_id: int,
    body: CollectionToggleBody,
    games: list[dict] = Depends(get_games),
):
    """切換指定假使用者的收藏或追蹤狀態（存在記憶體，重啟後重置）。"""
    if not any(g["game_id"] == body.game_id for g in games):
        raise HTTPException(
            status_code=404,
            detail={
                "code": "GAME_NOT_FOUND",
                "message": "找不到指定遊戲",
                "details": {"game_id": body.game_id},
            },
        )
    result = recommender.toggle_user_action(user_id, body.game_id, body.action, games)
    if result is None:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "找不到指定使用者",
                "details": {"user_id": user_id},
            },
        )
    return result


@router.get("/users/{user_id}/recommendations")
def get_user_recommendations(
    user_id: int,
    limit: int = Query(12, ge=1, le=50, description="最多回傳推薦筆數"),
    games: list[dict] = Depends(get_games),
):
    """取得猜你喜歡推薦清單（優先使用預訓練向量餘弦相似度，無向量檔時自動降級為標籤相似度）。"""
    results = recommender.get_recommendations(user_id, games, limit=limit)
    if results is None:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "找不到指定使用者",
                "details": {"user_id": user_id},
            },
        )
    return results
