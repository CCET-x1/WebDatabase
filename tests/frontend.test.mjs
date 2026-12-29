import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const values = new Map();
globalThis.localStorage = { getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
globalThis.location = { protocol: "http:", hostname: "test" };
const config = await import("../frontend/js/config.js");
const api = await import("../frontend/js/api.js");
const { loadMockGames, buildMockStats } = await import("../frontend/js/mockData.js");
const mockFile = new URL("../frontend/data/mock-games.json", import.meta.url);
const nativeFetch = globalThis.fetch;
let failMockRead = true;
globalThis.fetch = async url => {
    assert.equal(String(url), mockFile.href);
    if (failMockRead) return new Response("", { status: 404 });
    return new Response(readFileSync(mockFile));
};
await assert.rejects(loadMockGames(), /mock-games\.json.*404/);
failMockRead = false;
const MOCK_GAMES = await loadMockGames();
globalThis.fetch = nativeFetch;
const { adaptGame, adaptGamePage } = await import("../frontend/js/adapters.js");
const page = options => api.getGames({ limit: MOCK_GAMES.length, ...options });

test("展示資料、多標籤、平台、評分、搜尋、分頁與取消", async () => {
    assert.equal(MOCK_GAMES.length, 540);
    assert.equal(new Set(MOCK_GAMES.map(game => game.game_id)).size, 540);
    const result = await page({ tags: ["Pixel Art", "Horror"], platforms: ["Linux", "Web"], min_rating: 3 });
    const expected = MOCK_GAMES.filter(g => g.tags.includes("Pixel Art") && g.tags.includes("Horror") &&
        g.platforms.some(p => ["Linux", "Web"].includes(p)) && g.rating >= 3);
    assert(expected.length > 0);
    assert.deepEqual(result.data.map(g => g.game_id).sort(), expected.map(g => g.game_id).sort());
    assert((await page({ keyword: MOCK_GAMES[0].developer })).data.length > 0);
    assert((await page({ keyword: MOCK_GAMES[0].title })).data.every(g => g.title.toLowerCase().includes(MOCK_GAMES[0].title.toLowerCase())));
    const second = await api.getGames({ page: 2, limit: 12, sort_by: "default" });
    assert.equal(second.pagination.totalPages, 45);
    assert.equal(second.data[0].game_id, MOCK_GAMES[12].game_id);
    const controller = new AbortController();
    const request = api.getGames({}, controller.signal);
    controller.abort();
    await assert.rejects(request, { name: "AbortError" });
});

test("舊版收藏資料與有效收藏遷移", async () => {
    const key = "itchio_itch_snapshot_collections_1";
    const id = MOCK_GAMES[0].game_id;
    for (const value of ["null", "[]", "{", JSON.stringify({1: null, [id]: {is_collected: true}})]) {
        values.set(key, value);
        const result = await api.getGames({ limit: 12 });
        assert.equal(result.data.length, 12);
    }
    assert.equal((await api.getUserCollections(1, "collected"))[0].game_id, id);
    values.delete(key);
});

test("四種價格、USD 區間及未知價格隔離", async () => {
    const free = (await page({ price_type: "free", max_price: 0 })).data;
    const pwyw = (await page({ price_type: "pwyw" })).data;
    const range = (await page({ min_price: 2, max_price: 5, sort_by: "price_asc" })).data;
    assert.equal(free.length, 229);
    assert.equal(pwyw.length, 248);
    assert(range.length && range.every(g => g.currency === "USD" && g.price >= 2 && g.price <= 5));
    assert(range.every((g, i) => i === 0 || g.price >= range[i - 1].price));
});

test("統計口徑、互斥價格區間、KPI 與空資料", async () => {
    const stats = await api.getStats();
    const rated = MOCK_GAMES.filter(g => g.rating !== null);
    assert.equal(stats.summary.total_games, 540);
    assert.equal(stats.summary.total_tags, new Set(MOCK_GAMES.flatMap(g => g.tags)).size);
    assert.equal(stats.summary.free_ratio, 229 * 100 / 540);
    assert.equal(stats.summary.avg_rating, rated.reduce((n, g) => n + g.rating, 0) / rated.length);
    assert.equal(stats.price_dist.counts.reduce((a, b) => a + b, 0), 540);
    assert.equal(stats.rating_scatter.length, rated.length);
    assert.equal(buildMockStats([]).summary.avg_rating, null);
});

test("收藏持久化、作者追蹤、Jaccard 推薦與詳細資料", async () => {
    const game = MOCK_GAMES[20];
    const prior = await api.getRecommendations(91);
    await api.toggleCollection(91, game.game_id, "collect");
    assert((await api.getUserCollections(91, "collected"))[0].collected_at);
    const recommendations = await api.getRecommendations(91);
    assert.notDeepEqual(recommendations, prior);
    assert(!recommendations.some(g => g.game_id === game.game_id));
    assert(recommendations.some(g => g.similarity > 0));
    assert(recommendations.some(g => g.recommend_mode === "tag_jaccard"));
    api.toggleAuthor(91, game.authors[0]);
    assert.equal(api.followedAuthors(91)[0].name, game.authors[0].name);
    api.toggleAuthor(91, game.authors[0]);
    assert.equal(api.followedAuthors(91).length, 0);
    assert.equal((await api.findGame({ game_id: game.game_id })).title, game.title);
    await api.toggleCollection(91, game.game_id, "collect");
    assert.equal((await api.getUserCollections(91, "collected")).length, 0);
});

test("猜你喜歡以提交的 192 維向量排名並排除收藏", async () => {
    const previous = globalThis.fetch;
    const file = readFileSync(new URL("../backend/data/game_embeddings.json", import.meta.url));
    const vectors = JSON.parse(file);
    const vectorUrl = new URL("../frontend/data/game_embeddings.json", import.meta.url);
    const game = MOCK_GAMES.find(item => item.title === "Celeste");
    const user = 92;
    globalThis.fetch = async url => {
        assert.equal(String(url), vectorUrl.href);
        return new Response(file);
    };
    try {
        assert.equal(vectors[game.game_id].length, 192);
        await api.toggleCollection(user, game.game_id, "collect");
        const ranked = await api.getRecommendations(user);
        assert.equal(ranked.length, 10);
        assert(ranked.every(item => item.recommend_mode === "embedding_cosine"));
        assert(!ranked.some(item => item.game_id === game.game_id));
        const liked = vectors[game.game_id];
        const cosine = vector => liked.reduce((sum, value, i) => sum + value * vector[i], 0) /
            (Math.hypot(...liked) * Math.hypot(...vector));
        const scores = ranked.map(item => cosine(vectors[item.game_id]));
        assert(scores.every((score, index) => Math.abs(ranked[index].similarity - score) < 1e-10));
        assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    } finally {
        await api.toggleCollection(user, game.game_id, "collect");
        globalThis.fetch = previous;
    }
});

test("LIVE 可保存展示收藏並以同一份 192 維模型推薦", async () => {
    const previous = globalThis.fetch;
    const originalUser = api.getCurrentUser();
    const user = 2;
    const celeste = MOCK_GAMES.find(game => game.title === "Celeste");
    const liveOnly = { ...celeste, game_id: 9990001, title: "Live only" };
    config.saveConnection("live", "https://api.example.net");
    api.setCurrentUser(user);
    const requests = [];
    globalThis.fetch = async (url, options) => {
        requests.push([new URL(url).pathname, options.method ?? "GET"]);
        return Response.json([celeste, liveOnly]);
    };
    try {
        await api.toggleCollection(user, celeste.game_id, "collect", celeste);
        await api.toggleCollection(user, liveOnly.game_id, "collect", liveOnly);
        const search = await api.getGames();
        assert(search.data.every(game => game.is_collected));
        const saved = await api.getUserCollections(user, "collected");
        assert.deepEqual(new Set(saved.map(game => game.title)), new Set(["Celeste", "Live only"]));
        const recommendations = await api.getRecommendations(user);
        assert.equal(recommendations.length, 10);
        assert(recommendations.every(game => game.recommend_mode === "embedding_cosine"));
        assert(!recommendations.some(game => game.game_id === celeste.game_id));
        assert.deepEqual(requests, [["/api/games", "GET"]]);
        assert.equal(config.getConnection().mode, "live");
        config.saveConnection("mock", "https://api.example.net");
        assert.equal((await api.getUserCollections(user, "collected")).length, 2);
    } finally {
        await api.toggleCollection(user, liveOnly.game_id, "collect");
        await api.toggleCollection(user, celeste.game_id, "collect");
        api.setCurrentUser(originalUser);
        globalThis.fetch = previous;
        config.resetConnection();
    }
});

test("Live 契約、未知欄位、HTTP 狀態、Auto 隔離與分頁回應", async () => {
    assert.equal(adaptGame({ id: 8, price: null, rating: null }).price_type, "unknown");
    assert.equal(adaptGame({ gameId: 8, authors: [{ name: "Studio" }] }).developer, "Studio");
    assert.throws(() => adaptGamePage({}, 12), /格式/);
        assert.deepEqual(adaptGamePage({ games: [] }, 12).games, []);
        assert.deepEqual(adaptGamePage({ items: [] }, 12).games, []);
    const previous = globalThis.fetch;
    const requests = [];
    try {
        config.saveConnection("live", "https://api.example.test");
        globalThis.fetch = async (url, options) => {
            requests.push([new URL(url), options]);
            return Response.json([{ game_id: 500, title: "Live", price: null, rating: null }]);
        };
        const result = await api.getGames({ tags: ["RPG", "Action"], min_price: 0, max_price: 0, price_type: "free" });
        assert.equal(requests.length, 1);
        assert.equal(requests[0][0].searchParams.get("tags"), "RPG,Action");
        assert.equal(requests[0][0].searchParams.get("page"), "1");
        assert.equal(requests[0][0].searchParams.get("price_type"), "free");
        assert.equal(requests[0][0].searchParams.get("min_price"), "0");
        assert.equal(result.data[0].rating, null);
        assert.equal(requests.length, 1);
        globalThis.fetch = async () => Response.json({}, { status: 401 });
        await assert.rejects(api.getGames(), error => error.status === 401 && !config.canFallback(error));
        config.saveConnection("auto", "https://api.example.test");
        assert(!config.canFallback({ status: 403, offline: true }));
        globalThis.fetch = async () => Response.json({}, { status: 503 });
        await assert.rejects(api.getGames(), error => error.status === 503 && config.canFallback(error));
        config.useDemoFallback();
        assert(config.getConnection().useMock);
        assert.equal(JSON.parse(values.get("itchio_connection")).mode, "auto");
        config.retryConnection();
        assert(!config.getConnection().useMock);
        globalThis.fetch = async url => {
            const search = new URL(url).searchParams;
            const page = Number(search.get("page") ?? 1);
            return Response.json({ data: [{ id: page, title: "Live" }], pagination: { page, page_size: 12, total: 24, total_pages: 2 } });
        };
        assert.equal((await api.getGames({ page: 2, limit: 12 })).data[0].game_id, 2);
    } finally { globalThis.fetch = previous; config.resetConnection(); }
});

test("Pages 資源、ES Modules、HTML ID 與空 .nojekyll", () => {
    const html = readFileSync(new URL("../frontend/index.html", import.meta.url), "utf8");
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(ids.length, new Set(ids).size);
    assert(!html.includes("cdn.tailwindcss.com"));
    assert(!html.includes("lg:col-span-3"));
    for (const [, asset] of html.matchAll(/(?:src|href)="(\.[^"]+)"/g)) {
        const path = asset === "./" ? "./index.html" : asset;
        assert(readFileSync(new URL(path, new URL("../frontend/", import.meta.url))).length);
    }
    for (const module of ["app", "dashboard", "auth", "game-view"]) {
        const js = readFileSync(new URL(`../frontend/js/${module}.js`, import.meta.url), "utf8");
        for (const [, id] of js.matchAll(/(?:byId|getElementById)\("([^"]+)"\)/g)) {
            if (id !== "game-detail-title") assert(ids.includes(id), id);
        }
    }
    assert.equal(readFileSync(new URL("../frontend/.nojekyll", import.meta.url)).length, 0);
});
test("模擬 DOM：三頁、詳細資訊、圖表生命週期與收藏更新", async () => {
    class Node {
        constructor() {
            this.children = []; this.attrs = {}; this.dataset = {}; this.events = {};
            this.value = ""; this.style = { setProperty() {} }; this.flags = new Set();
            this.classList = { add: key => this.flags.add(key),
                toggle: (key, on) => on ? this.flags.add(key) : this.flags.delete(key) };
        }
        setAttribute(key, value) { this.attrs[key] = value; }
        getAttribute(key) { return this.attrs[key]; }
        addEventListener(key, listener) { this.events[key] = listener; }
        append(...nodes) { for (const node of nodes) if (node instanceof Node) node.parentElement = this; this.children.push(...nodes); }
        replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
        querySelectorAll() { return this.children.flatMap(label => label.children.slice(0, 1)); }
        getContext() { return { createLinearGradient() { return { addColorStop() {} }; } }; }
        showModal() { this.open = true; }
        close() { this.open = false; }
        click() { this.events.click?.({ currentTarget: this }); }
    }
    const html = readFileSync(new URL("../frontend/index.html", import.meta.url), "utf8");
    const nodes = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], new Node()]));
    nodes["display-select"].value = "12";
    nodes["sort-select"].value = "default";
    const tabs = ["search", "dashboard", "collection"].map(tab => Object.assign(new Node(), { dataset: { tab } }));
    const collectionTabs = ["all", "collected", "followed"].map(type => Object.assign(new Node(), { dataset: { type } }));
    const filterInputs = () => ["tag-filters", "platform-filters", "price-filters"].flatMap(id => nodes[id].querySelectorAll());
    globalThis.document = {
        baseURI: "http://localhost:3000/nkust/",
        getElementById: id => nodes[id],
        querySelector: () => ({ open: true }),
        querySelectorAll(selector) {
            if (selector === ".tab-btn") return tabs;
            if (selector === ".collection-tab-btn") return collectionTabs;
            if (selector === ".user-option[data-user-id]") return [];
            const match = selector.match(/^input\[name="([\w-]+)"\]/);
            return match ? filterInputs().filter(input => input.name === match[1] && (!selector.endsWith(":checked") || input.checked)) : filterInputs();
        },
        createElement: () => new Node(), createTextNode: value => value, addEventListener() {}
    };
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.sessionStorage = { getItem: () => null };
    const charts = [];
    const listeners = {};
    globalThis.window = {
        addEventListener: (name, handler) => { listeners[name] = handler; },
        Chart: class {
            constructor(_canvas, config) { this.config = config; charts.push(this); }
            destroy() { this.destroyed = true; }
        }
    };
    let hash = "#search";
    Object.defineProperty(location, "hash", {
        get: () => hash, set: value => { hash = `#${value}`; listeners.hashchange(); }
    });
    const ready = async predicate => {
        for (let turn = 0; turn < 50; turn++) {
            if (predicate()) return;
            await new Promise(resolve => setTimeout(resolve, 30));
        }
        assert.fail("畫面沒有更新到預期狀態");
    };
    await import("../frontend/js/app.js");
    await ready(() => nodes["games-grid"].children.length === 12);
    assert.equal(nodes["result-count"].textContent, "共 540 款遊戲");
    const body = nodes["games-grid"].children[0].children[1];
    const footer = body.children.at(-1);
    footer.children.find(node => node.textContent === "詳細資訊").click();
    assert(nodes["game-details"].open);
    nodes["game-details"].close();
    tabs[1].click();
    await ready(() => charts.length === 3);
    assert.deepEqual(charts.map(chart => chart.config.type), ["bar", "doughnut", "scatter"]);
    assert.equal(nodes["kpi-cards"].children.length, 4);
    charts[0].config.options.onClick({}, [{ index: 0 }]);
    await ready(() => location.hash === "#search" && nodes["result-count"].textContent !== "共 540 款遊戲");
    assert(charts.every(chart => chart.destroyed));
    tabs[2].click();
    await ready(() => nodes["recommendations-grid"].children.length > 0);
    const count = nodes["collection-list"].children.length;
    const card = nodes["recommendations-grid"].children[0];
    card.children[1].children.at(-1).children.at(-1).children[0].click();
    await ready(() => nodes["collection-list"].children.length === count + 1);
});
