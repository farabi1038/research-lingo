#!/usr/bin/env python3
"""Build the "Our papers" units (Ibne Farabi Shihab & Sanjeda Akter).

Usage:
    python3 tools/fetch_own_papers.py

Sources:
    Published / accepted -> every entry on https://farabi1038.github.io/publications/
    Under review         -> arXiv preprints by either author that the homepage doesn't list yet
                            (matched by arXiv ID first, then by title, since titles often change
                            between the preprint and the camera-ready version)

Writes data/own.js. Re-run it any time: when a preprint gets accepted and you add it to your
homepage, it moves to "Published" and keeps its progress (IDs are arXiv-based).

Wrong status? Add the paper to tools/own_overrides.json, e.g.
    { "arXiv:2507.02074": "published", "arXiv:2506.22460": "hide" }
Keys can also be exact titles. Values: "published", "under_review", "hide".
"""
import difflib
import hashlib
import html
import json
import pathlib
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOMEPAGE = "https://farabi1038.github.io/publications/"
AUTHORS = ["Ibne Farabi Shihab", "Sanjeda Akter"]
UA = {"User-Agent": "research-lingo/1.0 (personal reading tracker)"}
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom"}

# Map each paper to one of the reading-path research threads (first match wins).
THREADS = [
    ("Clustering, coresets & geometry", r"cluster|coreset"),
    ("State space & long context", r"mamba|state[- ]space"),
    ("Compression & efficient inference", r"prun|quantiz|compress|sparsif|early exit|lora|efficient .*inference|spectral layer|forget attention|compute reduction"),
    ("Reasoning & verification", r"reasoning|process reward|prm\b|chain[- ]of[- ]thought|structured inference|constraint propagation"),
    ("Rewards, RL & adaptive learning", r"reward|reinforcement|\brl\b|policy|bandit|bellman|markov decision|bisimulation|replay|continual|meta-prior|curricul"),
    ("Calibration, uncertainty & risk", r"conformal|calibrat|certif|risk|coverage|uncertainty|audit|contamination|minimax|regret|lower bound|margin"),
    ("Knowledge, retrieval & grounding", r"knowledge graph|retrieval|\brag\b|grounded|evidence|memory"),
    ("Clustering, coresets & geometry", r"cluster|coreset|geometr|entropy|manifold|grassmann|range-partition"),
    ("Temporal video & safety", r"video|traffic|crash|localization|sidewalk|surveillance|driver|segmentation|camera|weather|image"),
]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8")


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def norm(t):
    return re.sub(r"[^a-z0-9 ]", "", t.lower())


def thread_for(title):
    t = title.lower()
    for name, pat in THREADS:
        if re.search(pat, t):
            return name
    return ""


def parse_homepage(page):
    out = []
    year = ""
    # Walk year headings and entries in order.
    for m in re.finditer(r'<h2 class="bibliography">(\d{4})</h2>|<li>\s*<div class="row">(.*?)</li>', page, re.S):
        if m.group(1):
            year = m.group(1)
            continue
        li = m.group(2)
        title = text(re.search(r'<div class="title">(.*?)</div>', li, re.S).group(1))
        author_html = re.search(r'<div class="author">(.*?)</div>', li, re.S).group(1)
        hidden = re.search(r"more_authors_text=element\.text\(\) == '[^']*' \? '([^']*)'", author_html)
        author_html = re.sub(r'<span class="more-authors".*?</span>', hidden.group(1) if hidden else "", author_html, flags=re.S)
        authors = [a.strip() for a in re.split(r",\s*|\s+and\s+", text(author_html).replace(", and ", ", ")) if a.strip() and a.strip() != "and"]
        abbr = re.search(r'<abbr class="badge[^"]*"[^>]*>(.*?)</abbr>', li, re.S)
        periodical = re.search(r'<div class="periodical">\s*<em>(.*?)</em>', li, re.S)
        links = {}
        for href, label in re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', li.split('<div class="links">')[-1]):
            label = label.strip().lower()
            if href.startswith("http") and label in ("arxiv", "doi", "html", "pdf", "code", "website"):
                links[label] = href
        doi = re.search(r'href="(https://doi\.org/[^"]+)"', li)
        if doi:
            links.setdefault("doi", doi.group(1))
        arxiv = re.search(r"arxiv\.org/abs/(\d{4}\.\d{4,5})", li)
        out.append({
            "t": title, "authors": authors, "year": year,
            "venue": short_venue(text(abbr.group(1)) if abbr else "", text(periodical.group(1)) if periodical else ""),
            "venue_full": text(periodical.group(1)) if periodical else "",
            "links": links, "arxiv": arxiv.group(1) if arxiv else "",
        })
    return out


