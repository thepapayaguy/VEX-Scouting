#!/usr/bin/env python3
"""Rebuild data/teams.json from the engineering notebook's scouting tabs.

The notebook is a Google Doc with tabs. This script reads the "Scouting - SA"
and "Scouting - AUS" tabs, where every team is a 3x3 table:

    row 1: "<name>  <rating>"   |   | "<number> · <school> (<state>)"
    row 2: Finish/Scoring/...   | values, one per line | robot photo
    row 3: WHAT WE'VE SEEN ...  |   | FOR US ...

Two ways to run it:

  1. From a saved Docs API response (JSON):
       python3 tools/import_notebook.py --json notebook.json

  2. Straight from Google (needs a Google Cloud API key with the Docs API
     enabled, and the doc shared as "Anyone with the link can view"):
       python3 tools/import_notebook.py --doc-id <id> --api-key <key>

Hand-written extras (tags, our own team, photo overrides) live in
data/overrides.json and are never touched by this script.
"""
import argparse, json, re, sys, urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "teams.json"
TABS = {"Scouting - SA": "SA", "Scouting - AUS": None}
RATINGS = [  # longest first so "not good at all" wins over "good"
    ("not good at all", "poor"), ("competitor", "competitor"),
    ("good", "good"), ("mid", "mid"), ("bad", "bad"),
]
TEAM_NO = re.compile(r"^\d{3,5}[A-Z]$")


def fetch(doc_id, key):
    url = (f"https://docs.googleapis.com/v1/documents/{doc_id}"
           f"?includeTabsContent=true&key={key}")
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.load(r)


def all_tabs(tabs):
    for t in tabs:
        yield t
        yield from all_tabs(t.get("childTabs", []))


def para_text(p):
    return "".join(e.get("textRun", {}).get("content", "") for e in p.get("elements", []))


def cell_lines(cell):
    out = []
    for x in cell.get("content", []):
        if "paragraph" in x:
            s = para_text(x["paragraph"]).strip()
            if s:
                out.append(s)
    return out


def cell_has_image(cell):
    return any("inlineObjectElement" in e
               for x in cell.get("content", []) if "paragraph" in x
               for e in x["paragraph"].get("elements", []))


def parse_rating(head):
    """'Skynet  Good (was mid)' -> ('Skynet', 'good', 'was mid')"""
    m = re.match(r"^(.*?)\s{2,}(.+)$", head) or re.match(r"^(.*)\s(\S+)$", head)
    name, rest = (m.group(1), m.group(2)) if m else (head, "")
    note = ""
    nm = re.search(r"\(([^)]*)\)\s*$", rest)
    if nm:
        note, rest = nm.group(1), rest[:nm.start()]
    low = rest.strip().lower()
    for word, key in RATINGS:
        if low.startswith(word):
            return name.strip(), key, note
    return head.strip(), None, note


def num(s):
    m = re.search(r"-?\d+(\.\d+)?", s or "")
    return float(m.group()) if m and "." in m.group() else (int(m.group()) if m else None)


