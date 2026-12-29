import { element, byId } from "./dom.js";
import { destroyCharts, loadChartLibrary, renderDashboard } from "./dashboard.js";
import { safeUrl, coverUrl, priceLabel, showGameDetails } from "./game-view.js";
import { mountRouter } from "./router.js";
import { demoSignedIn, mountAuth } from "./auth.js";
import {
    ALL_TAGS, ALL_PLATFORMS, PRICE_RANGES, MOCK_USERS,
    initializeConnection, getConnection, saveConnection, resetConnection, canFallback, useDemoFallback, retryConnection, SEARCH_DEBOUNCE, HIDDEN_GEM
} from "./config.js";
import {
    getGames, getStats, getUserCollections, toggleCollection, getRecommendations,
    getCurrentUser, setCurrentUser, checkHealth, getMockFilterOptions, findGame, followedAuthors, toggleAuthor
} from "./api.js";

const tabButtons = [...document.querySelectorAll(".tab-btn")];
const collectionButtons = [...document.querySelectorAll(".collection-tab-btn")];
const statusButton = byId("connection-status");
const notice = byId("connection-notice");
const dialog = byId("connection-dialog");
let tab = "search";
let collectionType = "all";
let revision = 0;
let searchTimer;
let writing = false;
let searchPage = 1;
let minRating = 0;
let explore = false;
let searchRequest;
let navigate;
let openAuth;
let connectionState;
let connectionProbe;

function gameCard(game, recommended = false, compact = recommended) {
    const card = element("article", "game-card");
    card.setAttribute("role", "listitem");
    const media = element("div", "card-media");
    const cover = element("div", "cover-frame");
    media.append(cover);
    if (recommended) {
        const model = game.recommend_mode === "embedding_cosine";
        const label = model ? "模型推薦" : game.match_score ? "標籤推薦" : "熱門遊戲";
        const badge = element("p", "match-score", label);
        if (model) badge.title = "使用 192 維遊戲向量排序";
        media.append(badge);
        card.dataset.recommendMode = game.recommend_mode ?? "popular";
    }
    cover.style.setProperty("--cover-hue", String((game.game_id * 57) % 360));
    const image = element("img", "game-card-cover");
    image.alt = `${game.title}封面`;
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove());
    const src = coverUrl(game);
    const placeholder = element("span", "cover-placeholder");
    const placeholderIcon = element("img");
    placeholderIcon.alt = "";
    placeholderIcon.src = new URL("../favicon.svg", import.meta.url).href;
    placeholder.append(placeholderIcon);
    cover.append(placeholder);
    if (src) {
        image.src = src;
        cover.append(image);
    }

    const body = element("div", "game-card-body");
    const header = element("div", "game-card-header");
    const url = safeUrl(game.game_url);
    const title = element(url ? "a" : "span", "game-card-title", game.title);
    if (url) {
        title.href = url;
        title.target = "_blank";
        title.rel = "noopener noreferrer";
    }
    const price = element("span", game.price_type === "free" ? "badge-free" : "badge-price", priceLabel(game));
    header.append(title, price);
    const tags = element("div", "game-card-tags");
    tags.append(...game.tags.map(tag => element("span", "tag-pill", `#${tag}`)));
    const actions = element("div", "game-card-actions");
    for (const [action, active, label, icon] of [
        ["collect", demoSignedIn() && game.is_collected, "收藏", "♥"],
        ["follow", demoSignedIn() && followedAuthors(getCurrentUser()).some(author => author.id === game.authors?.[0]?.id), "追蹤開發者", "🔔"]
    ]) {
        if (recommended && action === "follow") continue;
        const button = element("button", `btn-icon action-${action} ${active ? "active" : ""}`);
        if (recommended) {
            button.classList.add("one-click");
            button.textContent = "＋ 一鍵收藏";
        } else {
            const glyph = element("span", "", action === "follow" ? "♧" : icon);
            if (action === "follow") {
                // 線形鈴鐺使用固定 SVG，顏色跟隨按鈕狀態。
                glyph.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>';
            }
            glyph.setAttribute("aria-hidden", "true");
            const status = action === "collect" ? "已收藏" : "追蹤中";
            button.append(glyph, document.createTextNode(compact && active ? status : label));
        }
        button.type = "button";
        button.title = active ? `取消${label}` : label;
        button.setAttribute("aria-label", `${button.title} ${game.title}`);
        button.setAttribute("aria-pressed", String(active));
        button.addEventListener("click", () => updateCollection(game, action, button));
        actions.append(button);
    }
    const platforms = element("div", "platform-list");
    const platformIcons = { Windows: "⊞", macOS: "⌘", Linux: "🐧", Web: "🌐" };
    for (const platform of game.platforms) {
        const badge = element("span", "platform-badge");
        const icon = element("span", "", platformIcons[platform] || "•");
        icon.setAttribute("aria-hidden", "true");
        badge.append(icon, document.createTextNode(platform));
        platforms.append(badge);
    }
    const roundedRating = Math.round(game.rating);
    const rating = element("p", "game-card-meta", game.rating === null ? "尚無評分" : "★".repeat(roundedRating) + "☆".repeat(5 - roundedRating));
    if (game.rating !== null) rating.append(element("small", "", `${game.rating.toFixed(1)} · ${game.rating_count.toLocaleString()} 人`));
    body.append(header, rating);
    body.append(element("p", "card-muted", game.developer));
    if (!compact) body.append(platforms);
    if (compact && game.collected_at) body.append(element("p", "card-muted", `收藏於 ${new Date(game.collected_at).toLocaleDateString("zh-TW")}`));
    if (recommended && game.matched_tags.length) {
        const matches = element("p", "matched-tags", "命中標籤");
        if (game.recommend_mode === "tag_jaccard") {
            matches.title = `標籤 Jaccard 相似度 ${Math.round(game.similarity * 100)}%`;
        }
        matches.append(...game.matched_tags.map(tag => element("span", "tag-pill", `#${tag}`)));
        body.append(matches);
    }
    const footer = element("div", "card-footer");
    if (!compact) footer.append(tags);
    if (!compact) {
        const details = element("button", "btn-secondary details-button", "詳細資訊");
        details.type = "button";
        details.addEventListener("click", () => showGameDetails(game));
        footer.append(details);
    }
    footer.append(actions);
    body.append(footer);
    card.append(media, body);
    return card;
}

