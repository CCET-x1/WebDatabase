import { adaptGamePage } from "./adapters.js";
import { loadGameVectors, userVector, modelSimilarity } from "./recommender.js";
/**
 * api.js - 前後端對接核心抽象層
 * 【前後端對接核心】統一封裝所有 fetch 請求
 * - USE_MOCK = true 時：前端完美模擬多條件篩選、排序、收藏狀態切換與標籤重疊推薦運算
 * - USE_MOCK = false 時：呼叫真實 Python API 並包含錯誤處理
 * 
 * 依賴：config.js, mockData.js
 */

import { 
    getConnection,
    DEFAULT_USER_ID, 
    DEFAULT_PAGE_SIZE,
    REQUEST_TIMEOUT,
    PUBLIC_API_BASE_URL,
    STORAGE_KEYS,
    debugLog,
    debugError,
    getApiUrl,
    getCurrentUserId,
    setCurrentUserId
} from "./config.js";

import { 
    loadMockGames, 
    buildMockStats 
} from "./mockData.js";

// ==========================================================================
// 型別定義（JSDoc 供 IDE 型別提示使用）
// ==========================================================================

/**
 * @typedef {Object} Game
 * @property {number} game_id
 * @property {string} title
 * @property {string} developer
 * @property {number} price
 * @property {number} rating
 * @property {number} rating_count
 * @property {string[]} platforms
 * @property {string[]} tags
 * @property {string} description
 * @property {string} cover_url
 * @property {string} game_url
 * @property {boolean} is_collected
 * @property {boolean} is_followed
 * @property {string[]} [matched_tags]  // 僅推薦 API 回傳
 * @property {number} [match_score]     // 僅推薦 API 回傳
 */

/**
 * @typedef {Object} StatsResponse
 * @property {Object} summary
 * @property {number} summary.total_games
 * @property {number} summary.free_ratio
 * @property {number} summary.avg_rating
 * @property {number} summary.total_tags
 * @property {Object} top_tags
 * @property {string[]} top_tags.labels
 * @property {number[]} top_tags.counts
 * @property {Object} price_dist
 * @property {string[]} price_dist.labels
 * @property {number[]} price_dist.counts
 * @property {Object[]} rating_scatter
 * @property {number} rating_scatter[].x
 * @property {number} rating_scatter[].y
 * @property {string} rating_scatter[].title
 */

/**
 * @typedef {Object} CollectionToggleResponse
 * @property {number} game_id
 * @property {boolean} is_collected
 * @property {boolean} is_followed
 * @property {string} message
 */

// ==========================================================================
// Mock 模式工具函式
// ==========================================================================

/** 取得當前使用者的收藏/追蹤狀態 */
function readMockCollections(userId) {
    try {
        const key = `${STORAGE_KEYS.USER_COLLECTIONS}${userId}`;
        const stored = localStorage.getItem(key);
        if (stored !== null) {
            const saved = JSON.parse(stored);
            if (saved && typeof saved === "object" && !Array.isArray(saved)) {
                return Object.fromEntries(Object.entries(saved)
                    .filter(([id, state]) => /^\d+$/.test(id) && state && typeof state === "object" && !Array.isArray(state))
                    .map(([id, state]) => [id, {
                        collected: state.collected === true || state.is_collected === true,
                        followed: state.followed === true || state.is_followed === true,
                        collected_at: typeof state.collected_at === "string" ? state.collected_at : null
                    }]));
            }
        }
        return {};
    } catch (e) {
        debugError("讀取使用者收藏失敗:", e);
        return {};
    }
}

/** 儲存使用者的收藏/追蹤狀態 */
function saveUserCollections(userId, collections) {
    try {
        const key = `${STORAGE_KEYS.USER_COLLECTIONS}${userId}`;
        localStorage.setItem(key, JSON.stringify(collections));
    } catch (e) {
        throw new Error("瀏覽器無法儲存展示收藏，請檢查網站儲存設定。", { cause: e });
    }
}

/** 取得遊戲的收藏/追蹤狀態 */
function getGameUserState(gameId, userId) {
    const collections = readMockCollections(userId);
    return collections[gameId] || { collected: false, followed: false };
}

/** 設定遊戲的收藏/追蹤狀態 */
function setGameUserState(gameId, userId, field, value) {
    const collections = readMockCollections(userId);
    if (!collections[gameId]) {
        collections[gameId] = { collected: false, followed: false };
    }
    collections[gameId][field] = value;
    saveUserCollections(userId, collections);
    return collections[gameId];
}

