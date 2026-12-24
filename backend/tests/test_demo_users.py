"""展示收藏、推薦分數與向量降級的整合測試。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.routes import users
from backend.services import recommender
from backend.services.data import get_games


GAMES = [
    {"game_id": 3631685, "tags": ["Horror", "Mystery"], "rating": 4.9},
    {"game_id": 2, "tags": ["Horror", "Romance"], "rating": 4.7},
    {"game_id": 3, "tags": ["Visual Novel"], "rating": 4.8},
    {"game_id": 4, "tags": ["Horror", "Mystery"], "rating": 4.8},
    {"game_id": 5, "tags": ["Horror"], "rating": 4.6},
]


class DemoUsersTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(users.router, prefix="/api")
        app.dependency_overrides[get_games] = lambda: GAMES
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.embeddings = Path(temp) / "game_embeddings.json"
        self.enterContext(patch.multiple(
            recommender, _users_state=None, _embeddings_cache=None, _embeddings_mtime=None,
            EMBEDDINGS_PATH=self.embeddings,
        ))
        self.client = self.enterContext(TestClient(app))

    def test_demo_accounts_and_missing_resources(self):
        accounts = self.client.get("/api/users").json()
        self.assertEqual([account["user_id"] for account in accounts], [1, 2, 3])
        self.assertEqual(self.client.get("/api/users/999/collections").status_code, 404)
        response = self.client.post(
            "/api/users/1/collections", json={"game_id": 999, "action": "collect"},
        )
        self.assertEqual(response.status_code, 404)

    def test_toggle_collection_and_follow_keep_separate_flags(self):
        path = "/api/users/1/collections"
        game_id = 3
        for action in ("collect", "follow", "collect"):
            response = self.client.post(path, json={"game_id": game_id, "action": action})
            self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["is_collected"])
        self.assertTrue(response.json()["is_followed"])
        item = next(game for game in self.client.get(path).json() if game["game_id"] == game_id)
        self.assertTrue(item["is_followed"])
        self.assertFalse(item["is_collected"])

    def test_tag_recommendations_exclude_collected_games(self):
        collected = self.client.get("/api/users/1/collections").json()
        response = self.client.get("/api/users/1/recommendations?limit=1")
        self.assertEqual(response.status_code, 200)
        items = response.json()
        self.assertEqual(len(items), 1)
        item = items[0]
        self.assertNotIn(item["game_id"], {game["game_id"] for game in collected})
        self.assertEqual(item["recommend_mode"], "tag_jaccard")
        self.assertEqual(item["match_score"], len(item["matched_tags"]))

    def test_vectors_and_incompatible_dimensions_report_actual_method(self):
        self.embeddings.write_text(json.dumps({
            "3631685": [1.0, 0.0],
            "3": [1.0, 0.0],
            "5": [1.0, 0.0, 0.0],
        }), encoding="utf-8")
        items = {game["game_id"]: game for game in self.client.get("/api/users/1/recommendations").json()}
        self.assertEqual(items[3]["recommend_mode"], "embedding_cosine")
        self.assertEqual(items[3]["similarity_score"], 1.0)
        self.assertEqual(items[5]["recommend_mode"], "tag_jaccard")
