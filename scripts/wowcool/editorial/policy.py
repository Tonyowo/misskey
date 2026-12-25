# SPDX-License-Identifier: AGPL-3.0-only
"""Offline-safe rules shared by the publisher and historical replay."""
import re, unicodedata, urllib.parse
from datetime import datetime, timezone, timedelta
from collections import defaultdict
from functools import lru_cache

TZ = timezone(timedelta(hours=8))
LABEL = {"movie": "电影资讯", "anime": "番剧资讯", "game": "游戏资讯"}
CATEGORY = {"movie": {"film", "tv"}, "game": {"game"}, "anime": {"anime"}}
AGE = 12 * 3600
WORK = "https://wowcool.moe/works/"
TITLE = re.compile(r"《([^《》\n]{1,90})》")
PART = re.compile(
    r"^\s*(?:第?\s*[一二三四五六七八九十0-9]+\s*[季期部篇章]|最终季|完结篇|[上下前后]篇|剧场版|续作|part\s*\d+|season\s*\d+|s\d+\b|[:：])",
    re.I,
)


def norm(s):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", s).casefold())


@lru_cache(maxsize=4096)
def canonical(url):
    p = urllib.parse.urlsplit(url)
    host = (p.hostname or "").lower()
    path = p.path.rstrip("/")
    args = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(p.query, keep_blank_values=True)
        if not k.lower().startswith("utm_")
        and k.lower() not in ("fbclid", "gclid", "spm", "igshid")
    ]
    if host in ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"):
        video = (
            path[1:]
            if host == "youtu.be"
            else dict(args).get("v") if path == "/watch" else None
        )
        if video:
            return "youtube:" + video
    if host == "store.steampowered.com" and "/news/" in path:
        args = [(k, v) for k, v in args if k != "l"]
    if host in ("x.com", "twitter.com", "www.twitter.com") and re.search(
        r"/status/\d+", path
    ):
        return "status:" + re.search(r"/status/(\d+)", path)[1]
    return host + path + "?" + urllib.parse.urlencode(sorted(args))


@lru_cache(maxsize=4096)
def fingerprint(text):
    return norm(re.sub(r"https?://\S+|(?<!\S)#\w+", "", text))


def duplicate(story, source, draft, history):
    url = canonical(source)
    body = fingerprint(draft)
    for key, link, text in history:
        if url == canonical(link):
            return "source"
        if len(body) >= 25 and body == fingerprint(text):
            return "text"
        if (
            len(body) >= 50
            and len(fingerprint(text)) >= 50
            and body[:32] == fingerprint(text)[:32]
        ):
            a, b = grams(body), grams(fingerprint(text))
            if len(a & b) >= 0.88 * len(a | b) and re.findall(
                r"\d+", body
            ) == re.findall(r"\d+", fingerprint(text)):
                return "similar"
        if story.count(":") >= 2 and key.partition(":")[2] == story.partition(":")[2]:
            return "story"
    return None


# Keep the full edition in the comparison key, even when it sits outside 《》.
NUMBER = r"(?:[0-9]{1,3}|[一二三四五六七八九十]{1,3})"
EDITION = re.compile(
    rf"第\s*{NUMBER}\s*(?:季|期|部分|部|篇|章)|最[终終]季|完[结結][篇編]|[上下前后後][篇編]|特[别別][篇編]|[终終]章|"
    r"剧场版|真人版|电影版|重制版|(?:season|part)\s*\.?\s*\d+|(?<![a-z])S\d+(?![a-z0-9])|[（(][上下前后][）)]",
    re.I,
)
SUFFIX = re.compile(r"\s*(?:" + EDITION.pattern + r")", re.I)


def title_key(name):
    name = unicodedata.normalize("NFKC", name).casefold()
    digits = "零一二三四五六七八九"

    def season(m):
        val = m[1]
        if val in digits:
            val = digits.index(val)
        elif val.count("十") == 1:
            a, b = val.split("十")
            if len(a) <= 1 and len(b) <= 1:
                val = 10 * (digits.index(a) if a else 1) + (digits.index(b) if b else 0)
        return f"第{val}季"

    name = re.sub(r"第\s*([一二三四五六七八九十]{1,3})\s*季", season, name)
    name = re.sub(r"(?<![a-z])(?:season\s*|s)(\d+)(?![a-z0-9])", r"第\1季", name)
    return norm(re.sub(r"part\s*\.\s*(\d+)", r"part\1", name))


