# itch.io 獨立遊戲數據爬取與分析系統

5 人大學專題團隊的 Monorepo，提供 itch.io 遊戲搜尋、篩選、資料視覺化及個人收藏展示。

## 專案進度與狀態

**Live API 已上線，可進行團隊展示與查詢功能驗收。** GitHub Pages 提供前端，Render 上的 FastAPI 提供公開查詢。兩者目前使用同一份收錄 **540 款遊戲**、**581 種標籤**的 itch.io 爬取快照。公開網站預設使用內建快照提供搜尋與圖表。右上角仍可切到 Live API 或 Auto。

| 可檢視項目 | 連結 |
| --- | --- |
| 公開展示網站 | [GitHub Pages](https://ccet-x1.github.io/WebDatabase/) |
| 線上 API | [Swagger API 文件](https://ccet-x1-webdatabase-api.onrender.com/docs) · [健康檢查](https://ccet-x1-webdatabase-api.onrender.com/api/health) |
| 原始碼與對接 | [交付分支](https://github.com/CCET-x1/WebDatabase/tree/codex/frontend-handoff) · [API 規格](./API_SPEC.md) · [後端啟動方式](./backend/README.md) |
| 測試與部署 | [測試報告](./TEST_REPORT.md) · [GitHub Pages 部署紀錄](https://github.com/CCET-x1/WebDatabase/actions/workflows/deploy-pages.yml) |

### 已完成與驗證

| 功能 | 實測結果 |
| --- | --- |
| 關鍵字搜尋 | `The Freak Circus` 命中 1 筆 |
| 標籤篩選與分頁 | `Horror` 命中 142 筆。每頁 12 筆時，第 2 頁回傳 12 筆，共 12 頁 |
| 儀表板 | 公開 API 回傳 540 款遊戲與 581 種標籤。瀏覽器已驗證熱門標籤、價格分布與評分散佈圖 |
| 公開 API 與 CORS | 健康檢查、搜尋、篩選分頁、統計與篩選選項皆回傳 HTTP 200，並允許 GitHub Pages 來源 |
| 個人功能 | 公開網站可在瀏覽器展示收藏與開發者追蹤。猜你喜歡以隊友模型的 192 維向量排序，缺少向量時使用標籤推薦。展示用後端推薦、收藏與遊戲追蹤 API 已整合，可於本機啟用 |
| 自動測試 | 前端 9 項與後端 25 項測試通過，含 4 項展示收藏與推薦測試 |

驗收 Live 模式時，在右上角連線設定選 Live API，並確認頁首顯示 `LIVE`。選「恢復預設」可回到內建快照。Render 服務閒置後，首次 Live 連線可能需要等待啟動。

### 未完成項目

- **成員 1 · 爬蟲與資料更新**：將隊友的爬蟲、清洗與匯出程式整合進交付分支，建立定期爬取、資料檢查與快照更新流程。
- **成員 2、3 · 正式資料庫**：建立正式資料表、匯入爬取快照，讓查詢與統計 API 改接資料庫。確認遊戲／作者 ID、缺失值與統計口徑。
- **成員 5 · 正式會員與個人資料**：定案登入、授權與帳號識別方式，提供收藏與開發者追蹤的後端儲存及跨裝置同步。
- **成員 5、4 · 後端推薦**：建立正式會員的推薦與授權流程，再接上前端。已整合的展示 API 使用假帳號及記憶體狀態。
- **成員 1、2、3、4 · 歷史資料**：若展示需比較價格、評分或評分人數隨時間變化，需保留多次快照、提供歷史查詢並串接趨勢介面。
- **全組 · 發布流程**：目前從 `codex/frontend-handoff` 手動觸發 GitHub Pages。待團隊確認長期整合分支及 Pages、Render 的發布方式。

## Monorepo 分工

| 成員 | 負責範圍 | 交付分支現況 |
| --- | --- | --- |
| 1 | `scraper/` 爬蟲、清洗與匯出 | 已採用爬取快照，程式待整合 |
| 2 | `database/` 資料庫、匯入及遷移 | 待整合 |
| 3 | `backend/` 公開查詢與統計 | FastAPI 已上線 |
| 4 | `frontend/` 搜尋、儀表板與視覺化 | GitHub Pages 已上線 |
| 5 | `backend/` 會員、收藏、追蹤與推薦 | 展示用 API 已整合，正式會員與持久化待實作 |

目前版本化的遊戲快照位於 `frontend/data/mock-games.json`。部署工作流程位於 `.github/workflows/deploy-pages.yml`，Render 設定位於 `render.yaml`。

## 本機預覽與測試

從專案根目錄啟動前端。先複製向量檔，讓本機靜態網站能使用與線上相同的模型：

```powershell
Copy-Item backend/data/game_embeddings.json frontend/data/game_embeddings.json
cd frontend
python -m http.server 3000
```

開啟 [本機前端](http://localhost:3000/)。本機預設可透過內建快照使用搜尋與儀表板。若要測試 Live，可在右上角選 Live API，填入 FastAPI 的 `http://127.0.0.1:8000` 或其他實際後端網址。個別組員也可用 Git 忽略的 `frontend/js/config.local.js` 匯出 `USE_MOCK` 和 `API_BASE_URL`。已儲存的瀏覽器設定優先，選「恢復預設」可套用檔案設定。

從專案根目錄啟動後端或執行回歸測試：

```powershell
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

要測試展示帳號 API，請先設定 `$env:ENABLE_DEMO_USER_API = '1'` 再執行 Uvicorn，並從本機 `/docs` 展開 users。公開部署預設維持關閉，後端啟用與向量產生方式見 [後端 README](./backend/README.md#本機展示帳號與推薦)。

```powershell
node --test tests/frontend.test.mjs
python -m pip install httpx
python -m unittest discover -s backend/tests -t . -v
```

## GitHub Pages、HTTPS 與 CORS

1. 在 GitHub 的 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
2. 在 **Actions → 部署前端至 GitHub Pages → Run workflow** 選 `codex/frontend-handoff`，等待工作流程完成。現行自動推送觸發條件為 `main` 的前端或部署流程變更。
3. 工作流程直接發布 `frontend/`。線上 Live API 網址使用 HTTPS，連線設定填 Base URL，省略末尾的 `/api`。
4. CORS 的來源包含 scheme、主機及必要的連接埠。GitHub Pages 來源填 `https://ccet-x1.github.io`，省略 Repository 路徑。

現有 FastAPI 預設已允許團隊 GitHub Pages 及本機開發來源。可透過 `CORS_ORIGINS` 環境變數以逗號分隔覆寫。新服務的等效 FastAPI 設定如下：

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://ccet-x1.github.io", "http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["Content-Type"],
)
```

若另有 Flask 服務，對應的 Flask-CORS 設定如下：

```python
from flask_cors import CORS

CORS(app, resources={
    r"/api/*": {
        "origins": ["https://ccet-x1.github.io", "http://localhost:3000", "http://127.0.0.1:3000"],
        "methods": ["GET", "OPTIONS"],
        "allow_headers": ["Content-Type"],
    }
})
```

## GitHub 協作

1. 從目前整合分支 `codex/frontend-handoff` 建立功能分支，例如 `feature/member4-search-filter`。
2. 只提交該功能所需檔案，於 PR 說明改動、測試方式、API 契約影響與待確認事項。
3. PR 以目前整合分支為目標。至少一位組員審查後再合併。跨成員的契約變更一併更新 `API_SPEC.md`。
4. 合併後執行回歸測試。前端發布後檢查 Pages 工作流程及公開網站，後端發布後檢查 API 健康狀態與 CORS。

## 期末展示順序

1. 開啟公開網站，確認右上角顯示「itch.io 爬取快照」。使用搜尋框查詢 `The Freak Circus`，清除關鍵字後再勾選 `Horror`，示範篩選與分頁。
2. 開啟遊戲詳細資訊，展示價格類型、標籤與平台。
3. 到儀表板查看 KPI、圖表提示與圖表連回搜尋的互動。
4. 收藏一款遊戲並追蹤開發者，在個人頁展示瀏覽器本機收藏與依收藏更新的推薦。
5. 如要驗收連線，在右上角切換 Live API。說明目前的資料流程為 itch.io 爬取與清洗 → JSON 快照 → FastAPI 查詢與 GitHub Pages 前端。正式資料庫、自動爬取及會員流程為後續整合項目。

## 授權

大學專題專用，學術研究用途。