/** 切換收藏/追蹤狀態 */
function toggleGameUserState(gameId, userId, action) {
    const collections = readMockCollections(userId);
    if (!collections[gameId]) {
        collections[gameId] = { collected: false, followed: false };
    }
    const field = action === "collect" ? "collected" : "followed";
    collections[gameId][field] = !collections[gameId][field];
    if (action === "collect") collections[gameId].collected_at = collections[gameId][field] ? new Date().toISOString() : null;
    saveUserCollections(userId, collections);
    return { 
        game_id: gameId, 
        is_collected: collections[gameId].collected, 
        is_followed: collections[gameId].followed,
        message: collections[gameId][field] ? `已加入${action === "collect" ? "收藏" : "追蹤"}` : `已移除${action === "collect" ? "收藏" : "追蹤"}`
    };
}

/** 關鍵字搜尋（標題、開發商、描述） */
function matchesKeyword(game, keyword) {
    if (!keyword) return true;
    const kw = keyword.toLowerCase();
    return (
        game.title.toLowerCase().includes(kw) ||
        game.developer.toLowerCase().includes(kw) ||
        game.authors?.some(author => author.name.toLowerCase().includes(kw)) ||
        game.description.toLowerCase().includes(kw) ||
        game.tags.some(t => t.toLowerCase().includes(kw))
    );
}

/** 標籤篩選（AND 邏輯：需全部包含） */
function matchesTags(game, tags) {
    if (!tags || tags.length === 0) return true;
    const gameTags = game.tags.map(t => t.toLowerCase());
    return tags.every(t => gameTags.includes(t.toLowerCase()));
}

/** 價格篩選 */
function matchesPrice(game, { min_price = null, max_price = null, price_type } = {}) {
    if (price_type && game.price_type !== price_type) return false;
    if (min_price === null && max_price === null) return true;
    return game.price !== null && game.currency === "USD" &&
        (min_price === null || game.price >= min_price) &&
        (max_price === null || game.price <= max_price);
}

/** 平台篩選（OR 邏輯：任一符合） */
function matchesPlatforms(game, platforms) {
    if (!platforms || platforms.length === 0) return true;
    return platforms.some(p => game.platforms.includes(p));
}

/** 評分篩選 */
function matchesRating(game, minRating) {
    if (!minRating || minRating <= 0) return true;
    return game.rating >= minRating;
}

function priceOrder(a, b, direction) {
    const usd = game => game.currency === "USD" && game.price !== null;
    if (usd(a) && usd(b)) return (a.price - b.price) * direction;
    return Number(usd(b)) - Number(usd(a));
}

/** 排序函式 */
function sortGames(games, sortBy) {
    const sorted = [...games];
    switch (sortBy) {
        case "rating_desc":
            return sorted.sort((a, b) => b.rating - a.rating || b.rating_count - a.rating_count);
        case "popularity_desc":
            return sorted.sort((a, b) => b.rating_count - a.rating_count);
        case "price_asc":
            return sorted.sort((a, b) => priceOrder(a, b, 1));
        case "price_desc":
            return sorted.sort((a, b) => priceOrder(a, b, -1));
        case "newest":
            return sorted.sort((a, b) => b.game_id - a.game_id);
        default:
            return sorted;
    }
}

/** 分頁函式 */
function paginate(array, page, limit) {
    const start = (page - 1) * limit;
    const end = start + limit;
    return {
        data: array.slice(start, end),
        pagination: {
            page,
            limit,
            total: array.length,
            totalPages: Math.ceil(array.length / limit)
        }
    };
}

