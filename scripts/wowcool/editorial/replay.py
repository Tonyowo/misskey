# SPDX-License-Identifier: AGPL-3.0-only
"""Replay a read-only ledger against an exported catalogue; no publisher/network imports."""
import argparse
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import re
import sqlite3
import policy


def metrics(rows, tags):
    return dict(
        total=len(rows),
        desks=dict(Counter(x[1] for x in rows)),
        tagged=sum(bool(re.search(r"(?<!\S)#\w+", x[-1])) for x in rows),
        work_links=sum(policy.WORK in x[-1] for x in rows),
        work_tags=sum(bool(set(x[-1].casefold().split()) & tags) for x in rows),
        min_gap=round(min((b[0] - a[0] for a, b in zip(rows, rows[1:])), default=0), 2),
    )


def simulate(rows, catalog, end):
    idx = policy.index(catalog)
    tags = {"#" + r[3].casefold() for r in catalog}
    history = []
    pending = []
    sent = []
    reasons = Counter()
    screened = Counter()
    now = rows[0][0]
    i = expired = 0
    while now < end:
        while i < len(rows) and rows[i][0] <= now:
            t, d, k, s, b = rows[i]
            i += 1
            gate = policy.quality(s, b)
            if gate:
                screened[gate] += 1
                continue
            reason = policy.duplicate(k, s, b, history)
            if reason:
                reasons[reason] += 1
                continue
            history.append((k, s, b))
            pending.append((t, d, k, s, b, policy.match(d, b, idx)))
        fresh = [x for x in pending if policy.expiry(x[0], x[4]) > now]
        expired += len(pending) - len(fresh)
        pending = fresh
        item = policy.choose(pending, now)
        if item:
            pending.remove(item)
            t, d, k, s, b, w = item
            sent.append((now, d, k, s, policy.enrich(d, b, w)))
        elif i < len(rows):
            now = rows[i][0]
        else:
            break
    expired += sum(policy.expiry(x[0], x[4]) <= end for x in pending)
    waiting = sum(policy.expiry(x[0], x[4]) > end for x in pending)
    assert len(rows) == len(sent) + expired + waiting + sum(reasons.values()) + sum(
        screened.values()
    )
    return (
        dict(
            before=metrics(rows, tags),
            replay=metrics(sent, tags),
            review=expired,
            waiting=waiting,
            duplicates=dict(reasons),
            screened=dict(screened),
        ),
        sent,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("ledger", type=Path)
    p.add_argument("catalog", type=Path)
    p.add_argument("start", type=datetime.fromisoformat)
    p.add_argument("end", type=datetime.fromisoformat)
    args = p.parse_args()
    if not args.start.tzinfo or not args.end.tzinfo:
        p.error("Supply ISO times with UTC offset")
    db = sqlite3.connect(args.ledger.resolve().as_uri() + "?mode=ro", uri=True)
    data = sorted(
        (policy.posted_at(n), k.partition(":")[0], k, s, b)
        for n, k, s, b in db.execute(
            "select note_id,story,source,draft from claims where state='verified' and length(note_id)=16"
        )
    )
    rows = [x for x in data if args.start.timestamp() <= x[0] < args.end.timestamp()]
    if not rows:
        p.error("No verified claims")
    print(
        json.dumps(
            simulate(rows, json.loads(args.catalog.read_text()), args.end.timestamp())[
                0
            ],
            indent=2,
        )
    )
