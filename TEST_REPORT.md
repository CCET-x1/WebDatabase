# 前端驗收報告

驗收日期為 2026-12-06。使用既有前端與 API 規格；本次工作區未發現後端原始碼、UI 原圖或課程 PDF。

## 已通過

| 項目 | 實際驗證 |
|---|---|
| 本機資源 | Python HTTP Server 啟動。同一程序使用臨時回環埠逐一請求首頁、CSS、JavaScript 模組與空的 .nojekyll，13 項均回傳 200 |
| JavaScript | 使用 node --check 檢查前端 JS |
| Mock 查詢 | 72 筆唯一 ID。以自動測試驗證遊戲名稱、開發者、多標籤 AND、平台 OR、最低評分、付費模式、USD 區間、排序、分頁與中止 |
| 統計 | 驗證四項 KPI、缺失評分排除、空目錄及價格區間互斥 |
| 個人化 | 驗證展示收藏時間、取消、作者追蹤與取消、Jaccard 計分與收藏後的推薦刷新 |
| Live／Auto | 使用 Fetch 替身驗證純陣列與分頁回應、保留未知欄位、拒絕以展示帳號寫入、401／403 保留、503 可在 Auto 降級與模式持久化 |
| UI 邏輯 | 以模擬 DOM 驗證三頁、詳細資訊、標籤點擊連動、圖表銷毀與列表／推薦同步 |
| GitHub Pages | 以靜態檢查驗證同站相對路徑、DOM ID 及 .nojekyll；未執行正式部署 |
| 實際 Chrome | 無頭 Chrome 於 Pages 形式子路徑實測 1422px 與 390px。兩種寬度皆通過無水平溢出、詳細資訊、空搜尋及清除、四項 KPI、本地 Chart.js 三種圖表、標籤連動與銷毀、散佈圖詳細資訊、探索及收藏更新 |

測試指令（專案根目錄）

```powershell
Get-ChildItem frontend/js -Filter *.js | ForEach-Object { node --check $_.FullName }
node --test tests/frontend.test.mjs
python tests/browser_smoke.py
```

## 失敗與未執行

- 內建瀏覽器與桌面 Chrome 連至跨程序的 3000 埠時逾時。其後使用同一程序的臨時回環埠完成 HTTP 與無頭 Chrome 首頁測試。
- 初次驗收僅本地收錄 Chart.js 4.4.1。異常修復後，Tailwind 3.4.17 也改用本地編譯 CSS，展示資料與封面均在本站。
- 正式登入、註冊、會員收藏、作者追蹤、歷史快照、正式資料分頁與統計口徑尚待團隊後端驗證。正式模式目前僅使用已記載的公開 API，展示登入不傳送或儲存密碼。
- Git 無法存取父路徑，工作區亦未顯示 .git。因此分支、未提交差異與 Git Diff 未能驗證。
- 未執行遠端推送、PR 或部署，也未取得正式網站網址。

## 改動索引

| 檔案 | 用途 |
|---|---|
| frontend/index.html、frontend/css/style.css、frontend/favicon.svg | 導覽、手機可收合篩選、搜尋與收藏狀態、詳細資訊、展示登入、Footer 與樣式 |
| frontend/js/app.js、frontend/js/router.js、frontend/js/dom.js | 畫面狀態、Hash Routing、取消查詢、安全 DOM 建構 |
| frontend/js/game-view.js、frontend/js/dashboard.js、frontend/js/auth.js | 詳細資訊、圖表與展示帳號 |
| frontend/js/config.js、frontend/js/api.js、frontend/js/adapters.js | 模式、網址、逾時、HTTP 狀態、資料隔離、API 欄位轉換 |
| frontend/js/mockData.js | 72 筆虛構遊戲、內嵌封面、由遊戲目錄計算統計 |
| README.md、API_SPEC.md、TEST_REPORT.md | 啟動部署、展示腳本、契約狀態及驗收 |
| .github/workflows/deploy-pages.yml | main 前端變更與手動部署 |
| tests/frontend.test.mjs、tests/browser_smoke.py | 前端邏輯、模擬 DOM、靜態資源與真實 Chromium 驗證 |
| frontend/assets/vendor/ | 固定版本 Chart.js 4.4.1 與 MIT 授權 |


## 異常排查與修復回歸（2026-12-06）

### 修復前重現

