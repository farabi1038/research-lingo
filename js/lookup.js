/* Research Lingo -- turn a link / ID / title / BibTeX into paper metadata.
 * Uses public APIs that allow browser requests (CORS): Semantic Scholar, Crossref, OpenAlex.
 * Only the paper link, ID or title is sent -- nothing about you.
 * Works in the browser (window.RLLookup) and in Node 18+ for tests.
 */
(function (root) {
  "use strict";

  var THREADS = [
    ["Clustering, coresets & geometry", /cluster|coreset/i],
    ["State space & long context", /mamba|state[- ]space|long[- ]context/i],
    ["Compression & efficient inference", /prun|quantiz|compress|sparsif|early exit|lora|kv cache|efficient .*inference|distill|speculative/i],
    ["Reasoning & verification", /reasoning|process reward|\bprm\b|chain[- ]of[- ]thought|verif|structured inference/i],
    ["Rewards, RL & adaptive learning", /reward|reinforcement|\brl\b|policy|bandit|bellman|markov decision|preference|continual|curricul|plasticity/i],
    ["Calibration, uncertainty & risk", /conformal|calibrat|certif|risk|coverage|uncertaint|audit|contamination/i],
    ["Knowledge, retrieval & grounding", /knowledge graph|retriev|\brag\b|grounded|grounding/i],
    ["Temporal video & safety", /video|traffic|crash|temporal|anomal|surveillance|driver/i],
    ["ML systems & hardware", /gpu|kernel|hardware|serving|throughput|flashattention|inference system/i],
  ];
  function guessThread(title) {
    for (var i = 0; i < THREADS.length; i++) if (THREADS[i][1].test(title || "")) return THREADS[i][0];
    return "";
  }

  /* ---------- recognise what the user pasted ---------- */
  function parseInput(raw) {
    var s = String(raw || "").trim(), m;
    if (!s) return { kind: "empty" };
    if ((m = s.match(/arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})/i)) ||
        (m = s.match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i)) ||
        (m = s.match(/^(?:arxiv:\s*)?(\d{4}\.\d{4,5})(?:v\d+)?$/i))) {
      return { kind: "arxiv", id: m[1], url: "https://arxiv.org/abs/" + m[1] };
    }
    if ((m = s.match(/aclanthology\.org\/([A-Za-z0-9][\w.\-]*?)(?:\.pdf)?\/?(?:[?#].*)?$/i))) {
      return { kind: "acl", id: m[1], url: "https://aclanthology.org/" + m[1] + "/" };
    }
    if ((m = s.match(/(10\.\d{4,9}\/[^\s"<>]+)/))) {
      var doi = m[1].replace(/[.,;)\]}]+$/, "");
      return { kind: "doi", id: doi, url: /^https?:\/\//i.test(s) ? s : "https://doi.org/" + doi };
    }
    if ((m = s.match(/openreview\.net\/(?:forum|pdf)\?id=([\w-]+)/i))) {
      return { kind: "openreview", id: m[1], url: "https://openreview.net/forum?id=" + m[1] };
    }
    if (/^https?:\/\//i.test(s)) return { kind: "url", url: s };
    return { kind: "title", q: s };
  }

  /* ---------- HTTP helpers ---------- */
  function getJson(url, ms) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 10000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function firstOk(tries) { // run lookups in order until one returns candidates
    var i = 0;
    function next() {
      if (i >= tries.length) return Promise.resolve([]);
      var t = tries[i++];
      return t().then(function (c) { return c && c.length ? c : next(); }, next);
    }
    return next();
  }

  var S2 = "https://api.semanticscholar.org/graph/v1/paper/";
  var S2_FIELDS = "title,authors,year,venue,externalIds,url";
  function fromS2(p) {
    if (!p || !p.title) return null;
    var x = p.externalIds || {};
    return norm({
      t: p.title, authors: (p.authors || []).map(function (a) { return a.name; }), year: p.year, venue: p.venue,
      arxiv: x.ArXiv, doi: x.DOI, url: x.ArXiv ? "https://arxiv.org/abs/" + x.ArXiv : x.DOI ? "https://doi.org/" + x.DOI : p.url,
    });
  }
  function fromCrossref(w) {
    if (!w || !w.title || !w.title[0]) return null;
    var issued = (w.issued && w.issued["date-parts"] && w.issued["date-parts"][0]) || [];
    return norm({
      t: w.title[0], authors: (w.author || []).map(function (a) { return [a.given, a.family].filter(Boolean).join(" ") || a.name; }),
      year: issued[0], venue: (w["container-title"] || [])[0] || (w.event && w.event.name), doi: w.DOI, url: w.URL,
    });
  }
  function fromOpenAlex(w) {
    if (!w || !w.display_name) return null;
    var doi = (w.doi || "").replace(/^https?:\/\/doi\.org\//i, "");
    var ax = doi.match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i);
    return norm({
      t: w.display_name, authors: (w.authorships || []).map(function (a) { return a.author && a.author.display_name; }),
      year: w.publication_year, venue: w.primary_location && w.primary_location.source && w.primary_location.source.display_name,
      doi: doi, arxiv: ax && ax[1], url: w.doi || (w.primary_location && w.primary_location.landing_page_url),
    });
  }
  function fromDataCite(r) { // arXiv DOIs (10.48550/arXiv.*) are registered with DataCite
    var a = r && r.data && r.data.attributes;
    if (!a || !a.titles || !a.titles[0]) return null;
    return norm({
      t: a.titles[0].title,
      authors: (a.creators || []).map(function (c) {
        return c.givenName && c.familyName ? c.givenName + " " + c.familyName : String(c.name || "").replace(/^(.+?),\s*(.+)$/, "$2 $1");
      }),
      year: a.publicationYear, venue: "arXiv", doi: a.doi,
    });
  }
  function norm(c) {
    c.t = String(c.t || "").replace(/\s+/g, " ").trim();
    c.authors = (c.authors || []).filter(Boolean);
    c.year = c.year ? String(c.year) : "";
    c.venue = String(c.venue || "").trim();
    if (c.arxiv && /arxiv/i.test(c.venue)) c.venue = "arXiv";
    c.thread = guessThread(c.t);
    return c;
  }
  var list = function (x) { return x ? [x] : []; };

  /* ---------- resolve a parsed input to candidate papers ---------- */
  function resolve(input) {
    var p = typeof input === "string" ? parseInput(input) : input;
    var crossref = function (doi) { return function () { return getJson("https://api.crossref.org/works/" + encodeURIComponent(doi)).then(function (r) { return list(fromCrossref(r.message)); }); }; };
    var openalexDoi = function (doi) { return function () { return getJson("https://api.openalex.org/works/doi:" + doi).then(function (r) { return list(fromOpenAlex(r)); }); }; };
    var s2 = function (key) { return function () { return getJson(S2 + encodeURI(key).replace(/\?/g, "%3F").replace(/#/g, "%23").replace(/&/g, "%26") + "?fields=" + S2_FIELDS).then(function (r) { return list(fromS2(r)); }); }; };
    var tries;
    var datacite = function (doi) { return function () { return getJson("https://api.datacite.org/dois/" + doi).then(function (r) { return list(fromDataCite(r)); }); }; };
    if (p.kind === "arxiv") tries = [datacite("10.48550/arXiv." + p.id), s2("arXiv:" + p.id), openalexDoi("10.48550/arXiv." + p.id)];
    else if (p.kind === "doi") tries = [crossref(p.id), s2("DOI:" + p.id), openalexDoi(p.id)];
    else if (p.kind === "acl") tries = [crossref("10.18653/v1/" + p.id), crossref("10.18653/" + p.id), s2("ACL:" + p.id)];
    else if (p.kind === "url" || p.kind === "openreview") tries = [s2("URL:" + p.url)];
    else if (p.kind === "title") {
      tries = [
        function () { return getJson(S2 + "search?limit=5&fields=" + S2_FIELDS + "&query=" + encodeURIComponent(p.q)).then(function (r) { return (r.data || []).map(fromS2).filter(Boolean); }); },
        function () { return getJson("https://api.crossref.org/works?rows=5&query.bibliographic=" + encodeURIComponent(p.q)).then(function (r) { return ((r.message && r.message.items) || []).map(fromCrossref).filter(Boolean); }); },
      ];
    } else tries = [];
    return firstOk(tries).then(function (cands) {
      return cands.map(function (c) {
        if (p.url && p.kind !== "title") c.url = p.url; // keep the link the user gave us
        if (p.kind === "arxiv") c.arxiv = p.id;
        return c;
      });
    });
  }

  /* ---------- BibTeX (Google Scholar / Zotero / DBLP exports) ---------- */
  function cleanTex(s) {
    return String(s || "")
      .replace(/\\(?:textit|textbf|emph|mathrm)\{([^}]*)\}/g, "$1")
      .replace(/\\["'`^~=.]\{?([A-Za-z])\}?/g, "$1")
      .replace(/\\&/g, "&").replace(/\\%/g, "%").replace(/\\_/g, "_").replace(/~/g, " ")
      .replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  }
  function parseBibtex(text) {
    var out = [], re = /@(\w+)\s*\{\s*([^,\s]*)\s*,/g, m;
    while ((m = re.exec(text))) {
      if (/^(comment|string|preamble)$/i.test(m[1])) continue;
      var i = re.lastIndex, depth = 1, start = i;
      while (i < text.length && depth > 0) { if (text[i] === "{") depth++; else if (text[i] === "}") depth--; i++; }
      var body = text.slice(start, i - 1), f = {}, fm, fre = /(\w+)\s*=\s*/g;
      while ((fm = fre.exec(body))) {
        var j = fre.lastIndex, val = "";
        if (body[j] === "{") {
          var d = 1, k = j + 1;
          while (k < body.length && d > 0) { if (body[k] === "{") d++; else if (body[k] === "}") d--; k++; }
          val = body.slice(j + 1, k - 1); fre.lastIndex = k;
        } else if (body[j] === '"') {
          var e = body.indexOf('"', j + 1); val = body.slice(j + 1, e < 0 ? body.length : e); fre.lastIndex = e + 1;
        } else {
          var mm = body.slice(j).match(/^[^,\n]+/); val = mm ? mm[0] : ""; fre.lastIndex = j + val.length;
        }
        f[fm[1].toLowerCase()] = val;
      }
      re.lastIndex = i;
      if (!f.title) continue;
      var arxiv = /arxiv/i.test(f.archiveprefix || f.eprinttype || f.journal || "") && (f.eprint || "").match(/\d{4}\.\d{4,5}/);
      var doi = cleanTex(f.doi).replace(/^https?:\/\/doi\.org\//i, "");
      out.push(norm({
        t: cleanTex(f.title), authors: cleanTex(f.author).split(/\s+and\s+/i).map(function (a) {
          var parts = a.split(/\s*,\s*/); return parts.length === 2 ? parts[1] + " " + parts[0] : a; // "Last, First" -> "First Last"
        }),
        year: cleanTex(f.year), venue: cleanTex(f.booktitle || f.journal || f.publisher),
        arxiv: arxiv ? arxiv[0] : "", doi: doi,
        url: cleanTex(f.url) || (arxiv ? "https://arxiv.org/abs/" + arxiv[0] : doi ? "https://doi.org/" + doi : ""),
      }));
    }
    return out;
  }
  function looksLikeBibtex(text) { return /@\w+\s*\{[^,]*,/.test(text || ""); }

  // Stable ID so the same paper added twice (or already in your own-papers list) is recognised.
  function paperId(c) {
    if (c.arxiv) return "arXiv:" + c.arxiv;
    if (c.doi) return "doi:" + c.doi.toLowerCase();
    return "";
  }

  var api = { parseInput: parseInput, resolve: resolve, parseBibtex: parseBibtex, looksLikeBibtex: looksLikeBibtex, guessThread: guessThread, paperId: paperId };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RLLookup = api;
})(this);
