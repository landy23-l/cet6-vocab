(function () {
  "use strict";

  const STORAGE_KEY = "cet6_roy_vocab_state_v1";
  const SYN_STORAGE_KEY = "cet6_roy_synonyms_state_v1";
  const PREFS_KEY = "cet6_roy_vocab_prefs_v1";

  const DECK_META = {
    ultra: { name: "超高频核心词", short: "超高频" },
    high: { name: "高频核心词", short: "高频" },
    mid: { name: "中频核心词", short: "中频" },
    extra: { name: "精讲拓展词 (Day 1–10)", short: "精讲拓展" },
    all: { name: "全部词库合集", short: "全部" },
  };

  const SYN_CAT_META = {
    all: "全部同义替换",
    adj: "形容词高分替换",
    logic: "逻辑连接与副词",
    core: "高频实词替换",
    verb: "核心动词与短语",
    writing: "写作高频句型",
    reading: "阅读高频同义对",
  };

  const DEFAULT_PREFS = {
    activeModule: "vocab", // vocab | synonyms
    deck: "ultra",
    synCat: "all",
    synView: "flashcard", // flashcard | table
    synDirection: "zh2en", // zh2en | en2zh
    synMask: true,
    autoExpandNote: true,
    autoSpeak: false,
    accent: "en-US",
    theme: "light",
  };

  const RAW_VOCAB = Array.isArray(window.CET6_VOCAB) ? window.CET6_VOCAB : [];
  const RAW_SYNONYMS = Array.isArray(window.CET6_SYNONYMS) ? window.CET6_SYNONYMS : [];

  // 全局状态
  let prefs = loadPrefs();
  let vocabState = loadSchedulerState(STORAGE_KEY, ["ultra", "high", "mid", "extra", "all"]);
  let synState = loadSchedulerState(SYN_STORAGE_KEY, Object.keys(SYN_CAT_META));

  // 单词卡片会话状态
  let currentWordId = null;
  let isRevealed = false;
  let vocabSessionCount = 0;
  let vocabUndoStack = [];
  let listFilter = "all";

  // 同义替换会话状态
  let currentSynId = null;
  let synRevealed = false;
  let synSessionCount = 0;
  let synUndoStack = [];
  let synRevealedRows = new Set();
  let toastTimer = null;

  // 索引映射：单词
  const wordById = new Map();
  const decks = { ultra: [], high: [], mid: [], extra: [], all: [] };
  for (const item of RAW_VOCAB) {
    wordById.set(item.id, item);
    if (decks[item.level]) {
      decks[item.level].push(item);
    }
    decks.all.push(item);
  }

  // 索引映射：同义替换
  const synById = new Map();
  const synDecks = { all: [], adj: [], logic: [], core: [], verb: [], writing: [], reading: [] };
  for (const grp of RAW_SYNONYMS) {
    synById.set(grp.id, grp);
    if (synDecks[grp.cat]) {
      synDecks[grp.cat].push(grp);
    }
    synDecks.all.push(grp);
  }

  // DOM 引用
  const els = {
    moduleTabs: Array.from(document.querySelectorAll(".module-tab")),
    moduleCountVocab: document.getElementById("moduleCountVocab"),
    moduleCountSyn: document.getElementById("moduleCountSyn"),
    vocabWorkspace: document.getElementById("vocabWorkspace"),
    synWorkspace: document.getElementById("synWorkspace"),

    // 单词速刷
    deckTabs: Array.from(document.querySelectorAll(".deck-tab")),
    deckTitle: document.getElementById("deckTitle"),
    coverageText: document.getElementById("coverageText"),
    statKnow: document.getElementById("statKnow"),
    statFuzzy: document.getElementById("statFuzzy"),
    statForgot: document.getElementById("statForgot"),
    statUnseen: document.getElementById("statUnseen"),
    progressBarTrack: document.getElementById("progressBarTrack"),
    barKnow: document.getElementById("barKnow"),
    barFuzzy: document.getElementById("barFuzzy"),
    barForgot: document.getElementById("barForgot"),
    wordCard: document.getElementById("wordCard"),
    cardMetaLeft: document.getElementById("cardMetaLeft"),
    wordDisplay: document.getElementById("wordDisplay"),
    wordVariant: document.getElementById("wordVariant"),
    wordPhonetic: document.getElementById("wordPhonetic"),
    revealHint: document.getElementById("revealHint"),
    cardAnswer: document.getElementById("cardAnswer"),
    meaningDisplay: document.getElementById("meaningDisplay"),
    noteSection: document.getElementById("noteSection"),
    btnToggleNote: document.getElementById("btnToggleNote"),
    noteToggleLabel: document.getElementById("noteToggleLabel"),
    noteContent: document.getElementById("noteContent"),
    ratingDock: document.getElementById("ratingDock"),
    btnKnow: document.getElementById("btnKnow"),
    btnFuzzy: document.getElementById("btnFuzzy"),
    btnForgot: document.getElementById("btnForgot"),
    btnSpeak: document.getElementById("btnSpeak"),
    btnUndo: document.getElementById("btnUndo"),
    sessionInfo: document.getElementById("sessionInfo"),

    // 同义替换模块
    synCatSelect: document.getElementById("synCatSelect"),
    synDirectionSelect: document.getElementById("synDirectionSelect"),
    synDirWrap: document.getElementById("synDirWrap"),
    synViewTabs: Array.from(document.querySelectorAll(".subview-tab")),
    synCatTitle: document.getElementById("synCatTitle"),
    synCoverageText: document.getElementById("synCoverageText"),
    synStatKnow: document.getElementById("synStatKnow"),
    synStatFuzzy: document.getElementById("synStatFuzzy"),
    synStatForgot: document.getElementById("synStatForgot"),
    synStatUnseen: document.getElementById("synStatUnseen"),
    synProgressBarTrack: document.getElementById("synProgressBarTrack"),
    synBarKnow: document.getElementById("synBarKnow"),
    synBarFuzzy: document.getElementById("synBarFuzzy"),
    synBarForgot: document.getElementById("synBarForgot"),
    synFlashcardView: document.getElementById("synFlashcardView"),
    synTableView: document.getElementById("synTableView"),
    synCard: document.getElementById("synCard"),
    synCardMeta: document.getElementById("synCardMeta"),
    btnSynUndo: document.getElementById("btnSynUndo"),
    btnSynSpeakBase: document.getElementById("btnSynSpeakBase"),
    synPromptDisplay: document.getElementById("synPromptDisplay"),
    synBaseHint: document.getElementById("synBaseHint"),
    synRevealHint: document.getElementById("synRevealHint"),
    synCardAnswer: document.getElementById("synCardAnswer"),
    synAnswerCaption: document.getElementById("synAnswerCaption"),
    synExprGrid: document.getElementById("synExprGrid"),
    synRatingDock: document.getElementById("synRatingDock"),
    btnSynKnow: document.getElementById("btnSynKnow"),
    btnSynFuzzy: document.getElementById("btnSynFuzzy"),
    btnSynForgot: document.getElementById("btnSynForgot"),
    synTableSearch: document.getElementById("synTableSearch"),
    optSynMask: document.getElementById("optSynMask"),
    btnToggleAllMask: document.getElementById("btnToggleAllMask"),
    synTableMeta: document.getElementById("synTableMeta"),
    synTableList: document.getElementById("synTableList"),
    synSessionInfo: document.getElementById("synSessionInfo"),

    // 抽屉与设置
    btnOpenList: document.getElementById("btnOpenList"),
    btnCloseList: document.getElementById("btnCloseList"),
    listBackdrop: document.getElementById("listBackdrop"),
    listDrawer: document.getElementById("listDrawer"),
    listDrawerTitle: document.getElementById("listDrawerTitle"),
    vocabSearch: document.getElementById("vocabSearch"),
    statusFilter: document.getElementById("statusFilter"),
    vocabListMeta: document.getElementById("vocabListMeta"),
    vocabList: document.getElementById("vocabList"),

    btnOpenSettings: document.getElementById("btnOpenSettings"),
    btnCloseSettings: document.getElementById("btnCloseSettings"),
    settingsBackdrop: document.getElementById("settingsBackdrop"),
    settingsDrawer: document.getElementById("settingsDrawer"),
    optAutoExpandNote: document.getElementById("optAutoExpandNote"),
    optAutoSpeak: document.getElementById("optAutoSpeak"),
    optAccent: document.getElementById("optAccent"),
    optTheme: document.getElementById("optTheme"),
    btnExportProgress: document.getElementById("btnExportProgress"),
    inputImportProgress: document.getElementById("inputImportProgress"),
    btnResetDeck: document.getElementById("btnResetDeck"),
    btnResetAll: document.getElementById("btnResetAll"),
    toast: document.getElementById("toast"),

    // 云端同步抽屉
    btnOpenSync: document.getElementById("btnOpenSync"),
    syncDot: document.getElementById("syncDot"),
    syncBtnLabel: document.getElementById("syncBtnLabel"),
    syncBackdrop: document.getElementById("syncBackdrop"),
    syncDrawer: document.getElementById("syncDrawer"),
    btnCloseSync: document.getElementById("btnCloseSync"),
    syncSetupPanel: document.getElementById("syncSetupPanel"),
    syncConnectedPanel: document.getElementById("syncConnectedPanel"),
    inputSyncToken: document.getElementById("inputSyncToken"),
    inputSyncGistId: document.getElementById("inputSyncGistId"),
    syncSetupError: document.getElementById("syncSetupError"),
    btnConnectSync: document.getElementById("btnConnectSync"),
    syncPanelDot: document.getElementById("syncPanelDot"),
    syncPanelStatusText: document.getElementById("syncPanelStatusText"),
    syncLastTimeText: document.getElementById("syncLastTimeText"),
    syncGistIdText: document.getElementById("syncGistIdText"),
    btnSyncNow: document.getElementById("btnSyncNow"),
    btnDisconnectSync: document.getElementById("btnDisconnectSync"),
    syncQrBox: document.getElementById("syncQrBox"),
    syncQrCanvas: document.getElementById("syncQrCanvas"),
    syncLocalHint: document.getElementById("syncLocalHint"),
    btnCopyPairingLink: document.getElementById("btnCopyPairingLink"),
  };

  let syncManager = null;

  /* ===== 通用持久化与自适应防死循环调度引擎 ===== */
  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_PREFS };
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function createEmptySchedulerState(deckKeys) {
    const deckMap = {};
    for (const k of deckKeys) {
      deckMap[k] = { step: 0, recent: [], consecutiveReviews: 0 };
    }
    return { words: {}, decks: deckMap };
  }

  function loadSchedulerState(storageKey, deckKeys) {
    const base = createEmptySchedulerState(deckKeys);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const mergedDecks = {};
        for (const k of deckKeys) {
          mergedDecks[k] = { ...base.decks[k], ...(parsed.decks && parsed.decks[k]) };
        }
        return {
          words: parsed.words && typeof parsed.words === "object" ? parsed.words : {},
          decks: mergedDecks,
        };
      }
    } catch (_) {}
    return base;
  }

  function saveSchedulerState(storageKey, st) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(st));
    } catch (_) {}
  }

  function getRecord(st, id) {
    return (
      st.words[id] || {
        seen: 0,
        lastRating: "unseen",
        mastery: 0,
        lapses: 0,
        weight: 1.0,
        eligibleAt: {},
      }
    );
  }

  function getDeckMetaState(st, deckKey) {
    if (!st.decks[deckKey]) {
      st.decks[deckKey] = { step: 0, recent: [], consecutiveReviews: 0 };
    }
    return st.decks[deckKey];
  }

  function pickWeightedRandom(items, weightFn) {
    let total = 0;
    const weights = items.map((it) => {
      const w = Math.max(0.05, weightFn(it));
      total += w;
      return w;
    });
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function pickNextItem(st, list, deckKey, excludeId) {
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0];

    const ds = getDeckMetaState(st, deckKey);
    const step = ds.step;
    const antiRepeatSize = Math.min(Math.max(2, Math.floor(list.length * 0.12)), 8);
    const recentSet = new Set(ds.recent.slice(-antiRepeatSize));
    if (excludeId) recentSet.add(excludeId);

    const unseen = [];
    const dueReview = [];
    const coolingReview = [];

    for (const item of list) {
      const rec = st.words[item.id];
      if (!rec || rec.seen === 0) {
        if (!recentSet.has(item.id)) unseen.push(item);
      } else {
        if (recentSet.has(item.id)) continue;
        const elig = (rec.eligibleAt && rec.eligibleAt[deckKey]) || 0;
        if (elig <= step) {
          dueReview.push(item);
        } else {
          coolingReview.push({ item, remain: elig - step });
        }
      }
    }

    if (unseen.length > 0) {
      const urgentDue = dueReview.filter((it) => {
        const r = st.words[it.id];
        return r && (r.lastRating === "forgot" || r.lastRating === "fuzzy");
      });
      const forceNew = ds.consecutiveReviews >= 2;

      if (!forceNew && dueReview.length > 0) {
        const reviewProb = urgentDue.length > 0
          ? Math.min(0.55, 0.35 + urgentDue.length * 0.04)
          : 0.22;

        if (Math.random() < reviewProb) {
          ds.consecutiveReviews += 1;
          return pickWeightedRandom(dueReview, (it) => getRecord(st, it.id).weight);
        }
      }

      ds.consecutiveReviews = 0;
      return unseen[Math.floor(Math.random() * unseen.length)];
    }

    if (dueReview.length > 0) {
      return pickWeightedRandom(dueReview, (it) => getRecord(st, it.id).weight);
    }

    if (coolingReview.length > 0) {
      coolingReview.sort((a, b) => a.remain - b.remain);
      const topK = coolingReview.slice(0, Math.min(18, coolingReview.length)).map((x) => x.item);
      return pickWeightedRandom(topK, (it) => getRecord(st, it.id).weight);
    }

    const fallback = list.filter((it) => it.id !== excludeId);
    return fallback[Math.floor(Math.random() * fallback.length)] || list[0];
  }

  function recordRating(st, storageKey, undoArr, listSize, deckKey, itemId, rating) {
    const ds = getDeckMetaState(st, deckKey);
    const prevRec = st.words[itemId] ? JSON.parse(JSON.stringify(st.words[itemId])) : null;
    const prevDeckState = JSON.parse(JSON.stringify(ds));

    undoArr.push({ itemId, deckKey, prevRec, prevDeckState });
    if (undoArr.length > 30) undoArr.shift();

    ds.step += 1;
    ds.recent.push(itemId);
    if (ds.recent.length > 24) ds.recent = ds.recent.slice(-24);

    const rec = getRecord(st, itemId);
    const nextRec = {
      seen: rec.seen + 1,
      lastRating: rating,
      mastery: rec.mastery,
      lapses: rec.lapses,
      weight: rec.weight,
      eligibleAt: { ...(rec.eligibleAt || {}) },
    };

    let cooldown = 4;
    if (rating === "know") {
      nextRec.mastery = Math.min(8, nextRec.mastery + 1);
      nextRec.weight = Number(Math.max(0.15, 1.0 * Math.pow(0.42, nextRec.mastery)).toFixed(3));
      const rawCooldown = Math.round(12 * Math.pow(1.85, nextRec.mastery - 1));
      cooldown = Math.min(Math.max(6, Math.floor(listSize * 0.65)), rawCooldown);
    } else if (rating === "fuzzy") {
      nextRec.mastery = Math.max(0, nextRec.mastery - 0.5);
      nextRec.weight = 2.6;
      cooldown = Math.min(Math.max(3, Math.floor(listSize * 0.15)), 6);
    } else if (rating === "forgot") {
      nextRec.mastery = 0;
      nextRec.lapses += 1;
      nextRec.weight = Number(Math.min(8.0, 4.5 + Math.min(nextRec.lapses, 4) * 0.8).toFixed(2));
      cooldown = Math.min(Math.max(2, listSize - 1), 3);
    }

    nextRec.eligibleAt[deckKey] = ds.step + cooldown;
    nextRec.updatedAt = Date.now();
    st.words[itemId] = nextRec;
    saveSchedulerState(storageKey, st);
    if (syncManager) syncManager.schedulePush(1500);
  }

  function computeStats(st, list) {
    let know = 0;
    let fuzzy = 0;
    let forgot = 0;
    let unseen = 0;
    for (const item of list) {
      const rec = st.words[item.id];
      if (!rec || rec.seen === 0) unseen += 1;
      else if (rec.lastRating === "know") know += 1;
      else if (rec.lastRating === "fuzzy") fuzzy += 1;
      else forgot += 1;
    }
    const total = list.length;
    const covered = total - unseen;
    const pct = total > 0 ? Math.round((covered / total) * 100) : 0;
    return { total, covered, pct, know, fuzzy, forgot, unseen };
  }

  /* ===== 语音朗读 ===== */
  function speakText(text) {
    if (!text) return;
    // 清理斜杠和中文括号说明，便于清晰朗读
    const cleaned = text
      .replace(/（[^）]*）/g, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/\.{2,}/g, " ")
      .replace(/\s*\/\s*/g, ", ")
      .trim();
    if (!cleaned) return;
    if (typeof window.speechSynthesis === "undefined") {
      showToast("当前浏览器不支持本地语音朗读");
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = prefs.accent || "en-US";
      utter.rate = 0.94;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      showToast("语音朗读调用失败");
    }
  }

  /* ===== 模块一：单词速刷渲染与交互 ===== */
  function renderDeckCounts() {
    els.moduleCountVocab.textContent = decks.all.length;
    els.moduleCountSyn.textContent = synDecks.all.length;
    document.getElementById("count-ultra").textContent = decks.ultra.length;
    document.getElementById("count-high").textContent = decks.high.length;
    document.getElementById("count-mid").textContent = decks.mid.length;
    document.getElementById("count-extra").textContent = decks.extra.length;
    document.getElementById("count-all").textContent = decks.all.length;

    // 同步同义替换分类下拉计数
    for (const opt of els.synCatSelect.options) {
      const k = opt.value;
      const label = SYN_CAT_META[k] || k;
      const cnt = (synDecks[k] || []).length;
      opt.textContent = `${label} (${cnt})`;
    }
  }

  function renderDeckTabs() {
    for (const tab of els.deckTabs) {
      tab.setAttribute("aria-selected", tab.dataset.deck === prefs.deck ? "true" : "false");
    }
    els.deckTitle.textContent = (DECK_META[prefs.deck] && DECK_META[prefs.deck].name) || "词库";
  }

  function updateVocabProgressUI() {
    const list = decks[prefs.deck] || [];
    const s = computeStats(vocabState, list);

    els.coverageText.textContent = `已覆盖 ${s.covered} / ${s.total} 词（${s.pct}%）`;
    els.statKnow.textContent = s.know;
    els.statFuzzy.textContent = s.fuzzy;
    els.statForgot.textContent = s.forgot;
    els.statUnseen.textContent = s.unseen;

    els.progressBarTrack.setAttribute("aria-valuenow", String(s.pct));
    els.barKnow.style.width = s.total > 0 ? `${(s.know / s.total) * 100}%` : "0%";
    els.barFuzzy.style.width = s.total > 0 ? `${(s.fuzzy / s.total) * 100}%` : "0%";
    els.barForgot.style.width = s.total > 0 ? `${(s.forgot / s.total) * 100}%` : "0%";

    els.sessionInfo.textContent = `本次已刷 ${vocabSessionCount} 词 · 进度自动保存至本地浏览器`;
    els.btnUndo.disabled = vocabUndoStack.length === 0;
  }

  function renderNoteLines(noteText) {
    els.noteContent.innerHTML = "";
    const lines = noteText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const line of lines) {
      const p = document.createElement("p");
      p.className = "note-line";
      if (/^(词根|联想|词源|前缀|无常见词根|同源|派生词)/.test(line) || /[a-z]+-\s*[\u4e00-\u9fa5]/.test(line)) {
        p.classList.add("note-line-root");
      } else if (/^(写作|字典|区分|反义词|搭配|熟词僻义|辨析)/.test(line)) {
        p.classList.add("note-line-writing");
      }
      p.textContent = line;
      els.noteContent.appendChild(p);
    }
  }

  function buildVocabMetaLine(item, rec) {
    const parts = [];
    const levelLabel = DECK_META[item.level] ? DECK_META[item.level].short : item.level;
    parts.push(levelLabel);
    if (item.freq) {
      parts.push(`真题 ${item.freq} 次`);
    } else if (item.day) {
      parts.push(`Day ${item.day}`);
    }
    if (!rec || rec.seen === 0) {
      parts.push("新词首刷");
    } else {
      const statusMap = { know: "上次知道", fuzzy: "上次模糊", forgot: "上次忘记" };
      parts.push(`已刷 ${rec.seen} 次 · ${statusMap[rec.lastRating] || ""}`);
    }
    return parts.join(" · ");
  }

  function showWord(wordId, options = {}) {
    const { revealImmediately = false, animate = true } = options;
    const item = wordById.get(wordId);
    if (!item) return;

    const applyRender = () => {
      currentWordId = item.id;
      isRevealed = false;
      const rec = getRecord(vocabState, item.id);

      els.cardMetaLeft.textContent = buildVocabMetaLine(item, rec);
      els.wordDisplay.textContent = item.word;

      // 拼写变体（美式拼写）放正面辅助，音标放翻面后展示
      const isPhonetic = item.variant && item.variant.startsWith("/");
      if (item.variant && !isPhonetic) {
        els.wordVariant.textContent = item.variant;
        els.wordVariant.hidden = false;
      } else {
        els.wordVariant.textContent = "";
        els.wordVariant.hidden = true;
      }

      if (isPhonetic) {
        els.wordPhonetic.textContent = item.variant;
        els.wordPhonetic.hidden = false;
      } else {
        els.wordPhonetic.textContent = "";
        els.wordPhonetic.hidden = true;
      }

      els.meaningDisplay.textContent = item.meaning;

      if (item.note && item.note.trim()) {
        renderNoteLines(item.note);
        els.noteToggleLabel.textContent = item.level === "extra" ? "例句、辨析与搭配" : "真题考点与词根助记";
        els.noteSection.hidden = false;
        const expanded = !!prefs.autoExpandNote;
        els.btnToggleNote.setAttribute("aria-expanded", expanded ? "true" : "false");
        els.noteContent.hidden = !expanded;
      } else {
        els.noteSection.hidden = true;
      }

      els.wordCard.classList.remove("is-revealed");
      els.wordCard.setAttribute("aria-label", "点击显示中文释义");
      els.cardAnswer.hidden = true;
      els.ratingDock.classList.remove("is-visible");
      els.ratingDock.setAttribute("aria-hidden", "true");

      if (revealImmediately) revealVocabMeaning();
      if (prefs.autoSpeak) speakText(item.word);
    };

    if (animate && currentWordId !== null) {
      els.wordCard.classList.add("is-switching");
      window.setTimeout(() => {
        applyRender();
        els.wordCard.classList.remove("is-switching");
      }, 130);
    } else {
      applyRender();
    }
  }

  function revealVocabMeaning() {
    if (isRevealed || !currentWordId) return;
    isRevealed = true;
    els.wordCard.classList.add("is-revealed");
    els.wordCard.setAttribute("aria-label", "已显示中文释义，请在下方选择掌握程度");
    els.cardAnswer.hidden = false;
    els.ratingDock.classList.add("is-visible");
    els.ratingDock.setAttribute("aria-hidden", "false");
  }

  function handleVocabRate(rating) {
    if (!isRevealed || !currentWordId) return;
    const prevId = currentWordId;
    const list = decks[prefs.deck] || [];
    recordRating(vocabState, STORAGE_KEY, vocabUndoStack, list.length, prefs.deck, prevId, rating);
    vocabSessionCount += 1;
    updateVocabProgressUI();

    const next = pickNextItem(vocabState, list, prefs.deck, prevId);
    if (next) showWord(next.id, { animate: true });
  }

  function undoVocabAction() {
    if (vocabUndoStack.length === 0) return;
    const snap = vocabUndoStack.pop();
    if (snap.prevRec === null) delete vocabState.words[snap.itemId];
    else vocabState.words[snap.itemId] = snap.prevRec;
    vocabState.decks[snap.deckKey] = snap.prevDeckState;
    if (vocabSessionCount > 0) vocabSessionCount -= 1;
    saveSchedulerState(STORAGE_KEY, vocabState);
    if (syncManager) syncManager.schedulePush(1200);

    if (prefs.deck !== snap.deckKey) {
      prefs.deck = snap.deckKey;
      savePrefs();
      renderDeckTabs();
    }
    showWord(snap.itemId, { revealImmediately: false, animate: true });
    updateVocabProgressUI();
    showToast("已撤销上一次选择");
  }

  function switchDeck(deckKey) {
    if (!decks[deckKey] || decks[deckKey].length === 0) return;
    prefs.deck = deckKey;
    savePrefs();
    renderDeckTabs();
    updateVocabProgressUI();

    const next = pickNextItem(vocabState, decks[deckKey], deckKey, null);
    if (next) showWord(next.id, { animate: true });
  }

  /* ===== 模块二：同义替换渲染与交互 ===== */
  function updateSynProgressUI() {
    const list = synDecks[prefs.synCat] || [];
    const s = computeStats(synState, list);

    els.synCatTitle.textContent = SYN_CAT_META[prefs.synCat] || "同义替换";
    els.synCoverageText.textContent = `已覆盖 ${s.covered} / ${s.total} 组（${s.pct}%）`;
    els.synStatKnow.textContent = s.know;
    els.synStatFuzzy.textContent = s.fuzzy;
    els.synStatForgot.textContent = s.forgot;
    els.synStatUnseen.textContent = s.unseen;

    els.synProgressBarTrack.setAttribute("aria-valuenow", String(s.pct));
    els.synBarKnow.style.width = s.total > 0 ? `${(s.know / s.total) * 100}%` : "0%";
    els.synBarFuzzy.style.width = s.total > 0 ? `${(s.fuzzy / s.total) * 100}%` : "0%";
    els.synBarForgot.style.width = s.total > 0 ? `${(s.forgot / s.total) * 100}%` : "0%";

    els.synSessionInfo.textContent = `同义替换本次已刷 ${synSessionCount} 组 · 进度自动保存至本地浏览器`;
    els.btnSynUndo.disabled = synUndoStack.length === 0;
  }

  function buildSynMetaLine(grp, rec) {
    const parts = [
      SYN_CAT_META[grp.cat] || grp.cat,
      `共 ${grp.items.length} 个表达`,
    ];
    if (!rec || rec.seen === 0) {
      parts.push("新组首刷");
    } else {
      const statusMap = { know: "上次知道", fuzzy: "上次模糊", forgot: "上次忘记" };
      parts.push(`已刷 ${rec.seen} 次 · ${statusMap[rec.lastRating] || ""}`);
    }
    return parts.join(" · ");
  }

  function showSynGroup(synId, options = {}) {
    const { animate = true } = options;
    const grp = synById.get(synId);
    if (!grp) return;

    const applyRender = () => {
      currentSynId = grp.id;
      synRevealed = false;
      const rec = getRecord(synState, grp.id);

      els.synCardMeta.textContent = buildSynMetaLine(grp, rec);
      els.synExprGrid.innerHTML = "";

      if (prefs.synDirection === "en2zh") {
        // 反向抽测：展示 1~2 个高阶英文替换词，猜中文与同族词
        const advCandidates = grp.items.filter((x) => x.toLowerCase() !== (grp.base || "").toLowerCase());
        const pool = advCandidates.length > 0 ? advCandidates : grp.items;
        const preview = pool.slice(0, Math.min(2, pool.length)).join(" / ");
        els.synPromptDisplay.textContent = preview;
        els.synBaseHint.textContent = `该组共 ${grp.items.length} 个同义替换表达`;
        els.synBaseHint.hidden = false;
        els.synRevealHint.textContent = "先回忆中文意思与同义词，点击卡片或按空格查看完整替换组";
        els.synAnswerCaption.textContent = `${grp.prompt}（点击任意英文表达可单独朗读）`;
      } else {
        // 默认正向：看中文与基础词，回忆全部高阶替换词
        els.synPromptDisplay.textContent = grp.prompt;
        if (grp.base) {
          els.synBaseHint.textContent = `基础表达：${grp.base} · 尝试说出 ${grp.items.length} 个替换词`;
          els.synBaseHint.hidden = false;
        } else {
          els.synBaseHint.hidden = true;
        }
        els.synRevealHint.textContent = "先在脑中回想替换表达，点击卡片或按空格查看全部答案";
        els.synAnswerCaption.textContent = "点击任意英文表达可单独朗读发音";
      }

      for (const expr of grp.items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "syn-expr-btn";
        btn.textContent = expr;
        btn.title = "点击朗读发音";
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          speakText(expr);
        });
        els.synExprGrid.appendChild(btn);
      }

      els.synCard.classList.remove("is-revealed");
      els.synCard.setAttribute("aria-label", "点击查看全部同义替换表达");
      els.synCardAnswer.hidden = true;
      els.synRatingDock.classList.remove("is-visible");
      els.synRatingDock.setAttribute("aria-hidden", "true");
    };

    if (animate && currentSynId !== null) {
      els.synCard.classList.add("is-switching");
      window.setTimeout(() => {
        applyRender();
        els.synCard.classList.remove("is-switching");
      }, 130);
    } else {
      applyRender();
    }
  }

  function revealSynAnswer() {
    if (synRevealed || !currentSynId) return;
    synRevealed = true;
    els.synCard.classList.add("is-revealed");
    els.synCard.setAttribute("aria-label", "已显示全部同义替换表达，请在下方选择掌握程度");
    els.synCardAnswer.hidden = false;
    els.synRatingDock.classList.add("is-visible");
    els.synRatingDock.setAttribute("aria-hidden", "false");
  }

  function handleSynRate(rating) {
    if (!synRevealed || !currentSynId) return;
    const prevId = currentSynId;
    const list = synDecks[prefs.synCat] || [];
    recordRating(synState, SYN_STORAGE_KEY, synUndoStack, list.length, prefs.synCat, prevId, rating);
    synSessionCount += 1;
    updateSynProgressUI();

    const next = pickNextItem(synState, list, prefs.synCat, prevId);
    if (next) showSynGroup(next.id, { animate: true });
  }

  function undoSynAction() {
    if (synUndoStack.length === 0) return;
    const snap = synUndoStack.pop();
    if (snap.prevRec === null) delete synState.words[snap.itemId];
    else synState.words[snap.itemId] = snap.prevRec;
    synState.decks[snap.deckKey] = snap.prevDeckState;
    if (synSessionCount > 0) synSessionCount -= 1;
    saveSchedulerState(SYN_STORAGE_KEY, synState);
    if (syncManager) syncManager.schedulePush(1200);

    if (prefs.synCat !== snap.deckKey) {
      prefs.synCat = snap.deckKey;
      els.synCatSelect.value = prefs.synCat;
      savePrefs();
    }
    showSynGroup(snap.itemId, { animate: true });
    updateSynProgressUI();
    showToast("已撤销上一次选择");
  }

  function renderSynTable() {
    const list = synDecks[prefs.synCat] || [];
    const q = (els.synTableSearch.value || "").trim().toLowerCase();
    const filtered = list.filter((grp) => {
      if (!q) return true;
      return (
        grp.prompt.toLowerCase().includes(q) ||
        (grp.base && grp.base.toLowerCase().includes(q)) ||
        grp.items.some((x) => x.toLowerCase().includes(q))
      );
    });

    els.synTableMeta.textContent = `当前分类共 ${filtered.length} / ${list.length} 组同义替换`;
    els.optSynMask.checked = !!prefs.synMask;
    const allOpen = !prefs.synMask || (filtered.length > 0 && filtered.every((g) => synRevealedRows.has(g.id)));
    els.btnToggleAllMask.textContent = allOpen ? "全部遮住" : "全部揭晓";

    const statusTextMap = { unseen: "未刷", know: "知道", fuzzy: "模糊", forgot: "忘记" };
    const frag = document.createDocumentFragment();

    for (const grp of filtered) {
      const rec = synState.words[grp.id];
      const status = !rec || rec.seen === 0 ? "unseen" : rec.lastRating;
      const isMasked = prefs.synMask && !synRevealedRows.has(grp.id);

      const row = document.createElement("div");
      row.className = "syn-row";
      row.setAttribute("role", "listitem");

      const head = document.createElement("div");
      head.className = "syn-row-head";
      const pEl = document.createElement("div");
      pEl.className = "syn-row-prompt";
      pEl.textContent = grp.prompt;
      const sEl = document.createElement("div");
      sEl.className = "syn-row-sub";
      sEl.textContent = `${SYN_CAT_META[grp.cat]} · ${grp.items.length} 词`;
      head.appendChild(pEl);
      head.appendChild(sEl);

      const body = document.createElement("div");
      body.className = `syn-row-body${isMasked ? " is-masked" : ""}`;
      body.addEventListener("click", () => {
        if (!prefs.synMask) return;
        if (synRevealedRows.has(grp.id)) {
          synRevealedRows.delete(grp.id);
          body.classList.add("is-masked");
        } else {
          synRevealedRows.add(grp.id);
          body.classList.remove("is-masked");
        }
      });

      for (const expr of grp.items) {
        const wBtn = document.createElement("button");
        wBtn.type = "button";
        wBtn.className = "syn-inline-word";
        wBtn.textContent = expr;
        wBtn.title = "点击朗读";
        wBtn.addEventListener("click", (e) => {
          if (body.classList.contains("is-masked")) return;
          e.stopPropagation();
          speakText(expr);
        });
        body.appendChild(wBtn);
      }

      const actions = document.createElement("div");
      actions.className = "syn-row-actions";

      const stSpan = document.createElement("span");
      stSpan.className = `vocab-row-status status-${status}`;
      stSpan.textContent = statusTextMap[status] || "未刷";

      const goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.className = "syn-practice-link";
      goBtn.textContent = "练这组";
      goBtn.addEventListener("click", () => {
        switchSynView("flashcard");
        showSynGroup(grp.id, { animate: true });
      });

      actions.appendChild(stSpan);
      actions.appendChild(goBtn);

      row.appendChild(head);
      row.appendChild(body);
      row.appendChild(actions);
      frag.appendChild(row);
    }

    els.synTableList.innerHTML = "";
    els.synTableList.appendChild(frag);
  }

  function switchSynView(viewKey) {
    prefs.synView = viewKey === "table" ? "table" : "flashcard";
    savePrefs();
    for (const tab of els.synViewTabs) {
      tab.setAttribute("aria-selected", tab.dataset.view === prefs.synView ? "true" : "false");
    }
    const isTable = prefs.synView === "table";
    els.synFlashcardView.hidden = isTable;
    els.synTableView.hidden = !isTable;
    els.synDirWrap.hidden = isTable;

    if (isTable) {
      renderSynTable();
    } else if (!currentSynId) {
      const next = pickNextItem(synState, synDecks[prefs.synCat], prefs.synCat, null);
      if (next) showSynGroup(next.id, { animate: false });
    }
  }

  function switchModule(modKey) {
    prefs.activeModule = modKey === "synonyms" ? "synonyms" : "vocab";
    savePrefs();
    for (const tab of els.moduleTabs) {
      tab.setAttribute("aria-selected", tab.dataset.module === prefs.activeModule ? "true" : "false");
    }
    const isSyn = prefs.activeModule === "synonyms";
    els.vocabWorkspace.hidden = isSyn;
    els.synWorkspace.hidden = !isSyn;
    els.btnOpenList.hidden = isSyn;

    if (isSyn) {
      updateSynProgressUI();
      switchSynView(prefs.synView);
      if (!currentSynId) {
        const next = pickNextItem(synState, synDecks[prefs.synCat], prefs.synCat, null);
        if (next) showSynGroup(next.id, { animate: false });
      }
    } else {
      updateVocabProgressUI();
    }
  }

  /* ===== 词表总览抽屉 ===== */
  function renderVocabList() {
    const list = decks[prefs.deck] || [];
    const q = (els.vocabSearch.value || "").trim().toLowerCase();

    const filtered = list.filter((item) => {
      const rec = vocabState.words[item.id];
      const status = !rec || rec.seen === 0 ? "unseen" : rec.lastRating;
      if (listFilter !== "all" && status !== listFilter) return false;
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        (item.variant && item.variant.toLowerCase().includes(q)) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.note && item.note.toLowerCase().includes(q))
      );
    });

    els.listDrawerTitle.textContent = `${DECK_META[prefs.deck].name} · 词表总览`;
    els.vocabListMeta.textContent = `当前筛选共 ${filtered.length} / ${list.length} 词`;

    const frag = document.createDocumentFragment();
    const statusTextMap = { unseen: "未刷", know: "知道", fuzzy: "模糊", forgot: "忘记" };
    const slice = filtered.slice(0, 400);
    for (const item of slice) {
      const rec = vocabState.words[item.id];
      const status = !rec || rec.seen === 0 ? "unseen" : rec.lastRating;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vocab-row";
      btn.setAttribute("role", "listitem");

      const wSpan = document.createElement("span");
      wSpan.className = "vocab-row-word";
      wSpan.textContent = item.word;

      const mSpan = document.createElement("span");
      mSpan.className = "vocab-row-meaning";
      mSpan.textContent = item.meaning.replace(/\n+/g, " ");

      const sSpan = document.createElement("span");
      sSpan.className = `vocab-row-status status-${status}`;
      sSpan.textContent = statusTextMap[status] || "未刷";

      btn.appendChild(wSpan);
      btn.appendChild(mSpan);
      btn.appendChild(sSpan);

      btn.addEventListener("click", () => {
        closeListDrawer();
        showWord(item.id, { revealImmediately: false, animate: true });
      });

      frag.appendChild(btn);
    }

    if (filtered.length > 400) {
      const more = document.createElement("p");
      more.className = "vocab-list-meta";
      more.textContent = `已展示前 400 词，请输入关键词搜索其余 ${filtered.length - 400} 词`;
      frag.appendChild(more);
    }

    els.vocabList.innerHTML = "";
    els.vocabList.appendChild(frag);
  }

  function openListDrawer() {
    els.listBackdrop.hidden = false;
    els.listDrawer.hidden = false;
    renderVocabList();
    els.vocabSearch.focus();
  }

  function closeListDrawer() {
    els.listBackdrop.hidden = true;
    els.listDrawer.hidden = true;
  }

  function openSettingsDrawer() {
    els.optAutoExpandNote.checked = !!prefs.autoExpandNote;
    els.optAutoSpeak.checked = !!prefs.autoSpeak;
    els.optAccent.value = prefs.accent || "en-US";
    els.optTheme.value = prefs.theme || "light";
    els.settingsBackdrop.hidden = false;
    els.settingsDrawer.hidden = false;
  }

  function closeSettingsDrawer() {
    els.settingsBackdrop.hidden = true;
    els.settingsDrawer.hidden = true;
  }

  /* ===== 云端同步 UI 与抽屉管理 ===== */
  function formatSyncTime(ts) {
    if (!ts) return "尚未同步";
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function renderSyncUI(info) {
    if (!info) return;
    const stateClass = `is-${info.state || "unlinked"}`;
    els.syncDot.className = `sync-indicator ${stateClass}`;

    const labelMap = {
      unlinked: "云端同步",
      idle: "云端已连",
      syncing: "同步中",
      synced: "已同步",
      offline: "离线中",
      error: "同步异常",
    };
    els.syncBtnLabel.textContent = labelMap[info.state] || "云端同步";

    els.syncSetupPanel.hidden = !!info.connected;
    els.syncConnectedPanel.hidden = !info.connected;

    if (info.connected) {
      els.syncPanelDot.className = `sync-indicator ${stateClass}`;
      els.syncPanelStatusText.textContent = info.message || "已连接";
      els.syncLastTimeText.textContent = `上次同步：${formatSyncTime(info.lastSyncAt)}`;
      els.syncGistIdText.textContent = `私密存档 ID：${(info.config && info.config.gistId) || "-"}`;

      const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
      els.syncLocalHint.hidden = isHttp;
      const pairUrl = syncManager ? syncManager.getPairingUrl() : "";
      if (isHttp && pairUrl && window.CET6QRCode) {
        els.syncQrBox.hidden = false;
        try {
          window.CET6QRCode.renderToCanvas(els.syncQrCanvas, pairUrl, 204);
        } catch (_) {}
      } else {
        els.syncQrBox.hidden = true;
      }
    }
  }

  function openSyncDrawer() {
    els.syncSetupError.hidden = true;
    if (syncManager) renderSyncUI(syncManager.getStatus());
    els.syncBackdrop.hidden = false;
    els.syncDrawer.hidden = false;
  }

  function closeSyncDrawer() {
    els.syncBackdrop.hidden = true;
    els.syncDrawer.hidden = true;
  }

  function initSyncManager() {
    if (!window.CET6Sync) return;
    syncManager = window.CET6Sync.createSyncManager({
      getLocalPayload: () => ({
        version: 2,
        updatedAt: Date.now(),
        vocabState,
        synState,
      }),
      applyMergedPayload: (merged) => {
        if (merged.vocabState) {
          vocabState = merged.vocabState;
          saveSchedulerState(STORAGE_KEY, vocabState);
        }
        if (merged.synState) {
          synState = merged.synState;
          saveSchedulerState(SYN_STORAGE_KEY, synState);
        }
        updateVocabProgressUI();
        updateSynProgressUI();
        if (!els.listDrawer.hidden) renderVocabList();
        if (prefs.activeModule === "synonyms" && prefs.synView === "table") {
          renderSynTable();
        }
      },
      onStatusChange: (info) => {
        renderSyncUI(info);
      },
    });
    syncManager.startLifecycle();
  }

  function registerServiceWorker() {
    if (
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  /* ===== 事件绑定 ===== */
  function bindEvents() {
    // 顶栏主模块切换
    els.moduleTabs.forEach((tab) => {
      tab.addEventListener("click", () => switchModule(tab.dataset.module));
    });

    // 词库批次切换
    els.deckTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const key = tab.dataset.deck;
        if (key && key !== prefs.deck) switchDeck(key);
      });
    });

    // 单词卡片交互
    els.wordCard.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (!isRevealed) revealVocabMeaning();
    });

    els.btnSpeak.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = wordById.get(currentWordId);
      if (item) speakText(item.word);
    });

    els.btnUndo.addEventListener("click", (e) => {
      e.stopPropagation();
      undoVocabAction();
    });

    els.btnToggleNote.addEventListener("click", (e) => {
      e.stopPropagation();
      const expanded = els.btnToggleNote.getAttribute("aria-expanded") === "true";
      els.btnToggleNote.setAttribute("aria-expanded", expanded ? "false" : "true");
      els.noteContent.hidden = expanded;
    });

    els.btnKnow.addEventListener("click", () => handleVocabRate("know"));
    els.btnFuzzy.addEventListener("click", () => handleVocabRate("fuzzy"));
    els.btnForgot.addEventListener("click", () => handleVocabRate("forgot"));

    // 同义替换模块交互
    els.synCatSelect.addEventListener("change", () => {
      prefs.synCat = els.synCatSelect.value;
      savePrefs();
      updateSynProgressUI();
      if (prefs.synView === "table") {
        renderSynTable();
      } else {
        const next = pickNextItem(synState, synDecks[prefs.synCat], prefs.synCat, null);
        if (next) showSynGroup(next.id, { animate: true });
      }
    });

    els.synDirectionSelect.addEventListener("change", () => {
      prefs.synDirection = els.synDirectionSelect.value;
      savePrefs();
      if (currentSynId) showSynGroup(currentSynId, { animate: true });
    });

    els.synViewTabs.forEach((tab) => {
      tab.addEventListener("click", () => switchSynView(tab.dataset.view));
    });

    els.synCard.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (!synRevealed) revealSynAnswer();
    });

    els.btnSynSpeakBase.addEventListener("click", (e) => {
      e.stopPropagation();
      const grp = synById.get(currentSynId);
      if (grp) speakText(grp.base || grp.items[0] || "");
    });

    els.btnSynUndo.addEventListener("click", (e) => {
      e.stopPropagation();
      undoSynAction();
    });

    els.btnSynKnow.addEventListener("click", () => handleSynRate("know"));
    els.btnSynFuzzy.addEventListener("click", () => handleSynRate("fuzzy"));
    els.btnSynForgot.addEventListener("click", () => handleSynRate("forgot"));

    // 同义替换自测表交互
    els.synTableSearch.addEventListener("input", renderSynTable);

    els.optSynMask.addEventListener("change", () => {
      prefs.synMask = els.optSynMask.checked;
      synRevealedRows.clear();
      savePrefs();
      renderSynTable();
    });

    els.btnToggleAllMask.addEventListener("click", () => {
      const list = synDecks[prefs.synCat] || [];
      const allOpen = !prefs.synMask || list.every((g) => synRevealedRows.has(g.id));
      if (allOpen) {
        prefs.synMask = true;
        synRevealedRows.clear();
      } else {
        for (const g of list) synRevealedRows.add(g.id);
      }
      savePrefs();
      renderSynTable();
    });

    // 全局键盘快捷键
    document.addEventListener("keydown", (e) => {
      if (!els.listDrawer.hidden || !els.settingsDrawer.hidden || !els.syncDrawer.hidden) {
        if (e.key === "Escape") {
          closeListDrawer();
          closeSettingsDrawer();
          closeSyncDrawer();
        }
        return;
      }
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")) {
        return;
      }

      if (prefs.activeModule === "vocab") {
        if (e.code === "Space" || e.key === "Enter") {
          if (!isRevealed) {
            e.preventDefault();
            revealVocabMeaning();
          }
        } else if (e.key === "1" || e.key === "ArrowRight") {
          if (isRevealed) { e.preventDefault(); handleVocabRate("know"); }
        } else if (e.key === "2" || e.key === "ArrowDown") {
          if (isRevealed) { e.preventDefault(); handleVocabRate("fuzzy"); }
        } else if (e.key === "3" || e.key === "ArrowLeft") {
          if (isRevealed) { e.preventDefault(); handleVocabRate("forgot"); }
        } else if (e.key === "s" || e.key === "S") {
          const item = wordById.get(currentWordId);
          if (item) speakText(item.word);
        } else if (e.key === "z" || e.key === "Z") {
          undoVocabAction();
        }
      } else if (prefs.activeModule === "synonyms" && prefs.synView === "flashcard") {
        if (e.code === "Space" || e.key === "Enter") {
          if (!synRevealed) {
            e.preventDefault();
            revealSynAnswer();
          }
        } else if (e.key === "1" || e.key === "ArrowRight") {
          if (synRevealed) { e.preventDefault(); handleSynRate("know"); }
        } else if (e.key === "2" || e.key === "ArrowDown") {
          if (synRevealed) { e.preventDefault(); handleSynRate("fuzzy"); }
        } else if (e.key === "3" || e.key === "ArrowLeft") {
          if (synRevealed) { e.preventDefault(); handleSynRate("forgot"); }
        } else if (e.key === "s" || e.key === "S") {
          const grp = synById.get(currentSynId);
          if (grp) speakText(grp.base || grp.items[0] || "");
        } else if (e.key === "z" || e.key === "Z") {
          undoSynAction();
        }
      }
    });

    // 词表抽屉
    els.btnOpenList.addEventListener("click", openListDrawer);
    els.btnCloseList.addEventListener("click", closeListDrawer);
    els.listBackdrop.addEventListener("click", closeListDrawer);
    els.vocabSearch.addEventListener("input", renderVocabList);

    els.statusFilter.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        listFilter = btn.dataset.filter || "all";
        els.statusFilter.querySelectorAll(".filter-tab").forEach((b) => {
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        renderVocabList();
      });
    });

    // 设置抽屉
    els.btnOpenSettings.addEventListener("click", openSettingsDrawer);
    els.btnCloseSettings.addEventListener("click", closeSettingsDrawer);
    els.settingsBackdrop.addEventListener("click", closeSettingsDrawer);

    // 云端同步抽屉
    els.btnOpenSync.addEventListener("click", openSyncDrawer);
    els.btnCloseSync.addEventListener("click", closeSyncDrawer);
    els.syncBackdrop.addEventListener("click", closeSyncDrawer);

    els.btnConnectSync.addEventListener("click", async () => {
      if (!syncManager) return;
      els.syncSetupError.hidden = true;
      els.btnConnectSync.disabled = true;
      els.btnConnectSync.textContent = "连接中...";
      try {
        const res = await syncManager.connect(els.inputSyncToken.value, els.inputSyncGistId.value);
        els.inputSyncToken.value = "";
        els.inputSyncGistId.value = "";
        showToast(res.created ? "已创建私密存档并开启同步" : "已连接云端存档并同步进度");
      } catch (err) {
        els.syncSetupError.textContent = (err && err.message) || "连接失败，请检查 Token 权限";
        els.syncSetupError.hidden = false;
      } finally {
        els.btnConnectSync.disabled = false;
        els.btnConnectSync.textContent = "连接并开启实时同步";
      }
    });

    els.btnSyncNow.addEventListener("click", async () => {
      if (!syncManager) return;
      const ok = await syncManager.syncNow({ forcePush: true, silent: false });
      showToast(ok ? "云端进度已双向同步" : "同步失败，请检查网络或 Token");
    });

    els.btnDisconnectSync.addEventListener("click", () => {
      if (!syncManager) return;
      if (!window.confirm("确定断开云端同步吗？本地进度和云端存档都不会被删除。")) return;
      syncManager.disconnect();
      showToast("已断开云端同步");
    });

    els.btnCopyPairingLink.addEventListener("click", async () => {
      if (!syncManager) return;
      const url = syncManager.getPairingUrl();
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        showToast("已复制手机绑定链接，发到手机打开即可秒连");
      } catch (_) {
        window.prompt("复制以下链接并在手机浏览器打开即可自动绑定：", url);
      }
    });

    els.optAutoExpandNote.addEventListener("change", () => {
      prefs.autoExpandNote = els.optAutoExpandNote.checked;
      savePrefs();
    });

    els.optAutoSpeak.addEventListener("change", () => {
      prefs.autoSpeak = els.optAutoSpeak.checked;
      savePrefs();
    });

    els.optAccent.addEventListener("change", () => {
      prefs.accent = els.optAccent.value;
      savePrefs();
    });

    els.optTheme.addEventListener("change", () => {
      prefs.theme = els.optTheme.value;
      applyTheme(prefs.theme);
      savePrefs();
    });

    // 导出进度（含单词 + 同义替换）
    els.btnExportProgress.addEventListener("click", () => {
      const payload = {
        version: 2,
        exportedAt: new Date().toISOString(),
        prefs,
        state: vocabState,
        synState,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cet6-vocab-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("已导出全部学习进度备份");
    });

    // 导入进度
    els.inputImportProgress.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || "{}"));
          if (!parsed.state || !parsed.state.words) throw new Error("invalid format");
          vocabState = { ...createEmptySchedulerState(["ultra", "high", "mid", "extra", "all"]), ...parsed.state };
          if (parsed.synState && parsed.synState.words) {
            synState = { ...createEmptySchedulerState(Object.keys(SYN_CAT_META)), ...parsed.synState };
          }
          if (parsed.prefs) {
            prefs = { ...DEFAULT_PREFS, ...parsed.prefs };
            applyTheme(prefs.theme);
            savePrefs();
          }
          saveSchedulerState(STORAGE_KEY, vocabState);
    if (syncManager) syncManager.schedulePush(1200);
          saveSchedulerState(SYN_STORAGE_KEY, synState);
    if (syncManager) syncManager.schedulePush(1200);
          renderDeckTabs();
          updateVocabProgressUI();
          updateSynProgressUI();
          switchModule(prefs.activeModule);
          closeSettingsDrawer();
          showToast("学习进度已导入");
        } catch (_) {
          showToast("备份文件格式无效，导入失败");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    // 重置当前批次/分类
    els.btnResetDeck.addEventListener("click", () => {
      if (prefs.activeModule === "synonyms") {
        const catName = SYN_CAT_META[prefs.synCat] || "同义替换";
        if (!window.confirm(`确定重置「${catName}」的同义替换记忆记录吗？`)) return;
        const list = synDecks[prefs.synCat] || [];
        for (const g of list) delete synState.words[g.id];
        synState.decks[prefs.synCat] = { step: 0, recent: [], consecutiveReviews: 0 };
        synUndoStack = [];
        saveSchedulerState(SYN_STORAGE_KEY, synState);
    if (syncManager) syncManager.schedulePush(1200);
        updateSynProgressUI();
        if (prefs.synView === "table") renderSynTable();
        else {
          const next = pickNextItem(synState, list, prefs.synCat, null);
          if (next) showSynGroup(next.id, { animate: true });
        }
        closeSettingsDrawer();
        showToast(`已重置「${catName}」进度`);
        return;
      }

      const deckName = DECK_META[prefs.deck].name;
      if (!window.confirm(`确定重置「${deckName}」的学习记录吗？该批次内单词将恢复为未刷状态。`)) return;
      const list = decks[prefs.deck] || [];
      for (const item of list) delete vocabState.words[item.id];
      vocabState.decks[prefs.deck] = { step: 0, recent: [], consecutiveReviews: 0 };
      vocabUndoStack = [];
      saveSchedulerState(STORAGE_KEY, vocabState);
    if (syncManager) syncManager.schedulePush(1200);
      updateVocabProgressUI();
      const next = pickNextItem(vocabState, list, prefs.deck, null);
      if (next) showWord(next.id, { animate: true });
      closeSettingsDrawer();
      showToast(`已重置「${deckName}」进度`);
    });

    // 清空全部进度
    els.btnResetAll.addEventListener("click", () => {
      if (!window.confirm("确定清空单词速刷与同义替换的全部学习进度吗？此操作无法撤销。")) return;
      vocabState = createEmptySchedulerState(["ultra", "high", "mid", "extra", "all"]);
      synState = createEmptySchedulerState(Object.keys(SYN_CAT_META));
      vocabUndoStack = [];
      synUndoStack = [];
      vocabSessionCount = 0;
      synSessionCount = 0;
      saveSchedulerState(STORAGE_KEY, vocabState);
    if (syncManager) syncManager.schedulePush(1200);
      saveSchedulerState(SYN_STORAGE_KEY, synState);
    if (syncManager) syncManager.schedulePush(1200);
      updateVocabProgressUI();
      updateSynProgressUI();
      const nextW = pickNextItem(vocabState, decks[prefs.deck], prefs.deck, null);
      if (nextW) showWord(nextW.id, { animate: true });
      const nextS = pickNextItem(synState, synDecks[prefs.synCat], prefs.synCat, null);
      if (nextS) showSynGroup(nextS.id, { animate: true });
      if (prefs.synView === "table") renderSynTable();
      closeSettingsDrawer();
      showToast("已清空全部学习进度");
    });
  }

  /* ===== 启动初始化 ===== */
  function init() {
    applyTheme(prefs.theme);
    renderDeckCounts();
    if (!decks[prefs.deck] || decks[prefs.deck].length === 0) prefs.deck = "ultra";
    if (!synDecks[prefs.synCat]) prefs.synCat = "all";

    els.synCatSelect.value = prefs.synCat;
    els.synDirectionSelect.value = prefs.synDirection || "zh2en";
    els.optSynMask.checked = !!prefs.synMask;

    renderDeckTabs();
    updateVocabProgressUI();
    updateSynProgressUI();
    bindEvents();

    if (RAW_VOCAB.length > 0) {
      const first = pickNextItem(vocabState, decks[prefs.deck], prefs.deck, null);
      if (first) showWord(first.id, { animate: false });
    } else {
      els.wordDisplay.textContent = "词库未加载";
      els.revealHint.textContent = "请确认同目录下存在 vocab-data.js 文件";
    }

    if (RAW_SYNONYMS.length > 0) {
      const firstSyn = pickNextItem(synState, synDecks[prefs.synCat], prefs.synCat, null);
      if (firstSyn) showSynGroup(firstSyn.id, { animate: false });
    }

    switchModule(prefs.activeModule);
    initSyncManager();
    registerServiceWorker();
  }

  init();
})();
