# SPDX-License-Identifier: AGPL-3.0-only
import unittest, tempfile, json, io
from unittest.mock import patch

import publish as p
import policy as q


class Rules(unittest.TestCase):
    def test_only_stock_outros_are_removed(self):
        body = "《重映版》将于下周在日本上映。" + "本次修复版本保留了原始画幅和配乐。" * 3
        footer = "\n\n来源：https://example.org/news\n#电影资讯"
        text = body + "\n\n大家怎么看？" + footer
        self.assertEqual(q.trim_prompt(text), body + footer)
        self.assertEqual(q.enrich("movie", text, None), q.enrich("movie", body + footer, None))
        for ending in ["你更喜欢哪个版本的配乐？", "《你期待吗？》", "“大家怎么看？”", "大家怎么看？\n补充内容。"]:
            text = body + "\n" + ending + footer
            self.assertEqual(q.trim_prompt(text), text)

    def test_ambiguous_parts_never_fall_back(self):
        for suffix in ["最終季", "後編", "終章", "第二季 下半", "2 正式上线", "第三季度", "第二季（上）", "无限城編"]:
            for title in ("进击的巨人", "进击的巨人 第二季", "进击的巨人 第三季"):
                cat = q.index([("1", title, "", "a", "anime")])
                self.assertIsNone(q.match("anime", "《进击的巨人》" + suffix, cat), suffix)

    def test_series(self):
        c = q.index(
            [
                ("1", "进击的巨人", "", "a", "anime"),
                ("2", "进击的巨人 第2季", "", "b", "anime"),
                ("3", "进击的巨人", "", "c", "game"),
            ]
        )
        self.assertEqual(q.match("anime", "《进击的巨人 第 2 季》开播", c), ("2", "b"))
        for s in [
            "《进击的巨人》第四季",
            "《进击的巨人》（Attack）最终季",
            "《进击的巨人》与《其他》",
            "剧场版《进击的巨人》",
            "《进击的巨人》后篇",
            "《进击的巨人》要做新动画了",
        ]:
            self.assertIsNone(q.match("anime", s, c))
        c[("anime", "进击的巨人")]["4"] = "d"
        self.assertIsNone(q.match("anime", "《进击的巨人》", c))

    def test_explicit_editions(self):
        cat = q.index([
            ("1", "进击的巨人", "", "原作", "anime"),
            ("2", "进击的巨人 第 2 季", "", "二", "anime"),
            ("3", "进击的巨人 第三季 Part.2", "", "三", "anime"),
            ("4", "进击的巨人 最终季 完结篇 前篇", "", "前", "anime"),
            ("5", "进击的巨人 最终季 完结篇 后篇", "", "后", "anime"),
        ])
        for suffix, uid in [("第二季", "2"), ("第三季 Part 2", "3"),
                            ("最终季 完结篇 前篇", "4"), ("最终季完结篇后篇", "5")]:
            self.assertEqual(q.match("anime", "《进击的巨人》" + suffix + "开播", cat)[0], uid)
        for suffix in ["第三季", "第二季后半部分", "最终季完结篇", "特别篇", "第二季与第三季"]:
            self.assertIsNone(q.match("anime", "《进击的巨人》" + suffix, cat))

    def test_secondary_reference(self):
        c = q.index([("1", "作品", "", "作品", "anime")])
        for ref in ["片头曲《星星》", "剧情短片《星星》", "据《综艺》报道"]:
            self.assertEqual(q.match("anime", "《作品》" + ref, c), ("1", "作品"))
        self.assertIsNone(q.match("anime", "《作品》联动《星星》", c))
        self.assertIsNone(q.match("anime", "《作品》第二季片头曲《星星》", c))

    def test_optional_work_fits(self):
        w = ("01234567-aaaa-aaaa-aaaa-012345678901", "沙丘3")
        text = "文" * 2970
        self.assertEqual(q.enrich("movie", text, w), q.enrich("movie", text, None))

    def test_tags(self):
        w = ("01234567-aaaa-aaaa-aaaa-012345678901", "沙丘3")
        txt = q.enrich("movie", "电影 #沙丘3", w)
        self.assertEqual(txt, q.enrich("movie", txt, w))
        self.assertEqual(txt.count("#沙丘3"), 1)
        self.assertIn(q.WORK + w[0], txt.splitlines())
        tagged = q.enrich("movie", "正文\n\n#电影资讯 #沙丘3", w)
        self.assertEqual(tagged, "正文\n" + q.WORK + w[0] + "\n\n#电影资讯 #沙丘3")
        self.assertEqual(q.enrich("movie", tagged, w), tagged)
        self.assertIn("#电影资讯", txt)
        self.assertIn("#游戏资讯", q.enrich("game", "https://x.test/#frag", None))

    def test_duplicate(self):
        self.assertEqual(
            q.canonical("https://youtu.be/abc?si=x"),
            q.canonical("https://www.youtube.com/watch?v=abc"),
        )
        a = [
            (
                "game:x:opening",
                "https://example.org/news?a=1",
                "游戏官方宣布将于本周在全平台同步开放首轮公开测试，开放时间以服务器正式公告为准。参与测试可领取限定外观和游戏道具。",
            )
        ]
        self.assertEqual(
            q.duplicate(
                "anime:new:s", "https://example.org/news?utm_source=x&a=1", "新文", a
            ),
            "source",
        )
        self.assertEqual(
            q.duplicate(
                "anime:new:s",
                "https://test/",
                "游戏官方宣布将于本周在全平台同步开放首轮公开测试，开放时间以服务器正式公告为准。参与测试可领取限定外观和游戏道具。"
                + " #游戏资讯",
                a,
            ),
            "text",
        )
        self.assertEqual(
            q.duplicate(
                "anime:new:s",
                "https://test/",
                "游戏官方宣布将于本周在全平台同步开放首轮公开测试，开放时间以服务器正式公告为准。参与测试可领取限定外观和游戏道具。"
                + "更新",
                a,
            ),
            "similar",
        )
        self.assertEqual(
            q.duplicate("movie:x:opening", "https://test/", "新文", a), "story"
        )
        self.assertIsNone(
            q.duplicate("game:x:update", "https://example.org/news?a=2", "更新", a)
        )

    def test_screen(self):
        url = "https://example.org/a"
        for text in ("网传" + "测试" * 30, "点击领取" + "新作" * 30, "新作"):
            self.assertTrue(q.quality(url, text + " " + url))
        self.assertIsNone(q.quality(url, "电影定档" + "作品" * 30 + " " + url))
        self.assertEqual(q.quality(url, "作品" * 30 + " " + url + "bc"), "source")

    def test_ambiguous_season(self):
        cat = q.index([("a", "作品 第二季", "作品", "作品", "anime")])
        self.assertIsNone(q.match("anime", "《作品》发布", cat))
        self.assertIsNone(q.subject("最终季《作品》"))
        self.assertEqual(q.match("anime", "《作品 第二季》发布", cat), ("a", "作品"))

    def test_window(self):
        t = 1800000000
        self.assertEqual(
            q.expiry(q.midnight(t) + 86390, "今天发布"), q.midnight(t) + 86400
        )


