"""Run Chromium against the actual site with a temporary GitHub Pages-like URL."""
import argparse
import html
import os
import re
import subprocess
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
PROBE = """
const output = document.createElement("output");
output.id = "browser-check";
document.body.append(output);
const el = id => document.getElementById(id);
const assert = (condition, label) => { if (!condition) throw Error(label); };
const wait = async (predicate, label) => {
    for (let i = 0; i < 60; i++) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw Error(label);
};
window.addEventListener("error", event => output.dataset.runtimeError = event.message);
try {
    const saved = JSON.parse(sessionStorage.getItem("browser-smoke-reload"));
    if (saved) {
        await wait(() => el("collection-list").querySelectorAll("article").length === saved.count, "collection persists on reload");
        sessionStorage.removeItem("browser-smoke-reload");
        output.dataset.charts = saved.charts;
        output.dataset.width = innerWidth;
        output.dataset.height = innerHeight;
        output.dataset.state = "pass";
    } else {
    await wait(() => el("games-grid").querySelectorAll("article").length === 12, "initial cards");
    assert(el("result-count").textContent.includes("540"), "catalog total");
    assert(document.documentElement.scrollWidth <= innerWidth + 1, "horizontal overflow");
    assert(el("tag-filters").querySelector("input[value='Romance']"), "Romance filter");
    assert(el("tag-filters").querySelector("input[value='Pixel Art']"), "catalog filter");
    assert(el("platform-filters").querySelector("input[value=Android]"), "platform filters");
    assert(el("price-filters").querySelectorAll("input").length === 6, "price filters");
    assert(el("rating-filter").querySelectorAll("button").length === 4, "rating filters");
    assert(el("user-menu-btn").hidden !== el("open-auth").hidden, "mutually exclusive login UI");
    if (innerWidth > 768) {
        const sidebar = document.querySelector(".search-layout aside").getBoundingClientRect();
        const results = document.querySelector(".search-results").getBoundingClientRect();
        assert(Math.abs(sidebar.top - results.top) <= 1 && results.left > sidebar.right, "desktop sidebar alignment");
        assert(sidebar.width === 280 && results.width > 600, "desktop width allocation");
    } else {
        assert(!document.querySelector(".filter-drawer").open, "mobile filter drawer");
    }
    assert(!performance.getEntriesByType("resource").some(entry => !entry.name.startsWith(location.origin) && !entry.name.startsWith("data:") && !(entry.initiatorType === "img" && new URL(entry.name).hostname.endsWith(".itch.zone"))), "external dependency");
    assert(!performance.getEntriesByType("resource").some(entry => entry.name.includes("/api/")), "mock triggered a live request");
    el("games-grid").querySelector(".details-button").click();
    assert(el("game-details").open, "detail dialog");
    el("game-details").close();
    el("user-menu-btn").click();
    el("header-demo-logout").click();
    assert(el("user-menu-btn").hidden && !el("open-auth").hidden, "demo logout");
    el("open-auth").click();
    el("demo-login").click();
    assert(!el("user-menu-btn").hidden && el("open-auth").hidden, "demo sign in");
    await wait(() => el("games-grid").querySelectorAll("article").length === 12, "catalog after login");
    const beforePage = el("games-grid").querySelector("article .game-card-title").textContent;
    el("pagination").querySelectorAll("button")[1].click();
    await wait(() => el("games-grid").querySelector("article .game-card-title")?.textContent !== beforePage &&
        el("games-grid").querySelectorAll("article").length === 12, "next page");
    el("sort-select").value = "price_desc";
    el("sort-select").dispatchEvent(new Event("change"));
    await wait(() => el("pagination").textContent.includes("1 /"), "sort resets page");
    document.querySelector("#tag-filters input[value='Romance']").click();
    document.querySelector("#platform-filters input[value='Web']").click();
    await wait(() => el("games-grid").getAttribute("aria-busy") === "false", "combined filters");
    assert(!el("result-count").textContent.includes("540"), "filter changes total");
    el("clear-filters").click();
    await wait(() => el("result-count").textContent.includes("540"), "reset filters");
    const field = el("global-search");
    field.value = "invalid-game-name";
    field.dispatchEvent(new Event("input"));
    await wait(() => el("result-count").textContent.includes("0"), "empty query");
    el("clear-search").click();
    await wait(() => el("games-grid").querySelectorAll("article").length === 12, "clear search");
    el("tab-btn-dashboard").click();
    await wait(() => el("kpi-cards").children.length === 4, "four KPI cards");
    const chart = window.Chart?.getChart("chart-top-tags");
    output.dataset.charts = String(Boolean(chart));
    assert(chart, "local Chart.js did not render");
    if (chart) {
        assert(window.Chart.getChart("chart-price-dist") && window.Chart.getChart("chart-rating-scatter"), "three charts");
        chart.options.onClick({}, [{ index: 0 }]);
        await wait(() => !el("tab-search").classList.contains("hidden") &&
            el("games-grid").getAttribute("aria-busy") === "false" &&
            el("result-count").textContent !== "共 540 款遊戲", "tag navigation");
        assert(!window.Chart.getChart("chart-top-tags"), "chart destroy");
    }
    el("tab-btn-dashboard").click();
    await wait(() => Boolean(window.Chart.getChart("chart-rating-scatter")), "redraw dashboard");
    window.Chart.getChart("chart-rating-scatter").options.onClick({}, [{ index: 0 }]);
    await wait(() => el("game-details").open, "scatter opens details");
    el("game-details").close();
    el("explore-games").click();
    await wait(() => !el("tab-search").classList.contains("hidden") &&
        !el("clear-explore").hidden && el("games-grid").getAttribute("aria-busy") === "false", "exploration filter");
    el("tab-btn-collection").click();
    await wait(() => el("recommendations-grid").querySelector(".one-click"), "recommendation cards");
    const count = el("collection-list").querySelectorAll("article").length;
    el("recommendations-grid").querySelector(".one-click").click();
    await wait(() => el("collection-list").querySelectorAll("article").length === count + 1, "collection update");
    el("collection-list").querySelector(".action-follow").click();
    await wait(() => el("followed-authors").querySelector(".author-row"), "author follow");
    assert(JSON.parse(localStorage.getItem("itchio_itch_snapshot_collections_1")), "persistent collection storage");
    assert(!output.dataset.runtimeError, "uncaught JavaScript error");
    sessionStorage.setItem("browser-smoke-reload", JSON.stringify({ count: count + 1, charts: output.dataset.charts }));
    location.reload();
    }
} catch (error) {
    output.dataset.state = "fail";
    output.textContent = error.message;
}
"""

