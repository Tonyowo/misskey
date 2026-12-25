# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
from unittest.mock import patch
import json
import os
import tempfile
import unittest

import policy
import publish
import refresh_catalog


class Catalogue(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "catalog.json"
        self.row = ["01234567-aaaa-aaaa-aaaa-012345678901", "女神异闻录3 重制版", "", "重制版", "game"]
        self.path.write_text(json.dumps([self.row]))
        change = patch.object(publish, "CATALOG", self.path)
        change.start()
        self.addCleanup(change.stop)

    def test_offline(self):
        with patch.object(publish, "request", side_effect=AssertionError):
            self.assertEqual(publish.lookup("game", "《Persona 3 Reload》更新了")[0], self.row[0])
            self.assertIsNone(publish.lookup("game", "《女神异闻录3》"))
            self.assertIsNone(publish.lookup("anime", "《Persona 3 Reload》"))
            os.utime(self.path, (0, 0))
            self.assertIsNone(publish.lookup("game", "《Persona 3 Reload》"))
            self.path.write_text("bad")
            self.assertIsNone(publish.lookup("game", "《Persona 3 Reload》"))
            self.path.unlink()
            self.assertIsNone(publish.lookup("game", "《Persona 3 Reload》"))

    def test_alias_collision(self):
        cat = policy.index([self.row, ["2", "Persona 3 Reload", "", "other", "game"]])
        self.assertIsNone(policy.match("game", "《Persona 3 Reload》", cat))

    def test_material_and_editions(self):
        cat = policy.index([("1", "塞尔达传说真人版", "", "真人版", "film"),
                            ("2", "复仇者联盟5", "", "电影", "film"),
                            ("3", "非人哉 第三季", "", "动漫", "anime")])
        self.assertIsNone(policy.match("movie", "《塞尔达传说》", cat))
        self.assertEqual(policy.match("movie", "《塞尔达传说》真人电影发布", cat)[0], "1")
        self.assertIsNone(policy.match("movie", "《复联5》和《沙丘3》同日上映", cat))
        self.assertEqual(policy.match("movie", "《复联5》电影由《其他》导演执导", cat)[0], "2")
        for suffix in ["总集篇", "后12集第25–36集", "前篇", "Part.2", "上半季"]:
            self.assertIsNone(policy.match("anime", "《非人哉》第三季" + suffix, cat))

    def test_theatrical_animation(self):
        rows = [("1", "魔法使之夜", "", "电影", "anime"), ("2", "金牌得主", "", "系列", "anime")]
        text = "《魔法使之夜》电影已于昨天上映"
        self.assertEqual(policy.match("movie", text, policy.index(rows))[0], "1")
        self.assertIsNone(policy.match("movie", "《魔法使之夜》", policy.index(rows)))
        self.assertIsNone(policy.match("movie", "《金牌得主》电影已于昨天上映", policy.index(rows)))
        rows.append(("3", "魔法使之夜", "", "同名", "film"))
        self.assertIsNone(policy.match("movie", text, policy.index(rows)))

    def test_refresh_rejects_partial(self):
        page = [dict(id=f"{i:08d}" + self.row[0][8:], title="标题", aliases="", tag="标签", category="game") for i in range(100)]
        old = self.path.read_bytes()
        with patch.object(refresh_catalog.time, "sleep"), patch.object(publish, "request", side_effect=[(page,"200",0),(None,"503",0)]):
            with self.assertRaises(ValueError):
                refresh_catalog.refresh(self.path, "fake")
        self.assertEqual(self.path.read_bytes(), old)
        with patch.object(publish, "request", return_value=(page[:1], "200", 0)):
            self.assertEqual(refresh_catalog.refresh(self.path, "fake"), 1)
        self.assertEqual(json.loads(self.path.read_text())[0][1], "标题")

    def test_edition_boundaries(self):
        cat = policy.index([
            ("a", "作品", "", "作品", "anime"),
            ("b", "作品 第二季", "作品", "二", "anime"),
            ("c", "作品 第三季 Part.2", "", "三", "anime"),
        ])
        for suffix in ("（第二季）", "S2", " Season 2", "第 2 季"):
            self.assertEqual(policy.match("anime", "《作品》" + suffix + "开播", cat)[0], "b")
        for suffix in ("", "前两季", "S2 后篇", "S2 Part II开播", "第三季", "第三季 Part.1"):
            self.assertIsNone(policy.match("anime", "《作品》" + suffix, cat))
        self.assertEqual(policy.match("anime", "《作品》S3 Part 2", cat)[0], "c")

    def test_unknown_title_topic_only(self):
        for text in ("《银河！》第二季开播", "《银河！》第二季开播\n\n#番剧资讯"):
            enriched = policy.enrich("anime", text, None)
            self.assertTrue(enriched.endswith("#番剧资讯 #银河第二季"))
            self.assertNotIn(policy.WORK, enriched)
            self.assertEqual(policy.enrich("anime", enriched, None), enriched)
        for text in ("《银河》和《星空》", "据《银河》报道", "主题曲《银河》公开", "《银河》 #手动"):
            self.assertNotIn("#银河", policy.enrich("anime", text, None))
        text = "《银河》" + "字" * 2996
        self.assertEqual(policy.enrich("anime", text, None), text)

    def test_refresh_rejects_silent_truncation(self):
        self.path.write_text(json.dumps([self.row, ["00000000" + self.row[0][8:], *self.row[1:]]]))
        old = self.path.read_bytes()
        page = [dict(zip(("id", "title", "aliases", "tag", "category"), self.row))]
        with patch.object(publish, "request", return_value=(page, "200", 0)):
            with self.assertRaises(ValueError):
                refresh_catalog.refresh(self.path, "fake")
        self.assertEqual(self.path.read_bytes(), old)

    def test_cross_media_and_compilations(self):
        cat = policy.index([("1", "日本三国", "日本三國", "日本三国", "anime")])
        for text in ("《日本三国》（日本三國）原作漫画要复更了", "《日本三国》前两季动画展",
                     "《日本三国》第 1～10 集放映"):
            self.assertIsNone(policy.match("anime", text, cat))
        self.assertEqual(policy.match("anime", "《日本三國》开播", cat)[0], "1")
        self.assertEqual(policy.subject("《燕云十六声》奖励可通过游戏内《大侠传》周年回顾领取"), "燕云十六声")

    def test_regional_titles_and_versions(self):
        cat = policy.index([("1", "沙丘3", "", "沙丘3", "film"),
                            ("2", "沙丘", "", "沙丘", "film"),
                            ("3", "雷·古恩：黑暗星城", "", "雷古恩", "film"),
                            ("4", "原神", "", "原神", "game")])
        text = "《沙丘》第三部香港片名是《沙丘瀚战：第三章》，台湾是《沙丘：第三部》。"
        self.assertEqual(policy.match("movie", text, cat)[0], "1")
        self.assertEqual(policy.match("movie", "《雷冈恩：黑暗星城》上线。这次《另一部》的导演回归", cat)[0], "3")
        self.assertIsNone(policy.match("movie", "《沙丘》和《沙丘3》联映", cat))
        self.assertIsNone(policy.match("movie", "《沙丘3》后篇", cat))
        self.assertIsNone(policy.match("game", "《原神》手游上线", cat))
        self.assertEqual(policy.match("game", "《原神》7.3更新，新增第七章第七、八幕", cat)[0], "4")
        self.assertIsNone(policy.match("game", "《原神》第七章第七、八幕", cat))
        self.assertIsNone(policy.match("game", "《原神》和《其他》联动", cat))