# Reviewed equivalents are scoped to a category and a complete edition.
# Resolve only if the target is present and unique in the current catalogue.
EQUIVALENTS = {
    ("film", "复仇者联盟5"): ("复仇者联盟5：毁灭之日", "复联5", "Avengers: Doomsday", "复仇者联盟：末日崛起"),
    ("film", "沙丘3"): ("沙丘第三部", "沙丘：第三部", "沙丘瀚战：第三章"),
    ("film", "雷·古恩：黑暗星城"): ("雷冈恩：黑暗星城", "Ray Gunn"),
    ("game", "空战奇兵8 希孚之翼 (ACE COMBAT 8: WINGS OF THEVE)"): (
        "空战奇兵8 希孚之翼", "ACE COMBAT 8: WINGS OF THEVE"),
    ("anime", "剧场版 吉伊卡哇 人鱼岛的秘密"): ("吉伊卡哇：人鱼岛的秘密",),
    ("film", "塞尔达传说真人版"): ("塞尔达传说真人电影",),
    ("game", "女神异闻录3 重制版"): ("女神异闻录3 Reload", "Persona 3 Reload"),
    ("game", "怪物猎人 崛起"): ("怪物猎人：崛起", "Monster Hunter Rise"),
}


# Only coalesce reviewed regional titles, never a whole franchise.
FILM_NAMES = {
    title_key(alias): title_key(title)
    for (category, title), names in EQUIVALENTS.items() if category == "film"
    for alias in (title, *names)
}


def subject(text):
    m = TITLE.search(text[:160])
    if not m or m.start() > 42:
        return None
    prefix = text[:m.start()]
    if re.search(r"(?:据|来自|杂志|主题曲|片尾曲|片头曲|插曲|专辑|单曲|歌曲|改编自|原作是)\s*$", prefix):
        return None
    if EDITION.search(prefix) or re.search(r"(?:新版|续作|新作动画|重制)\s*$", prefix):
        return None
    # Ignore explicitly labelled secondary references, never co-headliners.
    rest = text[m.end():]
    references = re.sub(r"(?:片头曲|片尾曲|主题曲|剧情短片)(?:是\s*[^《》\n，。]{1,36}的)?\s*《[^《》\n]+》|据《综艺》报道", "", rest)
    references = re.sub(r"游戏内《[^《》\n]+》周年回顾", "", references)
    # Credits and explicitly historical comparisons are not co-headliners.
    references = re.sub(r"(?:电影|影片|本片)由(?:《[^《》\n]+》){1,4}导演", "", references)
    references = re.sub(r"此前纪录《[^《》\n]+》同期成绩|为《[^《》\n]+》之后的最佳", "", references)
    references = re.sub(r"这次《[^《》\n]+》的导演", "", references)
    historical = re.compile(r"本作是\d{4}年《[^《》\n]+》的重制作品|从\s*\d{4}\s*年第一部《[^《》\n]+》到这次")
    references = historical.sub("", references)
    name = m[1]
    if name == "塞尔达传说" and "真人电影" in rest[:60] and re.match(r"真人电影|电影专场", rest):
        name += "真人电影"
    rest = re.sub(r"^\s*[（(](" + EDITION.pattern + r")[）)]", r" \1 ", rest, flags=re.I)
    while (suffix := SUFFIX.match(rest)):
        name += " " + suffix[0].strip()
        rest = rest[suffix.end():]
    key = title_key(name)
    for other in TITLE.findall(references):
        if title_key(other) == title_key(m[1]):
            continue
        if key not in FILM_NAMES or FILM_NAMES.get(title_key(other)) != FILM_NAMES[key]:
            return None
    rest = historical.sub("", rest)
    if key in FILM_NAMES:
        rest = TITLE.sub("", rest)
    context = re.sub(r"https?://\S+|(?<!\S)#\w+", "", rest)
    # A chapter's maps/bosses in patch notes are gameplay, not a new edition.
    if re.match(r"\s*\d+\.\d+", rest) and "更新" in context:
        context = re.sub(rf"第{NUMBER}章(?=首领|地图|关卡|第{NUMBER}幕|第{NUMBER}、{NUMBER}幕)", "", context)
    if (PART.search(rest) or EDITION.search(context)
            or re.match(r"\s*(?:[（(]?\s*(?:[上下前后後]半|[上下前后後][）)]|第\s*\d+\s*季度)|\d+(?![\d.])\s*(?:正式|即将|已|现已|开启)|[\u4e00-\u9fff]{1,12}編)", rest)
            or re.search(rf"第\s*{NUMBER}\s*季度", text[:160])
            or re.search(r"(?i:part\s*[IVXⅠⅡⅢⅣⅤ]+(?![a-z])|cour\s*\d+|final season)|前[两三四五六七八九十\d]+季|总集篇|手游版|携带版|[上下]半季|第\s*\d+\s*[-–—~～至]\s*\d+\s*[集话]|下一季|续作|新动画|新作动画|重制|新一季|分割放送|[前后]半(?:篇|部分|季)|[上下]半部|[上下]篇", context)
            or re.match(r"\s*(?:\d+(?![\d.])(?=\s*(?:定档|上映|将|公布|发布|开播|$))|[ⅠⅡⅢⅣⅤ]+|[\u4e00-\u9fff]{1,10}篇)", rest)):
        return None
    return name


