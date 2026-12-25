# SPDX-License-Identifier: AGPL-3.0-only
import policy
import json, os, pathlib, re, sqlite3, subprocess, sys, time, urllib.parse

ACTOR = {
    "game": "auqik8ml3esd00am",
    "anime": "a9l4znewtfop002t",
    "movie": "aa5ghhvz4hsf008h",
}
ORIGIN = "https://wowcool.moe/api/"
SEC = "/usr/bin/security"
NID = re.compile(r"[a-z0-9]{4,40}")


def request(endpoint, data, token=None, *, background=False):
    if (
        endpoint not in ("users/notes", "notes/create", "notes/show", "works/search")
        or not token
        or not re.fullmatch(r"[a-zA-Z0-9]{32}", token)
    ):
        raise ValueError("invalid operation")
    config = 'header = "Content-Type: application/json"\n'
    if token:
        config += 'header = "Authorization: Bearer ' + token + '"\n'
    config += (
        "data = "
        + json.dumps(json.dumps(data, ensure_ascii=False), ensure_ascii=False)
        + "\n"
    )
    p = subprocess.run(
        [
            "/usr/bin/curl",
            "--disable",
            "--silent",
            "--show-error",
            "--http2",
            "--proto",
            "=https",
            "--max-time",
            "18" if background else "12",
            "--config",
            "-",
            "--write-out",
            "\n%{http_code}",
            ORIGIN + endpoint,
        ],
        input=config,
        text=True,
        capture_output=True,
        timeout=20 if background else 15,
    )
    payload, _, status = p.stdout.rpartition("\n")
    if p.returncode or (
        status != "200" and not (endpoint == "notes/create" and status == "429")
    ):
        return None, status, p.returncode
    try:
        return json.loads(payload), status, 0
    except ValueError:
        return None, status, 0


def token_for(desk):
    p = subprocess.run(
        [
            SEC,
            "find-generic-password",
            "-a",
            desk,
            "-s",
            "moe.wowcool.dot.editorial." + desk,
            "-w",
        ],
        capture_output=True,
        text=True,
        timeout=10,
    )
    v = p.stdout.strip()
    return v if p.returncode == 0 and re.fullmatch(r"[a-zA-Z0-9]{32}", v) else None


def exact(x, desk, draft):
    return (
        isinstance(x, dict)
        and x.get("userId") == ACTOR[desk]
        and x.get("visibility") == "public"
        and x.get("localOnly") is False
        and isinstance(x.get("user"), dict)
        and x["user"].get("username") == desk
        and "host" in x["user"]
        and x["user"]["host"] is None
        and x.get("text") == draft
    )


def report(state, nid=None, at=None, **extra):
    print(json.dumps(dict(state=state, noteId=nid, createdAt=at, **extra)))
    return 0 if state in ("verified", "already_public", "ready", "clear") else 3


def ledger():
    home = pathlib.Path(__file__).resolve().parent
    path = home / "publication-claims.sqlite3"
    if (
        home.stat().st_uid != os.getuid()
        or home.stat().st_mode & 0o077
        or path.is_symlink()
    ):
        raise OSError("unsafe ledger")
    db = sqlite3.connect(path, timeout=8)
    db.execute(
        "CREATE TABLE IF NOT EXISTS claims(story TEXT PRIMARY KEY,state TEXT NOT NULL,draft TEXT NOT NULL,source TEXT NOT NULL,at REAL NOT NULL,note_id TEXT)"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS planning(story TEXT PRIMARY KEY,created REAL NOT NULL,work TEXT)"
    )
    db.commit()
    return db


def public_feed(desk, token=None):
    token = token or token_for(desk)
    if not token:
        return None
    x, _, _ = request("users/notes", {"userId": ACTOR[desk], "limit": 100}, token)
    if not isinstance(x, list):
        return None
    return [
        n
        for n in x
        if isinstance(n, dict)
        and n.get("userId") == ACTOR[desk]
        and n.get("visibility") == "public"
        and isinstance(n.get("user"), dict)
        and n["user"].get("username") == desk
        and "host" in n["user"]
        and n["user"]["host"] is None
    ]