/** 優先以收藏向量排序，沒有向量時依標籤相似度。 */
async function calculateRecommendations(catalog, userId, limit = 10) {
    const collections = readMockCollections(userId);
    
    // 取得使用者收藏的遊戲 ID
    const collectedGameIds = Object.entries(collections)
        .filter(([, v]) => v.collected)
        .map(([k]) => parseInt(k, 10));
    
    if (collectedGameIds.length === 0) {
        // 沒有收藏遊戲，回傳高評分熱門遊戲
        return catalog
            .filter(g => !collections[g.game_id]?.collected)
            .sort((a, b) => b.rating - a.rating || b.rating_count - a.rating_count)
            .slice(0, limit)
            .map(g => ({ ...g, is_followed: Boolean(collections[g.game_id]?.followed), matched_tags: [], match_score: 0 }));
    }
    
    const vectors = await loadGameVectors();
    const preference = userVector(vectors, collectedGameIds);
    // 保留命中標籤供介面解釋，向量不可用時也能計算 Jaccard。
    const userTags = new Set();
    collectedGameIds.forEach(id => {
        const game = catalog.find(g => g.game_id === id);
        if (game) {
            game.tags.forEach(t => userTags.add(t.toLowerCase()));
        }
    });
    
    // 計算每個非收藏遊戲的重疊分數
    const recommendations = catalog
        .filter(g => !collections[g.game_id]?.collected)
        .map(game => {
            const matched = game.tags.filter(t => userTags.has(t.toLowerCase()));
            const score = modelSimilarity(preference, vectors?.[game.game_id]);
            const totalTags = new Set([...userTags, ...game.tags.map(tag => tag.toLowerCase())]).size;
            return {
                ...game,
                matched_tags: matched,
                match_score: matched.length,
                recommend_mode: score === null ? "tag_jaccard" : "embedding_cosine",
                similarity: score ?? matched.length / Math.max(1, totalTags)
            };
        })
        .filter(game => preference ? game.recommend_mode === "embedding_cosine" : game.match_score > 0)
        .sort((a, b) => b.similarity - a.similarity || b.rating - a.rating)
        .slice(0, limit);
    
    // 如果重疊推薦不足，補充高評分遊戲
    if (recommendations.length < limit) {
        const existingIds = new Set(recommendations.map(g => g.game_id));
        const fillers = catalog
            .filter(g => !collections[g.game_id]?.collected && !existingIds.has(g.game_id))
            .sort((a, b) => b.rating - a.rating)
            .slice(0, limit - recommendations.length)
            .map(g => ({ ...g, matched_tags: [], match_score: 0 }));
        recommendations.push(...fillers);
    }
    
    return recommendations.map(game => ({
        ...game,
        is_followed: Boolean(collections[game.game_id]?.followed)
    }));
}

// ==========================================================================
// 真實 API 呼叫封裝
// ==========================================================================

/**
 * 通用 fetch 包裝器
 * @param {string} url
 * @param {RequestInit} options
 * @returns {Promise<any>}
 */
async function fetchApi(url, options = {}) {
    const controller = new AbortController();
    const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
    // 免費服務休眠後，第一個請求可能需要等待冷啟動。
    const isPublicApi = new URL(url).origin === PUBLIC_API_BASE_URL;
    const timeout = isPublicApi ? 70000 : REQUEST_TIMEOUT;
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    try {
        const response = await fetch(url, {
            ...options,
            signal,
            headers: {
                ...(options.body ? { "Content-Type": "application/json" } : {}),
                ...options.headers
            }
        });
        
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw Object.assign(new Error(errorData.message || `HTTP ${response.status}`), { status: response.status });
        }
        
        if (isPublicApi && response.headers.get("content-type")?.includes("text/html")) {
            throw Object.assign(new Error("公開 API 正在啟動，請稍後重試。"), { offline: true });
        }
        return await response.json();
    } catch (error) {
        if (options.signal?.aborted) throw options.signal.reason;
        if (controller.signal.aborted) throw Object.assign(new Error("請求逾時，請稍後再試"), { offline: true });
        if (error instanceof TypeError) {
            throw new Error("無法連上後端，請檢查 API 網址、HTTPS 與 CORS。", { cause: error, offline: true });
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
    }
}

// ==========================================================================
// 公開 API 函式
// ==========================================================================

/**
 * 取得遊戲列表（支援篩選、排序、分頁）
 * @param {Object} params
 * @param {string} [params.keyword]
 * @param {string[]} [params.tags]
 * @param {number} [params.max_price]
 * @param {string[]} [params.platforms]
 * @param {number} [params.min_rating]
 * @param {string} [params.sort_by]
 * @param {number} [params.page]
 * @param {number} [params.limit]
 * @returns {Promise<{data: Game[], pagination: Object}>}
 */