# The movie desk also covers theatrical animation filed under anime. Never
# fall back to an arbitrary same-name TV series, original game or adaptation.
ANIMATED_FILMS = frozenset(map(title_key, (
    "吉伊卡哇：人鱼岛的秘密", "魔法使之夜", "GROTESQQQUE -グロテスク-", "GROTESQQQUE -怪异-",
    "剧场版 魔法少女小圆〈瓦尔普吉斯的回天〉",
)))


def index(rows):
    result = defaultdict(dict)
    for uid, title, aliases, tag, category in rows:
        # A series or a whole season is not a safe fallback for a specific part.
        for edition in EDITION.finditer(title):
            base = title_key(title[:edition.start()])
            if base:
                result[(category, base, "split")][uid] = tag
        for equivalent in EQUIVALENTS.get((category, title), ()):
            result[(category, title_key(equivalent))][uid] = tag
        for name in [title, aliases or ""]:
            if name != title and (EDITION.search(title) or EDITION.search(name)):
                continue
            if name and len(norm(name)) >= 2:
                result[(category, title_key(name))][uid] = tag
    return result


def match(desk, text, catalog):
    name = subject(text)
    if not name:
        return None
    if desk == "game" and re.search(r"》\s*(?:手游|手机版|移动版|的?重制版|的?增强版)", text[:160]):
        return None
    if desk == "anime" and re.search(
        r"(?:原作漫画|漫画原作|原著小说|原作小说)|(?:漫画|小说)《[^》]+》(?:复更|连载|休刊)", text[:100]
    ):
        return None
    key = title_key(name)
    categories = CATEGORY[desk]
    if (desk == "movie" and key in ANIMATED_FILMS
            and re.search(r"动画电影|剧场版|电影已于|影院上映|长线放映", text[:160])):
        categories = categories | {"anime"}
    if any((cat, key, "split") in catalog for cat in categories):
        return None
    hits = {
        uid: tag
        for cat in categories
        for uid, tag in catalog.get((cat, key), {}).items()
    }
    if len(hits) == 1:
        return next(iter(hits.items()))
    return None


def trim_prompt(text):
    """Drop only a standalone stock outro immediately before the source/footer."""
    lines = text.splitlines(keepends=True)
    for i in range(len(lines) - 1, 0, -1):
        line = lines[i].strip()
        if not line or re.fullmatch(r"(?:#\w+\s*)+|(?:来源[：:]\s*)?https?://\S+", line):
            continue
        if re.fullmatch(r"(?:大家怎么看[？?]|你怎么看[？?]|你期待吗[？?]|欢迎在评论区留言(?:讨论)?[！!。]?)", line):
            body = "".join(lines[:i]).rstrip()
            if len(fingerprint(body)) >= 45 and body.endswith(("。", "！", "!", "？", "?")):
                tail = "".join(lines[i + 1:]).lstrip("\r\n")
                return body + ("\n\n" + tail if tail else "")
        break
    return text


