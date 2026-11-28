// Run with: node --test tests/lookup.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/lookup.js");

test("recognises links and IDs", () => {
  assert.deepEqual(L.parseInput("https://arxiv.org/abs/2509.12527v3"), { kind: "arxiv", id: "2509.12527", url: "https://arxiv.org/abs/2509.12527" });
  assert.equal(L.parseInput("https://arxiv.org/pdf/2509.12527").id, "2509.12527");
  assert.equal(L.parseInput("2509.12527").kind, "arxiv");
  assert.equal(L.parseInput("doi.org/10.48550/arXiv.2509.12527").kind, "arxiv");
  assert.deepEqual(L.parseInput("https://aclanthology.org/2025.emnlp-main.562.pdf"),
    { kind: "acl", id: "2025.emnlp-main.562", url: "https://aclanthology.org/2025.emnlp-main.562/" });
  assert.equal(L.parseInput("https://doi.org/10.1016/j.jsr.2026.05.007").id, "10.1016/j.jsr.2026.05.007");
  assert.equal(L.parseInput("10.1109/ITSC57777.2023.10422138.").id, "10.1109/ITSC57777.2023.10422138");
  assert.equal(L.parseInput("https://openreview.net/forum?id=M3CeHnZKNC").id, "M3CeHnZKNC");
  assert.equal(L.parseInput("https://example.com/paper").kind, "url");
  assert.deepEqual(L.parseInput("Direct Preference Optimization"), { kind: "title", q: "Direct Preference Optimization" });
});

test("parses Google Scholar / DBLP style BibTeX", () => {
  const bib = `
@inproceedings{shihab2025mamba,
  title={Efficient Unstructured Pruning of {Mamba} State-Space Models},
  author={Shihab, Ibne Farabi and Akter, Sanjeda and Sharma, Anuj},
  booktitle = "Proceedings of EMNLP",
  year={2025}, doi = {10.18653/v1/2025.emnlp-main.562}
}
@article{rafailov2023dpo,
  title = {Direct Preference Optimization: Your Language Model is Secretly a Reward Model},
  author = {Rafailov, Rafael and Sharma, Archit},
  journal = {arXiv preprint}, eprint = {2305.18290}, archivePrefix = {arXiv}, year = 2023
}`;
  const out = L.parseBibtex(bib);
  assert.equal(out.length, 2);
  assert.equal(out[0].t, "Efficient Unstructured Pruning of Mamba State-Space Models");
  assert.deepEqual(out[0].authors, ["Ibne Farabi Shihab", "Sanjeda Akter", "Anuj Sharma"]);
  assert.equal(out[0].doi, "10.18653/v1/2025.emnlp-main.562");
  assert.equal(out[0].thread, "State space & long context");
  assert.equal(out[1].arxiv, "2305.18290");
  assert.equal(L.paperId(out[1]), "arXiv:2305.18290");
  assert.equal(L.paperId(out[0]), "doi:10.18653/v1/2025.emnlp-main.562");
  assert.ok(L.looksLikeBibtex(bib));
  assert.ok(!L.looksLikeBibtex("2509.12527"));
});
