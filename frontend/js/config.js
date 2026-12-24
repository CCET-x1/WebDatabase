/**
 * config.js - 前端環境設定檔
 * 【避免 Git 衝突關鍵】此檔案入版控制，各組員請建立 config.local.js 覆蓋設定（已在 .gitignore 忽略）
 * 
 * 可從右上角的連線設定切換後端。
 */

// ==========================================================================
// 核心環境開關
// ==========================================================================

/** 是否使用 Mock 模式（true = 純前端模擬，false = 呼叫真實後端 API） */
export const USE_MOCK = true;

/** 後端 API 基礎網址（相容 FastAPI 8000 或 Flask 5000） */
export const API_BASE_URL = "http://127.0.0";
export const PUBLIC_API_BASE_URL = "https://ccet-x1-webdatabase-api.onrender.com";
export const DEFAULT_API_BASE_URL = API_BASE_URL;
export const SEARCH_DEBOUNCE = 300;
export const HIDDEN_GEM = Object.freeze({ minRating: 4.5, minRatingCount: 5, maxRatingCount: 100 });
let demoFallback = false;
const CONNECTION_KEY = "itchio_connection";
const onGitHubPages = globalThis.location?.origin === "https://ccet-x1.github.io";
let connection = onGitHubPages
    // 公開網站預設讀取隨網站部署的快照，Live API 可從連線設定切換。
    ? { mode: "mock", useMock: true, baseUrl: PUBLIC_API_BASE_URL }
    : { useMock: USE_MOCK, baseUrl: DEFAULT_API_BASE_URL };

let defaultConnection = { ...connection };

function restoreSavedConnection() {
    try {
        const saved = JSON.parse(localStorage.getItem(CONNECTION_KEY));
        if (!saved || typeof saved !== "object") return false;
        const mode = ["mock", "live", "auto"].includes(saved.mode)
            ? saved.mode : typeof saved.useMock === "boolean" ? (saved.useMock ? "mock" : "live") : null;
        if (!mode) return false;
        connection = { mode, useMock: mode === "mock", baseUrl: normalizeBaseUrl(saved.baseUrl ?? DEFAULT_API_BASE_URL) };
        return true;
    } catch {
        return false;
    }
}

const hasSavedConnection = restoreSavedConnection();

// 選用設定屬於本機開發功能，不能阻擋模組初始化。無回應時沿用可用設定。
export async function initializeConnection() {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(globalThis.location?.hostname)) return;
    let timer;
    try {
        const local = await Promise.race([
            import("./config.local.js"),
            new Promise(resolve => { timer = setTimeout(resolve, 1200); })
        ]);
        if (!local) return;
        defaultConnection = {
            useMock: typeof local.USE_MOCK === "boolean" ? local.USE_MOCK : USE_MOCK,
            baseUrl: normalizeBaseUrl(local.API_BASE_URL ?? DEFAULT_API_BASE_URL)
        };
        if (!hasSavedConnection) connection = { ...defaultConnection };
    } catch {
        // 選用檔案不存在或無效時保留目前設定。
    } finally {
        clearTimeout(timer);
    }
}

function normalizeBaseUrl(value) {
    const input = value.trim();
    // 將需求指定的預設值補成完整的本機位址。
    const url = new URL(input === DEFAULT_API_BASE_URL ? "http://127.0.0.1:8000" : input);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash) {
        throw new Error("請輸入有效的 HTTP 或 HTTPS API 網址。");
    }
    return url.href.replace(/\/$/, "");
}

export function getConnection() {
    return { ...connection, mode: connection.mode ?? (connection.useMock ? "mock" : "live"),
        useMock: connection.useMock || demoFallback };
}

export function saveConnection(mode, baseUrl) {
    if (typeof mode === "boolean") mode = mode ? "mock" : "live";
    if (!["mock", "live", "auto"].includes(mode)) throw new Error("不支援的資料模式");
    connection = { mode, useMock: mode === "mock", baseUrl: normalizeBaseUrl(baseUrl) };
    demoFallback = false;
    try {
        localStorage.setItem(CONNECTION_KEY, JSON.stringify(connection));
    } catch {
        // 無法儲存時，設定仍可在本次頁面有效。
    }
}

export function canFallback(error, { mode, useMock } = getConnection()) {
    if (mode !== "auto" || useMock || error.name === "AbortError" || [401, 403].includes(error.status)) return false;
    return Boolean(error.offline || [500, 502, 503, 504].includes(error.status));
}

export function useDemoFallback() {
    demoFallback = true;
}
export function retryConnection() {
    demoFallback = false;
}
export function resetConnection() {
    demoFallback = false;
    connection = { ...defaultConnection };
    try {
        localStorage.removeItem(CONNECTION_KEY);
    } catch {
        // 本頁已恢復預設設定。
    }
}

/** API 路徑前綴 */
export const API_PREFIX = "/api";

/** 預設模擬使用者 ID（Mock 模式下使用） */
export const DEFAULT_USER_ID = 1;

/** 每頁顯示筆數 */
export const DEFAULT_PAGE_SIZE = 20;