def public_fields(n):
    return {
        k: n.get(k)
        for k in ("id", "userId", "createdAt", "visibility", "localOnly", "text")
    }


def feeds():
    result = {}
    for desk in ACTOR:
        feed = public_feed(desk)
        if feed is None:
            return report("preflight_failed", desk=desk)
        result[desk] = [public_fields(n) for n in feed]
    return report("ready", feeds=result)


def verify_note(desk, nid):
    if desk not in ACTOR or not isinstance(nid, str) or not NID.fullmatch(nid):
        return report("invalid_input")
    viewer = next(k for k in ACTOR if k != desk)
    token = token_for(viewer)
    if not token:
        return report("preflight_failed")
    n, _, _ = request("notes/show", {"noteId": nid}, token)
    if (
        not isinstance(n, dict)
        or n.get("id") != nid
        or not exact(n, desk, n.get("text"))
    ):
        return report("hold_do_not_resend", nid)
    return report("verified", nid, n.get("createdAt"), note=public_fields(n))


def readback(db, desk, key, row):
    state, draft, nid = row
    token = token_for(desk)
    if not token:
        return report("hold_do_not_resend", nid)
    if nid and NID.fullmatch(nid):
        r, _, _ = request("notes/show", {"noteId": nid}, token)
        if exact(r, desk, draft):
            db.execute("UPDATE claims SET state='verified' WHERE story=?", (key,))
            db.commit()
            return report("already_public", nid, r.get("createdAt"))
    feed = public_feed(desk, token)
    if feed is not None:
        hits = [
            x for x in feed if exact(x, desk, draft) and NID.fullmatch(x.get("id", ""))
        ]
        if len(hits) == 1:
            n = hits[0]
            db.execute(
                "UPDATE claims SET state='verified',note_id=? WHERE story=?",
                (n["id"], key),
            )
            db.commit()
            return report("already_public", n["id"], n.get("createdAt"))
    return report("hold_do_not_resend", nid)