- 以原始程式在乾淨的 Chrome 設定檔執行，首頁可渲染 12 張卡片。未取得使用者截圖對應的瀏覽器 Console 或 Network 原始紀錄，因此無法確認該次執行的第一個錯誤。
- 為重現舊版儲存相容問題，在本機頁面預先放入 `itchio_user_collections_1 = "null"`。首個應用程式錯誤原文為 `Cannot read properties of null (reading '1')`。原版捕捉後只寫入頁面，本次以 MutationObserver 同步將原文記入 Chrome Console，並確認結果仍顯示「載入中…」。錯誤發生在修復前 `frontend/js/api.js:384` 的 `collections[game.game_id]`，上游 `readMockCollections()` 未驗證 JSON 解碼形狀。
- 修復前 `frontend/index.html:9` 同步載入 Tailwind CDN，會阻塞 HTML 解析及後續初始化。Chrome Console 另印出 Tailwind 的 production warning。修復後移除該網路依賴。另外以 Network 故障注入驗證模組 HTTP 404 可見，不將測試注入當成使用者原先的錯誤。
- 修復前 `frontend/index.html:146`、`:197` 的 Tailwind 跨欄宣告與自訂兩欄 Grid 互相衝突。原本啟動時預先顯示 Mock 徽章，而且會員選單與登入按鈕各自可見，無法反映真實的初始化與展示帳號狀態。Logo 的方框原為 HTML 內文字字元。

### 修復異動

| 檔案 | 用途 |
|---|---|
| `frontend/index.html`、`frontend/css/style.css` | 啟動監視器與重新載入入口、本地 SVG Logo、280px 桌面雙欄、手機篩選 Drawer，以及展示帳號與訪客的互斥顯示 |
| `frontend/assets/vendor/tailwind-3.4.17.css`、`tailwind-3.4.17-LICENSE.txt` | 本地編譯樣式與授權，移除同步 CDN 腳本 |
| `frontend/data/mock-games.json`、`frontend/js/mockData.js` | 保留原有 72 筆展示資料，改以同站 JSON 載入，透過 Adapter 正規化、逾時保護與可重試快取 |
| `frontend/js/api.js`、`frontend/js/adapters.js` | 正規化舊收藏及追蹤資料，支援陣列或 data／games／items 包裝，處理 nullable 網址、價格及評分 |
| `frontend/js/config.js`、`frontend/js/app.js` | 有界限的本機設定讀取、載入狀態收尾、依完整 Mock 目錄建立動態篩選、獨立錯誤及重試 |
| `frontend/js/auth.js` | 展示帳號、訪客、下拉選單登出及焦點管理 |
| `frontend/js/dashboard.js` | 進入儀表板才讀取本地 Chart.js。套件失敗時保留 KPI，允許重試 |
| `tests/frontend.test.mjs`、`tests/browser_smoke.py` | 加入舊資料遷移、實際瀏覽器多尺寸、登入登出、Network 故障注入及截圖回歸 |
| `README.md`、`TEST_REPORT.md` | 記錄本地資源與驗收 |

從專案根目錄執行以下驗證：

```powershell
Get-ChildItem frontend/js -Filter *.js | ForEach-Object { node --check $_.FullName }
node --test tests/frontend.test.mjs
python tests/browser_smoke.py --port 3000
```

### 最終結果

- JavaScript 語法及 Mock JSON 格式檢查通過；Node 測試 8 項全數通過。
- 真實 Chrome 在 1920×1080、1440×900、1366×768、768×1024、390×844 五種視窗尺寸皆通過。檢查首頁自動載入 12 張卡片、可操作篩選、排序重設分頁、詳細資訊、桌面欄位對齊或手機 Drawer、展示帳號登入登出、三張圖表、收藏與作者追蹤，以及重新整理後的收藏狀態。成功路徑沒有記錄未處理的 JavaScript 錯誤、必要資源載入失敗或 Live API 請求。
- 三項故障注入皆通過。模組 HTTP 404 顯示啟動錯誤與重新載入入口；Mock JSON HTTP 404 結束 Loading，重試恢復 12 張卡片；Chart.js HTTP 404 不影響首頁或 KPI，重試後圖表恢復。
- 附記事的桌面與手機截圖使用正常 Mock 路徑擷取。測試使用本機隔離設定檔，因此不會變更一般瀏覽器的收藏。
- 尚未驗證正式後端、正式會員服務與 GitHub Pages 實際部署。

原始資料契約與正式會員待確認項目見 API_SPEC.md。未改動 Python 後端、爬蟲或資料庫。Git 仍無法在本工作區讀取，因此未驗證分支與 Git 差異，也未推送、合併或部署。