function fillFilters(id, options, name, type, selected = []) {
    const inputs = options.map(({ value, label }, index) => {
        const wrapper = element("label", "filter-choice");
        const input = element("input");
        input.type = type;
        input.name = name;
        input.value = value;
        input.checked = type === "radio" ? index === 0 : selected.includes(value);
        wrapper.append(input, document.createTextNode(label));
        return wrapper;
    });
    byId(id).replaceChildren(...inputs);
}

function syncFilterOptions(id, name, values) {
    const selected = selectedValues(name);
    const options = [...new Set([...values, ...selected])];
    const previous = [...byId(id).querySelectorAll("input")].map(input => input.value);
    if (options.length === previous.length && options.every((value, index) => value === previous[index])) return;
    fillFilters(id, options.map(value => ({ value, label: value })), name, "checkbox", selected);
}

function selectedValues(name) {
    return [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(input => input.value);
}

function searchParams() {
    const price = selectedValues("price")[0];
    const numeric = id => byId(id).value === "" ? null : Number(byId(id).value);
    const mock = getConnection().useMock;
    const min = price === "custom" ? numeric("min-price") : null;
    const max = price === "custom" ? numeric("max-price") : (PRICE_RANGES.find(range => range.value === price)?.maxPrice ?? null);
    if ([min, max].some(value => value !== null && (!Number.isFinite(value) || value < 0))) {
        throw new Error("請輸入有效的非負價格");
    }
    if (min !== null && max !== null && min > max) throw new Error("最低價格不可高於最高價格");
    return {
        keyword: byId("global-search").value.trim(),
        tags: selectedValues("tags"),
        platforms: selectedValues("platforms"),
        min_price: min, max_price: max,
        price_type: ["free", "pwyw"].includes(price) ? price : undefined,
        min_rating: explore ? Math.max(minRating, HIDDEN_GEM.minRating) : minRating,
        explore: explore && mock ? HIDDEN_GEM : undefined,
        sort_by: byId("sort-select").value,
        page: searchPage,
        limit: Number(byId("display-select").value)
    };
}

function clearSearchCriteria() {
    for (const input of document.querySelectorAll('input[name="tags"], input[name="platforms"], input[name="price"]')) {
        input.checked = input.name === "price" && input.value === "";
    }
    byId("global-search").value = "";
    updateRating(0);
    explore = false;
    byId("min-price").value = "";
    byId("max-price").value = "";
    byId("sort-select").value = "default";
}

function resetFilters() {
    clearSearchCriteria();
    refreshSearch();
}

function refreshSearch() {
    searchPage = 1;
    render();
}

function updateRating(value) {
    minRating = value;
    for (const button of byId("rating-filter").children) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.rating) === value));
    }
}

