#!/usr/bin/env python3
"""Work out each Nationals team's OPR from this season's real match results.

OPR (offensive power rating) estimates how many points a team adds to its
alliance's score per match. Every match gives one equation per alliance:

    red score  ~= OPR(red team 1) + OPR(red team 2)

and a least-squares fit over all of a season's matches finds the OPRs that
explain the scores best. Unlike a season average, it separates a team from the
partners it happened to get.

Choices (decided by the team, see docs/STRATEGY.md):
  * Whole Override season, but recent events count more: the earliest event has
    weight 1 and the latest weight 2, scaled by date in between.
  * Qualification and elimination matches. Alliance scores of 0 are left out,
    because in this data a 0 is almost always a disqualification, not real play.
  * A small pull towards the average (ridge regression) so teams with very few
    matches do not get extreme values.

Usage (the key is your personal VEX Events API key; never commit it):
    VEX_EVENTS_KEY=... python3 tools/fetch_opr.py
Writes data/opr.json.
"""
import json, os, sys, time, urllib.request, urllib.error
from datetime import date
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://events.vex.com/api/v2"
SEASON = 204          # VEX V5 Robotics Competition 2026-2027: Override
RIDGE = 0.5           # strength of the pull towards the average
OUT = ROOT / "data" / "opr.json"


def api(path, key):
    url = BASE + path
    for attempt in range(6):
        # A plain client name: VEX Events blocks Python's default user agent.
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + key, "Accept": "application/json",
                                                   "User-Agent": "braced-scouting/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(5 * (attempt + 1)); continue
            if e.code in (401, 403):
                sys.exit("VEX Events rejected the API key (HTTP %d)." % e.code)
            raise
    sys.exit("VEX Events kept rate-limiting; try again in a few minutes.")


def all_pages(path, key):
    sep = "&" if "?" in path else "?"
    page, out = 1, []
    while True:
        d = api(f"{path}{sep}per_page=250&page={page}", key)
        out += d.get("data", [])
        meta = d.get("meta", {})
        if meta.get("current_page", page) >= meta.get("last_page", page):
            return out
        page += 1


def nationals_teams():
    teams = json.load(open(ROOT / "data" / "teams.json"))["teams"]
    over = json.load(open(ROOT / "data" / "overrides.json"))
    nums = [t["number"] for t in teams if t.get("nationals", True)]
    us = over.get("us")
    if us and us not in nums:
        nums.append(us)
    return nums


def main():
    key = os.environ.get("VEX_EVENTS_KEY", "").strip()
    if not key:
        sys.exit("Set VEX_EVENTS_KEY to your VEX Events API key.")
    nums = nationals_teams()
    print(f"{len(nums)} Nationals teams")

    # 1. Each team's events this season.
    events = {}
    for n in nums:
        found = api(f"/teams?number%5B%5D={n}&program%5B%5D=1", key).get("data", [])
        if not found:
            print(f"  {n}: not found on VEX Events"); continue
        for e in all_pages(f"/teams/{found[0]['id']}/events?season%5B%5D={SEASON}", key):
            events[e["id"]] = e
    print(f"{len(events)} events this season")

    # 2. Every scored match at those events.
    rows = []  # (weight-date, [team numbers], score)
    for e in events.values():
        day = date.fromisoformat(e["start"][:10])
        for d in e.get("divisions", []):
            for m in all_pages(f"/events/{e['id']}/divisions/{d['id']}/matches", key):
                if m.get("round") == 1:          # practice
                    continue
                for a in m.get("alliances", []):
                    score = a.get("score")
                    members = [t["team"]["name"] for t in a.get("teams", []) if t.get("team") and not t.get("sitting")]
                    if score in (None, 0) or not members:
                        continue
                    rows.append((day, members, score))
    if not rows:
        sys.exit("No scored matches found.")
    print(f"{len(rows)} alliance scores")

    # 3. Weighted ridge least squares.
    names = sorted({t for _, ms, _ in rows for t in ms})
    idx = {t: i for i, t in enumerate(names)}
    days = [d for d, _, _ in rows]
    first, last = min(days), max(days)
    span = max((last - first).days, 1)
    A = np.zeros((len(rows), len(names)))
    b = np.zeros(len(rows))
    w = np.zeros(len(rows))
    for r, (d, ms, s) in enumerate(rows):
        for t in ms:
            A[r, idx[t]] = 1
        b[r] = s
        w[r] = 1 + (d - first).days / span            # 1 (earliest) .. 2 (latest)
    prior = float(np.average(b, weights=w)) / 2       # an average team's share of an alliance score
    sw = np.sqrt(w)
    Aw = np.vstack([A * sw[:, None], np.sqrt(RIDGE) * np.eye(len(names))])
    bw = np.concatenate([b * sw, np.sqrt(RIDGE) * np.full(len(names), prior)])
    opr, *_ = np.linalg.lstsq(Aw, bw, rcond=None)

    counts = A.sum(axis=0)
    out = {
        "generated": date.today().isoformat(),
        "season": "Override 2026-27",
        "method": "Weighted ridge least squares over quals and elims; latest event weighted 2x the first; zero scores dropped.",
        "average": round(prior, 1),
        "teams": {},
    }
    for n in nums:
        if n in idx:
            i = idx[n]
            out["teams"][n] = {"opr": round(float(opr[i]), 1), "matches": int(counts[i])}
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(out['teams'])} teams, average share {prior:.1f}")
    for n, v in sorted(out["teams"].items(), key=lambda kv: -kv[1]["opr"])[:10]:
        print(f"  {n:7} OPR {v['opr']:6.1f}  ({v['matches']} matches)")


if __name__ == "__main__":
    main()