// 成員 2／3：遊戲查詢回傳純陣列，標籤及平台以逗號分隔。
export async function getGames(params = {}, signal) {
    const {
        keyword = "",
        tags = [],
        max_price = null,
        platforms = [],
        min_rating = 0,
        sort_by = "rating_desc",
        page = 1,
        limit = DEFAULT_PAGE_SIZE
    } = params;
    
    debugLog("getGames 請求參數:", { keyword, tags, max_price, platforms, min_rating, sort_by, page, limit });
    
    if (getConnection().useMock) {
        // Mock 模式：前端完整模擬篩選邏輯
        const catalog = await loadMockGames(signal);
        
        const userId = getCurrentUserId();
        const collections = readMockCollections(userId);
        
        let filtered = catalog.filter(game => {
            return (
                matchesKeyword(game, keyword) &&
                matchesTags(game, tags) &&
                matchesPrice(game, params) &&
                (!params.explore || (game.rating_count >= params.explore.minRatingCount && game.rating_count <= params.explore.maxRatingCount)) &&
                matchesPlatforms(game, platforms) &&
                matchesRating(game, min_rating)
            );
        });
        
        // 注入當前使用者的收藏/追蹤狀態
        filtered = filtered.map(game => {
            const state = collections[game.game_id] || { collected: false, followed: false };
            return {
                ...game,
                is_collected: state.collected,
                is_followed: state.followed
            };
        });
        
        filtered = sortGames(filtered, sort_by);
        
        const result = paginate(filtered, page, limit);
        debugLog("getGames Mock 回傳:", result);
        return result;
    }
    
    // 真實 API 模式
    const queryParams = new URLSearchParams();
    if (keyword) queryParams.set("keyword", keyword);
    if (tags.length) queryParams.set("tags", tags.join(","));
    if (params.min_price != null) queryParams.set("min_price", String(params.min_price));
    if (params.price_type) queryParams.set("price_type", params.price_type);
    if (max_price !== null) queryParams.set("max_price", String(max_price));
    if (platforms.length) queryParams.set("platforms", platforms.join(","));
    if (min_rating > 0) queryParams.set("min_rating", String(min_rating));
    if (sort_by && sort_by !== "default") queryParams.set("sort_by", sort_by);
    
    queryParams.set("page", String(page));
    queryParams.set("page_size", String(limit));
    try {
        const payload = await fetchApi(`${getApiUrl("/games")}?${queryParams}`, { signal });
        const normalized = adaptGamePage(payload, limit);
        if (normalized.pagination && normalized.pagination.page !== page) throw new Error("後端分頁回應與請求不一致");
        return normalized.pagination ? { data: normalized.games, pagination: normalized.pagination } :
            paginate(normalized.games, page, limit);
    } catch (error) {
        debugError("getGames API 錯誤:", error);
        throw error;
    }
}

/**
 * 取得儀表板統計數據
 * @returns {Promise<StatsResponse>}
 */
// 成員 3：統計依 API_SPEC.md 提供四組資料，free_ratio 使用百分比。
export async function getStats() {
    debugLog("getStats 請求");
    
    if (getConnection().useMock) {
        await new Promise(r => setTimeout(r, 200));
        return buildMockStats(await loadMockGames());
    }
    
    try {
        const data = await fetchApi(getApiUrl("/stats"));
        return data;
    } catch (error) {
        debugError("getStats API 錯誤:", error);
        throw error;
    }
}

/**
 * 取得使用者收藏/追蹤清單
 * @param {number} userId
 * @param {"all"|"collected"|"followed"} [type="all"]
 * @returns {Promise<Game[]>}
 */
// 成員 5：回傳指定使用者已收藏或追蹤的遊戲，畫面在前端篩選。
export async function getUserCollections(userId, type = "all") {
    if (!getConnection().useMock) throw new Error("正式會員身分契約尚未接通");
    debugLog("getUserCollections 請求:", { userId, type });
    
    if (getConnection().useMock) {
        await new Promise(r => setTimeout(r, 200));
        
        const collections = readMockCollections(userId);
        const collectedIds = Object.entries(collections)
            .filter(([, v]) => {
                if (type === "collected") return v.collected;
                if (type === "followed") return v.followed;
                return v.collected || v.followed;
            })
            .map(([k]) => parseInt(k, 10));
        
        const games = (await loadMockGames())
            .filter(g => collectedIds.includes(g.game_id))
            .map(g => {
                const state = collections[g.game_id] || { collected: false, followed: false };
                return { ...g, collected_at: state.collected_at, is_collected: state.collected, is_followed: state.followed };
            });
        
        debugLog("getUserCollections Mock 回傳:", games);
        return games;
    }
    
}

