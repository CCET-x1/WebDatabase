import { REQUEST_TIMEOUT } from "./config.js";
import { adaptGamePage } from "./adapters.js";

/**
 * mockData.js - 豐富的獨立遊戲假資料與儀表板統計假資料
 * 內建 15 筆遊戲資料，涵蓋不同標籤組合、平台、免費/付費、評分與人數
 * 符合 API_SPEC.md 定義的 JSON 欄位規格
 */


// ==========================================================================
// 遊戲假資料（15 筆）
// ==========================================================================
/** @type {import("./api.js").Game[]} */
// 自製像素場景隨遊戲輪替配色與構圖，展示時不需連線下載封面。
function pixelCover(index) {
    const palettes = [
        ["#160f36", "#49367c", "#f19cce"], ["#102747", "#235c85", "#77f7e4"],
        ["#232444", "#65755a", "#efc568"], ["#2e1435", "#933c65", "#ffa478"],
        ["#0e2039", "#354694", "#a5b7ff"]
    ];
    const [sky, slope, light] = palettes[index % palettes.length];
    const stars = Array.from({ length: 34 }, (_, i) => {
        const x = (i * 83 + index * 17) % 318;
        const y = (i * i * 19 + index * 13) % 108;
        const size = i % 7 === 0 ? 4 : 2;
        return `<rect x="${x}" y="${y}" width="${size}" height="${size}"/>`;
    }).join("");
    const moon = 44 + (index * 29) % 225;
    const ridge = 77 + (index * 11) % 36;
    const player = 70 + (index * 37) % 180;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" shape-rendering="crispEdges">
        <rect width="320" height="180" fill="${sky}"/>
        <g fill="${light}" opacity=".72">${stars}</g>
        <path fill="${light}" d="M${moon} 37h22v5h6v18h-6v6h-22v-6h-6V42h6z"/>
        <path fill="${slope}" d="M0 124h21v-15h20V${ridge}h26v14h22v27h30v-13h23v-26h19V74h22v14h19v21h21v19h26v-19h20V94h25v20h26v66H0z"/>
        <path fill="#080f24" d="M0 151h28v-9h31v12h30v-8h35v8h18v-15h32v-11h43v15h32v7h29v-10h42v40H0z"/>
        <path stroke="${light}" stroke-opacity=".5" stroke-width="2" d="M0 151h28v-9h31m83-3h32v-11h43m32 22h29v-10h42"/>
        <g transform="translate(${player} 118)" fill="${light}"><path d="M4 0h8v3h3v6h-3v3h-2v7H7v-5H5v5H2v-8H0V8h4z"/><path fill="${sky}" d="M9 4h5v3H9z"/></g>
    </svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
}

// 同一頁面的各分頁共用已載入的展示目錄，失敗時允許重新讀取。
const gameFile = new URL("../data/mock-games.json", import.meta.url);
let catalogRequest;
async function fetchCatalog() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
        const response = await fetch(gameFile, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const { games } = adaptGamePage(data, 12);
        if (!games.length) throw new Error("展示目錄為空");
        return games.map(game => ({
            ...game,
            cover_url: Number.isInteger(game.cover_index) ? pixelCover(game.cover_index) : game.cover_url
        }));
    } catch (error) {
        const reason = controller.signal.aborted ? "請求逾時" : error.message;
        throw new Error(`無法載入展示遊戲資料（mock-games.json）：${reason}`, { cause: error });
    } finally {
        clearTimeout(timeout);
    }
}
export async function loadMockGames(signal) {
    if (signal?.aborted) throw signal.reason;
    catalogRequest ??= fetchCatalog().catch(error => {
        catalogRequest = undefined;
        throw error;
    });
    const games = await catalogRequest;
    if (signal?.aborted) throw signal.reason;
    return games;
}

export const INITIAL_USER_COLLECTIONS = {
    1: {
        2: { collected: true, followed: false },   
        3: { collected: true, followed: true },    
        6: { collected: true, followed: false },   
        10: { collected: false, followed: true }   
    },
    2: {
        1: { collected: true, followed: true },    
        4: { collected: true, followed: false },   
        5: { collected: true, followed: true },    
        9: { collected: false, followed: true }    
    },
    3: {
        2: { collected: true, followed: false },   
        15: { collected: true, followed: true }    
    }
};

// ==========================================================================
// 從展示目錄計算統計（對應 GET /api/stats 回傳格式）
// ==========================================================================
export function buildMockStats(games) {
    const tagCounts = new Map();
    const priceCounts = [0, 0, 0, 0, 0, 0, 0];
    const rated = [];
    for (const game of games) {
        for (const tag of new Set(game.tags)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        if (game.rating !== null) rated.push({ game_id: game.game_id, x: game.rating_count, y: game.rating, title: game.title });
        const index = game.price_type === "free" ? 0 : game.price_type === "pwyw" ? 1 :
            game.price === null ? 5 : game.currency !== "USD" ? 6 : game.price <= 5 ? 2 : game.price <= 15 ? 3 : 4;
        priceCounts[index]++;
    }
    const tags = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    return {
        summary: {
            total_games: games.length,
            free_ratio: games.length ? priceCounts[0] * 100 / games.length : 0,
            avg_rating: rated.length ? rated.reduce((sum, point) => sum + point.y, 0) / rated.length : null,
            total_tags: tagCounts.size
        },
        top_tags: { labels: tags.map(([tag]) => tag), counts: tags.map(([, count]) => count) },
        price_dist: { labels: ["完全免費", "隨喜付費", "USD $5 以下", "USD $5～$15", "USD $15 以上", "未知價格", "其他幣別"], counts: priceCounts },
        rating_scatter: rated
    };
}