def parse_team(rows, default_region):
    r1, r2, r3 = rows
    head = " ".join(cell_lines(r1[0]))
    ident = " ".join(cell_lines(r1[2]))
    name, rating, rating_note = parse_rating(head)

    parts = [p.strip() for p in ident.split("·")]
    number = parts[0] if parts and TEAM_NO.match(parts[0]) else None
    school_part = parts[1] if number and len(parts) > 1 else (parts[0] if not number else "")
    flags = parts[2:] if number else parts[1:]
    if not number and TEAM_NO.match(name):  # e.g. "4613E  Good | Barker College (NSW)"
        number = name
    region = default_region
    rm = re.search(r"\((NSW|VIC|WA|QLD|SA|TAS|NT|ACT)\)\s*$", school_part)
    if rm:
        region = rm.group(1)
        school_part = school_part[:rm.start()].strip()
    if not number:  # e.g. "93601Z  Competitor | Shore (NSW)": number is the name
        number = name
    nationals = not any("not at nationals" in f.lower() for f in flags)

    labels = [l.lower() for l in cell_lines(r2[0])]
    values = cell_lines(r2[1])
    stats = dict(zip(labels, values))
    scoring = stats.get("scoring", "")
    am = re.search(r"avg\s*(\d+)", scoring, re.I)
    hm = re.search(r"high\s*(\d+)", scoring, re.I)
    skills_raw = stats.get("skills", "")
    sm = re.match(r"\s*(\d+)\s*\((\d+)\s*D\s*/\s*(\d+)\s*P\)", skills_raw)
    skills = ({"total": int(sm.group(1)), "driver": int(sm.group(2)), "prog": int(sm.group(3))}
              if sm else ({"total": num(skills_raw), "driver": None, "prog": None}
                          if num(skills_raw) is not None else None))

    def body(cell):
        lines = cell_lines(cell)
        return " ".join(lines[1:]) if lines else ""

    return {
        "number": number.upper(),
        "name": name if name.upper() != number.upper() else "",
        "school": school_part,
        "region": region,
        "rating": rating,
        "ratingNote": rating_note,
        "nationals": nationals,
        "finish": stats.get("finish", ""),
        "avg": int(am.group(1)) if am else None,
        "high": int(hm.group(1)) if hm else None,
        "skills": skills,
        "awards": stats.get("finals, awards", ""),
        "earlier": stats.get("earlier", ""),
        "seen": body(r3[0]),
        "forUs": body(r3[2]),
        "notebookPhoto": cell_has_image(r2[2]),
    }


def parse_tab(tab, default_region):
    content = tab["documentTab"]["body"]["content"]
    teams, intro, field = [], [], []
    mode = "intro"
    for el in content:
        if "paragraph" in el:
            s = para_text(el["paragraph"]).strip()
            if not s:
                continue
            if s.lower().startswith("read of the field"):
                mode = "field"; continue
            if s.lower().startswith("scouting app"):
                mode = "done"
            if mode == "intro":
                intro.append(s)
            elif mode == "field":
                field.append(s)
        elif "table" in el and mode != "done":
            rows = [r["tableCells"] for r in el["table"]["tableRows"]]
            if len(rows) == 3 and all(len(r) == 3 for r in rows):
                try:
                    teams.append(parse_team(rows, default_region))
                    mode = "teams"
                except Exception as e:  # keep going; report the bad table
                    print(f"  skipped a table: {e}", file=sys.stderr)
    modified = next((m.group(1) for s in intro
                     for m in [re.search(r"Last modified\s*([\d/]+)", s)] if m), "")
    return teams, {"modified": modified, "intro": intro[2:] if len(intro) > 2 else intro,
                   "field": field}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json", help="saved Docs API response")
    ap.add_argument("--doc-id")
    ap.add_argument("--api-key")
    a = ap.parse_args()
    if a.json:
        doc = json.load(open(a.json))
    elif a.doc_id and a.api_key:
        doc = fetch(a.doc_id, a.api_key)
    else:
        ap.error("give --json FILE, or --doc-id and --api-key")
    doc = doc.get("content", doc)  # some tools wrap the response

    out = {"generated": date.today().isoformat(), "source": doc.get("title", ""),
           "sections": {}, "teams": []}
    seen = set()
    for tab in all_tabs(doc.get("tabs", [])):
        title = tab["tabProperties"].get("title", "")
        if title not in TABS:
            continue
        teams, meta = parse_tab(tab, TABS[title])
        key = "SA" if TABS[title] == "SA" else "AUS"
        out["sections"][key] = meta
        for t in teams:
            if t["number"] in seen:
                continue
            seen.add(t["number"])
            t["tab"] = key
            out["teams"].append(t)
        print(f"{title}: {len(teams)} teams")
    if not out["teams"]:
        sys.exit("No teams found. Check the tab names are 'Scouting - SA' and 'Scouting - AUS'.")
    missing = [t["number"] for t in out["teams"] if not t["rating"]]
    if missing:
        print("No rating recognised for: " + ", ".join(missing), file=sys.stderr)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {OUT.relative_to(ROOT)} ({len(out['teams'])} teams)")


if __name__ == "__main__":
    main()