def enrich(desk, text, work):
    text = trim_prompt(text)
    tags = set(re.findall(r"(?<!\S)#(\w+)", text.casefold()))
    add = []
    work_url = None
    if work and WORK not in text:
        uid, tag = work
        if re.fullmatch(
            "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", uid
        ) and re.fullmatch(r"\w{1,100}", tag):
            if tag.casefold() not in tags:
                add.append("#" + tag)
            if text.count("https://") + text.count("http://") < 3:
                work_url = WORK + uid
    # A single explicit title can be a topic even when the work is missing.
    # Do not rewrite manually selected topics or generate an unverified card.
    fallback = False
    if not work and WORK not in text and not tags.difference(LABEL.values()):
        name = subject(text)
        if name:
            topic = re.sub(r"[^\w]", "", unicodedata.normalize("NFKC", name))
            if (2 <= len(topic) <= 32 and not topic.isdecimal()
                    and topic not in LABEL.values() and topic not in {"综艺", "时代", "纽约时报"}):
                add.append("#" + topic)
                fallback = True
    if LABEL[desk] not in tags:
        add.insert(0, "#" + LABEL[desk])
    # Keep a standalone URL so the loaded work card can replace it, leaving
    # real hashtags on the final line even when the body is folded.
    if not add and not work_url:
        return text
    lines = text.rstrip().splitlines()
    if lines and re.fullmatch(r"[ \t]*#\w+(?:[ \t]+#\w+)*[ \t]*", lines[-1]):
        add = lines.pop().split() + add
    body = "\n".join(lines).rstrip()
    if work_url:
        body += "\n" + work_url
    enriched = body + "\n\n" + " ".join(add) if add else body
    if len(enriched) > 3000 or len(re.findall(r"(?<!\S)#\w+", enriched)) > 30:
        if work:
            return enrich(desk, text, None)
        if fallback and len(add) > 1:
            shorter = body + "\n\n" + " ".join(add[:-1])
            if len(shorter) <= 3000 and len(re.findall(r"(?<!\S)#\w+", shorter)) <= 30:
                return shorter
        return text
    return enriched


def midnight(t):
    return (
        datetime.fromtimestamp(t, TZ)
        .replace(hour=0, minute=0, second=0, microsecond=0)
        .timestamp()
    )


def expiry(created, text):
    return (
        min(created + AGE, midnight(created) + 86400)
        if re.search("今天|今日|今晚|明天|明日|昨天|昨日|今夜|本日", text)
        else created + AGE
    )


def rank(desk, text, work, created, now):
    # Bound priority bonuses so older eligible items can catch up.
    return (
        int(work is not None) * 8
        + int(bool(subject(text)))
        + int(bool(re.search("定档|正式上线|首映|开播|正式发售|公测", text)))
        + min(6, int((now - created) / 3600))
    )


def choose(queue, now):
    # queue rows: creation time, desk, story key, source, text, exact work or None.
    due = [x for x in queue if x[0] <= now < expiry(x[0], x[4])]
    return max(
        due, key=lambda x: (rank(x[1], x[4], x[5], x[0], now), -x[0]), default=None
    )


def posted_at(nid):
    return int(nid[:8], 36) / 1000 + 946684800


def grams(text):
    return {text[i : i + 4] for i in range(len(text) - 3)}


def quality(source, text):
    """Reject unverifiable or thin copy before it can consume a slot."""
    if not isinstance(source, str) or not isinstance(text, str):
        return "invalid"
    try:
        u = urllib.parse.urlsplit(source)
        if (
            u.scheme != "https"
            or not u.hostname
            or u.username
            or u.password
            or (not u.path.strip("/") and not u.query)
        ):
            return "source"
    except ValueError:
        return "source"
    urls = re.findall(r"https?://[^\s]+", text)
    if source not in urls:
        return "source"
    if len(fingerprint(text)) < 45:
        return "thin"
    if re.search(
        r"未经证实|网传|据传|爆料称|传闻称|点击领取|转发抽奖|私信领取|推广码|加群领取",
        text,
    ):
        return "unverified_or_promo"
    if re.search(
        r"抽奖|满减|折扣|优惠券|促销|亚克力|快闪店|立牌|周边商品|周边开售|徽章",
        text[:90],
    ) and not re.search(r"首映|定档|开播|正式发售|正式上线|免费领取|限免", text[:90]):
        return "merchandise"
    return None