/**
 * 切換收藏/追蹤狀態
 * @param {number} userId
 * @param {number} gameId
 * @param {"collect"|"follow"} action
 * @returns {Promise<CollectionToggleResponse>}
 */
// 成員 5：POST 為狀態切換，逾時時前端不會自動重送。
export async function toggleCollection(userId, gameId, action) {
    if (!getConnection().useMock) throw new Error("正式會員身分契約尚未接通");
    debugLog("toggleCollection 請求:", { userId, gameId, action });
    
    if (getConnection().useMock) {
        await new Promise(r => setTimeout(r, 150));
        const result = toggleGameUserState(gameId, userId, action);
        debugLog("toggleCollection Mock 回傳:", result);
        return result;
    }
    
}

/**
 * 取得推薦遊戲，優先使用團隊模型的 192 維向量
 * @param {number} userId
 * @param {number} [limit=10]
 * @returns {Promise<Game[]>}
 */
// 成員 5：推薦物件沿用遊戲欄位，另附 matched_tags 與 match_score。
export async function getRecommendations(userId, limit = 10) {
    if (!getConnection().useMock) throw new Error("正式會員身分契約尚未接通");
    debugLog("getRecommendations 請求:", { userId, limit });
    
    if (getConnection().useMock) {
        await new Promise(r => setTimeout(r, 250));
        const recommendations = await calculateRecommendations(await loadMockGames(), userId, limit);
        debugLog("getRecommendations Mock 回傳:", recommendations);
        return recommendations;
    }
    
}

/**
 * 設定當前使用者（供 UI 切換使用）
 * @param {number} userId
 */
export function setCurrentUser(userId) {
    setCurrentUserId(userId);
    debugLog("當前使用者已切換為:", userId);
}

/**
 * 取得當前使用者 ID
 * @returns {number}
 */
export function getCurrentUser() {
    return getCurrentUserId();
}

/**
 * 重新整理使用者收藏狀態（Mock 模式下從 localStorage 重讀）
 * @param {number} userId
 */
export function refreshUserCollections(userId) {
    if (getConnection().useMock) {
        const key = `${STORAGE_KEYS.USER_COLLECTIONS}${userId}`;
        localStorage.removeItem(key);
        debugLog("已重置使用者收藏快取:", userId);
    }
}


// 使用已記載的公開統計路由測試連線；不假設另有健康檢查端點。
export async function checkHealth(baseUrl) {
    const stats = await fetchApi(getApiUrl("/stats", baseUrl));
    if (!stats?.summary) throw new Error("後端已回應，但統計格式不符");
    return true;
}

export async function findGame(point) {
    if (getConnection().useMock) return (await loadMockGames()).find(game => game.game_id === point.game_id);
    const { data } = await getGames({ keyword: point.title, limit: 100 });
    const matches = data.filter(game => point.game_id != null ? String(game.game_id) === String(point.game_id) : game.title === point.title);
    return matches.length === 1 ? matches[0] : null;
}

// 成員 5：展示用開發者追蹤；正式作者身分及追蹤端點待確認。
export function followedAuthors(userId) {
    if (!getConnection().useMock) return [];
    try {
        const saved = JSON.parse(localStorage.getItem(`itchio_itch_snapshot_authors_${userId}`));
        return Array.isArray(saved) ? saved.filter(author => author?.id != null && typeof author.name === "string") : [];
    } catch { return []; }
}

export function toggleAuthor(userId, author) {
    if (!getConnection().useMock) throw new Error("正式作者追蹤尚未接通");
    if (!author?.id) throw new Error("目前沒有可追蹤的開發者");
    const authors = followedAuthors(userId);
    const next = authors.some(item => item.id === author.id)
        ? authors.filter(item => item.id !== author.id)
        : [...authors, { id: author.id, name: author.name, followed_at: new Date().toISOString() }];
    localStorage.setItem(`itchio_itch_snapshot_authors_${userId}`, JSON.stringify(next));
}

// 展示篩選選項來自完整目錄，而非目前的搜尋頁。
export async function getMockFilterOptions() {
    const games = await loadMockGames();
    const tagCounts = new Map();
    for (const game of games) {
        for (const tag of new Set(game.tags)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
    return {
        tags: [...tagCounts.keys()].sort((a, b) => tagCounts.get(b) - tagCounts.get(a) || a.localeCompare(b)),
        platforms: [...new Set(games.flatMap(game => game.platforms))]
    };
}