function renderPagination({ page, totalPages }) {
    const nav = byId("pagination");
    nav.hidden = totalPages <= 1;
    if (nav.hidden) {
        nav.replaceChildren();
        return;
    }
    const controls = [["上一頁", page - 1], ["下一頁", page + 1]].map(([label, target]) => {
        const button = element("button", "btn-secondary", label);
        button.disabled = target < 1 || target > totalPages;
        button.addEventListener("click", () => {
            searchPage = target;
            render();
        });
        return button;
    });
    nav.replaceChildren(controls[0], element("span", "", `${page} / ${totalPages}`), controls[1]);
}

function showNotice(message) {
    byId("connection-message").textContent = message;
    notice.hidden = !message;
    byId("use-mock").hidden = !message || getConnection().useMock;
}

function updateStatus(state) {
    const { mode, useMock } = getConnection();
    if (state) connectionState = state;
    statusButton.dataset.live = String(!useMock && connectionState === "LIVE");
    statusButton.textContent = `● ${useMock ? "itch.io 爬取快照" : (connectionState ?? "CONNECTING 連線中")}`;
    const hasDemoAccount = demoSignedIn();
    byId("user-menu-btn").hidden = !hasDemoAccount;
    byId("open-auth").hidden = hasDemoAccount;
    if (!hasDemoAccount) setMenu(false);
    byId("custom-price").hidden = selectedValues("price")[0] !== "custom";
    byId("explore-games").disabled = !useMock;
    byId("explore-games").title = useMock ? "" : "正式 API 的評分人數篩選待確認";
    statusButton.title = `資料模式 ${mode}`;
    if (useMock) byId("data-updated").hidden = true;
}

function checkCollectionConnection() {
    const { baseUrl, useMock } = getConnection();
    if (useMock || connectionState === "LIVE" || connectionProbe) return;
    updateStatus("CONNECTING 連線中");
    const probe = checkHealth(baseUrl);
    connectionProbe = probe;
    const finish = state => {
        if (connectionProbe !== probe) return;
        connectionProbe = undefined;
        if (tab === "collection" && !getConnection().useMock) updateStatus(state);
    };
    probe.then(() => finish("LIVE"), () => finish("OFFLINE 無法連線"));
}

function fallback(error) {
    useDemoFallback();
    searchPage = 1;
    showNotice(`${error.message} 已切換至本機 itch.io 爬取快照。`);
    updateStatus();
}

async function updateCollection(game, action, button) {
    if (!demoSignedIn()) {
        openAuth();
        return;
    }
    if (writing) return;
    writing = true;
    button.disabled = true;
    const userId = getCurrentUser();
    try {
        if (action === "follow") toggleAuthor(userId, game.authors?.[0]);
        else await toggleCollection(userId, game.game_id, action, game);
    } catch (error) {
        showNotice(error.message);
    } finally {
        writing = false;
        button.disabled = false;
        render();
    }
}

function displayDashboard(stats) {
    const time = byId("data-updated");
    const updated = !getConnection().useMock && stats.updated_at ? new Date(stats.updated_at) : null;
    time.hidden = !updated || Number.isNaN(updated.getTime());
    if (!time.hidden) {
        time.dateTime = updated.toISOString();
        time.textContent = `資料更新 ${updated.toLocaleString("zh-TW")}`;
    }
    renderDashboard(stats, {
        onTag(label) { applySearch({ tag: label }); },
        async onPoint(point) {
            try {
                const game = await findGame(point);
                if (game && tab === "dashboard") showGameDetails(game);
                else if (!game) showNotice("資料點缺少可辨識的遊戲資料。");
            } catch (error) { showNotice(error.message); }
        }
    });
}