WRAPPER = """<link rel="icon" href="/nkust/favicon.svg"><iframe style="display:block;width:{width}px;height:{height}px;border:0" src="{site}/"></iframe>
<script>
const poll = setInterval(() => {{
    const result = document.querySelector("iframe").contentDocument?.getElementById("browser-check");
    if (result?.dataset.state) {{
        document.body.append(result.cloneNode(true));
        clearInterval(poll);
    }}
}}, 100);
</script>"""

FAILURE_PROBE = r"""
const out = document.createElement("output");
out.id = "browser-check";
document.body.append(out);
const wait = async predicate => {
    for (let i = 0; i < 80; i++) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 45));
    }
    throw Error("狀態未更新");
};
try {
    if (location.pathname.startsWith("/missing-module/")) {
        await wait(() => !document.getElementById("startup-notice").hidden);
        if (!document.querySelector("#startup-notice a")) throw Error("缺少重新載入入口");
        out.textContent = document.getElementById("startup-message").textContent;
    } else if (location.pathname.startsWith("/missing-chart/")) {
        await wait(() => document.querySelectorAll("#games-grid article").length === 12);
        document.getElementById("tab-btn-dashboard").click();
        await wait(() => !document.getElementById("retry-data").hidden);
        if (document.querySelectorAll("#kpi-cards .kpi-card").length !== 4) throw Error("圖表失敗不應影響 KPI");
        document.getElementById("retry-data").click();
        await wait(() => window.Chart?.getChart("chart-top-tags"));
        out.textContent = "首頁不依賴圖表，圖表 404 後可重試";
    } else {
        await wait(() => !document.getElementById("retry-data").hidden);
        const message = document.getElementById("search-feedback").textContent;
        if (!/mock-games\.json.*HTTP 404/.test(message)) throw Error(message);
        if (document.getElementById("games-grid").getAttribute("aria-busy") !== "false") throw Error("Loading 未結束");
        document.getElementById("retry-data").click();
        await wait(() => document.querySelectorAll("#games-grid article").length === 12);
        out.textContent = "404 後可重試並恢復 12 張卡片";
    }
    out.dataset.state = "pass";
} catch (error) { out.dataset.state = "fail"; out.textContent = error.message; }
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND), **kwargs)

    def do_GET(self):
        parsed = urlsplit(self.path)
        route = parsed.path
        if route == "/viewport":
            params = parse_qs(parsed.query)
            width, height = int(params["w"][0]), int(params["h"][0])
            body = WRAPPER.format(width=width, height=height, site="/nkust")
        elif route == "/capture":
            params = parse_qs(parsed.query)
            width = int(params["w"][0])
            body = f'<link rel="icon" href="/shot/favicon.svg"><style>html,body{{margin:0;background:#0a1122}}iframe{{display:block;border:0}}</style><iframe width="{width}" height="{int(params["h"][0])}" src="/shot/"></iframe>'
        elif route == "/shot/":
            body = (FRONTEND / "index.html").read_text(encoding="utf-8")
        elif route in {"/nkust/", "/missing-module/", "/missing-json/", "/missing-chart/"}:
            original = (FRONTEND / "index.html").read_text(encoding="utf-8")
            probe = PROBE if route == "/nkust/" else FAILURE_PROBE
            if route == "/nkust/":
                seed = "<script>if(!localStorage.getItem('itchio_itch_snapshot_collections_1'))localStorage.setItem('itchio_itch_snapshot_collections_1','null');</script>"
                original = original.replace("</head>", seed + "</head>")
            body = original.replace("</body>", f'<script type="module">{probe}</script></body>')
        else:
            prefix = next((site for site in ("nkust", "shot", "missing-module", "missing-json", "missing-chart") if route.startswith("/" + site + "/")), "")
            if prefix:
                self.path = route[len(prefix) + 1:]
            if prefix == "missing-module" and self.path == "/js/mockData.js":
                self.send_error(404)
                return
            if prefix == "missing-json" and self.path == "/data/mock-games.json" and not self.server.failed_json:
                self.server.failed_json = True
                self.send_error(404)
                return
            if prefix == "missing-chart" and self.path.endswith("/chart-4.4.1.umd.js") and not self.server.failed_chart:
                self.server.failed_chart = True
                self.send_error(404)
                return
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        # 虛擬頁面及錯誤注入避免依賴瀏覽器的 HTTP 快取。
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body.encode("utf-8"))

    def log_request(self, code="-", size="-"):
        if str(code) not in {"200", "304"} and self.path != "/js/config.local.js":
            print(f"Network {self.path}: HTTP {code}", flush=True)

    def log_message(self, *_args):
        return


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chrome", default=str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) /
                                                 "Google/Chrome/Application/chrome.exe"))
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.failed_json = False
        server.failed_chart = False
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            base = f"http://127.0.0.1:{server.server_port}"
            sizes = ((1920, 1080), (1440, 900), (1366, 768), (768, 1024), (390, 844))
            routes = [f"/viewport?w={width}&h={height}" for width, height in sizes]
            routes += ["/missing-module/", "/missing-json/", "/missing-chart/"]
            for route in routes:
                command = [args.chrome, "--headless", "--disable-gpu", "--no-first-run",
                           "--enable-logging=stderr", "--window-size=1950,1120", "--virtual-time-budget=18000",
                           "--user-data-dir=" + tempfile.mkdtemp(prefix="nkust-browser-"),
                           "--dump-dom", base + route]
                response = subprocess.run(command, capture_output=True, timeout=45, check=True)
                probe = re.search(r'<output id="browser-check".*?</output>', response.stdout.decode("utf-8"))
                summary = html.unescape(probe.group()) if probe else "Missing browser probe"
                print(f"{route} {summary}", flush=True)
                console = [line for line in response.stderr.decode(errors="replace").splitlines() if "CONSOLE:" in line]
                for line in console:
                    print(line, flush=True)
                if not probe or 'data-state="pass"' not in summary or (console and route.startswith("/viewport")):
                    raise SystemExit(1)
            if args.screenshots:
                args.screenshots.mkdir(parents=True, exist_ok=True)
                for width, height in ((1440, 900), (390, 844)):
                    image = args.screenshots / f"nkust-search-{width}.png"
                    command = [args.chrome, "--headless", "--disable-gpu", "--no-first-run",
                               "--hide-scrollbars", f"--window-size={width},{height}", "--virtual-time-budget=5000",
                               "--user-data-dir=" + tempfile.mkdtemp(prefix="nkust-browser-"),
                               f"--screenshot={image.resolve()}", base + f"/capture?w={width}&h={height}"]
                    subprocess.run(command, capture_output=True, timeout=45, check=True)
                    assert image.is_file(), image
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
