"""離線使用 HuggingFace 預訓練模型產生遊戲語意向量檔。

只需在本機執行一次，輸出 backend/data/game_embeddings.json 即可。
Render 部署環境不需安裝 PyTorch / sentence-transformers，記憶體零負擔。
"""

import json
from pathlib import Path

from sentence_transformers import SentenceTransformer

REPO_DIR = Path(__file__).resolve().parents[1]
INPUT_PATH = REPO_DIR / "frontend" / "data" / "mock-games.json"
OUTPUT_PATH = REPO_DIR / "backend" / "data" / "game_embeddings.json"


def main():
    raw = json.loads(INPUT_PATH.read_text(encoding="utf-8"))
    games = raw.get("data", raw.get("games")) if isinstance(raw, dict) else raw
    if not isinstance(games, list) or not games:
        raise ValueError(f"找不到可產生向量的遊戲資料：{INPUT_PATH}")

    texts = []
    game_ids = []
    for g in games:
        game_ids.append(str(g["game_id"]))
        parts = [
            str(g.get("title") or ""),
            "Genres: " + ", ".join(g.get("genres") or []),
            "Tags: " + ", ".join(g.get("tags") or []),
            str(g.get("short_description") or g.get("description") or ""),
        ]
        texts.append(" | ".join(p for p in parts if p))

    print(f"載入預訓練模型 all-MiniLM-L6-v2，準備編碼 {len(texts)} 款遊戲...")
    model = SentenceTransformer("all-MiniLM-L6-v2")
    vectors = model.encode(texts, show_progress_bar=True, normalize_embeddings=True)

    payload = {
        gid: [round(float(x), 5) for x in vec]
        for gid, vec in zip(game_ids, vectors)
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload), encoding="utf-8")
    print(f"完成！已輸出至 {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
