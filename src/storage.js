const STORAGE_KEY_MATCHES = 'bgbelote_matches_v1';
const STORAGE_KEY_SOLO_SAVE = 'bgbelote_solo_save_v1';

function safeGet(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null || value === undefined) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore quota/storage errors
  }
}

export function createMatchId() {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `M-${Date.now()}-${rand}`;
}

export function loadMatchRecords() {
  const data = safeGet(STORAGE_KEY_MATCHES);
  return Array.isArray(data) ? data : [];
}

function saveMatchRecords(records) {
  // Keep latest 300 matches to stay well within localStorage limits
  const trimmed = records
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 300);
  safeSet(STORAGE_KEY_MATCHES, trimmed);
  return trimmed;
}

/**
 * Record a completed match (solo or online). Deduplicates by matchId.
 * Record schema:
 * {
 *   id: string,
 *   mode: 'solo' | 'online',
 *   timestamp: number,
 *   scores: [team0, team1],
 *   winnerTeam: 0 | 1,
 *   roundsCount: number,
 *   valats: [t0Valats, t1Valats],
 *   belotes: [t0Belotes, t1Belotes],
 *   players: [{ seat, name, isBot, team }]
 * }
 */
export function recordMatch(record) {
  if (!record || !record.id) return loadMatchRecords();
  const list = loadMatchRecords();
  if (list.some((m) => m.id === record.id)) {
    return list;
  }
  list.unshift(record);
  return saveMatchRecords(list);
}

/**
 * Merge online match records synced from peers (deduplicated by id).
 */
export function mergeOnlineMatchRecords(incoming) {
  if (!Array.isArray(incoming) || incoming.length === 0) return loadMatchRecords();
  const list = loadMatchRecords();
  const existingIds = new Set(list.map((m) => m.id));
  let changed = false;

  for (const rec of incoming) {
    if (!rec || !rec.id || rec.mode !== 'online') continue;
    if (!existingIds.has(rec.id)) {
      existingIds.add(rec.id);
      list.push(rec);
      changed = true;
    }
  }
  return changed ? saveMatchRecords(list) : list;
}

export function getOnlineMatchRecords() {
  return loadMatchRecords().filter((m) => m.mode === 'online');
}

export function clearMatchRecords(mode = 'all') {
  if (mode === 'all') {
    safeSet(STORAGE_KEY_MATCHES, []);
    return [];
  }
  const remaining = loadMatchRecords().filter((m) => m.mode !== mode);
  return saveMatchRecords(remaining);
}

/**
 * Build ranked leaderboard rows from match records for a given mode ('solo' | 'online').
 */
export function computeLeaderboard(records, mode) {
  const filtered = (records || [])
    .filter((m) => m.mode === mode)
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)); // chronological for streaks

  const statsMap = new Map();

  function ensurePlayer(name) {
    const key = name.trim().toLowerCase();
    if (!statsMap.has(key)) {
      statsMap.set(key, {
        name: name.trim(),
        games: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        valats: 0,
        belotes: 0,
        currentStreak: 0,
        bestStreak: 0,
        lastPlayed: 0,
      });
    }
    return statsMap.get(key);
  }

  for (const match of filtered) {
    const humanPlayers = (match.players || []).filter((p) => !p.isBot);
    for (const p of humanPlayers) {
      const s = ensurePlayer(p.name || 'Играч');
      const team = p.team ?? p.seat % 2;
      const opp = 1 - team;
      const won = match.winnerTeam === team;

      s.name = p.name || s.name;
      s.games += 1;
      if (won) {
        s.wins += 1;
        s.currentStreak += 1;
        if (s.currentStreak > s.bestStreak) s.bestStreak = s.currentStreak;
      } else {
        s.losses += 1;
        s.currentStreak = 0;
      }
      s.pointsFor += match.scores?.[team] || 0;
      s.pointsAgainst += match.scores?.[opp] || 0;
      s.valats += match.valats?.[team] || 0;
      s.belotes += match.belotes?.[team] || 0;
      s.lastPlayed = Math.max(s.lastPlayed, match.timestamp || 0);
    }
  }

  const rows = [...statsMap.values()].map((s) => ({
    ...s,
    winRate: s.games > 0 ? Math.round((s.wins / s.games) * 100) : 0,
  }));

  // Rank by: Wins desc, Win rate desc, Point diff desc, Games desc
  rows.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    const diffA = a.pointsFor - a.pointsAgainst;
    const diffB = b.pointsFor - b.pointsAgainst;
    if (diffB !== diffA) return diffB - diffA;
    return b.games - a.games;
  });

  const recentMatches = [...filtered].reverse().slice(0, 12);
  return { rows, recentMatches };
}

/**
 * In-progress Solo match save/load so refreshing doesn't lose your score!
 */
export function saveSoloProgress(snapshot) {
  safeSet(STORAGE_KEY_SOLO_SAVE, snapshot);
}

export function loadSoloProgress() {
  const data = safeGet(STORAGE_KEY_SOLO_SAVE);
  if (!data || !Array.isArray(data.scores)) return null;
  return data;
}

export function clearSoloProgress() {
  safeSet(STORAGE_KEY_SOLO_SAVE, null);
}
