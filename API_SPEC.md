# 前後端 JSON 資料契約規格書

> v1.2 · 成員 2（資料庫）、成員 3（查詢 API）、成員 4（前端）、成員 5（會員與推薦）對接使用。

## 目前部署

公開 FastAPI 已上線，從版本化的 itch.io 爬取 JSON 快照提供唯讀查詢。展示帳號、收藏切換、遊戲追蹤與推薦 API 已整合至後端，可在本機啟用。正式資料庫、會員授權、開發者追蹤與歷史快照查詢待整合。

- 公開 Base URL 為 `https://ccet-x1-webdatabase-api.onrender.com`。[線上 Swagger](https://ccet-x1-webdatabase-api.onrender.com/docs) · [健康檢查](https://ccet-x1-webdatabase-api.onrender.com/api/health)
- 本機 FastAPI Base URL 為 `http://127.0.0.1:8000`。端點前綴為 `/api`，成功回傳 JSON 陣列或物件，分頁查詢使用指定的包裝格式。[後端啟動方式](./backend/README.md)
- 公開查詢端點允許 `https://ccet-x1.github.io` 來源。GitHub Pages 的 Live 設定使用 HTTPS Base URL。

| 已上線端點 | 回傳內容 |
| --- | --- |
| `GET /api/games` | 遊戲陣列，或含 `data` 與 `pagination` 的物件 |
| `GET /api/games/{game_id}` | 單筆遊戲物件。找不到時回傳 HTTP 404 |
| `GET /api/stats` | 全站摘要與圖表資料 |
| `GET /api/filters` | 可用篩選值、各值筆數、範圍及排序選項。`/api/facets` 為相容別名 |
| `GET /api/health` | 健康狀態與載入遊戲數，例如 `{"status":"ok","total_games":540}` |

## 1. 遊戲查詢與篩選

### GET /api/games

篩選類別之間採 AND。支援清單的參數可用逗號分隔或重複傳入，值比對不分大小寫。所有 Query 參數皆為選填。

| 參數 | 型別 | 說明 |
| --- | --- | --- |
| `keyword`、`developer` | string | 關鍵字比對標題、開發者、作者、描述與標籤。可另外指定開發者名稱部分比對 |
| `tags`、`genres` | string 清單 | 預設全部符合。用 `tags_match=any`、`genres_match=any` 改為任一符合 |
| `platforms`、`languages`、`tools` | string 清單 | 預設任一符合。用相應的 `platforms_match=all`、`languages_match=all`、`tools_match=all` 改為全部符合 |
| `status`、`price_type`、`currency` | string 清單 | 各參數內任一符合。價格類型包含 `free`、`pwyw`、`fixed`、`unknown` |
| `min_price`、`max_price` | number | 含上下限。未指定幣別時比較 USD，已指定時套用於所選幣別 |
| `min_rating`、`max_rating` | number | 0–5，含上下限。`min_rating=0` 等同省略 |
| `min_rating_count`、`max_rating_count` | integer | 評分人數上下限，包含邊界 |
| `release_from`、`release_to` | date | 發行日上下限，格式 YYYY-MM-DD，包含邊界 |
| `sort_by` | string | 預設 `rating_desc`，其餘可用值見 `/api/filters` 的 `sort_options` |
| `page`、`page_size`、`limit` | integer | 頁碼從 1 開始。每頁預設 20、上限 100。`limit` 為 `page_size` 別名，同時提供時以 `page_size` 優先 |

省略所有分頁參數時回傳符合條件的遊戲陣列。傳入任一分頁參數時回傳 `data` 遊戲陣列與 `pagination` 物件。頁碼超出範圍時，`data` 為空陣列，仍回傳 HTTP 200 與符合條件的總筆數。以下為 `GET /api/games?keyword=The%20Freak%20Circus&page=1&page_size=12` 的格式範例，描述以短句示意。

```json
{
  "data": [{
    "game_id": 3631685,
    "title": "The Freak Circus",
    "developer": "Garula",
    "authors": [{ "id": 1, "name": "Garula" }],
    "price": 0.0,
    "price_type": "pwyw",
    "currency": "USD",
    "rating": 4.89,
    "rating_count": 11672,
    "platforms": ["Web", "Windows", "macOS", "Linux", "Android"],
    "tags": ["Horror", "Romance"],
    "genres": ["Visual Novel"],
    "languages": ["English"],
    "tools": ["Ren'Py"],
    "short_description": "驚悚視覺小說",
    "description": "故事以馬戲團為背景。",
    "status": "Prototype",
    "release_date": null,
    "cover_url": "https://img.itch.zone/aW1nLzIxNjQxODI1LnBuZw==/original/sIu4WS.png",
    "cover_index": null,
    "game_url": "https://garula.itch.io/the-freak-circus",
    "is_collected": false,
    "is_followed": false
  }],
  "pagination": { "page": 1, "page_size": 12, "total": 1, "total_pages": 1 }
}
```

- `game_id` 是整數識別碼。單筆詳情端點使用相同的遊戲物件結構。
- `platforms`、`tags`、`genres`、`languages`、`tools` 為字串陣列。實際可用值以 `/api/filters` 為準。
- 未知的價格、評分與發行日可能為 `null`。`price_type` 用來區分完全免費、隨喜付費、固定價格及未知價格。若相容舊資料且缺少 `price_type`，前端仍可將價格 0 視為免費。
- `is_collected`、`is_followed` 為原契約的布林欄位。公開 API 目前回傳 `false`，展示版的個人狀態來自瀏覽器本機。

## 2. 統計與篩選選項

### GET /api/stats

FastAPI 依載入的全站快照計算統計。此端點的結果與搜尋頁當前的篩選條件無關。

| 欄位 | 說明 |
| --- | --- |
| `summary.total_games`、`summary.total_tags` | 遊戲總數、不同標籤總數 |
| `summary.free_ratio` | 完全免費遊戲的百分比，範圍 0–100 |
| `summary.avg_rating` | 已知評分的算術平均。沒有已知評分時為 `null` |
| `top_tags.labels`、`top_tags.counts` | 最多 10 個熱門標籤及各自的遊戲筆數 |
| `price_dist.labels`、`price_dist.counts` | 依序為完全免費、隨喜付費、USD $5 以下、USD $5～$15、USD $15 以上、未知價格、其他幣別。USD 分界依序為 ≤5、>5 且 ≤15、>15 |
| `rating_scatter` | 有評分遊戲的點集合。每點含 `game_id`、`x`（評分人數）、`y`（評分）、`title` |

```json
{
  "summary": { "total_games": 1, "free_ratio": 0, "avg_rating": 4.89, "total_tags": 1 },
  "top_tags": { "labels": ["Horror"], "counts": [1] },
  "price_dist": {
    "labels": ["完全免費", "隨喜付費", "USD $5 以下", "USD $5～$15", "USD $15 以上", "未知價格", "其他幣別"],
    "counts": [0, 1, 0, 0, 0, 0, 0]
  },
  "rating_scatter": [{ "game_id": 3631685, "x": 11672, "y": 4.89, "title": "The Freak Circus" }]
}
```

上例使用單筆資料示意回傳結構。現行快照的實際統計可查 [線上統計](https://ccet-x1-webdatabase-api.onrender.com/api/stats)。

### GET /api/filters

回傳 `total_games`。 `tags`、`platforms`、`languages`、`genres`、`tools`、`status`、`price_type`、`currency` 是 `{ "value": "Horror", "count": 142 }` 格式的陣列。 `price_range` 與 `rating_range` 回傳 `min` 和 `max`，缺少數值時為 `null`。 `sort_options` 是可接受的排序字串陣列。

## 公開 API 錯誤回應

現行服務使用 HTTP 400 表示參數驗證失敗、404 表示端點或指定遊戲不存在、503 表示遊戲資料暫不可用。應用程式處理的錯誤包含頂層 `message`、`detail`，以及下列結構化 `error`。

```json
{
  "success": false,
  "message": "找不到指定遊戲",
  "detail": "找不到指定遊戲",
  "error": {
    "code": "GAME_NOT_FOUND",
    "message": "找不到指定遊戲",
    "details": { "game_id": 999 }
  }
}
```

Auto 模式在公開讀取遇到網路錯誤、逾時或 500／502／503／504 時可切回內建快照。前端保留 401／403 權限錯誤供未來有驗證的端點使用。

## 3. 展示帳號、收藏與遊戲追蹤 API（本機）

以 `ENABLE_DEMO_USER_API=1` 啟動後端後可使用本節和第 4 節的端點。公開部署預設關閉；同一後端程序內的請求共用展示狀態，重啟會重置。公開網站的個人功能目前仍使用瀏覽器本機儲存。 [本機啟動方式](./backend/README.md#本機展示帳號與推薦)

### GET /api/users

回傳展示帳號陣列。每筆含 `user_id`、`username`、`display_name`、`bio`、`preferred_tags`、`collected_count` 與 `followed_count`。

### GET /api/users/{user_id}/collections

**說明**：取得指定使用者的收藏與追蹤清單。前端依兩個布林欄位篩選清單，並以此清單更新搜尋畫面中的個人狀態。

#### 路徑參數

| 參數 | 型別 | 說明 |
|------|------|------|
| user_id | integer | 使用者 ID |

#### 回傳範例

```json
[
  {
    "game_id": 2,
    "title": "Celeste",
    "developer": "Maddy Makes Games",
    "price": 0,
    "rating": 4.8,
    "rating_count": 89234,
    "platforms": ["Windows", "macOS", "Linux", "Web"],
    "tags": ["Platformer", "Precision", "Indie", "Free"],
    "description": "攀登雪山，面對內心的惡魔...",
    "cover_url": "https://img.itch.io/game/cover2.jpg",
    "game_url": "https://maddymakesgames.itch.io/celeste",
    "is_collected": true,
    "is_followed": false
  }
]
```

---

### POST /api/users/{user_id}/collections

**說明**：切換收藏或追蹤狀態。

#### 路徑參數

| 參數 | 型別 | 說明 |
|------|------|------|
| user_id | integer | 使用者 ID |

#### Request Body

```json
{
  "game_id": 5,
  "action": "collect"
}
```

| 欄位 | 型別 | 必填 | 說明 |
|------|------|------|------|
| game_id | integer | 是 | 目標遊戲 ID |
| action | string | 是 | "collect" 切換收藏、"follow" 切換遊戲追蹤 |

#### 回傳範例（成功）

```json
{
  "game_id": 5,
  "is_collected": true,
  "is_followed": false,
  "message": "已加入收藏"
}
```

#### 錯誤回應範例

```json
{
  "success": false,
  "error": {
    "code": "GAME_NOT_FOUND",
    "message": "找不到指定遊戲",
    "details": { "game_id": 999 }
  }
}
```

---

## 4. 展示推薦 API（本機）

推薦優先使用收藏遊戲向量與候選遊戲向量的餘弦相似度。缺少相容向量時改用標籤 Jaccard 相似度。沒有收藏標籤時使用展示帳號的偏好標籤。

### GET /api/users/{user_id}/recommendations

**說明**：取得排除已收藏遊戲的推薦陣列。Query `limit` 可指定回傳上限，預設 12，允許 1–50。

#### 路徑參數

| 參數 | 型別 | 說明 |
|------|------|------|
| user_id | integer | 使用者 ID |

#### 回傳範例

```json
[
  {
    "game_id": 7,
    "title": "Dead Cells",
    "developer": "Motion Twin",
    "price": 24.99,
    "rating": 4.8,
    "rating_count": 67890,
    "platforms": ["Windows", "macOS", "Linux"],
    "tags": ["Roguelike", "Action", "Metroidvania", "Indie"],
    "description": "在不斷變化的城堡中戰鬥...",
    "cover_url": "https://img.itch.io/game/cover7.jpg",
    "game_url": "https://motion-twin.itch.io/deadcells",
    "is_collected": false,
    "is_followed": false,
    "matched_tags": ["Roguelike", "Action", "Indie"],
    "match_score": 3,
    "similarity_score": 0.6,
    "recommend_mode": "tag_jaccard"
  },
  {
    "game_id": 11,
    "title": "Hades",
    "developer": "Supergiant Games",
    "price": 24.99,
    "rating": 4.9,
    "rating_count": 98765,
    "platforms": ["Windows", "macOS"],
    "tags": ["Roguelike", "Action", "RPG", "Indie"],
    "description": "冥王之子的逃亡之旅...",
    "cover_url": "https://img.itch.io/game/cover11.jpg",
    "game_url": "https://supergiantgames.itch.io/hades",
    "is_collected": false,
    "is_followed": false,
    "matched_tags": ["Roguelike", "Action"],
    "match_score": 2,
    "similarity_score": 0.5,
    "recommend_mode": "embedding_cosine"
  }
]
```

#### 額外欄位定義（僅推薦 API 回傳）

| 欄位 | 型別 | 說明 |
|------|------|------|
| matched_tags | string[] | 與使用者收藏遊戲標籤重疊的標籤清單 |
| match_score | integer | 重疊標籤數量 |
| similarity_score | number | 相似度，回傳值保留 4 位小數 |
| recommend_mode | string | 每筆實際採用的方式，為 `embedding_cosine` 或 `tag_jaccard` |

---

## 尚待定案的端點

| 範圍 | 對接事項 |
| --- | --- |
| `/api/auth/*` | 正式登入、註冊、登出與目前使用者。需定案 Session／Token、身分與權限驗證 |
| `/api/follows` | 開發者追蹤。需確認作者 ID、資料模型與操作契約 |
| `/api/users/{user_id}/collections`、`/api/users/{user_id}/recommendations` | 第 3、4 節已有展示實作。正式用途仍需確認授權、資料持久化及前端串接 |
| `/api/games/{game_id}/snapshots` | 歷史快照留存與查詢條件待設計 |

### 組員待確認

- **楊崇暐**　遊戲／作者 ID、封面、價格與幣別、標籤、平台、Snapshot 主鍵及日期格式。
- **藍彥閎**　搜尋語意、排序、跨幣別、完整分頁、可用標籤、統計與缺失評分口徑。
- **黃怡嘉**　正式登入、Session／Token、已驗證使用者 ID、收藏、作者追蹤與推薦。
- **廖彥威**　爬蟲輸出、缺失欄位、原始與封面網址、評分人數、爬取與更新時間。

## 變更記錄

| 版本 | 內容 |
| --- | --- |
| v1.2 | 加入本機展示帳號、收藏／遊戲追蹤與推薦契約 |
| v1.1 | 補上已部署的查詢、分頁、統計、篩選選項與錯誤格式，標明個人功能與歷史資料的待實作狀態 |
| v1.0 | 初版，定義查詢、收藏與推薦的對接提案 |