/** 請求逾時毫秒數 */
export const REQUEST_TIMEOUT = 10000;

/** 圖表顏色配置 */
export const CHART_COLORS = {
    primary: "#00f5d4",      // 霓虹青
    secondary: "#ff9f1c",    // 像素橘黃
    accent: "#7c3aed",       // 紫色
    success: "#22c55e",      // 綠色
    warning: "#fbbf24",      // 黃色
    error: "#ef4444",        // 紅色
    grid: "rgba(45, 58, 90, 0.5)",
    text: "rgba(232, 236, 241, 0.8)",
    textMuted: "rgba(107, 123, 158, 0.8)",
    cardBg: "rgba(28, 37, 65, 0.8)",
    border: "rgba(45, 58, 90, 0.5)"
};

/** 圖表漸層色系 */
export const CHART_GRADIENTS = [
    "rgba(0, 245, 212, 0.8)",
    "rgba(255, 159, 28, 0.8)",
    "rgba(124, 58, 237, 0.8)",
    "rgba(34, 197, 94, 0.8)",
    "rgba(251, 191, 36, 0.8)",
    "rgba(239, 68, 68, 0.8)",
    "rgba(59, 130, 246, 0.8)",
    "rgba(236, 72, 153, 0.8)",
    "rgba(16, 185, 129, 0.8)",
    "rgba(249, 115, 22, 0.8)"
];

/** 標籤選項（前端篩選面板與後端資料庫需保持一致） */
export const ALL_TAGS = [
    "Horror",
    "Pixel Art",
    "Roguelike",
    "Puzzle",
    "RPG",
    "Simulation",
    "Action",
    "Visual Novel",
    "Metroidvania",
    "Platformer",
    "Adventure",
    "Indie",
    "Precision",
    "Free"
];

/** 平台選項 */
export const ALL_PLATFORMS = [
    "Windows",
    "macOS",
    "Linux",
    "Web"
];

/** 價格區間選項 */
export const PRICE_RANGES = [
    { value: "", label: "不限", maxPrice: null },
    { value: "free", label: "免費 Free", maxPrice: 0 },
    { value: "under5", label: "$5 以下", maxPrice: 5 },
    { value: "under15", label: "$15 以下", maxPrice: 15 }
];

/** 排序選項 */
export const SORT_OPTIONS = [
    { value: "rating_desc", label: "評分最高優先" },
    { value: "popularity_desc", label: "熱度最高優先" },
    { value: "price_asc", label: "價格最低優先" },
    { value: "price_desc", label: "價格最高優先" },
    { value: "newest", label: "最新發布" }
];

/** 收藏檢視類型 */
export const COLLECTION_TYPES = [
    { value: "all", label: "全部" },
    { value: "collected", label: "已收藏" },
    { value: "followed", label: "追蹤中" }
];

/** 模擬使用者清單（供切換選單使用） */
export const MOCK_USERS = [
    { id: 1, name: "使用者 1", desc: "資深玩家", avatar: "U1" },
    { id: 2, name: "使用者 2", desc: "獨立遊戲開發者", avatar: "U2" },
    { id: 3, name: "使用者 3", desc: "新手玩家", avatar: "U3" }
];

/** LocalStorage 鍵名常數 */
export const STORAGE_KEYS = {
    CURRENT_USER: "itchio_current_user",
    USER_COLLECTIONS: "itchio_itch_snapshot_collections_", // + userId
    USER_PREFERENCES: "itchio_user_preferences_"
};

/** 除錯模式 */
export const DEBUG = false;

/**
 * 取得完整 API URL
 * @param {string} path - API 路徑（不含 /api 前綴）
 * @returns {string}
 */
export function getApiUrl(path, input = connection.baseUrl) {
    const baseUrl = normalizeBaseUrl(input);
    if (location.protocol === "https:" && baseUrl.startsWith("http:")) {
        throw Object.assign(new Error("HTTPS 展示頁需要 HTTPS API 網址。"), { offline: true });
    }
    return `${baseUrl}${API_PREFIX}${path}`;
}

/**
 * 取得當前使用者 ID（從 localStorage 或預設值）
 * @returns {number}
 */
export function getCurrentUserId() {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
        if (stored) {
            const id = Number(stored);
            if (MOCK_USERS.some(user => user.id === id)) return id;
        }
    } catch (e) {
        console.warn("讀取 localStorage 失敗:", e);
    }
    return DEFAULT_USER_ID;
}

/**
 * 設定當前使用者 ID
 * @param {number} userId
 */
export function setCurrentUserId(userId) {
    try {
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER, String(userId));
    } catch (e) {
        console.warn("寫入 localStorage 失敗:", e);
    }
}

/**
 * 除錯日誌
 * @param {...any} args
 */
export function debugLog(...args) {
    if (DEBUG) {
        console.log("[itch.io Analytics]", new Date().toISOString(), ...args);
    }
}

/**
 * 錯誤日誌
 * @param {...any} args
 */
export function debugError(...args) {
    if (DEBUG) {
        console.error("[itch.io Analytics ERROR]", new Date().toISOString(), ...args);
    }
}
