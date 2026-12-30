const INDEX_FILE = "blocks_index.json";

let builds = [];          // [{ id, name }, ...]
let buildsById = new Map();
let blockIndex = {};      // { rawBlockName: [buildId, ...] }
let allBlocks = [];
let targetBlock = "";

const targetBlockEl = document.getElementById("targetBlock");
const blockSearchEl = document.getElementById("blockSearch");
const blockSuggestionsEl = document.getElementById("blockSuggestions");
const inputsListEl = document.getElementById("inputsList");
const resultsEl = document.getElementById("results");
const progressTextEl = document.getElementById("progressText");

function toTitleCase(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/(^|[\s(/["']+)([a-z0-9])/g, (_, prefix, ch) => prefix + ch.toUpperCase());
}

function cleanLabel(text) {
  const cleaned = String(text || "")
    .replace(/^minecraft:/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return toTitleCase(cleaned);
}

function normalizeKey(text) {
  return cleanLabel(text).toLowerCase();
}

function getBuildLabel(build) {
  return cleanLabel(build.name) || `Build ${build.id}`;
}

function getExpectedBuilds() {
  const ids = blockIndex[targetBlock] || [];
  return ids.map((id) => buildsById.get(id)).filter(Boolean);
}

function getCorrectIds() {
  const found = new Set();
  for (const inp of inputsListEl.querySelectorAll("input")) {
    if (inp.dataset.matchedId) found.add(inp.dataset.matchedId);
  }
  return found;
}

function scoreTextMatch(query, label, extraId = "") {
  const q = normalizeKey(query);
  const normLabel = normalizeKey(label);
  const idStr = String(extraId || "").toLowerCase();

  if (!q) return 1;
  if (normLabel === q || (idStr && idStr === q)) return 1000;
  if (normLabel.startsWith(q)) return 700 - Math.max(0, normLabel.length - q.length);
  if (idStr && idStr.startsWith(q)) return 650;
  const idx = normLabel.indexOf(q);
  if (idx !== -1) return 500 - idx;

  const tokens = q.split(/\s+/).filter(Boolean);
  let tokenHits = 0;
  for (const t of tokens) {
    if (normLabel.includes(t)) tokenHits += 120;
  }
  return tokenHits;
}

function getBestBuildMatches(query, limit = 6) {
  const excludeIds = getCorrectIds();
  const q = normalizeKey(query);
  if (!q) return [];
  return builds
    .filter((b) => !excludeIds.has(String(b.id)))
    .map((b) => ({
      build: b,
      score: scoreTextMatch(query, getBuildLabel(b), b.id),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || getBuildLabel(a.build).localeCompare(getBuildLabel(b.build)))
    .slice(0, limit)
    .map((x) => x.build);
}

function getBestBlockMatches(query) {
  const q = normalizeKey(query);
  return allBlocks
    .map((rawName) => ({
      rawName,
      label: cleanLabel(rawName),
      count: (blockIndex[rawName] || []).length,
      score: scoreTextMatch(query, cleanLabel(rawName)),
    }))
    .filter((x) => (q ? x.score > 0 : true))
    .sort((a, b) => {
      if (!q) return a.label.localeCompare(b.label);
      return b.score - a.score || a.label.localeCompare(b.label);
    });
}

function findBuildByInput(value) {
  const q = normalizeKey(value);
  if (!q) return null;
  return (
    builds.find(
      (b) => normalizeKey(getBuildLabel(b)) === q || String(b.id).toLowerCase() === q
    ) || null
  );
}

function findBlockByInput(value) {
  const q = normalizeKey(value);
  if (!q) return null;
  return allBlocks.find((rawName) => normalizeKey(cleanLabel(rawName)) === q) || null;
}

function updateProgress() {
  const expected = getExpectedBuilds();
  const foundCount = getCorrectIds().size;
  progressTextEl.textContent = `${foundCount} / ${expected.length} matching builds found`;
}

function tryMarkCorrect(input, closeMenu) {
  if (input.readOnly) return false;

  const match = findBuildByInput(input.value);
  if (!match) return false;

  const expectedIds = new Set((blockIndex[targetBlock] || []).map(String));
  const matchedIds = getCorrectIds();
  const idKey = String(match.id);

  if (!expectedIds.has(idKey) || matchedIds.has(idKey)) return false;

  input.value = getBuildLabel(match);
  input.dataset.matchedId = idKey;
  input.readOnly = true;
  input.classList.remove("revealed");
  input.classList.add("correct");
  closeMenu();
  updateProgress();
  return true;
}

function createInputRow(slotNumber) {
  const row = document.createElement("div");
  row.className = "guess-row";

  const slotNum = document.createElement("span");
  slotNum.className = "slot-num";
  slotNum.textContent = `${slotNumber}.`;

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "Type a build name...";
  input.autocomplete = "off";

  const menu = document.createElement("div");
  menu.className = "suggestions";

  function closeMenu() {
    menu.classList.remove("open");
    menu.innerHTML = "";
  }

  function renderSuggestions() {
    if (input.readOnly) return;
    const matches = getBestBuildMatches(input.value, 6);
    if (!input.value.trim() || matches.length === 0) {
      closeMenu();
      return;
    }
    menu.innerHTML = "";
    for (const b of matches) {
      const label = getBuildLabel(b);
      const item = document.createElement("div");
      item.className = "suggestion-item";
      item.textContent = label;
      item.addEventListener("mousedown", (e) => {
        e.preventDefault();
        input.value = label;
        if (!tryMarkCorrect(input, closeMenu)) {
          closeMenu();
        }
      });
      menu.appendChild(item);
    }
    menu.classList.add("open");
  }

  input.addEventListener("input", () => {
    if (input.readOnly) return;
    if (!tryMarkCorrect(input, closeMenu)) {
      renderSuggestions();
    }
  });
  input.addEventListener("focus", renderSuggestions);
  input.addEventListener("blur", () => setTimeout(closeMenu, 120));

  row.append(slotNum, input, menu);
  inputsListEl.appendChild(row);
}

function buildSlotsForTarget() {
  const expected = getExpectedBuilds();
  inputsListEl.innerHTML = "";
  resultsEl.classList.remove("visible");
  resultsEl.innerHTML = "";

  for (let i = 0; i < expected.length; i++) {
    createInputRow(i + 1);
  }
  updateProgress();
}

function closeBlockSuggestions() {
  blockSuggestionsEl.classList.remove("open");
  blockSuggestionsEl.innerHTML = "";
}

function renderBlockSuggestions() {
  const matches = getBestBlockMatches(blockSearchEl.value);
  if (matches.length === 0) {
    closeBlockSuggestions();
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const m of matches) {
    const item = document.createElement("div");
    item.className = "suggestion-item";

    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.label;

    const countSpan = document.createElement("span");
    countSpan.className = "suggestion-meta";
    countSpan.textContent = String(m.count);

    item.append(nameSpan, countSpan);
    item.addEventListener("mousedown", (e) => {
      e.preventDefault();
      setTargetBlock(m.rawName);
      blockSearchEl.value = m.label;
      closeBlockSuggestions();
    });
    fragment.appendChild(item);
  }

  blockSuggestionsEl.replaceChildren(fragment);
  blockSuggestionsEl.classList.add("open");
}

function setTargetBlock(blockName, syncSearchInput = true) {
  targetBlock = blockName;
  targetBlockEl.textContent = cleanLabel(blockName);
  if (syncSearchInput) {
    blockSearchEl.value = cleanLabel(blockName);
  }
  buildSlotsForTarget();
}

function revealAnswers() {
  const expected = getExpectedBuilds();
  const usedIds = new Set();
  const inputs = [...inputsListEl.querySelectorAll("input")];

  for (const inp of inputs) {
    if (inp.dataset.matchedId) {
      usedIds.add(inp.dataset.matchedId);
    }
  }

  const remaining = expected.filter((b) => !usedIds.has(String(b.id)));
  let remainingIdx = 0;

  for (const inp of inputs) {
    if (inp.classList.contains("correct")) continue;

    const nextMenu = inp.parentElement?.querySelector(".suggestions");
    if (nextMenu) {
      nextMenu.classList.remove("open");
      nextMenu.innerHTML = "";
    }

    const answer = remaining[remainingIdx++];
    if (answer) {
      inp.value = getBuildLabel(answer);
      inp.dataset.revealedId = String(answer.id);
    }
    inp.readOnly = true;
    inp.classList.add("revealed");
  }
}

async function loadIndex() {
  const res = await fetch(INDEX_FILE);
  if (!res.ok) {
    throw new Error(`Could not load ${INDEX_FILE} (${res.status})`);
  }
  return res.json();
}

function init(indexData) {
  builds = indexData.builds || [];
  buildsById = new Map(builds.map((b) => [b.id, b]));
  blockIndex = indexData.blocks || {};
  allBlocks = Object.keys(blockIndex).sort((a, b) => cleanLabel(a).localeCompare(cleanLabel(b)));

  const startBlock = allBlocks[Math.floor(Math.random() * allBlocks.length)] || "";
  setTargetBlock(startBlock);
}

blockSearchEl.addEventListener("input", () => {
  renderBlockSuggestions();
  const exact = findBlockByInput(blockSearchEl.value);
  if (exact && exact !== targetBlock) {
    setTargetBlock(exact, false);
  }
});
blockSearchEl.addEventListener("focus", () => {
  blockSearchEl.select();
  renderBlockSuggestions();
});
blockSearchEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const matches = getBestBlockMatches(blockSearchEl.value);
    if (matches[0]) {
      setTargetBlock(matches[0].rawName);
      closeBlockSuggestions();
    }
  } else if (e.key === "Escape") {
    blockSearchEl.value = cleanLabel(targetBlock);
    closeBlockSuggestions();
  }
});
blockSearchEl.addEventListener("blur", () => setTimeout(closeBlockSuggestions, 120));

document.getElementById("revealBtn").addEventListener("click", revealAnswers);
document.getElementById("resetBtn").addEventListener("click", () => {
  buildSlotsForTarget();
});
document.getElementById("randomBlockBtn").addEventListener("click", () => {
  const next = allBlocks[Math.floor(Math.random() * allBlocks.length)];
  if (next) setTargetBlock(next);
});

loadIndex()
  .then(init)
  .catch((err) => {
    targetBlockEl.textContent = "Failed to load index";
    resultsEl.innerHTML = `<div class="pill miss">${err.message}</div>`;
    resultsEl.classList.add("visible");
  });
