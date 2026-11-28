# Research Lingo

A daily paper-reading habit app with streaks, XP, levels and badges. Papers are laid out like a transit map: each **track** is a colored line and each paper is a station on it.

**Live:** https://farabi1038.github.io/research-lingo/ (works offline and installs to your phone's home screen)

It's a static Progressive Web App, so there's no server and no build step. Progress is stored in each person's own browser.

## Profiles: everyone keeps their own track

When the app opens it asks **"Who's reading?"**. Each person gets their own profile with their own track, streak, XP, notes, lists, timer and goals. Several people can share one phone or laptop, and switching takes one tap on the avatar in the top bar.

- **Personal link:** `https://farabi1038.github.io/research-lingo/?u=YourName` opens straight into that person's profile and creates it on first visit. Bookmark it or add it to your home screen.
- Profiles stay on the device; nothing is uploaded. They keep people's progress apart, but they aren't passwords: anyone holding the device can switch profiles.
- Backups (Settings → Export) cover the current profile only.

## Tracks

When you first open the app you choose a track. You can switch any time from the pills on the Tracks tab or from Settings.

| Track | What's on it | Where it comes from |
|---|---|---|
| **Reading list** | 60 papers: Start here → Next → Specialist | The Excel file (`tools/import_xlsx.py`) |
| **Our papers** | Published (39) · Under review (43) | The homepage + arXiv, **refreshed automatically every Monday** |
| **Shared lists** | Any lists you both maintain | `papers/shared.csv` on GitHub |
| **My lists** | My additions plus any lists you create | Added in the app; stays on your device |

Your streak and XP count on every track.

## Ways to track reading

- **Quick log:** skim +10 · focused session +20 · notes +15 · finished +40
- **Focus timer:** start it on a paper and stop it when you're done (0.8 XP per minute, so 25 min = 20 XP). It keeps running if you close the app.
- **Section checklist:** Abstract, Introduction, Method, Experiments, Results & discussion, Conclusion (+5 XP each; unchecking a section removes its XP)
- **Goals:** a daily XP goal keeps your streak going, and there's a weekly papers goal
- **Rating and notes:** 1–5 stars and free-text takeaways per paper
- **Stats:** streak chain, reading calendar, focus time, papers per week and month, progress per track and per thread, badges

## Ways to add papers

1. **Paste a link or title.** Tap **＋ Add**. arXiv, DOI, ACL Anthology and OpenReview links all work, and so do plain titles. The title, authors, venue and thread are filled in for you (from DataCite, Semantic Scholar, Crossref and OpenAlex; only the link or title is sent).
2. **Paste many at once.** Use *＋ Add → Paste many*: one link, ID or title per line, or BibTeX from Google Scholar, Zotero or DBLP. You can also open a `.bib` file.
3. **Library.** Search 2,456 catalog papers and tap *＋ Add to path*.
4. **Bookmark button (computer).** In Settings → *Ways to add papers*, drag the button to your bookmarks bar, then click it on any paper page.
5. **Share sheet (Android).** Install the app, then use *Share → Research Lingo* from any page.
6. **iPhone.** Copy the link, then in the app tap *＋ Add → Paste from clipboard*.

When adding, choose a list or create a new one (for example "Thesis lit review"). Duplicates are detected automatically.

**Shared with your co-author:** papers added in the app stay on your device. To add papers you both see, edit [`papers/shared.csv`](papers/shared.csv) on github.com (this works from a phone too):

```
list,title,url,venue_year,thread,why,question
Reading group,Attention Is All You Need,https://arxiv.org/abs/1706.03762,NeurIPS 2017,,,
```

The site redeploys in about a minute. *Settings → Copy my lists as CSV rows* turns your personal lists into rows you can paste in.

## Updating

| What | How |
|---|---|
| Our papers | Automatic every Monday. To refresh now: GitHub → **Actions → Update papers & deploy → Run workflow** |
| Shared lists | Edit `papers/shared.csv` on GitHub; the site rebuilds itself |
| Excel reading list / anything local | `./update.sh` (re-imports everything, commits and pushes in one step) |
| A paper in the wrong unit | Add it to `tools/own_overrides.json` (`"arXiv:XXXX": "published"`, `"under_review"` or `"hide"`) |

Progress is keyed by paper ID, so updates never touch your streak, XP or notes.

## Sharing and backup

- Send the live link to your co-author. Each person's progress is separate and stays on their own device.
- On iPhone use Safari → Share → **Add to Home Screen**; on Android use Chrome → ⋮ → **Install app**.
- Settings → **Export backup** / **Import backup** moves your progress between devices. There's no cloud sync.

## Files

```
index.html, styles.css          UI shell and the transit-map design
js/engine.js                    streaks, XP, levels, badges, timer, sections (pure, tested)
js/lookup.js                    link / ID / title / BibTeX → paper metadata (tested)
js/app.js                       UI, tracks, storage
data/path.js, catalog.js        from the Excel   (tools/import_xlsx.py)
data/own.js                     Our papers       (tools/fetch_own_papers.py)
data/shared.js                  Shared lists     (tools/build_shared.py ← papers/shared.csv)
.github/workflows/…             weekly refresh + deploy to GitHub Pages
update.sh                       one-command local update
tests/                          node --test tests/engine.test.js tests/lookup.test.js
```