class Queue(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        for obj, k, v in [
            (p, "__file__", td.name + "/publish.py"),
            (p, "token_for", lambda _: "dummy"),
            (p, "public_feed", lambda *args: []),
        ]:
            m = patch.object(obj, k, v)
            m.start()
            self.addCleanup(m.stop)
        self.now = 1798080000
        m = patch("time.time", side_effect=lambda: self.now)
        m.start()
        self.addCleanup(m.stop)
        self.db = p.ledger()
        self.addCleanup(self.db.close)

    def submit(self, d="game", url="https://test.org/article"):
        with patch(
            "sys.stdin",
            io.StringIO(
                json.dumps(
                    dict(
                        story="desk:news",
                        source=url,
                        desk=d,
                        text="游戏公开测试确认将于本周在全平台开放，参与本轮测试的玩家可体验三个全新章节与地图。各地区的开放时间请参考下方的来源说明。 "
                        + url,
                    )
                )
            ),
        ):
            return p.main(["publish"])

    def test_retry(self):
        note = dict(
            userId=p.ACTOR["game"],
            user={"username": "game", "host": None},
            visibility="public",
            localOnly=False,
            id="abcde",
        )
        calls = []

        def request(endpoint, data, token):
            if endpoint == "notes/create":
                calls.append(data["text"])
                if len(calls) < 3:
                    return (
                        {
                            "error": {
                                "code": "RATE_LIMIT_EXCEEDED",
                                "info": {"resetMs": (self.now + 120) * 1000},
                            }
                        },
                        "429",
                        0,
                    )
                note.update(text=data["text"])
                return {"createdNote": note}, "200", 0
            return note, "200", 0

        with patch.object(p, "request", request):
            self.submit()
            for i in range(2):
                self.now += 121
                p.retry()
                self.assertEqual(len(calls), i + 1)
                self.now += 2
                p.retry()
            p.retry()
            self.assertEqual(len(calls), 3)
            self.assertEqual(len(set(calls)), 1)
            self.assertEqual(calls[-1].count("#游戏资讯"), 1)
            self.assertEqual(
                self.db.execute("select state from claims").fetchone()[0], "verified"
            )

    def test_concurrent_reservation_and_expiry(self):
        for i, d in enumerate(q.LABEL):
            key = d + ":a:b"
            self.db.execute(
                "insert into claims values(?,'deferred','body','source',?,NULL)",
                (key, self.now),
            )
            self.db.execute("insert into planning values(?,?,'null')", (key, self.now))
        self.db.commit()
        self.assertTrue(p.reserve(self.db, "game:a:b", self.now))
        self.assertIsNone(p.reserve(p.ledger(), "game:a:b", self.now))
        self.assertTrue(p.reserve(p.ledger(), None, self.now))
        self.assertIsNone(p.reserve(self.db, None, self.now + q.AGE))
        self.assertEqual(
            self.db.execute(
                "select count(*) from claims where state='needs_review'"
            ).fetchone()[0],
            1,
        )

    def test_legacy_and_stale(self):
        self.db.execute(
            "insert into claims values('game:old','deferred','正文','source',?,NULL)",
            (self.now,),
        )
        self.db.commit()
        self.assertIsNone(p.reserve(self.db, None, self.now))
        self.assertEqual(
            self.db.execute("select state,draft from claims").fetchone(),
            ("needs_review", "正文"),
        )

    def test_lookup_outage_keeps_topic(self):
        with patch.object(p, "request", return_value=(None, "500", 0)):
            self.assertIsNone(p.lookup("anime", "《作品》", "token"))
        self.assertIn("#番剧资讯", q.enrich("anime", "《作品》", None))

    def test_double_submit_across_desks(self):
        with patch.object(p, "request", return_value=(None, "000", 28)) as req:
            self.submit()
            self.submit("movie", "https://test.org/article?utm_source=feed")
            self.assertEqual(req.call_count, 1)
            self.assertEqual(
                self.db.execute("select count(*) from claims").fetchone()[0], 1
            )

    def test_unknown_never_replayed(self):
        with patch.object(p, "request", return_value=(None, "000", 28)) as req:
            self.submit()
            self.now += 5000
            p.retry()
            self.submit()
            self.assertEqual(req.call_count, 1)


if __name__ == "__main__":
    unittest.main()
