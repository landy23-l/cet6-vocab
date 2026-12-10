(function () {
  "use strict";

  const SYNC_CONFIG_KEY = "cet6_roy_sync_config_v1";
  const SYNC_FILENAME = "cet6-vocab-sync-data.json";
  const API_BASE = "https://api.github.com";

  function loadConfig() {
    try {
      const raw = localStorage.getItem(SYNC_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          token: typeof parsed.token === "string" ? parsed.token.trim() : "",
          gistId: typeof parsed.gistId === "string" ? parsed.gistId.trim() : "",
          lastSyncAt: parsed.lastSyncAt || 0,
          etag: parsed.etag || "",
        };
      }
    } catch (_) {}
    return { token: "", gistId: "", lastSyncAt: 0, etag: "" };
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }

  function clearConfig() {
    try {
      localStorage.removeItem(SYNC_CONFIG_KEY);
    } catch (_) {}
  }

  /* ===== 字段级无损合并算法（防止手机/电脑离线进度互相覆盖） ===== */
  function mergeWordMap(localWords, remoteWords) {
    const merged = {};
    const ids = new Set([
      ...Object.keys(localWords || {}),
      ...Object.keys(remoteWords || {}),
    ]);

    for (const id of ids) {
      const a = localWords && localWords[id];
      const b = remoteWords && remoteWords[id];
      if (!a) {
        merged[id] = JSON.parse(JSON.stringify(b));
      } else if (!b) {
        merged[id] = JSON.parse(JSON.stringify(a));
      } else {
        const ta = Number(a.updatedAt || 0);
        const tb = Number(b.updatedAt || 0);
        if (ta !== tb) {
          merged[id] = JSON.parse(JSON.stringify(ta > tb ? a : b));
        } else {
          // 兼容旧数据（无 updatedAt）：取复习次数更多者
          const sa = Number(a.seen || 0);
          const sb = Number(b.seen || 0);
          merged[id] = JSON.parse(JSON.stringify(sa >= sb ? a : b));
        }
      }
    }
    return merged;
  }

  function mergeDeckStates(localDecks, remoteDecks, deckKeys) {
    const merged = {};
    const keys = new Set([
      ...(deckKeys || []),
      ...Object.keys(localDecks || {}),
      ...Object.keys(remoteDecks || {}),
    ]);
    for (const k of keys) {
      const a = (localDecks && localDecks[k]) || { step: 0, recent: [], consecutiveReviews: 0 };
      const b = (remoteDecks && remoteDecks[k]) || { step: 0, recent: [], consecutiveReviews: 0 };
      const stepA = Number(a.step || 0);
      const stepB = Number(b.step || 0);
      const winner = stepA >= stepB ? a : b;
      merged[k] = {
        step: Math.max(stepA, stepB),
        recent: Array.isArray(winner.recent) ? winner.recent.slice(-24) : [],
        consecutiveReviews: Number(winner.consecutiveReviews || 0),
      };
    }
    return merged;
  }

  function mergeSchedulerState(localSt, remoteSt, deckKeys) {
    return {
      words: mergeWordMap(localSt && localSt.words, remoteSt && remoteSt.words),
      decks: mergeDeckStates(localSt && localSt.decks, remoteSt && remoteSt.decks, deckKeys),
    };
  }

  /* ===== GitHub Gist API 封装 ===== */
  async function ghFetch(path, token, options = {}) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {}),
    };
    const resp = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
    return resp;
  }

  async function findExistingGist(token) {
    const resp = await ghFetch("/gists?per_page=50", token);
    if (!resp.ok) {
      if (resp.status === 401) throw new Error("Token 无效或已过期，请重新检查");
      if (resp.status === 403) throw new Error("Token 缺少 gist 权限或触发频率限制");
      throw new Error(`连接 GitHub 失败 (HTTP ${resp.status})`);
    }
    const list = await resp.json();
    if (!Array.isArray(list)) return null;
    for (const g of list) {
      if (g && g.files && g.files[SYNC_FILENAME]) {
        return g.id;
      }
    }
    return null;
  }

  async function createSyncGist(token, payload) {
    const resp = await ghFetch("/gists", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "CET-6 速刷词卡跨端同步存档（私密，请勿删除）",
        public: false,
        files: {
          [SYNC_FILENAME]: {
            content: JSON.stringify(payload),
          },
        },
      }),
    });
    if (!resp.ok) {
      if (resp.status === 401) throw new Error("Token 无效，请确认粘贴正确");
      if (resp.status === 403) throw new Error("Token 未勾选 gist 权限");
      throw new Error(`创建云端存档失败 (HTTP ${resp.status})`);
    }
    const data = await resp.json();
    return {
      gistId: data.id,
      etag: resp.headers.get("ETag") || "",
    };
  }

  async function pullGist(token, gistId, etag) {
    const headers = {};
    if (etag) headers["If-None-Match"] = etag;
    const resp = await ghFetch(`/gists/${encodeURIComponent(gistId)}`, token, { headers });
    if (resp.status === 304) {
      return { notModified: true, etag };
    }
    if (!resp.ok) {
      if (resp.status === 401) throw new Error("Token 无效或已失效");
      if (resp.status === 404) throw new Error("未找到云端存档，请核对 Gist ID");
      throw new Error(`拉取云端进度失败 (HTTP ${resp.status})`);
    }
    const data = await resp.json();
    const file = data && data.files && data.files[SYNC_FILENAME];
    if (!file) {
      return { notModified: false, payload: null, etag: resp.headers.get("ETag") || "" };
    }
    let content = file.content || "";
    if (file.truncated && file.raw_url) {
      const rawResp = await fetch(file.raw_url, { cache: "no-store" });
      if (rawResp.ok) content = await rawResp.text();
    }
    let payload = null;
    try {
      payload = JSON.parse(content);
    } catch (_) {
      payload = null;
    }
    return {
      notModified: false,
      payload,
      etag: resp.headers.get("ETag") || "",
    };
  }

  async function pushGist(token, gistId, payload) {
    const resp = await ghFetch(`/gists/${encodeURIComponent(gistId)}`, token, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        files: {
          [SYNC_FILENAME]: {
            content: JSON.stringify(payload),
          },
        },
      }),
    });
    if (!resp.ok) {
      if (resp.status === 401) throw new Error("Token 无效或已过期");
      if (resp.status === 403) throw new Error("无写入权限或触发频率限制");
      throw new Error(`上传进度失败 (HTTP ${resp.status})`);
    }
    return { etag: resp.headers.get("ETag") || "" };
  }

  /* ===== 手机扫码 / 快捷链接编码（仅走 URL Hash，不经过任何服务器） ===== */
  function encodePairingHash(token, gistId) {
    const raw = JSON.stringify({ t: token, g: gistId });
    const bytes = new TextEncoder().encode(raw);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodePairingHash(hashStr) {
    try {
      if (!hashStr) return null;
      const m = hashStr.match(/sync=([A-Za-z0-9\-_]+)/);
      if (!m) return null;
      let b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      if (obj && typeof obj.t === "string" && typeof obj.g === "string" && obj.t && obj.g) {
        return { token: obj.t.trim(), gistId: obj.g.trim() };
      }
    } catch (_) {}
    return null;
  }

  function buildPairingUrl(token, gistId) {
    const base = window.location.origin + window.location.pathname;
    return `${base}#sync=${encodePairingHash(token, gistId)}`;
  }

  /* ===== 对外暴露的同步管理器工厂 ===== */
  function createSyncManager(hooks) {
    // hooks: { getLocalPayload(), applyMergedPayload(payload), onStatusChange(status) }
    let config = loadConfig();
    let syncInFlight = false;
    let pendingPush = false;
    let pushTimer = null;
    let pollTimer = null;
    let status = {
      connected: Boolean(config.token && config.gistId),
      state: config.token && config.gistId ? "idle" : "unlinked", // unlinked | syncing | synced | error | offline
      message: config.token && config.gistId ? "云端已连接" : "未开启云端同步",
      lastSyncAt: config.lastSyncAt || 0,
    };

    function emit(patch) {
      status = { ...status, ...patch };
      if (hooks && typeof hooks.onStatusChange === "function") {
        hooks.onStatusChange({ ...status, config: { ...config } });
      }
    }

    function isConnected() {
      return Boolean(config.token && config.gistId);
    }

    async function syncNow(opts = {}) {
      const { forcePush = false, silent = false } = opts;
      if (!isConnected()) return false;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        emit({ state: "offline", message: "离线模式（联网后自动同步）" });
        return false;
      }
      if (syncInFlight) {
        if (forcePush) pendingPush = true;
        return false;
      }

      syncInFlight = true;
      if (!silent) emit({ state: "syncing", message: "正在同步..." });

      try {
        // 1. 拉取远端（带 ETag，无变更直接 304 省流）
        const pullRes = await pullGist(config.token, config.gistId, forcePush ? "" : config.etag);

        if (pullRes.notModified && !forcePush) {
          config.lastSyncAt = Date.now();
          saveConfig(config);
          emit({ connected: true, state: "synced", message: "已同步", lastSyncAt: config.lastSyncAt });
          return true;
        }

        // 2. 字段级合并远端与本地
        const localPayload = hooks.getLocalPayload();
        let mergedPayload = localPayload;
        let remoteChangedLocal = false;

        if (pullRes.payload && typeof pullRes.payload === "object") {
          const mergedVocab = mergeSchedulerState(
            localPayload.vocabState,
            pullRes.payload.vocabState,
            ["ultra", "high", "mid", "extra", "all"]
          );
          const mergedSyn = mergeSchedulerState(
            localPayload.synState,
            pullRes.payload.synState,
            ["all", "top20", "exam60", "adj", "logic", "core", "verb", "writing", "reading"]
          );
          const predKeys = [
            "all", "politics", "livelihood", "ai_tech", "culture", "campus",
            "mental", "career", "economy", "green", "health", "digital", "academic"
          ];
          const transKeys = [
            "all", "time_place", "action", "culture", "politics", "livelihood",
            "economy", "ai_tech", "green", "geography", "campus", "health",
            "digital", "career", "mental"
          ];
          const mergedPred = mergeSchedulerState(
            localPayload.predState,
            pullRes.payload.predState,
            predKeys
          );
          const mergedTrans = mergeSchedulerState(
            localPayload.transState,
            pullRes.payload.transState,
            transKeys
          );
          mergedPayload = {
            version: 3,
            updatedAt: Date.now(),
            vocabState: mergedVocab,
            synState: mergedSyn,
            predState: mergedPred,
            transState: mergedTrans,
          };

          const localStr = JSON.stringify({
            v: localPayload.vocabState,
            s: localPayload.synState,
            p: localPayload.predState,
            t: localPayload.transState,
          });
          const mergedStr = JSON.stringify({
            v: mergedVocab,
            s: mergedSyn,
            p: mergedPred,
            t: mergedTrans,
          });
          if (localStr !== mergedStr) {
            remoteChangedLocal = true;
            hooks.applyMergedPayload(mergedPayload);
          }

          // 若云端内容和合并后不同（或强制推送），则写回云端
          const remoteStr = JSON.stringify({
            v: pullRes.payload.vocabState,
            s: pullRes.payload.synState,
            p: pullRes.payload.predState,
            t: pullRes.payload.transState,
          });
          if (forcePush || remoteStr !== mergedStr) {
            const pushRes = await pushGist(config.token, config.gistId, mergedPayload);
            config.etag = pushRes.etag || "";
          } else {
            config.etag = pullRes.etag || config.etag;
          }
        } else {
          // 远端存档为空，首次写入本地数据
          const pushRes = await pushGist(config.token, config.gistId, mergedPayload);
          config.etag = pushRes.etag || "";
        }

        config.lastSyncAt = Date.now();
        saveConfig(config);
        emit({
          connected: true,
          state: "synced",
          message: remoteChangedLocal ? "已拉取并合并最新进度" : "已同步",
          lastSyncAt: config.lastSyncAt,
        });
        return true;
      } catch (err) {
        emit({
          connected: isConnected(),
          state: "error",
          message: err && err.message ? err.message : "同步失败",
        });
        return false;
      } finally {
        syncInFlight = false;
        if (pendingPush) {
          pendingPush = false;
          schedulePush(600);
        }
      }
    }

    function schedulePush(delayMs = 1600) {
      if (!isConnected()) return;
      if (pushTimer) window.clearTimeout(pushTimer);
      pushTimer = window.setTimeout(() => {
        pushTimer = null;
        syncNow({ forcePush: true, silent: false });
      }, delayMs);
    }

    async function connect(rawToken, rawGistId) {
      const token = (rawToken || "").trim();
      let gistId = (rawGistId || "").trim();
      if (!token) throw new Error("请先粘贴 GitHub Token");

      emit({ state: "syncing", message: "正在验证并连接云端..." });

      if (!gistId) {
        // 先搜索是否已有同名云端存档，避免重复创建
        const existingId = await findExistingGist(token);
        if (existingId) {
          gistId = existingId;
        } else {
          const payload = hooks.getLocalPayload();
          const created = await createSyncGist(token, payload);
          gistId = created.gistId;
          config = { token, gistId, lastSyncAt: Date.now(), etag: created.etag || "" };
          saveConfig(config);
          startPolling();
          emit({ connected: true, state: "synced", message: "已创建私密存档并同步", lastSyncAt: config.lastSyncAt });
          return { gistId, created: true };
        }
      }

      config = { token, gistId, lastSyncAt: 0, etag: "" };
      saveConfig(config);
      const ok = await syncNow({ forcePush: false, silent: false });
      if (!ok) {
        clearConfig();
        config = loadConfig();
        emit({ connected: false, state: "error", message: status.message || "连接失败" });
        throw new Error(status.message || "连接失败");
      }
      startPolling();
      return { gistId, created: false };
    }

    function disconnect() {
      stopPolling();
      if (pushTimer) {
        window.clearTimeout(pushTimer);
        pushTimer = null;
      }
      clearConfig();
      config = loadConfig();
      emit({ connected: false, state: "unlinked", message: "已断开云端同步", lastSyncAt: 0 });
    }

    function startPolling() {
      stopPolling();
      if (!isConnected()) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === "visible" && !syncInFlight) {
          syncNow({ forcePush: false, silent: true });
        }
      }, 25000);
    }

    function stopPolling() {
      if (pollTimer) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    async function checkPairingFromUrl() {
      const parsed = decodePairingHash(window.location.hash);
      if (!parsed) return false;
      // 立即从地址栏清除敏感 hash，避免留在历史记录或截图中
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}
      try {
        await connect(parsed.token, parsed.gistId);
        return true;
      } catch (_) {
        return false;
      }
    }

    function startLifecycle() {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && isConnected()) {
          syncNow({ forcePush: false, silent: true });
        }
      });
      window.addEventListener("online", () => {
        if (isConnected()) syncNow({ forcePush: true, silent: false });
      });
      window.addEventListener("offline", () => {
        if (isConnected()) emit({ state: "offline", message: "离线模式（联网后自动同步）" });
      });

      checkPairingFromUrl().then((paired) => {
        if (!paired && isConnected()) {
          startPolling();
          syncNow({ forcePush: false, silent: true });
        } else if (!paired) {
          emit({ connected: false, state: "unlinked", message: "未开启云端同步" });
        }
      });
    }

    return {
      startLifecycle,
      connect,
      disconnect,
      syncNow,
      schedulePush,
      isConnected,
      getStatus: () => ({ ...status, config: { ...config } }),
      getPairingUrl: () => (isConnected() ? buildPairingUrl(config.token, config.gistId) : ""),
    };
  }

  window.CET6Sync = {
    createSyncManager,
    mergeSchedulerState,
    encodePairingHash,
    decodePairingHash,
  };
})();