async function render() {
    const request = ++revision;
    const { mode, useMock } = getConnection();
    const activeTab = tab;
    const panel = byId(`tab-${activeTab}`);
    searchRequest?.abort();
    searchRequest = new AbortController();
    byId("retry-data").hidden = true;
    byId("clear-explore").hidden = !explore || !useMock;
    try {
        updateStatus(!useMock && tab !== "collection" ? "CONNECTING 連線中" : undefined);
        panel.setAttribute("aria-busy", "true");
        if (tab === "search") {
            const grid = byId("games-grid");
            grid.setAttribute("aria-busy", "true");
            grid.replaceChildren(...Array.from({ length: 6 }, () => element("div", "game-skeleton")));
            byId("search-feedback").hidden = true;
            byId("empty-state").classList.add("hidden");
            byId("pagination").hidden = true;
            byId("result-count").textContent = "載入中…";
            const [result, options] = await Promise.all([
                getGames(searchParams(), searchRequest.signal),
                useMock ? getMockFilterOptions() : null
            ]);
            if (request !== revision) return;
            grid.setAttribute("aria-busy", "false");
            if (options) {
                syncFilterOptions("tag-filters", "tags", options.tags);
                syncFilterOptions("platform-filters", "platforms", options.platforms);
            } else {
                updateStatus("LIVE");
                for (const tag of result.data.flatMap(game => game.tags)) ensureTagOption(tag);
                for (const platform of result.data.flatMap(game => game.platforms)) ensureOption("platform-filters", "platforms", platform);
            }
            byId("result-count").textContent = `共 ${result.pagination.total} 款遊戲`;
            const suggestions = [...new Set(result.data.flatMap(game => [game.title, game.developer]))].slice(0, 12);
            byId("game-suggestions").replaceChildren(...suggestions.map(value => {
                const option = element("option");
                option.value = value;
                return option;
            }));
            byId("games-grid").replaceChildren(...result.data.map(game => gameCard(game)));
            renderPagination(result.pagination);
            byId("empty-state").classList.toggle("hidden", result.data.length > 0);
        } else if (tab === "dashboard") {
            byId("chart-message").textContent = "載入統計資料…";
            const stats = await getStats();
            if (request !== revision) return;
            if (!useMock) updateStatus("LIVE");
            try {
                await loadChartLibrary();
            } catch (error) {
                if (request !== revision) return;
                displayDashboard(stats);
                byId("chart-message").textContent = error.message;
                byId("retry-data").hidden = false;
                showNotice(error.message);
                return;
            }
            if (request === revision) displayDashboard(stats);
        } else {
            checkCollectionConnection();
            byId("collection-count").textContent = "載入收藏與推薦…";
            const user = getCurrentUser();
            const signedIn = demoSignedIn();
            const [games, recommendations] = signedIn ? await Promise.all([
                getUserCollections(user, "collected"), getRecommendations(user)
            ]) : [[], []];
            if (request !== revision) return;
            byId("collection-user-info").textContent = signedIn ? `展示帳號 ${user} · 收藏儲存在此瀏覽器` : "請使用展示帳號";
            const authors = signedIn ? followedAuthors(user) : [];
            const query = byId("collection-search").value.trim().toLowerCase();
            const shown = games.filter(game => [game.title, game.developer].some(value => value.toLowerCase().includes(query)));
            byId("collection-count").textContent = signedIn ? `已收藏 ${games.length} 款 · 追蹤 ${authors.length} 位開發者` : "請使用展示帳號";
            byId("collection-list").replaceChildren(...(collectionType === "followed" ? [] : shown.map(game => gameCard(game, false, true))));
            byId("followed-authors").replaceChildren(...(collectionType === "collected" ? [] : authors.filter(author => author.name.toLowerCase().includes(query)).map(author => {
                const row = element("div", "author-row");
                const browse = element("button", "btn-secondary", author.name);
                browse.addEventListener("click", () => {
                    applySearch({ keyword: author.name });
                });
                const remove = element("button", "btn-secondary", "取消追蹤");
                remove.addEventListener("click", () => {
                    try { toggleAuthor(user, author); render(); } catch (error) { showNotice(error.message); }
                });
                row.append(browse, remove);
                if (author.followed_at) row.append(element("span", "card-muted", new Date(author.followed_at).toLocaleDateString("zh-TW")));
                return row;
            })));
            byId("recommendations-grid").replaceChildren(...recommendations.map(game => gameCard(game, true)));
            byId("collection-empty").classList.toggle("hidden", (collectionType !== "followed" && shown.length > 0) || (collectionType !== "collected" && byId("followed-authors").children.length > 0));
            byId("recommendations-empty").classList.toggle("hidden", recommendations.length > 0);
        }
    } catch (error) {
        if (request !== revision || error.name === "AbortError") return;
        byId("games-grid").setAttribute("aria-busy", "false");
        if (activeTab !== "collection" && canFallback(error, { mode, useMock })) {
            fallback(error);
            await render();
        } else {
            if (activeTab !== "collection" && !useMock) updateStatus(error.offline || error.status >= 500 ? "OFFLINE 無法連線" : "LIVE API 回應錯誤");
            if (activeTab === "search") {
                byId("games-grid").replaceChildren();
                byId("pagination").hidden = true;
                byId("result-count").textContent = "無法載入遊戲";
            } else if (activeTab === "collection") {
                byId("collection-list").replaceChildren();
                byId("recommendations-grid").replaceChildren();
            } else {
                destroyCharts();
            }
            byId("retry-data").hidden = false;
            const feedback = byId(activeTab === "search" ? "search-feedback" : activeTab === "dashboard" ? "chart-message" : "collection-count");
            feedback.hidden = false;
            feedback.textContent = error.message || "資料載入失敗";
            showNotice(feedback.textContent);
        }
    } finally {
        if (request === revision || activeTab !== tab) panel.setAttribute("aria-busy", "false");
    }
}

