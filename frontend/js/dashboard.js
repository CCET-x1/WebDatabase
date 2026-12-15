import { element, byId } from "./dom.js";
import { getConnection } from "./config.js";

let charts = [];
let chartLibrary;

export function loadChartLibrary() {
    if (window.Chart) return Promise.resolve();
    chartLibrary ??= new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = new URL("../assets/vendor/chart-4.4.1.umd.js", import.meta.url).href;
        const timer = setTimeout(() => fail("圖表元件載入逾時"), 8000);
        function fail(reason) {
            clearTimeout(timer);
            script.remove();
            reject(new Error(reason));
        }
        script.onload = () => {
            clearTimeout(timer);
            if (window.Chart) resolve();
            else fail("圖表元件已下載，但未能初始化");
        };
        script.onerror = () => fail("無法載入本地 Chart.js 圖表元件");
        document.head.append(script);
    }).catch(error => {
        chartLibrary = undefined;
        throw error;
    });
    return chartLibrary;
}
export function destroyCharts() {
    for (const chart of charts) chart.destroy();
    charts = [];
}

export function renderDashboard(stats, { onTag, onPoint }) {
    destroyCharts();
    const { summary, top_tags, price_dist, rating_scatter } = stats;
    byId("kpi-cards").replaceChildren(...[
        ["🪙", "總收錄遊戲數", summary.total_games.toLocaleString()],
        ["💖", "免費遊戲佔比", `${Number(summary.free_ratio.toFixed(1))}%`],
        ["⭐", "平均星等", summary.avg_rating == null ? "—" : summary.avg_rating.toFixed(1)],
        ["🗄️", "總標籤數", summary.total_tags.toLocaleString()]
    ].map(([icon, label, value]) => {
        const card = element("div", "kpi-card neon-box-cyan");
        const symbol = element("span", "kpi-symbol", icon);
        symbol.setAttribute("aria-hidden", "true");
        const values = element("div");
        values.append(element("p", "kpi-label", label), element("p", "kpi-value", value));
        card.append(symbol, values);
        return card;
    }));

    byId("stats-source").textContent = getConnection().useMock ? `範圍：${summary.total_games.toLocaleString("zh-TW")} 筆 itch.io 爬取資料` : "範圍：後端收錄的遊戲樣本";
    if (!window.Chart) {
        byId("chart-message").textContent = "圖表元件載入失敗，重新整理後可再試。";
        return;
    }
    const noData = !top_tags.labels.length && !price_dist.counts.some(Boolean) && !rating_scatter.length;
    byId("chart-message").textContent = noData ? "目前沒有可繪製的統計資料。" : "";
    if (noData) return;
    const common = { responsive: true, maintainAspectRatio: false, color: "#dae3f4" };
    const axis = { ticks: { color: "#abb8d4" }, grid: { color: "#34415c" } };
    const noLegend = { legend: { display: false } };
    // 長條末端數值由 Chart.js 本地外掛繪製，僅套用到排行圖。
    const barLabels = {
        id: "barEndLabels",
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            ctx.save();
            ctx.fillStyle = "#d4f9ff";
            ctx.font = "11px system-ui";
            ctx.textBaseline = "middle";
            chart.getDatasetMeta(0).data.forEach((bar, i) => {
                ctx.fillText(String(top_tags.counts[i]), bar.x + 5, bar.y);
            });
            ctx.restore();
        }
    };
    const gradient = byId("chart-top-tags").getContext("2d").createLinearGradient(0, 0, 320, 0);
    gradient.addColorStop(0, "#008986");
    gradient.addColorStop(1, "#00f5d4");
    const total = price_dist.counts.reduce((sum, count) => sum + count, 0);
    const percentLabels = price_dist.labels.map((label, i) =>
        `${label} · ${total ? (price_dist.counts[i] / total * 100).toFixed(1) : 0}%`);
    charts.push(new window.Chart(byId("chart-top-tags"), {
        type: "bar",
        data: { labels: top_tags.labels, datasets: [{ data: top_tags.counts, backgroundColor: gradient, borderRadius: 4 }] },
        plugins: [barLabels],
        options: { ...common, onClick: (_event, points) => {
            if (points.length) onTag(top_tags.labels[points[0].index]);
        }, layout: { padding: { right: 30 } }, indexAxis: "y", scales: { x: { ...axis, beginAtZero: true }, y: axis }, plugins: noLegend }
    }));
    charts.push(new window.Chart(byId("chart-price-dist"), {
        type: "doughnut",
        data: { labels: percentLabels, datasets: [{
            data: price_dist.counts, borderColor: "#1c2541",
            backgroundColor: ["#00e8ff", "#00caa6", "#ffb703", "#ff7593"]
        }] },
        options: { ...common, plugins: { legend: { position: "bottom", labels: { color: "#dae3f4" } },
            tooltip: { callbacks: { label: ({ label, raw }) => `${label}（${raw} 款）` } } } }
    }));
    charts.push(new window.Chart(byId("chart-rating-scatter"), {
        type: "scatter",
        data: { datasets: [{ data: rating_scatter, backgroundColor: rating_scatter.map((_, i) => ["#00f5d4", "#ff9f1c", "#ffdf71", "#ff7593"][i % 4]), pointRadius: 5 }] },
        options: {
            ...common,
            scales: {
                x: { ...axis, type: rating_scatter.length && rating_scatter.every(point => point.x > 0) ? "logarithmic" : "linear", title: { display: true, text: "評分次數", color: "#abb8d4" } },
                y: { ...axis, min: 1, max: 5, title: { display: true, text: "評分星等", color: "#abb8d4" } }
            },
            onClick: (_event, points) => {
                if (points.length) onPoint(rating_scatter[points[0].index]);
            },
            plugins: { ...noLegend, tooltip: { callbacks: {
                label: ({ raw }) => `${raw.title}：${raw.y} ★（${raw.x.toLocaleString()} 人）`
            } } }
        }
    }));
}

