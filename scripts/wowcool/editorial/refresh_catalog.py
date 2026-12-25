# SPDX-License-Identifier: AGPL-3.0-only
"""Independent, read-only catalogue refresh. Never run inside publish or retry."""
import json
import os
from pathlib import Path
import tempfile
import time

import publish


def refresh(path, token):
    rows = []
    seen = set()
    for offset in range(0, 50000, 100):
        page, status, _ = publish.request(
            "works/search", {"limit": 100, "offset": offset}, token, background=True
        )
        if status != "200" or not isinstance(page, list) or len(page) > 100:
            raise ValueError("catalogue page unavailable")
        for work in page:
            uid = work["id"]
            if uid in seen:
                raise ValueError("catalogue moved during pagination")
            seen.add(uid)
            category = work["category"]
            if category not in ("film", "tv", "anime", "game"):
                category = work["parent"]
            rows.append([uid, work["title"], work["aliases"], work["tag"], category])
        if len(page) < 100:
            break
        time.sleep(1)
    else:
        raise ValueError("incomplete catalogue")
    publish.validate_catalog(rows)
    # A truncated 200 response can make an ambiguous name look unique.
    try:
        previous = json.loads(path.read_text(encoding="utf8"))
        publish.validate_catalog(previous)
    except (OSError, ValueError, TypeError):
        previous = []
    if previous and (len(rows) < len(previous) * 0.9
                     or {r[4] for r in previous} - {r[4] for r in rows}):
        raise ValueError("unexpected catalogue shrinkage")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w", encoding="utf8") as f:
        tmp = Path(f.name)
        try:
            json.dump(rows, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)
    return len(rows)


if __name__ == "__main__":
    print(refresh(publish.CATALOG, publish.token_for("movie")))
