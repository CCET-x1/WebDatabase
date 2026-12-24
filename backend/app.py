"""itch.io 獨立遊戲數據系統 — 後端查詢 API 入口（FastAPI）。

啟動（在 repo 根目錄）：
    pip install -r backend/requirements.txt
    uvicorn backend.app:app --host 127.0.0.1 --port 8000
或：
    python -m backend.app

文件：http://127.0.0.1:8000/docs
"""

from __future__ import annotations

import os

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .routes import games as games_routes
from .routes import stats as stats_routes
from .services.data import DataUnavailable

DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5500",
    "http://localhost:5500",
    "https://ccet-x1.github.io",
]

app = FastAPI(
    title="itch.io 獨立遊戲查詢 API",
    description="多條件篩選（標籤、價格、平台、評分、語言、類型、工具、狀態…）、"
                "排序、分頁、統計。契約見 repo 的 API_SPEC.md。",
    version="1.0.0",
)

_cors_env = os.environ.get("CORS_ORIGINS", "").strip()
app.add_middleware(
    CORSMiddleware,
    allow_origins=(
        [o.strip() for o in _cors_env.split(",") if o.strip()]
        if _cors_env else DEFAULT_CORS_ORIGINS
    ),
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)

app.include_router(games_routes.router, prefix="/api")
app.include_router(stats_routes.router, prefix="/api")

# 展示帳號共用記憶體狀態，僅在本機或私有展示環境明確啟用。
if os.environ.get("ENABLE_DEMO_USER_API") == "1":
    from .routes import users as users_routes

    app.include_router(users_routes.router, prefix="/api")


def _error_response(status_code: int, code: str, message: str, details=None) -> JSONResponse:
    # API_SPEC.md 錯誤格式為 {success, error:{code,message,details}}；
    # 另附頂層 message / detail，讓現有前端 fetchApi 能直接讀到訊息。
    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "message": message,
            "detail": message,
            "error": {"code": code, "message": message, "details": details or {}},
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException):
    detail = exc.detail
    if isinstance(detail, dict):
        return _error_response(
            exc.status_code,
            str(detail.get("code", "HTTP_ERROR")),
            str(detail.get("message", "請求失敗")),
            detail.get("details"),
        )
    code = {400: "BAD_REQUEST", 404: "NOT_FOUND", 503: "SERVICE_UNAVAILABLE"}.get(
        exc.status_code, "HTTP_ERROR")
    return _error_response(exc.status_code, code, str(detail))


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    # API_SPEC.md：參數驗證失敗回 400（FastAPI 預設 422，這裡對齊規格）。
    errors = [
        {"loc": [str(p) for p in e["loc"]], "msg": e["msg"], "type": e["type"]}
        for e in exc.errors()
    ]
    first = errors[0]["msg"] if errors else "參數格式錯誤"
    return _error_response(400, "VALIDATION_ERROR", f"參數格式錯誤：{first}",
                           {"errors": errors})


@app.exception_handler(DataUnavailable)
async def data_unavailable_handler(_request: Request, exc: DataUnavailable):
    return _error_response(503, "DATA_UNAVAILABLE", str(exc))


@app.get("/", include_in_schema=False)
def root():
    return {
        "service": "itch.io 獨立遊戲查詢 API",
        "docs": "/docs",
        "endpoints": ["/api/games", "/api/games/{game_id}", "/api/stats",
                      "/api/filters", "/api/health"],
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.app:app",
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
    )
