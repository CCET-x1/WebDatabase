const strings = value => Array.isArray(value) ? value.filter(item => typeof item === "string") : [];
const urlString = value => typeof value === "string" && value.trim() ? value.trim() : null;
const number = value => value === null || value === "" || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);

// 成員 2、3：集中處理 API 欄位差異與未知價格／評分。
export function adaptGame(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("遊戲物件格式不符");
    const game_id = raw.game_id ?? raw.gameId ?? raw.id;
    if (game_id == null) throw new Error("遊戲資料缺少 ID");
    const authors = Array.isArray(raw.authors)
        ? raw.authors.filter(author => author && typeof author.name === "string") : [];
    const price = number(raw.price);
    const rating = number(raw.rating);
    return {
        ...raw, game_id, authors,
        title: String(raw.title ?? "未命名遊戲"),
        developer: String(raw.developer ?? (authors.map(author => author.name).join("、") || "未知開發者")),
        price: price !== null && price >= 0 ? price : null,
        price_type: ["free", "pwyw", "fixed", "unknown"].includes(raw.price_type)
            ? raw.price_type : price === 0 ? "free" : price > 0 ? "fixed" : "unknown",
        currency: String(raw.currency ?? "USD").toUpperCase(),
        rating: rating !== null && rating >= 1 && rating <= 5 ? rating : null,
        rating_count: Math.max(0, Math.trunc(number(raw.rating_count) ?? 0)),
        description: String(raw.description ?? ""),
        cover_url: urlString(raw.cover_url), game_url: urlString(raw.game_url) ?? urlString(raw.url),
        tags: strings(raw.tags), platforms: strings(raw.platforms), genres: strings(raw.genres),
        languages: strings(raw.languages), tools: strings(raw.tools), matched_tags: strings(raw.matched_tags)
    };
}

export function adaptGamePage(payload, requestedSize) {
    if (Array.isArray(payload)) return { games: payload.map(adaptGame), pagination: null };
    const data = payload?.data ?? payload?.games ?? payload?.items;
    if (!Array.isArray(data)) throw new Error("遊戲 API 回應格式不符");
    if (!payload.pagination) return { games: data.map(adaptGame), pagination: null };
    const { page, page_size, total, total_pages } = payload.pagination;
    if (![page, page_size, total, total_pages].every(Number.isInteger) || page < 1 || page_size < 1 || total < 0 || total_pages < 0) {
        throw new Error("API 分頁資料不完整");
    }
    if (page_size !== requestedSize) throw new Error("後端尚未支援所選的每頁筆數");
    return { games: data.map(adaptGame), pagination: { page, limit: page_size, total, totalPages: total_pages } };
}