def parse_arxiv(author):
    q = urllib.parse.quote(f'au:"{author}"')
    feed = get(f"https://export.arxiv.org/api/query?search_query={q}&start=0&max_results=300&sortBy=submittedDate")
    out = []
    for e in ET.fromstring(feed).findall("a:entry", NS):
        aid = e.find("a:id", NS).text.split("/abs/")[-1]
        out.append({
            "t": re.sub(r"\s+", " ", e.find("a:title", NS).text).strip(),
            "authors": [a.find("a:name", NS).text for a in e.findall("a:author", NS)],
            "arxiv": re.sub(r"v\d+$", "", aid),
            "date": e.find("a:published", NS).text[:10],
        })
    return out


def same_title(a, b):
    a, b = norm(a), norm(b)
    if a == b:
        return True
    if difflib.SequenceMatcher(None, a, b).ratio() >= 0.82:
        return True
    wa, wb = set(a.split()), set(b.split())
    return len(wa & wb) / max(1, len(wa | wb)) >= 0.7


SHORT_VENUES = [
    (r"Empirical Methods in Natural Language Processing", "EMNLP"), (r"\bECAI\b", "ECAI"),
    (r"Association for Computational Linguistics", "ACL"), (r"Neural Information Processing", "NeurIPS"),
    (r"International Conference on Machine Learning", "ICML"), (r"Intelligent Transportation Systems Conference|ITSC", "ITSC"),
]


def short_venue(abbr, full):
    if abbr:
        return abbr
    for pat, name in SHORT_VENUES:
        if re.search(pat, full):
            return name
    return full[:40]


def roles(authors):
    r = []
    for who, key in (("Ibne Farabi Shihab", "farabi"), ("Sanjeda Akter", "sanjeda")):
        if who in authors:
            r.append(key + ("-first" if authors and authors[0] == who else ""))
    return r


def main():
    overrides_path = ROOT / "tools" / "own_overrides.json"
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else {}

    home = parse_homepage(get(HOMEPAGE))
    arx, seen = [], set()
    for a in AUTHORS:
        for e in parse_arxiv(a):
            if e["arxiv"] not in seen and a in e["authors"]:
                seen.add(e["arxiv"])
                arx.append(e)

    # Attach arXiv IDs to homepage entries that don't link one (title match).
    linked = {h["arxiv"] for h in home if h["arxiv"]}
    for h in home:
        if h["arxiv"]:
            continue
        for e in arx:
            if e["arxiv"] not in linked and same_title(h["t"], e["t"]):
                h["arxiv"] = e["arxiv"]
                linked.add(e["arxiv"])
                break

    papers = []
    for h in home:
        pid = ("arXiv:" + h["arxiv"]) if h["arxiv"] else "OWN-" + hashlib.sha1(norm(h["t"]).encode()).hexdigest()[:10]
        if h["arxiv"]:
            h["links"].setdefault("arxiv", "https://arxiv.org/abs/" + h["arxiv"])
        papers.append({
            "id": pid, "t": h["t"], "authors": h["authors"], "roles": roles(h["authors"]),
            "vy": " ".join(x for x in (h["venue"], h["year"]) if x), "venueFull": h["venue_full"],
            "year": h["year"], "status": "published", "thread": thread_for(h["t"]),
            "u": h["links"].get("html") or h["links"].get("doi") or h["links"].get("arxiv") or h["links"].get("pdf", ""),
            "links": h["links"],
        })
    for e in arx:
        if e["arxiv"] in linked:
            continue
        papers.append({
            "id": "arXiv:" + e["arxiv"], "t": e["t"], "authors": e["authors"], "roles": roles(e["authors"]),
            "vy": "arXiv " + e["date"][:4], "venueFull": "arXiv preprint, " + e["date"], "year": e["date"][:4],
            "status": "under_review", "thread": thread_for(e["t"]),
            "u": "https://arxiv.org/abs/" + e["arxiv"], "links": {"arxiv": "https://arxiv.org/abs/" + e["arxiv"]},
            "date": e["date"],
        })

    kept = []
    for p in papers:
        o = overrides.get(p["id"]) or overrides.get(p["t"])
        if o == "hide":
            continue
        if o in ("published", "under_review"):
            p["status"] = o
        kept.append(p)
    # Published keeps the homepage order (newest first); preprints newest first.
    under = sorted([p for p in kept if p["status"] == "under_review"], key=lambda p: p.get("date", ""), reverse=True)
    pub = [p for p in kept if p["status"] == "published"]
    kept = pub + under

    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "own.js").write_text(
        "// Generated by tools/fetch_own_papers.py -- edit tools/own_overrides.json instead of this file.\n"
        "window.RL_OWN = " + json.dumps(kept, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8",
    )
    print(f"published: {len(pub)}, under review / preprint: {len(under)} -> data/own.js")
    for p in under:
        print("  under review:", p["id"], p["t"][:80])


if __name__ == "__main__":
    main()
