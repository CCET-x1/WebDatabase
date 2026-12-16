# API_SPEC.md 前後端 JSON 資料契約規格書

> 給成員 2（資料庫）、成員 3（後端查詢 API）、成員 5（推薦與使用者功能）的對接文件
> 版本：v1.0 | 更新日期：2026-12-03 | 維護者：成員 4（前端）

---

## 核心約定

- **Base URL**：http://127.0.0.1:8000 (FastAPI) 或 http://127.0.0.1:5000 (Flask)
- **所有路徑前綴**：/api
- **內容型別**：application/json
- **字元編碼**：UTF-8
- **錯誤回應格式**：
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "人類可讀的錯誤訊息",
    "details": {}
  }
}
```
- **成功回應格式**：直接回傳資料陣列或物件（不包裝在 data 欄位），錯誤時拋 HTTP 4xx/5xx。

---

## 1. 遊戲查詢與篩選 API（對接成員 2、3）

### GET /api/games

**說明**：取得遊戲列表，支援多條件篩選與排序。回傳全部符合條件的遊戲。

#### Query 參數

| 參數 | 型別 | 必填 | 預設 | 說明 |
|------|------|------|------|------|
| keyword | string | 否 | "" | 關鍵字搜尋（標題、開發商、描述及標籤模糊比對） |
| tags | string | 否 | "" | 逗號分隔的標籤，需全部包含（AND 邏輯），如 Pixel Art,Roguelike |
| max_price | number | 否 | null | 最高價格（免費遊戲 price=0 會被包含） |
| platforms | string | 否 | "" | 逗號分隔的平台，任一符合即可（OR 邏輯），如 Windows,macOS |
| min_rating | number | 否 | 0 | 最低評分（1.0 ~ 5.0） |
| sort_by | string | 否 | "rating_desc" | 排序欄位：rating_desc、popularity_desc、price_asc、price_desc、newest |

#### 回傳範例（成功）

```json
[
  {
    "game_id": 1,
    "title": "Hollow Knight",
    "developer": "Team Cherry",
    "price": 14.99,
    "rating": 4.9,
    "rating_count": 125430,
    "platforms": ["Windows", "macOS", "Linux"],
    "tags": ["Metroidvania", "Action", "Adventure", "Indie"],
    "description": "在荒涼的昆蟲王國中展開冒險...",
    "cover_url": "https://img.itch.io/game/cover.jpg",
    "game_url": "https://teamcherry.itch.io/hollowknight",
    "is_collected": false,
    "is_followed": false
  },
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

#### 單筆遊戲物件欄位定義

| 欄位 | 型別 | 說明 |
|------|------|------|
| game_id | integer | 唯一識別碼（資料庫 PK） |
| title | string | 遊戲標題 |
| developer | string | 開發商/發布者名稱 |
| price | number | 價格，0 代表免費 |
| rating | number | 平均星等（1.0 ~ 5.0，小數點 1 位） |
| rating_count | integer | 評分人數 |
| platforms | string[] | 支援平台陣列，值域：Windows、macOS、Linux、Web |
| tags | string[] | 標籤陣列（需與資料庫標籤表一致） |
| description | string | 遊戲描述（前端顯示前 200 字） |
| cover_url | string | 封面圖片完整 URL |
| game_url | string | itch.io 遊戲頁面連結 |
| is_collected | boolean | 當前使用者是否已收藏（需登入上下文） |
| is_followed | boolean | 當前使用者是否正在追蹤 |

---

## 2. 儀表板統計 API（對接成員 2、3）

### GET /api/stats

**說明**：取得首頁儀表板所需的聚合統計數據，由後端 SQL 聚合運算後回傳，前端不做二次計算。

#### 回傳範例（成功）

```json
{
  "summary": {
    "total_games": 1247,
    "free_ratio": 38.5,
    "avg_rating": 4.2,
    "total_tags": 42
  },
  "top_tags": {
    "labels": ["Indie", "Action", "Adventure", "Pixel Art", "Platformer", "RPG", "Puzzle", "Roguelike", "Simulation", "Horror"],
    "counts": [892, 654, 543, 421, 398, 312, 287, 245, 198, 156]
  },
  "price_dist": {
    "labels": ["免費 Free", "$5 以下", "$5~$15", "$15 以上"],
    "counts": [480, 312, 289, 166]
  },
  "rating_scatter": [
    { "x": 125430, "y": 4.9, "title": "Hollow Knight" },
    { "x": 89234, "y": 4.8, "title": "Celeste" },
    { "x": 45678, "y": 4.7, "title": "Stardew Valley" },
    { "x": 1234, "y": 3.2, "title": "Unknown Game" }
  ]
}
```

#### 欄位定義

| 區塊 | 欄位 | 型別 | 說明 |
|------|------|------|------|
| summary | total_games | integer | 總收錄遊戲數 |
| | free_ratio | number | 免費遊戲佔比（%，小數點 1 位） |
| | avg_rating | number | 全站平均星等（小數點 1 位） |
| | total_tags | integer | 總標籤種類數 |
| top_tags | labels | string[] | Top 10 熱門標籤名稱（依遊戲數降序） |
| | counts | integer[] | 對應標籤的遊戲數量 |
| price_dist | labels | string[] | 固定 4 個價格區間標籤 |
| | counts | integer[] | 各區間遊戲數量 |
| rating_scatter | x | integer | 評分人數（rating_count） |
| | y | number | 平均星等（rating） |
| | title | string | 遊戲標題（Tooltip 顯示用） |

---

## 3. 使用者收藏與追蹤 API（對接成員 5）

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
| action | string | 是 | "collect" 切換收藏、"follow" 切換追蹤 |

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

## 4. 推薦系統 API（對接成員 5）

### GET /api/users/{user_id}/recommendations

**說明**：取得猜你喜歡推薦列表，基於使用者收藏遊戲的標籤重疊度計算。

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
    "match_score": 3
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
    "match_score": 2
  }
]
```

#### 額外欄位定義（僅推薦 API 回傳）

| 欄位 | 型別 | 說明 |
|------|------|------|
| matched_tags | string[] | 與使用者收藏遊戲標籤重疊的標籤清單 |
| match_score | integer | 重疊標籤數量（分數越高越推薦） |

---

## 狀態碼對照表

| HTTP 狀態碼 | 適用情境 |
|-------------|----------|
| 200 OK | 查詢成功 |
| 201 Created | 建立成功（收藏/追蹤新增） |
| 400 Bad Request | 參數驗證失敗（缺少必要欄位、格式錯誤） |
| 401 Unauthorized | 未提供有效認證（若後端有驗證機制） |
| 404 Not Found | 資源不存在（遊戲、使用者） |
| 409 Conflict | 狀態衝突（重複收藏等，視業務邏輯） |
| 500 Internal Server Error | 伺服器內部錯誤 |

---

## 前端 Mock 模式對照說明

選用 Mock 展示模式時，完全在瀏覽器端模擬上述所有 API 行為：

| API | Mock 實作邏輯 |
|-----|---------------|
| GET /api/games | 從 mockData.js 的 MOCK_GAMES 陣列進行多條件篩選、排序 |
| GET /api/stats | 從 mockData.js 的 MOCK_STATS 直接回傳預計算好的統計物件 |
| GET /api/users/{id}/collections | 從 localStorage 讀取該使用者的收藏/追蹤狀態，篩選 MOCK_GAMES |
| POST /api/users/{id}/collections | 更新 localStorage 中的使用者狀態，回傳最新狀態 |
| GET /api/users/{id}/recommendations | 前端即時計算：取得使用者收藏遊戲的所有標籤 -> 掃描所有非收藏遊戲 -> 計算標籤重疊數 -> 依 match_score 降序排序 -> 回傳前 N 筆 |

重要：後端實作時，務必保持相同的 JSON 欄位名稱、型別、排序邏輯，使用者即可透過連線設定切換至 Live API。

---

## 變更記錄

| 版本 | 日期 | 變更內容 | 變更人 |
|------|------|----------|--------|
| v1.0 | 2026-12-03 | 初版制定，定義所有 5 支 API 契約 | 成員 4 |

---

## 總規格對接狀態

以下是前端相容策略與待確認清單。上方既有路由與範例仍為團隊對接基準，實際後端程式與部署回應尚未取得。

| Method / Endpoint | 前端使用方式 | 權限與待確認 |
|---|---|---|
| GET /api/games | 前端送出 page、page_size。分頁回應包含 data、pagination；pagination 回傳 page、page_size、total、total_pages 整數。未帶分頁參數時 API 可回傳純陣列 | 查詢、篩選和分頁已實作；完整可用參數見 [後端 README](./backend/README.md) |
| GET /api/stats | 統計與連線測試共用此路由。比率使用 0–100；平均值建議排除未知評分。散佈資料若附 game_id 即以 ID 比對，否則只接受唯一同名結果 | 預期公開。樣本範圍、更新時間、價格區間與缺失評分規則待確認 |
| GET /api/users/{user_id}/collections | 現有回應詳第 3 節。目前透過展示帳號測試收藏 | 正式請求須等待身分驗證、授權與 ID 對應 |
| POST /api/users/{user_id}/collections | 現有切換 Body 與回應詳第 3 節。正式 UI 尚未送出寫入請求 | 遊戲型 follow 無法替代作者型 follow；需確認作者 ID 與操作端點 |
| GET /api/users/{user_id}/recommendations | 現有回應詳第 4 節。展示以 Jaccard 依相似度排序、match_score 保留命中標籤個數 | 正式推薦授權與分數口徑待確認 |
| GET /api/games/{id}、/api/filters、/api/health | 後端已提供遊戲詳細資料、篩選選項及健康檢查。前端目前沿用列表欄位呈現細節 | /api/games/{id}/snapshots 待實作 |
| POST /api/auth/register、/api/auth/login、/api/auth/logout；GET /api/auth/me；/api/follows | 暫定。展示登入不要求密碼，作者追蹤僅寫入 Mock 儲存空間 | 確認 Session／Token、CSRF、SameSite、Secure、CORS、驗證錯誤及 CRUD 權限 |

### 前端欄位相容

- 遊戲 ID 依序讀取 game_id、gameId、id（整數或字串），原始遊戲網址讀取 game_url 或 url。
- developer 缺失時以 authors（物件陣列，每筆含 id、name）名稱顯示。genres、tools、platforms、languages、tags 為字串陣列。
- price、rating 接受數字或數字字串，未知值保留 null。舊契約價格 0 代表免費，新增 price_type 時才辨識 free、pwyw、fixed、unknown。缺少 currency 時沿用原契約的 USD。
- Mock 價格分布採互斥區間，USD 固定售價分為 $5 以下（含）、超過 $5 至 $15（含）、超過 $15。完全免費、隨喜付費、未知價與其他幣別分開。不同幣別不直接比較價格。
- 前端解析 HTTP 狀態與 JSON message，保留 401／403 權限錯誤。Auto 僅對公開讀取的網路失敗、逾時、500／502／503／504 啟用展示備援。

### 組員待確認

- **楊崇暐**　遊戲／作者 ID、封面、價格與幣別、標籤、平台、Snapshot 主鍵及日期格式。
- **藍彥閎**　搜尋語意、排序、跨幣別、完整分頁、可用標籤、統計與缺失評分口徑。
- **黃怡嘉**　正式登入、Session／Token、已驗證使用者 ID、收藏、作者追蹤與推薦。
- **廖彥威**　爬蟲輸出、缺失欄位、原始與封面網址、評分人數、爬取與更新時間。
