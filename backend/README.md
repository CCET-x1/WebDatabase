# 後端查詢 API（成員 3）

FastAPI 提供公開搜尋、篩選與統計，也包含可在本機啟用的展示帳號與推薦 API。對接格式見 [API 規格](../API_SPEC.md)。

## 啟動

在 repo 根目錄執行：

```bash
pip install -r backend/requirements.txt
uvicorn backend.app:app --host 127.0.0.1 --port 8000
# 或 python -m backend.app
```

- API 文件（Swagger）：http://127.0.0.1:8000/docs
- 前端連線設定填 `http://127.0.0.1:8000`，切換 Live API 即可（不需改前端程式）。
- CORS 預設允許本機前端（3000 / 5500）與 `https://ccet-x1.github.io`；
  其他來源用環境變數 `CORS_ORIGINS`（逗號分隔）覆蓋。GitHub Pages 是 HTTPS，
  正式展示時後端也要部署成 HTTPS。

## 資料來源

依序讀取（唯讀，不修改既有檔案）：

1. 環境變數 `GAMES_DATA_PATH` 指定的 JSON（正式部署建議：資料庫匯出的 JSON）
2. `backend/data/games.json`
3. `../frontend/data/mock-games.json`（repo 既有 itch.io 爬取快照，540 筆，
   放進 repo 後不需設定即可啟動）

JSON 格式為遊戲物件陣列（或 `{"data": [...]}`）。日後改接資料庫時，
只需把 `services/data.py` 的 `load_games()` 換成 DB 查詢，
`services/query.py` 的篩選邏輯不用改。`data/sample-games.json` 是 8 筆測試範例，
用 `GAMES_DATA_PATH=backend/data/sample-games.json` 可單獨試跑。

## 端點

| Method | 路徑 | 說明 |
|---|---|---|
| GET | `/api/games` | 多條件查詢（見下） |
| GET | `/api/games/{game_id}` | 單一遊戲；不存在回 404 |
| GET | `/api/stats` | 儀表板統計（summary / top_tags / price_dist / rating_scatter，free_ratio 為百分比） |
| GET | `/api/filters` | 可用篩選選項與各項筆數（標籤、平台、語言、類型、工具、狀態、價格類型、幣別、價格/評分範圍） |
| GET | `/api/health` | 健康檢查 |

## GET /api/games 多條件篩選

不同條件之間一律 AND。清單參數可用逗號分隔（`tags=Horror,Romance`）
或重複參數（`tags=Horror&tags=Romance`），比對不分大小寫。

| 參數 | 說明 | 預設邏輯 |
|---|---|---|
| `keyword` | 標題 / 開發者 / 作者 / 描述 / 標籤部分比對 | — |
| `developer` | 開發者名稱部分比對 | — |
| `tags` | 標籤 | AND（全部包含），`tags_match=any` 改 OR |
| `platforms` | 平台（Windows / macOS / Linux / Web / Android） | OR，`platforms_match=all` 改 AND |
| `languages` | 語言（如 English、Chinese、Japanese） | OR，`languages_match=all` 改 AND |
| `genres` | 類型（如 Visual Novel） | AND，`genres_match=any` 改 OR |
| `tools` | 開發工具（如 Ren'Py、Unity、Godot） | OR，`tools_match=all` 改 AND |
| `status` | Released / In development / Prototype / On hold / Canceled | OR |
| `price_type` | free / pwyw / fixed / unknown | OR |
| `currency` | USD / EUR / GBP | OR |
| `min_price` / `max_price` | 價格上下限（含）。未指定 `currency` 時只比 USD（不同幣別不直接比較，與前端一致）；指定幣別時套用到所選幣別 | — |
| `min_rating` / `max_rating` | 評分上下限（含，0–5）；`min_rating=0` 視為未設定 | — |
| `min_rating_count` / `max_rating_count` | 評分人數上下限（含） | — |
| `release_from` / `release_to` | 發行日範圍（含，YYYY-MM-DD） | — |
| `sort_by` | `rating_desc`（預設）、`rating_asc`、`popularity_desc`、`rating_count_asc`、`price_asc`、`price_desc`、`newest`、`title_asc`、`title_desc`、`release_date_desc`、`release_date_asc`；未知評分/價格排最後 | — |
| `page` / `page_size`（別名 `limit`） | 分頁，page 從 1 開始，page_size 預設 20、上限 100 | — |

回傳格式：

- 未帶分頁參數：依 `API_SPEC.md` 回傳純陣列（全部符合的遊戲），現有前端可直接用。
- 有帶 `page` / `page_size` / `limit`：回傳
  `{"data": [...], "pagination": {"page", "page_size", "total", "total_pages"}}`；
  超出範圍的頁碼回空 `data` 與正確 pagination，不回 404。

錯誤格式依 `API_SPEC.md`：`{"success": false, "error": {"code", "message", "details"}}`
（另附頂層 `message` / `detail` 供現有前端讀取）。參數驗證失敗回 400，
例如 `min_price > max_price`、不支援的 `sort_by`、`page_size > 100`。

### 範例

```bash
# Horror + Romance 標籤、支援 Windows、English、4.5 星以上、USD 5 元以下
curl "http://127.0.0.1:8000/api/games?tags=Horror,Romance&platforms=Windows&languages=English&min_rating=4.5&max_price=5"

# 免費、Web 平台、依熱度排序、第二頁
curl "http://127.0.0.1:8000/api/games?price_type=free&platforms=Web&sort_by=popularity_desc&page=2&page_size=20"

# 高評價、低評分人數：至少 4.5 星、200–500 人評分（目前快照最少 207 人）
curl "http://127.0.0.1:8000/api/games?min_rating=4.5&min_rating_count=200&max_rating_count=500"

# 先查有哪些語言/標籤可用
curl "http://127.0.0.1:8000/api/filters"
```

## 測試

```bash
pip install fastapi uvicorn httpx
python -m unittest discover -s backend/tests -t . -v
```

21 項測試使用固定範例資料，涵蓋標籤 AND/OR、平台、語言、價格（含跨幣別）、
評分與人數、關鍵字、類型/工具/發行日、複合條件、排序、分頁、
統計格式、CORS 與錯誤格式。

## 本機展示帳號與推薦

在 PowerShell 執行：

```powershell
$env:ENABLE_DEMO_USER_API = '1'
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

在 [本機 Swagger](http://127.0.0.1:8000/docs) 先呼叫 `GET /api/users`，再查 `GET /api/users/1/collections` 與 `GET /api/users/1/recommendations`。透過 `POST /api/users/1/collections` 切換收藏或遊戲追蹤後，可重查推薦結果。三組展示帳號的初始設定位於 `backend/data/mock_users.json`。

展示狀態由同一程序內的請求共用，重啟後重置。這組路由只用於本機或私有展示環境。正式登入、跨裝置持久化，以及以作者 ID 為基礎的追蹤仍待整合。

缺少向量時會用標籤 Jaccard 相似度。要測試語意推薦，可在本機從專案根目錄執行：

```powershell
python -m pip install sentence-transformers
python -m backend.build_embeddings
```

指令產生 `backend/data/game_embeddings.json`。未產生向量時可直接驗收標籤推薦。FastAPI 的部署依賴無需安裝 sentence-transformers。