def main(args):
    os.umask(0o077)
    if args == ["screen"]:
        data = json.load(sys.stdin)
        reason = policy.quality(data.get("source"), data.get("text"))
        return report("needs_review" if reason else "clear", reason=reason)
    if args == ["retry"]:
        return retry()
    if args == ["review"]:
        db = ledger()
        return report(
            "ready",
            items=[
                dict(story=k, state=state, due=at)
                for k, state, at in db.execute(
                    "SELECT story,state,at FROM claims WHERE state IN ('needs_review','source_conflict','outcome_unknown') ORDER BY at DESC LIMIT 100"
                )
            ],
        )
    if args == ["status"]:
        db = ledger()
        return report(
            "ready",
            counts=dict(db.execute("SELECT state,count(*) FROM claims GROUP BY state")),
            unplanned=db.execute(
                "SELECT count(*) FROM claims c LEFT JOIN planning p USING(story) WHERE c.state='deferred' AND p.created IS NULL"
            ).fetchone()[0],
        )
    if args == ["health"]:
        for desk in ACTOR:
            if not token_for(desk) or public_feed(desk) is None:
                return report("preflight_failed")
        return report("ready")
    if args == ["feeds"]:
        return feeds()
    if args == ["verify"]:
        inp = json.load(sys.stdin)
        return verify_note(inp.get("desk"), inp.get("noteId"))
    if len(args) != 1 or args[0] not in ("publish", "reconcile"):
        return report("invalid_mode")
    inp = json.load(sys.stdin)
    desk = inp.get("desk")
    story = inp.get("story")
    if (
        desk not in ACTOR
        or not isinstance(story, str)
        or not re.fullmatch(r"[a-z0-9][a-z0-9:.-]{3,120}", story)
    ):
        return report("invalid_story")
    key = desk + ":" + story
    db = ledger()
    row = db.execute(
        "SELECT state,draft,note_id FROM claims WHERE story=?", (key,)
    ).fetchone()
    if row and row[0] not in ("verified", "outcome_unknown"):
        return report(row[0], desk=desk)
    if row:
        return readback(db, desk, key, row)
    if args == ["reconcile"]:
        return report("clear")
    source = inp.get("source")
    draft = inp.get("text")
    if (
        not isinstance(draft, str)
        or not (30 <= len(draft) <= 3000)
        or not isinstance(source, str)
        or source not in draft
        or not urllib.parse.urlsplit(source).hostname
        or not source.startswith("https://")
    ):
        return report("invalid_draft")
    reason = policy.quality(source, draft)
    if reason:
        return report("needs_review", reason=reason)
    token = token_for(desk)
    if not token:
        return report("preflight_failed")
    feed = public_feed(desk, token)
    if feed is None:
        return report("preflight_failed")
    if any(
        policy.duplicate(key, source, draft, [("", url, x.get("text") or "")])
        for x in feed
        for url in re.findall(r"https://[^\s]+", x.get("text") or "")
    ):
        return report("hold_source_already_used")
    work = lookup(desk, draft)
    if (
        len(policy.enrich(desk, draft, work)) > 3000
        or len(re.findall(r"(?<!\S)#\w+", draft)) > 29
    ):
        return report("needs_review")
    try:
        db.execute("BEGIN IMMEDIATE")
        reason = policy.duplicate(
            key,
            source,
            draft,
            db.execute(
                "SELECT story,source,draft FROM claims WHERE state IN ('verified','deferred','outcome_unknown')"
            ),
        )
        if reason:
            db.rollback()
            return report("hold_source_already_claimed", reason=reason)
        now = time.time()
        db.execute(
            "INSERT INTO claims(story,state,draft,source,at) VALUES(?,'deferred',?,?,?)",
            (key, draft, source, now),
        )
        db.execute("INSERT INTO planning VALUES(?,?,?)", (key, now, json.dumps(work)))
        db.commit()
    except sqlite3.IntegrityError:
        db.rollback()
        return report("hold_do_not_resend")
    return dispatch(db, key, token)


CATALOG = pathlib.Path(__file__).resolve().with_name("editorial-catalog.json")


