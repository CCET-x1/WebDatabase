# itch.io 獨立遊戲數據爬取與分析系統

大學專題團隊專案 —— 5 人協作 Monorepo 架構

## 專案進度與狀態

**Live API 已上線。** 公開前端由 GitHub Pages 提供，FastAPI 在 Render 上提供查詢服務。網站預設使用 Auto，API 暫時無法連線時會切回 540 筆爬取快照。[開啟網站](https://ccet-x1.github.io/WebDatabase/) · [API 文件](https://ccet-x1-webdatabase-api.onrender.com/docs) · [後端啟動方式](./backend/README.md)

### 公開網站 Live 驗證

| 功能 | 實測結果 |
| --- | --- |
| 搜尋 | 搜尋 `The Freak Circus` 命中 1 筆 |
| 篩選 | `Horror` 標籤命中 142 筆 |
| 分頁 | 篩選後切到第 2 頁，顯示 `2 / 12` |
| 統計 | 儀表板顯示 540 款遊戲，標籤、價格與評分圖表均已載入 |

驗證時頁首顯示 `LIVE`。若瀏覽器曾另存資料來源，從右上角連線設定選「恢復預設」即可套用目前的 Auto 設定。前端 8 項、後端 21 項自動測試均通過。


---

## 📁 專案目錄結構與分工說明

```
NKUST/
├── .gitignore           # Git 忽略規則
├── README.md            # 本說明文件
├── API_SPEC.md          # 前後端 JSON 資料契約規格書
├── scraper/             # 成員 1：爬蟲模組
│   ├── main.py
│   ├── selectors.py
│   └── requirements.txt
├── database/            # 成員 2：資料庫模組
│   ├── schema.sql
│   ├── models.py
│   ├── migrations/
│   └── seed_data.py
├── backend/             # 成員 3 & 5：後端 API 與推薦系統
│   ├── app.py           # Flask / FastAPI 入口
│   ├── routes/
│   │   ├── games.py     # 遊戲查詢 API
│   │   ├── stats.py     # 統計聚合 API
│   │   ├── users.py     # 使用者收藏/追蹤 API
│   │   └── recommend.py # 推薦系統 API
│   ├── services/
│   │   └── recommender.py
│   └── requirements.txt
└── frontend/            # 成員 4：前端視覺化儀表板與介面（本專案核心）
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        ├── config.js          # 環境設定（Mock 預設值與連線設定）
        ├── mockData.js        # 讀取展示 JSON、產生封面與統計
        ├── api.js             # API 抽象層（Mock/真實 雙模式）
        └── app.js             # 主應用邏輯（渲染、圖表、互動）
```

---

## 🚀 本機啟動前端測試指令

### 方式一：Python 內建 HTTP 伺服器（推薦，零依賴）

```powershell
# 進入專案根目錄
cd frontend

# 啟動伺服器（預設 port 3000）
python -m http.server 3000

# 瀏覽器開啟
# http://localhost:3000/
```

### 方式二：VS Code Live Server 擴充套件

1. 安裝 Live Server 擴充套件
2. 右鍵 rontend/index.html → Open with Live Server

### 方式三：掛載於 Flask / FastAPI 靜態檔案服務

```python
# Flask 範例
from flask import Flask, send_from_directory
app = Flask(__name__, static_folder='../frontend', static_url_path='/')

@app.route('/')
def index():
    return send_from_directory('../frontend', 'index.html')
```

---

## 本機覆蓋設定

在 `frontend/js/config.local.js` 加入下列設定。Git 會忽略此檔，各組員可獨立修改。後端網址設定好後，只需切換一行 `USE_MOCK`。

```js
export const USE_MOCK = true;
export const API_BASE_URL = "http://127.0.0.1:8000";
```

FastAPI 可用 8000，Flask 可將網址改為 `http://127.0.0.1:5000`。瀏覽器透過連線視窗儲存的選擇優先於本機覆蓋檔。若要重新套用檔案設定，請在連線視窗按「恢復預設」。

## GitHub Pages 部署與 API 設定

1. 在 Repository 的 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。
2. 合併變更至 `main`，或從 **Actions** 手動執行「部署前端至 GitHub Pages」。
3. 部署完成後開啟 `https://<user>.github.io/<repo>/`。工作流程直接上傳 `frontend/`，無需建置。
4. 右上角可切換 Mock 或 Live API。Live API 請輸入雲端或 ngrok 的 HTTPS Base URL，省略尾端的 `/api`。設定保存在目前瀏覽器。
5. GitHub Pages 的 HTTPS 前端需要 HTTPS 後端。CORS 應允許網站來源 `https://<user>.github.io`，來源不含 Repository 路徑。收藏寫入使用 JSON POST，後端需允許對應的 OPTIONS 預檢與 Content-Type。
6. Live 僅使用真實 API。Auto 的公開讀取遇到網路錯誤、逾時或指定 5xx 才會提示並暫時使用獨立 Mock 資料。401／403 會保留錯誤。連線設定可測試與恢復預設。

## 🐍 Python Flask / FastAPI 開啟 CORS 教學範例

本機前端預設為 Mock。若要在本機切換 Live API，可填入 http://127.0.0.1:8000（FastAPI）或 http://127.0.0.1:5000（Flask）。請依實際前端網址設定後端 CORS，並將範例的 `<user>` 替換成 GitHub 帳號或組織名稱。

### FastAPI（推薦，成員 3/5 使用）

```python
# backend/app.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

# 允許前端跨域呼叫
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://127.0.0.1:5500", "https://<user>.github.io"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 掛載路由
from routes import games, stats, users, recommend
app.include_router(games.router, prefix="/api")
app.include_router(stats.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(recommend.router, prefix="/api")
```

### Flask（備選）

```python
# backend/app.py
from flask import Flask
from flask_cors import CORS

app = Flask(__name__)
CORS(app, origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://127.0.0.1:5500", "https://<user>.github.io"])

# 掛載 Blueprint
from routes import games, stats, users, recommend
app.register_blueprint(games.bp, url_prefix="/api")
app.register_blueprint(stats.bp, url_prefix="/api")
app.register_blueprint(users.bp, url_prefix="/api")
app.register_blueprint(recommend.bp, url_prefix="/api")
```

---

## 🌿 GitHub Feature Branch 分支開發與 Pull Request (PR) 流程規範

### 分支命名規範

| 類型 | 格式 | 範例 |
|------|------|------|
| 功能開發 | eature/<member>-<short-desc> | eature/member4-search-filter |
| 錯誤修復 | ix/<member>-<short-desc> | ix/member3-api-cors |
| 文件更新 | docs/<member>-<short-desc> | docs/member1-readme-update |
| 重構 | 
efactor/<member>-<short-desc> | 
efactor/member4-chart-destroy |

### 開發流程

1. **建立分支**
   ```powershell
   git checkout main
   git pull origin main
   git checkout -b feature/member4-search-filter
   `

2. **開發與提交**（小步提交，訊息清晰）
   ```powershell
   git add frontend/js/app.js frontend/js/api.js
   git commit -m "feat(member4): 新增多條件篩選邏輯與 API 整合"
   `

3. **推送分支**
   ```powershell
   git push origin feature/member4-search-filter
   `

4. **發起 Pull Request**
   - Base: main ← Compare: eature/member4-search-filter
   - 標題：[Member4] 遊戲搜尋與篩選功能完成
   - 描述：說明變更內容、測試方式、相關 Issue

5. **Code Review**（至少 1 位組員 Approve）
   - 檢查：程式風格、API 契約一致性、無硬編碼、Mock/真實模式切換正常

6. **合併與清理**
   - 使用 Squash and merge 保持歷史乾淨
   - 刪除遠端分支
   - 本地同步：git checkout main && git pull && git branch -d feature/member4-search-filter

### 降低合併衝突的分工約定

- **API 契約優先**：修改 API_SPEC.md 需發 PR 並通知全組，後端先更新規格再實作。
- **本機爬取資料**：隊友從 itch.io 爬取並清洗的遊戲快照位於 `frontend/data/mock-games.json`，由 `mockData.js` 讀取，後端勿依賴。
- **共用常數提取**：若有共用 Enum（標籤、平台），建立 shared/constants.js 供前後端參考。

---

## 📋 開發檢查清單

- [ ] Mock 模式可在無後端時操作。封面在本地產生，Chart.js 4.4.1 與 Tailwind 3.4.17 編譯樣式均隨專案提供。
- [x] 公開網站已驗證 Live 搜尋、篩選、分頁和統計
- [ ] 所有圖表分頁切換無記憶體洩漏（chart.destroy()）
- [ ] 響應式斷點：手機 < 640px、平板 640-1024px、桌面 > 1024px
- [ ] 深色模式所有文字對比度符合 WCAG AA
- [ ] localStorage 使用者偏好設定持久化

---

## 📄 授權

大學專題專用，學術研究用途。


## 期末展示流程（約 2 分半）

1. **0:00–0:30** 確認右上角為 itch.io 爬取快照，搜尋「The Freak Circus」，再選 Pixel Art 或一個平台，展示命中筆數與重設。
2. **0:30–0:50** 打開一款遊戲的詳細資訊，示範價格類型、標籤、平台與缺失欄位如何呈現。
3. **0:50–1:25** 開啟儀表板，說明四項 KPI 來自 540 筆 itch.io 爬取資料。查看圖表提示，點熱門標籤返回搜尋，或點散佈圖資料點打開詳細資訊。
4. **1:25–1:50** 回到儀表板使用「探索高評價、低評分人數遊戲」，說明規則為至少 4.5 星、5–100 人評分。
5. **1:50–2:15** 收藏一款遊戲並追蹤開發者，切到個人頁看收藏、作者相關遊戲及依 Jaccard 相似度更新的推薦。
6. **2:15–2:40** 說明資料方向為爬蟲 → 清洗 → 資料庫 → Python API → 靜態前端。GitHub Pages 提供前端，Python 與資料庫各自運行。正式會員功能等待驗證契約。

## 維護與驗收

從專案根目錄執行 `node --test tests/frontend.test.mjs`。測試範圍與執行限制見 [TEST_REPORT.md](./TEST_REPORT.md)，組員待確認事項見 [API_SPEC.md](./API_SPEC.md#總規格對接狀態)。

網站已透過 GitHub Pages 發佈，最新部署以 Actions 紀錄的 `page_url` 為準。[開啟網站](https://ccet-x1.github.io/WebDatabase/)