function switchTab(next) {
    clearTimeout(searchTimer);
    destroyCharts();
    tab = next;
    for (const button of tabButtons) {
        const active = button.dataset.tab === tab;
        button.setAttribute("aria-selected", String(active));
        byId(`tab-${button.dataset.tab}`).classList.toggle("hidden", !active);
    }
    render();
}

function renderUser() {
    const user = MOCK_USERS.find(option => option.id === getCurrentUser()) ?? MOCK_USERS[0];
    byId("user-name").textContent = `展示帳號 · ${user.name}`;
    byId("user-avatar").textContent = user.avatar;
}

function setMenu(open) {
    byId("user-menu-btn").setAttribute("aria-expanded", String(open));
    byId("user-dropdown").hidden = !open;
    byId("user-dropdown").classList.toggle("open", open);
}

fillFilters("tag-filters", ALL_TAGS.map(tag => ({ value: tag, label: tag })), "tags", "checkbox");
fillFilters("platform-filters", ALL_PLATFORMS.map(platform => ({ value: platform, label: platform })), "platforms", "checkbox");
fillFilters("price-filters", [...PRICE_RANGES, { value: "pwyw", label: "隨喜付費" }, { value: "custom", label: "自訂 USD 區間" }], "price", "radio");
for (const id of ["tag-filters", "platform-filters", "price-filters"]) byId(id).addEventListener("change", refreshSearch);
for (const button of tabButtons) button.addEventListener("click", () => navigate(button.dataset.tab));
for (const id of ["go-to-search", "go-to-search-from-rec"]) byId(id).addEventListener("click", () => navigate("search"));
for (const id of ["clear-filters", "reset-filters-from-empty"]) byId(id).addEventListener("click", resetFilters);
for (const button of collectionButtons) {
    button.addEventListener("click", () => {
        collectionType = button.dataset.type;
        for (const option of collectionButtons) option.setAttribute("aria-pressed", String(option === button));
        render();
    });
}
byId("sort-select").addEventListener("change", refreshSearch);
byId("display-select").addEventListener("change", refreshSearch);
for (const value of [0, 3, 4, 4.5]) {
    const button = element("button", "rating-option", value ? `★${value}+` : "不限");
    button.type = "button";
    button.dataset.rating = String(value);
    button.setAttribute("aria-pressed", String(value === 0));
    button.addEventListener("click", () => {
        updateRating(value === minRating ? 0 : value);
        refreshSearch();
    });
    byId("rating-filter").append(button);
}
byId("global-search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchPage = 1;
    if (tab !== "search") {
        navigate("search");
    } else {
        revision += 1;
        searchRequest?.abort();
        searchTimer = setTimeout(render, SEARCH_DEBOUNCE);
    }
});
byId("user-menu-btn").addEventListener("click", () => {
    setMenu(byId("user-menu-btn").getAttribute("aria-expanded") !== "true");
});
for (const option of document.querySelectorAll(".user-option[data-user-id]")) {
    option.addEventListener("click", () => {
        setCurrentUser(Number(option.dataset.userId));
        setMenu(false);
        renderUser();
        render();
    });
}
document.addEventListener("click", event => {
    if (!event.target.closest("#user-menu-btn, #user-dropdown")) setMenu(false);
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape") setMenu(false);
});
statusButton.addEventListener("click", () => {
    const { baseUrl } = getConnection();
    byId("connection-mode").value = getConnection().mode;
    byId("health-result").textContent = "";
    byId("connection-url").value = baseUrl;
    byId("connection-error").textContent = "";
    dialog.showModal();
});
byId("close-connection").addEventListener("click", () => dialog.close());
byId("reset-connection").addEventListener("click", () => {
    resetConnection();
    connectionState = connectionProbe = undefined;
    dialog.close();
    showNotice("");
    updateStatus();
    render();
});
byId("connection-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
        searchPage = 1;
        saveConnection(byId("connection-mode").value, byId("connection-url").value);
        connectionState = connectionProbe = undefined;
        dialog.close();
        showNotice("");
        updateStatus();
        render();
    } catch (error) {
        byId("connection-error").textContent = error.message;
    }
});
byId("use-mock").addEventListener("click", () => {
    saveConnection("mock", getConnection().baseUrl);
    connectionState = connectionProbe = undefined;
    showNotice("");
    updateStatus();
    render();
});
function ensureOption(id, name, value) {
    const container = byId(id);
    if ([...container.querySelectorAll("input")].some(input => input.value === value)) return;
    const label = element("label", "filter-choice");
    const input = element("input");
    input.type = "checkbox";
    input.name = name;
    input.value = value;
    label.append(input, document.createTextNode(value));
    container.append(label);
}
function ensureTagOption(tag) { ensureOption("tag-filters", "tags", tag); }