def validate_catalog(rows):
    if not isinstance(rows, list) or not rows:
        raise ValueError("empty catalogue")
    seen = set()
    for uid, title, aliases, tag, category in rows:
        if (not all(isinstance(v, str) for v in (uid, title, aliases, tag, category))
                or not title.strip() or uid in seen or category not in ("film", "tv", "anime", "game")
                or not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", uid)):
            raise ValueError("invalid catalogue row")
        seen.add(uid)


def lookup(desk, draft, token=None):
    # No network or waiting for the independent refresh job on the posting path.
    try:
        if not policy.subject(draft):
            return None
        with CATALOG.open(encoding="utf8") as f:
            stat = os.fstat(f.fileno())
            if not 0 <= time.time() - stat.st_mtime <= 86400 or stat.st_size > 16000000:
                return None
            rows = json.load(f)
        validate_catalog(rows)
        return policy.match(desk, draft, policy.index(rows))
    except (KeyError, TypeError, ValueError, OSError, RecursionError):
        return None


def reserve(db, wanted, now):
    # One SQLite writer across all three publishers and launchd retry processes.
    db.execute("BEGIN IMMEDIATE")
    try:
        rows = db.execute(
            "SELECT c.story,c.source,c.draft,c.at,p.created,p.work FROM claims c LEFT JOIN planning p USING(story) WHERE c.state='deferred' AND c.note_id IS NULL ORDER BY c.at,c.story"
        ).fetchall()
        queue = []
        for key, source, draft, due, born, work in rows:
            desk = key.split(":")[0]
            if (
                born is None or policy.expiry(born, draft) <= now
            ):  # A legacy retry time does not establish freshness.
                db.execute(
                    "UPDATE claims SET state='needs_review' WHERE story=?", (key,)
                )
            elif due <= now:
                queue.append((born, desk, key, source, draft, json.loads(work)))
        # Submit a fresh story immediately, even when older retries are due.
        item = policy.choose([x for x in queue if not wanted or x[2] == wanted], now)
        if item is None:
            return None
        born, desk, key, source, text, work = item
        draft = policy.enrich(desk, text, work)
        db.execute(
            "UPDATE claims SET state='outcome_unknown',at=?,draft=? WHERE story=?",
            (now, draft, key),
        )
        return desk, key, source, draft
    except BaseException:
        db.rollback()
        raise
    finally:
        if db.in_transaction:
            db.commit()


def dispatch(db, wanted=None, token=None):
    item = reserve(db, wanted, time.time())
    if not item:
        return report("deferred", desk=wanted.split(":")[0]) if wanted else 0
    desk, key, source, draft = item
    if not token:
        try:
            token = token_for(desk)
            feed = public_feed(desk, token) if token else None
        except (OSError, subprocess.TimeoutExpired):
            feed = None
        if feed is None:
            defer(db, key, time.time() + 300)
            return report("deferred", desk=desk)
        for x in feed:
            if exact(x, desk, draft) or any(
                policy.canonical(source) == policy.canonical(url)
                for url in re.findall(r"https://[^\s]+", x.get("text") or "")
            ):
                nid = x.get("id") if exact(x, desk, draft) else None
                db.execute(
                    "UPDATE claims SET state=?,note_id=? WHERE story=?",
                    ("verified" if nid else "source_conflict", nid, key),
                )
                db.commit()
                return report("already_public" if nid else "source_conflict", nid)
    # Cross-check the deadline again after a possibly slow read.
    born = db.execute("SELECT created FROM planning WHERE story=?", (key,)).fetchone()[
        0
    ]
    if time.time() >= policy.expiry(born, draft):
        db.execute("UPDATE claims SET state='needs_review' WHERE story=?", (key,))
        db.commit()
        return report("needs_review")
    return send(db, desk, key, draft, token)


def defer(db, key, due):
    db.execute(
        "UPDATE claims SET state='deferred',at=? WHERE story=? AND note_id IS NULL AND state='outcome_unknown'",
        (due, key),
    )
    db.commit()


def send(db, desk, key, draft, token):
    a, status, curl_status = request(
        "notes/create",
        {"text": draft, "visibility": "public", "localOnly": False},
        token,
    )
    if status == "429" and not curl_status and isinstance(a, dict):
        err = a.get("error")
        if isinstance(err, dict) and err.get("code") == "RATE_LIMIT_EXCEEDED":
            info = err.get("info")
            reset = info.get("resetMs") if isinstance(info, dict) else None
            now = time.time()
            due = (
                max(now + 60, reset / 1000 + 2)
                if type(reset) in (int, float) and 0 < reset < 1e14
                else now + 300
            )
            defer(db, key, due)
            return report("deferred", retryAt=due, desk=desk)
    x = a.get("createdNote") if isinstance(a, dict) else None
    nid = x.get("id") if isinstance(x, dict) else None
    if not isinstance(nid, str) or not NID.fullmatch(nid):
        return report("hold_do_not_resend", http=status)
    db.execute("UPDATE claims SET note_id=? WHERE story=?", (nid, key))
    db.commit()
    p, _, _ = request("notes/show", {"noteId": nid}, token)
    if not exact(x, desk, draft) or not exact(p, desk, draft):
        return report("hold_do_not_resend", nid)
    db.execute("UPDATE claims SET state='verified' WHERE story=?", (key,))
    db.commit()
    return report("verified", nid, p.get("createdAt"))


def retry():
    return dispatch(ledger())


if __name__ == "__main__":
    try:
        rc = main(sys.argv[1:])
    except Exception:
        rc = report("stop_and_reconcile")
    sys.exit(rc)
