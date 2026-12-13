import { getConnection } from "./config.js";

export function safeUrl(value) {
    if (!value) return "";
    try {
        const url = new URL(value, document.baseURI);
        return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch { return ""; }
}

export function coverUrl(game) {
    if (getConnection().useMock && game.cover_url?.startsWith("data:image/svg+xml,")) return game.cover_url;
    return safeUrl(game.cover_url);
}

export function priceLabel(game) {
    if (game.price_type === "free") return "完全免費";
    if (game.price_type === "pwyw") return "隨喜付費";
    if (game.price === null) return "未知價格";
    return new Intl.NumberFormat("zh-TW", { style: "currency", currency: /^[A-Z]{3}$/.test(game.currency) ? game.currency : "USD" }).format(game.price);
}

export function showGameDetails(game) {
    const dialog = document.getElementById("game-details");
    const content = document.getElementById("game-detail-content");
    const heading = document.createElement("h2");
    heading.id = "game-detail-title";
    heading.textContent = game.title;
    content.replaceChildren(heading);
    const src = coverUrl(game);
    if (src) {
        const image = document.createElement("img");
        image.src = src;
        image.alt = `${game.title}封面`;
        image.addEventListener("error", () => image.remove(), { once: true });
        content.append(image);
    }
    const list = document.createElement("dl");
    for (const [label, value] of [
        ["開發者", game.developer], ["簡介", game.description], ["標籤", game.tags.join("、")],
        ["遊戲類型", game.genres?.join("、")], ["平台", game.platforms.join("、")],
        ["語言", game.languages?.join("、")], ["開發工具", game.tools?.join("、")], ["發布日期", game.release_date],
        ["價格", priceLabel(game)], ["評分", game.rating === null ? "尚無評分" : `${game.rating} ★（${game.rating_count} 人）`]
    ]) {
        if (!value) continue;
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = value;
        list.append(term, description);
    }
    content.append(list);
    const url = safeUrl(game.game_url);
    if (url) {
        const link = document.createElement("a");
        link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
        link.textContent = "前往原始頁面";
        content.append(link);
    }
    dialog.showModal();
}
