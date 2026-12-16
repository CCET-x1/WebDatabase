"""後端查詢 API 測試（固定範例資料，不依賴前端快照）。

在 repo 根目錄執行：
    python -m unittest discover -s backend/tests -t . -v
"""

import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from backend.app import app
from backend.services.data import get_games
from backend.services.query import GameQuery, parse_multi, query_games

SAMPLE = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "sample-games.json")
    .read_text(encoding="utf-8")
)


def ids(games):
    return [g["game_id"] for g in games]


class QueryLogicTest(unittest.TestCase):
    def query(self, **kwargs):
        return ids(query_games(SAMPLE, GameQuery(**kwargs)))

    def test_tags_and_case_insensitive(self):
        # Horror AND Romance：1、7（3 只有 Horror，4 只有 Romance）
        self.assertEqual(set(self.query(tags=["horror", "ROMANCE"])), {1, 7})

    def test_tags_match_any(self):
        self.assertEqual(
            set(self.query(tags=["Horror", "Puzzle"], tags_match="any")), {1, 3, 5, 7})

    def test_platforms_or_and_language(self):
        self.assertEqual(set(self.query(platforms=["macOS", "Android"])), {2, 4, 7, 8})
        self.assertEqual(set(self.query(languages=["Chinese"])), {1})
        self.assertEqual(
            set(self.query(languages=["English", "French"], languages_match="all")), {7})

    def test_price_range_usd_only_by_default(self):
        # EUR 的 5 不參與 USD 價格比較；未知價格 6 排除
        self.assertEqual(set(self.query(max_price=5)), {1, 2, 3, 8})
        self.assertEqual(set(self.query(min_price=5, max_price=15)), {4, 7})

    def test_price_range_with_currency(self):
        self.assertEqual(set(self.query(currency=["EUR"], max_price=5)), {5})

    def test_price_type_and_status(self):
        self.assertEqual(set(self.query(price_type=["free"])), {2, 8})
        self.assertEqual(set(self.query(status=["Released"])), {2, 3, 4, 7, 8})

    def test_rating_and_count_bounds(self):
        self.assertEqual(set(self.query(min_rating=4.8)), {1, 2, 7})
        # 隱藏佳作口徑：至少 4.5 星、5–100 人評分
        self.assertEqual(
            set(self.query(min_rating=4.5, min_rating_count=5, max_rating_count=100)),
            {5, 7})
        # min_rating=0 視為未設定，未知評分的 6 也在內
        self.assertIn(6, self.query(min_rating=0))

    def test_keyword_and_developer(self):
        self.assertEqual(set(self.query(keyword="circus")), {1})
        self.assertEqual(set(self.query(keyword="ren'py")), set())  # 工具不在關鍵字範圍
        self.assertEqual(set(self.query(developer="garula")), {1, 7})

    def test_genres_tools_release_range(self):
        self.assertEqual(set(self.query(genres=["Visual Novel"])), {1, 4, 7})
        self.assertEqual(set(self.query(tools=["Ren'Py"])), {1, 4, 7})
        from datetime import date
        self.assertEqual(
            set(self.query(release_from=date(2025, 1, 1), release_to=date(2025, 12, 31))),
            {3, 7})

    def test_combined_conditions(self):
        # 標籤 Horror + 平台 Web/Windows + 語言 English + 評分>=4.8 + 價格<=5
        result = self.query(tags=["Horror"], platforms=["Web", "Windows"],
                            languages=["English"], min_rating=4.8, max_price=5)
        self.assertEqual(result, [1])

    def test_sorting(self):
        # rating_desc：同分 4.9 以評分人數多者優先（1 在 7 前），未知評分最後
        self.assertEqual(self.query(sort_by="rating_desc"),
                         [1, 7, 2, 4, 3, 5, 8, 6])
        self.assertEqual(self.query(sort_by="popularity_desc")[0], 8)
        # price_asc：USD 價格排序，EUR 與未知價格排最後
        self.assertEqual(self.query(sort_by="price_asc")[:3], [1, 2, 8])
        self.assertEqual(set(self.query(sort_by="price_asc")[-2:]), {5, 6})
        self.assertEqual(self.query(sort_by="newest")[0], 8)

    def test_parse_multi(self):
        self.assertEqual(parse_multi(["Horror, Romance", "horror", ""]), ["Horror", "Romance"])
        self.assertEqual(parse_multi(None), [])


class ApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app.dependency_overrides[get_games] = lambda: SAMPLE
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()

    def test_games_returns_plain_array_by_default(self):
        resp = self.client.get("/api/games", params={"tags": "Horror,Romance"})
        self.assertEqual(resp.status_code, 200)
        self.assertIsInstance(resp.json(), list)
        self.assertEqual({g["game_id"] for g in resp.json()}, {1, 7})

    def test_games_pagination_object_when_requested(self):
        resp = self.client.get("/api/games", params={"page": 2, "page_size": 3})
        body = resp.json()
        self.assertEqual(body["pagination"],
                         {"page": 2, "page_size": 3, "total": 8, "total_pages": 3})
        self.assertEqual(len(body["data"]), 3)
        # 超出範圍頁碼回空陣列與正確 pagination，不回 404
        resp = self.client.get("/api/games", params={"page": 99, "page_size": 3})
        self.assertEqual(resp.json()["data"], [])
        self.assertEqual(resp.json()["pagination"]["total"], 8)

    def test_frontend_live_params(self):
        # 前端 api.js 實際送出的參數組合
        resp = self.client.get("/api/games", params={
            "keyword": "manor", "tags": "Horror", "platforms": "macOS",
            "max_price": 15, "min_rating": 4.5, "sort_by": "rating_desc"})
        self.assertEqual([g["game_id"] for g in resp.json()], [7])

    def test_language_filter(self):
        resp = self.client.get("/api/games", params={"languages": "Japanese"})
        self.assertEqual({g["game_id"] for g in resp.json()}, {3, 4})

    def test_game_detail_and_404(self):
        self.assertEqual(self.client.get("/api/games/1").json()["title"], "Moonlit Circus")
        resp = self.client.get("/api/games/9999")
        self.assertEqual(resp.status_code, 404)
        self.assertEqual(resp.json()["error"]["code"], "GAME_NOT_FOUND")
        self.assertIn("message", resp.json())

    def test_stats_shape_matches_frontend_mock(self):
        body = self.client.get("/api/stats").json()
        self.assertEqual(body["summary"]["total_games"], 8)
        self.assertEqual(body["summary"]["free_ratio"], 25.0)  # 百分比
        self.assertEqual(len(body["top_tags"]["labels"]), len(body["top_tags"]["counts"]))
        self.assertEqual(sum(body["price_dist"]["counts"]), 8)
        self.assertTrue(all("game_id" in p for p in body["rating_scatter"]))

    def test_filters_and_health(self):
        body = self.client.get("/api/filters").json()
        languages = {item["value"] for item in body["languages"]}
        self.assertIn("Chinese", languages)
        self.assertEqual(self.client.get("/api/health").json()["status"], "ok")

    def test_validation_errors_are_400(self):
        for params in ({"sort_by": "bogus"}, {"min_price": 10, "max_price": 5},
                       {"min_rating": 9}, {"page_size": 101}, {"tags_match": "xor"}):
            resp = self.client.get("/api/games", params=params)
            self.assertEqual(resp.status_code, 400, params)
            self.assertFalse(resp.json()["success"])

    def test_cors_preflight(self):
        resp = self.client.options("/api/games", headers={
            "Origin": "https://ccet-x1.github.io",
            "Access-Control-Request-Method": "GET"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("access-control-allow-origin"),
                         "https://ccet-x1.github.io")


if __name__ == "__main__":
    unittest.main()
