import { REQUEST_TIMEOUT } from "./config.js";

const vectorFile = new URL("../data/game_embeddings.json", import.meta.url);
const dimensions = 192;
let request;

export function loadGameVectors() {
    request ??= (async () => {
        const response = await fetch(vectorFile, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const vectors = await response.json();
        if (!vectors || typeof vectors !== "object" || Array.isArray(vectors)) {
            throw new Error("遊戲向量格式不符");
        }
        // 只接受與展演模型維度一致的有限數值向量。
        return Object.fromEntries(Object.entries(vectors).filter(([, vector]) =>
            Array.isArray(vector) && vector.length === dimensions
            && vector.every(Number.isFinite) && vector.some(value => value !== 0)
        ));
    })().catch(() => {
        request = undefined;
        return null;
    });
    return request;
}

export function userVector(vectors, gameIds) {
    const liked = gameIds.map(id => vectors?.[id]).filter(Boolean);
    if (!liked.length) return null;
    const center = liked[0].map((_, i) => liked.reduce((sum, vector) => sum + vector[i], 0) / liked.length);
    return center.some(value => value !== 0) ? center : null;
}

export function modelSimilarity(user, vector) {
    if (!user || !vector) return null;
    const scale = Math.hypot(...user) * Math.hypot(...vector);
    return scale ? user.reduce((sum, value, i) => sum + value * vector[i], 0) / scale : null;
}