function applySearch({ keyword = "", tag } = {}) {
    clearSearchCriteria();
    byId("global-search").value = keyword;
    if (tag) {
        ensureTagOption(tag);
        const input = [...byId("tag-filters").querySelectorAll("input")].find(node => node.value === tag);
        if (input) input.checked = true;
    }
    searchPage = 1;
    navigate("search");
}

byId("test-connection").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        await checkHealth(byId("connection-url").value);
        byId("health-result").textContent = "統計 API 連線成功。";
    } catch (error) {
        byId("health-result").textContent = error.message;
    } finally { button.disabled = false; }
});
for (const id of ["min-price", "max-price"]) byId(id).addEventListener("change", refreshSearch);
byId("retry-data").addEventListener("click", () => { retryConnection(); showNotice(""); render(); });
byId("collection-search").addEventListener("input", render);
byId("clear-explore").addEventListener("click", () => { explore = false; refreshSearch(); });
byId("clear-search").addEventListener("click", () => {
    byId("global-search").value = "";
    searchPage = 1;
    navigate("search");
});
byId("clear-explore").textContent = `清除探索規則（★${HIDDEN_GEM.minRating}+、${HIDDEN_GEM.minRatingCount}～${HIDDEN_GEM.maxRatingCount} 人）`;
byId("explore-games").addEventListener("click", () => {
    clearSearchCriteria();
    explore = true;
    searchPage = 1;
    navigate("search");
});
const smallViewport = matchMedia("(max-width: 768px)");
const drawer = document.querySelector(".filter-drawer");
drawer.open = !smallViewport.matches;
smallViewport.addEventListener?.("change", event => { drawer.open = !event.matches; });
openAuth = mountAuth(() => {
    setMenu(false);
    render();
});

await initializeConnection();
renderUser();
navigate = mountRouter(switchTab);
document.dispatchEvent?.(new Event("itchio:ready"));
