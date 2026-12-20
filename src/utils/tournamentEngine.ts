import {
  BYE_PLAYER_ID,
  Match,
  MatchHistoryItem,
  PaceSummary,
  Player,
  PlayerRankingRow,
  TournamentSettings,
  TournamentState,
  WaitingForecastItem,
} from '../types/tournament';

export const STATE_VERSION = 1;

export const SAMPLE_PLAYERS_16 = [
  '佐藤 健太',
  '高橋 蓮',
  '田中 翔',
  '伊藤 大輝',
  '渡辺 悠斗',
  '山本 陸',
  '中村 蒼真',
  '小林 陽向',
  '加藤 樹',
  '吉田 颯太',
  '山田 朝陽',
  '佐々木 湊',
  '山口 結翔',
  '松本 律',
  '井上 暖',
  '木村 慶',
];

export const SAMPLE_PLAYERS_30 = [
  ...SAMPLE_PLAYERS_16,
  '林 壮太',
  '斎藤 亮',
  '清水 拓海',
  '山崎 駿',
  '森 健司',
  '池田 航平',
  '橋本 悠',
  '阿部 直樹',
  '石川 和真',
  '前田 智也',
  '藤田 康平',
  '小川 裕太',
  '岡田 颯',
  '後藤 誠一',
];

export function createDefaultSettings(): TournamentSettings {
  return {
    title: '巣鴨学園 将棋部内大会',
    startTimeMs: null,
    targetDurationMinutes: 240,
    enableGrandFinalReset: false,
    overdueAlertMinutes: 20,
  };
}

export function createEmptyState(): TournamentState {
  return {
    version: STATE_VERSION,
    rawInputText: '',
    players: [],
    bracketSize: 0,
    wbRounds: 0,
    lbRounds: 0,
    matches: [],
    settings: createDefaultSettings(),
    isStarted: false,
    history: [],
    lastUpdatedAt: Date.now(),
  };
}

/**
 * テキストエリア入力を改行区切りでパース（空行・前後空白除去）。
 * 上から順にシード1, 2, 3...として認識する。
 */
export function parsePlayerNames(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/[\u3000\s]+/g, ' ').trim())
    .filter((line) => line.length > 0);
}

/**
 * 配列をシャッフルして改行区切り文字列で返す
 */
export function shufflePlayerNames(rawText: string): string {
  const names = parsePlayerNames(rawText);
  const arr = [...names];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join('\n');
}

export function getNextPowerOfTwo(n: number): number {
  if (n <= 2) return 2;
  let size = 1;
  while (size < n) size *= 2;
  return size;
}

/**
 * 標準トーナメントシード配置（1位と2位が別山、1〜4位が別ブロック）
 * 例: size=8 => [1, 8, 4, 5, 2, 7, 3, 6]
 */
export function generateStandardSeedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const nextSize = order.length * 2;
    const next: number[] = [];
    for (const seed of order) {
      next.push(seed);
      next.push(nextSize + 1 - seed);
    }
    order = next;
  }
  return order;
}

/**
 * 勝者側ラウンドr (r >= 2) の敗者が敗者側ラウンド 2(r-1) へ落ちる際のクロス配置。
 * 序盤での同ブロック再戦を極力回避する。
 */
function mapDropInIndex(wbRound: number, wbIndex: number, matchCount: number): number {
  if (matchCount <= 1) return 0;
  if (wbRound % 2 === 0) {
    // 偶数ラウンド（2回戦, 4回戦...）: 逆順にして上下の山をクロス
    return matchCount - 1 - wbIndex;
  }
  // 奇数ラウンド（3回戦, 5回戦...）: 隣接ペアを入替えて同クォーター再戦を回避
  return wbIndex ^ 1;
}

function getWBRoundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return '勝者側 決勝';
  if (fromEnd === 1 && totalRounds >= 3) return '勝者側 準決勝';
  return `勝者側 ${round}回戦`;
}

function getLBRoundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return '敗者側 決勝';
  if (fromEnd === 1 && totalRounds >= 2) return '敗者側 準決勝';
  return `敗者側 ${round}回戦`;
}

/**
 * 参加人数に応じた完全なダブルエリミネーションブラケットを生成する
 */
export function generateDoubleEliminationTournament(
  rawText: string,
  settings: TournamentSettings
): TournamentState {
  const names = parsePlayerNames(rawText);
  if (names.length < 2) {
    throw new Error('参加者を2名以上入力してください');
  }

  const players: Player[] = names.map((name, idx) => ({
    id: `p_${idx + 1}`,
    name,
    seed: idx + 1,
  }));

  const bracketSize = getNextPowerOfTwo(players.length);
  const wbRounds = Math.log2(bracketSize);
  const lbRounds = wbRounds >= 2 ? 2 * (wbRounds - 1) : 0;

  const seedOrder = generateStandardSeedOrder(bracketSize);
  const seedToPlayerId = new Map<number, string>();
  for (const p of players) {
    seedToPlayerId.set(p.seed, p.id);
  }

  const matches: Match[] = [];
  let orderCounter = 0;

  // --- 1. 勝者側ブラケット (WB) ---
  for (let r = 1; r <= wbRounds; r++) {
    const count = bracketSize / Math.pow(2, r);
    const roundLabel = getWBRoundLabel(r, wbRounds);

    for (let i = 0; i < count; i++) {
      const id = `WB-R${r}-M${i + 1}`;
      const code = r === wbRounds ? 'W決' : `W${r}-${i + 1}`;

      let nextWinner: Match['nextWinner'] = null;
      if (r < wbRounds) {
        nextWinner = {
          matchId: `WB-R${r + 1}-M${Math.floor(i / 2) + 1}`,
          slot: i % 2 === 0 ? 'a' : 'b',
        };
      } else {
        // WB決勝の勝者 -> グランドファイナル Slot A
        nextWinner = {
          matchId: 'GF-1',
          slot: 'a',
        };
      }

      let nextLoser: Match['nextLoser'] = null;
      if (wbRounds === 1) {
        // 2名大会の特例: WB決勝の敗者 -> グランドファイナル Slot B
        nextLoser = {
          matchId: 'GF-1',
          slot: 'b',
        };
      } else if (r === 1) {
        // WB 1回戦の敗者 -> LB 1回戦でペアになる
        nextLoser = {
          matchId: `LB-R1-M${Math.floor(i / 2) + 1}`,
          slot: i % 2 === 0 ? 'a' : 'b',
        };
      } else {
        // WB r回戦(r>=2)の敗者 -> LB 2(r-1)回戦のSlot Bにクロス配置
        const targetLBRound = 2 * (r - 1);
        const targetIdx = mapDropInIndex(r, i, count);
        nextLoser = {
          matchId: `LB-R${targetLBRound}-M${targetIdx + 1}`,
          slot: 'b',
        };
      }

      let initialSlotA: string | null = null;
      let initialSlotB: string | null = null;
      if (r === 1) {
        const seedA = seedOrder[i * 2];
        const seedB = seedOrder[i * 2 + 1];
        initialSlotA = seedToPlayerId.get(seedA) ?? BYE_PLAYER_ID;
        initialSlotB = seedToPlayerId.get(seedB) ?? BYE_PLAYER_ID;
      }

      matches.push({
        id,
        code,
        bracket: 'WB',
        round: r,
        roundLabel,
        matchIndex: i,
        orderInBracket: orderCounter++,
        initialSlotA,
        initialSlotB,
        nextWinner,
        nextLoser,
        eliminatedOrder: 0,
        manualWinner: null,
        startedAt: null,
        completedAt: null,
        senteSide: null,
        slotA: initialSlotA,
        slotB: initialSlotB,
        isBye: false,
        status: 'pending',
        winner: null,
        loser: null,
      });
    }
  }

  // --- 2. 敗者側ブラケット (LB) ---
  for (let lr = 1; lr <= lbRounds; lr++) {
    const m = Math.ceil(lr / 2); // 1..wbRounds-1
    const isDropInRound = lr % 2 === 0;
    const count = bracketSize / Math.pow(2, m + 1);
    const roundLabel = getLBRoundLabel(lr, lbRounds);

    for (let i = 0; i < count; i++) {
      const id = `LB-R${lr}-M${i + 1}`;
      const code =
        lr === lbRounds
          ? 'L決'
          : lr === lbRounds - 1 && lbRounds >= 2
          ? 'L準'
          : `L${lr}-${i + 1}`;

      let nextWinner: Match['nextWinner'] = null;
      if (lr === lbRounds) {
        nextWinner = {
          matchId: 'GF-1',
          slot: 'b',
        };
      } else if (!isDropInRound) {
        // 奇数LBラウンド勝者 -> 次の偶数LBラウンド(同じindex)のSlot A
        nextWinner = {
          matchId: `LB-R${lr + 1}-M${i + 1}`,
          slot: 'a',
        };
      } else {
        // 偶数LBラウンド勝者 -> 次の奇数LBラウンドでペアになる
        nextWinner = {
          matchId: `LB-R${lr + 1}-M${Math.floor(i / 2) + 1}`,
          slot: i % 2 === 0 ? 'a' : 'b',
        };
      }

      matches.push({
        id,
        code,
        bracket: 'LB',
        round: lr,
        roundLabel,
        matchIndex: i,
        orderInBracket: orderCounter++,
        nextWinner,
        nextLoser: null,
        eliminatedOrder: lr, // 大きいほど遅く敗退＝上位
        manualWinner: null,
        startedAt: null,
        completedAt: null,
        senteSide: null,
        slotA: null,
        slotB: null,
        isBye: false,
        status: 'pending',
        winner: null,
        loser: null,
      });
    }
  }

  // --- 3. グランドファイナル (GF-1 & GF-2リセット戦) ---
  matches.push({
    id: 'GF-1',
    code: '決勝',
    bracket: 'GF',
    round: 1,
    roundLabel: '決勝（グランドファイナル）',
    matchIndex: 0,
    orderInBracket: orderCounter++,
    nextWinner: null,
    nextLoser: null,
    eliminatedOrder: lbRounds + 10,
    manualWinner: null,
    startedAt: null,
    completedAt: null,
    senteSide: null,
    slotA: null,
    slotB: null,
    isBye: false,
    status: 'pending',
    winner: null,
    loser: null,
  });

  matches.push({
    id: 'GF-2',
    code: '再決',
    bracket: 'GF',
    round: 2,
    roundLabel: '決勝リセット（再戦）',
    matchIndex: 0,
    orderInBracket: orderCounter++,
    nextWinner: null,
    nextLoser: null,
    eliminatedOrder: lbRounds + 11,
    manualWinner: null,
    startedAt: null,
    completedAt: null,
    senteSide: null,
    slotA: null,
    slotB: null,
    isBye: false,
    status: 'skipped',
    winner: null,
    loser: null,
  });

  const finalSettings: TournamentSettings = {
    ...settings,
    startTimeMs: settings.startTimeMs ?? Date.now(),
  };

  const recomputed = recomputeMatches(matches, finalSettings);

  return {
    version: STATE_VERSION,
    rawInputText: names.join('\n'),
    players,
    bracketSize,
    wbRounds,
    lbRounds,
    matches: recomputed,
    settings: finalSettings,
    isStarted: true,
    history: [],
    lastUpdatedAt: Date.now(),
  };
}

/**
 * 対局の依存関係に沿ってスロット・BYE・ステータス・勝敗を再計算する純粋関数。
 * 上流の結果が変わって対戦カードが変化した場合は、下流のmanualWinner等を安全にクリアする。
 */
export function recomputeMatches(
  inputMatches: Match[],
  settings: TournamentSettings
): Match[] {
  const prevMap = new Map<string, { slotA: string | null; slotB: string | null }>();
  const matches: Match[] = inputMatches.map((m) => {
    prevMap.set(m.id, { slotA: m.slotA, slotB: m.slotB });
    return {
      ...m,
      slotA:
        m.bracket === 'PO'
          ? m.playoffPlayerA ?? null
          : m.bracket === 'WB' && m.round === 1
          ? m.initialSlotA ?? null
          : null,
      slotB:
        m.bracket === 'PO'
          ? m.playoffPlayerB ?? null
          : m.bracket === 'WB' && m.round === 1
          ? m.initialSlotB ?? null
          : null,
      isBye: false,
      winner: null,
      loser: null,
      status: 'pending',
    };
  });

  const byId = new Map<string, Match>();
  for (const m of matches) {
    byId.set(m.id, m);
  }

  // WB -> LB -> GF-1 -> GF-2 -> PO の順で決定論的に伝搬
  const sorted = [...matches].sort((a, b) => {
    const bracketRank = (bType: Match['bracket']) =>
      bType === 'WB' ? 0 : bType === 'LB' ? 1 : bType === 'GF' ? 2 : 3;
    const brDiff = bracketRank(a.bracket) - bracketRank(b.bracket);
    if (brDiff !== 0) return brDiff;
    if (a.round !== b.round) return a.round - b.round;
    return a.matchIndex - b.matchIndex;
  });

  for (const m of sorted) {
    if (m.id === 'GF-2') {
      const gf1 = byId.get('GF-1');
      if (
        settings.enableGrandFinalReset &&
        gf1 &&
        gf1.status === 'completed' &&
        !gf1.isBye &&
        gf1.winner &&
        gf1.slotB &&
        gf1.winner === gf1.slotB &&
        gf1.slotA &&
        gf1.slotA !== BYE_PLAYER_ID &&
        gf1.slotB !== BYE_PLAYER_ID
      ) {
        m.slotA = gf1.slotA;
        m.slotB = gf1.slotB;
      } else {
        m.slotA = null;
        m.slotB = null;
        m.manualWinner = null;
        m.startedAt = null;
        m.completedAt = null;
        m.senteSide = null;
        m.status = 'skipped';
        continue;
      }
    }

    const prev = prevMap.get(m.id);
    // すでに開始/完了していた対戦カードの上流選手が変わった場合は安全にリセット
    const slotsChanged =
      prev &&
      (prev.slotA !== null || prev.slotB !== null) &&
      (prev.slotA !== m.slotA || prev.slotB !== m.slotB);

    if (slotsChanged && (m.manualWinner !== null || m.startedAt !== null)) {
      if (m.manualWinner !== m.slotA && m.manualWinner !== m.slotB) {
        m.manualWinner = null;
      }
      // 対戦相手そのものが入れ替わった場合は完了状態・開始時刻もクリア
      m.manualWinner = null;
      m.startedAt = null;
      m.completedAt = null;
      m.senteSide = null;
    }

    const a = m.slotA;
    const b = m.slotB;

    if (a !== null && b !== null) {
      // BYE処理
      if (a === BYE_PLAYER_ID && b === BYE_PLAYER_ID) {
        m.isBye = true;
        m.status = 'completed';
        m.winner = BYE_PLAYER_ID;
        m.loser = BYE_PLAYER_ID;
      } else if (a !== BYE_PLAYER_ID && b === BYE_PLAYER_ID) {
        m.isBye = true;
        m.status = 'completed';
        m.winner = a;
        m.loser = BYE_PLAYER_ID;
      } else if (a === BYE_PLAYER_ID && b !== BYE_PLAYER_ID) {
        m.isBye = true;
        m.status = 'completed';
        m.winner = b;
        m.loser = BYE_PLAYER_ID;
      } else {
        // 通常対局
        if (m.manualWinner === a || m.manualWinner === b) {
          m.status = 'completed';
          m.winner = m.manualWinner;
          m.loser = m.manualWinner === a ? b : a;
        } else if (m.startedAt !== null) {
          m.status = 'in_progress';
        } else {
          m.status = 'ready';
        }
      }
    } else {
      m.status = 'pending';
      m.manualWinner = null;
      m.startedAt = null;
      m.completedAt = null;
    }

    // 勝者・敗者を下流へ伝搬
    if (m.status === 'completed' && m.winner && m.loser) {
      if (m.nextWinner) {
        const dst = byId.get(m.nextWinner.matchId);
        if (dst) {
          if (m.nextWinner.slot === 'a') dst.slotA = m.winner;
          else dst.slotB = m.winner;
        }
      }
      if (m.nextLoser) {
        const dst = byId.get(m.nextLoser.matchId);
        if (dst) {
          if (m.nextLoser.slot === 'a') dst.slotA = m.loser;
          else dst.slotB = m.loser;
        }
      }
    }
  }

  return matches;
}

/**
 * 指定の完了済み対局の勝者を変更したとき、リセットされる下流の完了済み対局一覧を返す
 */
export function getDownstreamResetMatches(
  currentMatches: Match[],
  settings: TournamentSettings,
  targetMatchId: string,
  newWinnerId: string
): Match[] {
  const simulated = currentMatches.map((m) =>
    m.id === targetMatchId ? { ...m, manualWinner: newWinnerId } : m
  );
  const recomputed = recomputeMatches(simulated, settings);
  const recomputedMap = new Map(recomputed.map((m) => [m.id, m]));

  return currentMatches.filter((m) => {
    if (m.id === targetMatchId || m.isBye) return false;
    if (m.status !== 'completed' && m.status !== 'in_progress') return false;
    const after = recomputedMap.get(m.id);
    if (!after) return false;
    return after.status !== m.status || after.slotA !== m.slotA || after.slotB !== m.slotB;
  });
}

export function getPlayerName(
  playersById: Map<string, Player>,
  id: string | null
): string {
  if (!id) return '未定';
  if (id === BYE_PLAYER_ID) return '不戦勝 (BYE)';
  return playersById.get(id)?.name ?? '不明';
}

/**
 * 指定されたmatchの指定スロットに送り込む元の対局を逆引きして日本語で説明する
 */
export function describeFeederSlot(
  matches: Match[],
  playersById: Map<string, Player>,
  targetMatchId: string,
  slot: 'a' | 'b'
): string {
  const feeder = matches.find(
    (m) =>
      (m.nextWinner?.matchId === targetMatchId && m.nextWinner.slot === slot) ||
      (m.nextLoser?.matchId === targetMatchId && m.nextLoser.slot === slot)
  );
  if (!feeder) return '相手未定';

  const isWinnerFeeder =
    feeder.nextWinner?.matchId === targetMatchId && feeder.nextWinner.slot === slot;
  const roleLabel = isWinnerFeeder ? 'の勝者' : 'の敗者';

  if (
    feeder.slotA &&
    feeder.slotB &&
    feeder.slotA !== BYE_PLAYER_ID &&
    feeder.slotB !== BYE_PLAYER_ID
  ) {
    const aName = playersById.get(feeder.slotA)?.name ?? '未定';
    const bName = playersById.get(feeder.slotB)?.name ?? '未定';
    return `${feeder.roundLabel}（${aName} vs ${bName}）${roleLabel}`;
  }

  return `${feeder.roundLabel} 第${feeder.matchIndex + 1}局${roleLabel}`;
}

/**
 * 待機中（片方確定で相手待ち、または対局可能だが未開始）の選手見通し一覧
 */
export function buildWaitingForecasts(
  matches: Match[],
  players: Player[]
): WaitingForecastItem[] {
  const playersById = new Map(players.map((p) => [p.id, p]));
  const items: WaitingForecastItem[] = [];

  for (const m of matches) {
    if (m.status === 'pending' && m.bracket !== 'PO') {
      const hasA = m.slotA && m.slotA !== BYE_PLAYER_ID;
      const hasB = m.slotB && m.slotB !== BYE_PLAYER_ID;
      if (hasA && !hasB) {
        const player = playersById.get(m.slotA!);
        if (player) {
          items.push({
            player,
            match: m,
            opponentDescription: describeFeederSlot(matches, playersById, m.id, 'b'),
            waitingType: 'waiting_opponent',
          });
        }
      } else if (!hasA && hasB) {
        const player = playersById.get(m.slotB!);
        if (player) {
          items.push({
            player,
            match: m,
            opponentDescription: describeFeederSlot(matches, playersById, m.id, 'a'),
            waitingType: 'waiting_opponent',
          });
        }
      }
    }
  }

  // 見やすい順にソート（勝者側優先・ラウンド順・シード順）
  items.sort((a, b) => {
    const brDiff =
      (a.match.bracket === 'WB' ? 0 : a.match.bracket === 'LB' ? 1 : 2) -
      (b.match.bracket === 'WB' ? 0 : b.match.bracket === 'LB' ? 1 : 2);
    if (brDiff !== 0) return brDiff;
    if (a.match.round !== b.match.round) return a.match.round - b.match.round;
    return a.player.seed - b.player.seed;
  });

  return items;
}

/**
 * 進行ペース・残り対局数・予測終了時刻の計算
 */
export function calculatePaceSummary(
  state: TournamentState,
  nowMs: number
): PaceSummary {
  const { matches, settings } = state;

  let remainingWB = 0;
  let remainingLB = 0;
  let remainingGF = 0;
  let remainingPO = 0;
  let completedReal = 0;
  let inProgressCount = 0;
  let readyCount = 0;
  let totalDurationSumMs = 0;
  let durationSampleCount = 0;

  for (const m of matches) {
    if (m.status === 'skipped' || m.isBye) continue;

    // まだリセット戦が発動していないGF-2はskip扱い済み
    if (m.status === 'completed') {
      completedReal++;
      if (m.startedAt && m.completedAt && m.completedAt > m.startedAt) {
        totalDurationSumMs += m.completedAt - m.startedAt;
        durationSampleCount++;
      }
    } else {
      if (m.status === 'in_progress') inProgressCount++;
      if (m.status === 'ready') readyCount++;
      if (m.bracket === 'WB') remainingWB++;
      else if (m.bracket === 'LB') remainingLB++;
      else if (m.bracket === 'GF') remainingGF++;
      else if (m.bracket === 'PO') remainingPO++;
    }
  }

  const remainingTotal = remainingWB + remainingLB + remainingGF + remainingPO;
  const totalRealPlanned = completedReal + remainingTotal;
  const isComplete = state.isStarted && remainingTotal === 0 && totalRealPlanned > 0;

  const startMs = settings.startTimeMs ?? nowMs;
  const elapsedMinutes = Math.max(0, (nowMs - startMs) / 60000);
  const targetEndMs = settings.startTimeMs
    ? settings.startTimeMs + settings.targetDurationMinutes * 60000
    : null;

  const avgMatchDurationMinutes =
    durationSampleCount > 0 ? totalDurationSumMs / durationSampleCount / 60000 : null;

  let projectedEndMs: number | null = null;
  if (state.isStarted && remainingTotal === 0) {
    projectedEndMs = nowMs;
  } else if (completedReal >= 2 && elapsedMinutes > 0.5) {
    // 消化スループットベースの予測
    const minPerMatchThroughput = elapsedMinutes / completedReal;
    const throughputRemainingMin = remainingTotal * minPerMatchThroughput;

    // 終盤（同時進行できないラウンド数）のクリティカルパス下限も考慮
    const estimatedRemainingRounds = Math.min(remainingTotal, Math.max(1, Math.ceil(Math.log2(remainingTotal + 1)) + 1));
    const singleMatchMin = avgMatchDurationMinutes ?? 12;
    const criticalFloorMin = estimatedRemainingRounds * Math.min(singleMatchMin, 25) * 0.7;

    const remainingMin = Math.max(throughputRemainingMin, Math.min(throughputRemainingMin * 1.4, criticalFloorMin));
    projectedEndMs = nowMs + remainingMin * 60000;
  } else if (state.isStarted && remainingTotal > 0) {
    // まだ2局未満の序盤は目安値（全員盤ありなので約15分/ラウンド想定）
    const roughRounds = Math.max(1, state.wbRounds + Math.ceil(state.lbRounds * 0.65) + 1);
    projectedEndMs = startMs + roughRounds * 14 * 60000;
  }

  const diffMinutesFromTarget =
    projectedEndMs !== null && targetEndMs !== null
      ? Math.round((projectedEndMs - targetEndMs) / 60000)
      : null;

  return {
    remainingWB,
    remainingLB,
    remainingGF,
    remainingPO,
    remainingTotal,
    completedReal,
    totalRealPlanned,
    inProgressCount,
    readyCount,
    elapsedMinutes,
    targetEndMs,
    projectedEndMs,
    diffMinutesFromTarget,
    avgMatchDurationMinutes,
    isComplete,
  };
}

/**
 * 同率一切なしの完全順位付け（1位〜N位）
 * 1. 優勝・準優勝・3位（敗者側決勝敗者）・4位（敗者側準決勝敗者）
 * 2. 敗退ラウンドが遅い順
 * 3. 同ラウンド敗退者タイブレーク:
 *    (a) 実戦勝利数（BYE除く）が多い順
 *    (b) ソルコフ（対戦相手の実戦勝利数合計）が大きい順
 *    (c) 直接対決の結果
 *    (d) 順位決定戦(PO)の結果 -> なければシード順（暫定 + 決定戦追加ボタン表示）
 */
export function computeCompleteRankings(state: TournamentState): PlayerRankingRow[] {
  const { players, matches, wbRounds, lbRounds } = state;
  if (players.length === 0) return [];

  const playersById = new Map(players.map((p) => [p.id, p]));

  interface Stats {
    player: Player;
    actualWins: number;
    actualLosses: number;
    byeWins: number;
    opponents: string[]; // 実戦対戦相手ID
    history: MatchHistoryItem[];
    isEliminated: boolean;
    eliminatedOrder: number;
    eliminatedLabel: string;
    fixedRank: number | null; // 1=優勝, 2=準優勝, 3=LB決敗者, 4=LB準敗者
    activeScore: number;      // 勝ち残り中の進捗比較値
    activeLabel: string;
  }

  const statsMap = new Map<string, Stats>();
  for (const p of players) {
    statsMap.set(p.id, {
      player: p,
      actualWins: 0,
      actualLosses: 0,
      byeWins: 0,
      opponents: [],
      history: [],
      isEliminated: false,
      eliminatedOrder: -1,
      eliminatedLabel: '',
      fixedRank: null,
      activeScore: 1,
      activeLabel: '勝ち残り',
    });
  }

  // 直接対決の勝敗記録（キー: "winnerId::loserId"）
  const h2hWins = new Map<string, number>();
  const addH2H = (w: string, l: string) => {
    const key = `${w}::${l}`;
    h2hWins.set(key, (h2hWins.get(key) ?? 0) + 1);
  };

  // 順位決定戦(PO)の最新完了結果
  const poResults = new Map<string, string>(); // sortedPairKey -> winnerId

  const lbFinalId = lbRounds >= 1 ? `LB-R${lbRounds}-M1` : null;
  const lbSemiId = lbRounds >= 2 ? `LB-R${lbRounds - 1}-M1` : null;
  const gf1 = matches.find((m) => m.id === 'GF-1');
  const gf2 = matches.find((m) => m.id === 'GF-2');

  const sortedMatches = [...matches].sort((a, b) => {
    const tA = a.completedAt ?? a.orderInBracket;
    const tB = b.completedAt ?? b.orderInBracket;
    return tA - tB;
  });

  for (const m of sortedMatches) {
    if (m.status !== 'completed') continue;

    if (m.isBye) {
      if (m.winner && m.winner !== BYE_PLAYER_ID) {
        const s = statsMap.get(m.winner);
        if (s) s.byeWins++;
      }
      continue;
    }

    if (!m.winner || !m.loser || m.winner === BYE_PLAYER_ID || m.loser === BYE_PLAYER_ID) continue;

    const wStat = statsMap.get(m.winner);
    const lStat = statsMap.get(m.loser);
    if (!wStat || !lStat) continue;

    if (m.bracket === 'PO') {
      const pairKey = [m.winner, m.loser].sort().join('::');
      poResults.set(pairKey, m.winner);
      wStat.history.push({
        matchId: m.id,
        roundLabel: '順位決定戦',
        opponentId: m.loser,
        opponentName: lStat.player.name,
        result: 'win',
        isPlayoff: true,
      });
      lStat.history.push({
        matchId: m.id,
        roundLabel: '順位決定戦',
        opponentId: m.winner,
        opponentName: wStat.player.name,
        result: 'loss',
        isPlayoff: true,
      });
      continue;
    }

    // 通常の実戦（WB / LB / GF）
    wStat.actualWins++;
    lStat.actualLosses++;
    wStat.opponents.push(m.loser);
    lStat.opponents.push(m.winner);
    addH2H(m.winner, m.loser);

    wStat.history.push({
      matchId: m.id,
      roundLabel: m.roundLabel,
      opponentId: m.loser,
      opponentName: lStat.player.name,
      result: 'win',
    });
    lStat.history.push({
      matchId: m.id,
      roundLabel: m.roundLabel,
      opponentId: m.winner,
      opponentName: wStat.player.name,
      result: 'loss',
    });

    if (m.bracket === 'LB') {
      lStat.isEliminated = true;
      lStat.eliminatedOrder = m.eliminatedOrder;
      lStat.eliminatedLabel = `${m.roundLabel} 敗退`;
      if (m.id === lbFinalId) lStat.fixedRank = 3;
      if (m.id === lbSemiId && lbRounds >= 2) lStat.fixedRank = 4;
    }
  }

  // GF最終結果による1位・2位確定
  const finalDecidingMatch =
    gf2 && gf2.status === 'completed' && !gf2.isBye
      ? gf2
      : gf1 && gf1.status === 'completed' && !gf1.isBye && gf2?.status !== 'ready' && gf2?.status !== 'in_progress'
      ? gf1
      : null;

  if (finalDecidingMatch && finalDecidingMatch.winner && finalDecidingMatch.loser) {
    const champ = statsMap.get(finalDecidingMatch.winner);
    const runner = statsMap.get(finalDecidingMatch.loser);
    if (champ) {
      champ.fixedRank = 1;
      champ.isEliminated = false;
      champ.activeLabel = '優勝';
    }
    if (runner) {
      runner.fixedRank = 2;
      runner.isEliminated = true;
      runner.eliminatedOrder = lbRounds + 10;
      runner.eliminatedLabel = '決勝 敗退';
    }
  }

  // 勝ち残り中選手の現在地ラベル更新
  for (const m of matches) {
    if (m.status === 'completed' || m.status === 'skipped') continue;
    for (const pid of [m.slotA, m.slotB]) {
      if (!pid || pid === BYE_PLAYER_ID) continue;
      const st = statsMap.get(pid);
      if (!st || st.isEliminated || st.fixedRank !== null) continue;
      const score =
        m.bracket === 'GF'
          ? 1000
          : m.bracket === 'WB'
          ? 500 + m.round * 10
          : 100 + m.round * 10;
      if (score > st.activeScore) {
        st.activeScore = score;
        st.activeLabel =
          m.status === 'in_progress'
            ? `${m.roundLabel} 対局中`
            : m.status === 'ready'
            ? `${m.roundLabel} 対局前`
            : `${m.roundLabel} 待機`;
      }
    }
  }

  // ソルコフ値計算（対戦相手の実戦勝利数合計）
  const solkoffMap = new Map<string, number>();
  for (const [pid, st] of statsMap.entries()) {
    const solkoff = st.opponents.reduce(
      (sum, oppId) => sum + (statsMap.get(oppId)?.actualWins ?? 0),
      0
    );
    solkoffMap.set(pid, solkoff);
  }

  // 2選手間の厳密比較関数
  const getH2HDiff = (aId: string, bId: string) =>
    (h2hWins.get(`${aId}::${bId}`) ?? 0) - (h2hWins.get(`${bId}::${aId}`) ?? 0);

  const getPOWinner = (aId: string, bId: string) => {
    const key = [aId, bId].sort().join('::');
    return poResults.get(key) ?? null;
  };

  const allStats = Array.from(statsMap.values());

  // ソート（同率を一切残さない）
  allStats.sort((a, b) => {
    // 1. 確定順位（1位〜4位）
    const rankGroup = (s: Stats) => {
      if (s.fixedRank === 1) return 0;
      if (s.fixedRank === 2) return 1;
      if (!s.isEliminated) return 2; // 勝ち残り中
      if (s.fixedRank === 3) return 3;
      if (s.fixedRank === 4) return 4;
      return 5; // 5位以下敗退
    };
    const gDiff = rankGroup(a) - rankGroup(b);
    if (gDiff !== 0) return gDiff;

    // 勝ち残り同士
    if (!a.isEliminated && !b.isEliminated) {
      if (b.activeScore !== a.activeScore) return b.activeScore - a.activeScore;
      if (b.actualWins !== a.actualWins) return b.actualWins - a.actualWins;
      const sDiff = (solkoffMap.get(b.player.id) ?? 0) - (solkoffMap.get(a.player.id) ?? 0);
      if (sDiff !== 0) return sDiff;
      return a.player.seed - b.player.seed;
    }

    // 敗退ラウンドが遅い順
    if (b.eliminatedOrder !== a.eliminatedOrder) {
      return b.eliminatedOrder - a.eliminatedOrder;
    }

    // (a) 実戦勝利数が多い順
    if (b.actualWins !== a.actualWins) return b.actualWins - a.actualWins;

    // (b) ソルコフが大きい順
    const solkoffA = solkoffMap.get(a.player.id) ?? 0;
    const solkoffB = solkoffMap.get(b.player.id) ?? 0;
    if (solkoffB !== solkoffA) return solkoffB - solkoffA;

    // (c) 直接対決
    const h2h = getH2HDiff(a.player.id, b.player.id);
    if (h2h !== 0) return h2h > 0 ? -1 : 1;

    // (d) 順位決定戦 (PO)
    const poWinner = getPOWinner(a.player.id, b.player.id);
    if (poWinner === a.player.id) return -1;
    if (poWinner === b.player.id) return 1;

    // 最終フォールバック: シード順
    return a.player.seed - b.player.seed;
  });

  // 各行に決着理由と決定戦追加ボタンの候補を付与
  const rows: PlayerRankingRow[] = allStats.map((st, idx) => {
    const rank = idx + 1;
    const solkoff = solkoffMap.get(st.player.id) ?? 0;

    let statusLabel = st.activeLabel;
    if (st.fixedRank === 1) statusLabel = '優勝';
    else if (st.fixedRank === 2) statusLabel = '準優勝';
    else if (st.fixedRank === 3) statusLabel = '第3位（敗者側決勝敗退）';
    else if (st.fixedRank === 4) statusLabel = '第4位（敗者側準決勝敗退）';
    else if (st.isEliminated) statusLabel = '敗退';
    else if (wbRounds === 0 && !st.isEliminated) statusLabel = '進行中';

    let tieBreakReason = st.fixedRank !== null ? '順位確定' : !st.isEliminated ? '進行中' : '敗退ラウンド';
    let playoffCandidateId: string | undefined;
    let playoffCandidateName: string | undefined;

    if (st.isEliminated && st.fixedRank === null) {
      // 隣接する同敗退ラウンドの選手と比較して決着理由を表示
      const sameRoundNeighbors = allStats.filter(
        (other) =>
          other.player.id !== st.player.id &&
          other.isEliminated &&
          other.fixedRank === null &&
          other.eliminatedOrder === st.eliminatedOrder
      );
      if (sameRoundNeighbors.length > 0) {
        // 直下または直上で完全同条件の相手を検出
        const prev = idx > 0 ? allStats[idx - 1] : null;
        const next = idx < allStats.length - 1 ? allStats[idx + 1] : null;
        const compareNeighbor = (other: Stats | null) => {
          if (!other || !other.isEliminated || other.fixedRank !== null) return null;
          if (other.eliminatedOrder !== st.eliminatedOrder) return null;
          if (other.actualWins !== st.actualWins) return 'wins';
          if ((solkoffMap.get(other.player.id) ?? 0) !== solkoff) return 'solkoff';
          if (getH2HDiff(st.player.id, other.player.id) !== 0) return 'h2h';
          if (getPOWinner(st.player.id, other.player.id) !== null) return 'po';
          return 'seed';
        };

        const rNext = compareNeighbor(next);
        const rPrev = compareNeighbor(prev);

        if (rNext === 'seed' && next) {
          tieBreakReason = 'シード順（同値）';
          playoffCandidateId = next.player.id;
          playoffCandidateName = next.player.name;
        } else if (rPrev === 'seed') {
          tieBreakReason = 'シード順（同値）';
        } else if (rNext === 'po' || rPrev === 'po') {
          tieBreakReason = '順位決定戦';
        } else if (rNext === 'h2h' || rPrev === 'h2h') {
          tieBreakReason = '直接対決';
        } else if (rNext === 'solkoff' || rPrev === 'solkoff') {
          tieBreakReason = 'ソルコフ';
        } else if (rNext === 'wins' || rPrev === 'wins') {
          tieBreakReason = '実戦勝利数';
        }
      }
    }

    return {
      rank,
      player: st.player,
      statusLabel,
      eliminatedLabel: st.isEliminated ? st.eliminatedLabel : st.activeLabel,
      isEliminated: st.isEliminated,
      actualWins: st.actualWins,
      actualLosses: st.actualLosses,
      byeWins: st.byeWins,
      solkoff,
      history: st.history,
      tieBreakReason,
      playoffCandidateId,
      playoffCandidateName,
    };
  });

  // 順位確認用（unused var回避）
  void playersById;

  return rows;
}

/**
 * 順位決定戦（PO）を1局追加する
 */
export function createPlayoffMatch(
  existingMatches: Match[],
  playerAId: string,
  playerBId: string,
  roundLabel = '順位決定戦'
): Match {
  const poCount = existingMatches.filter((m) => m.bracket === 'PO').length;
  return {
    id: `PO-${poCount + 1}`,
    code: `決${poCount + 1}`,
    bracket: 'PO',
    round: poCount + 1,
    roundLabel: `${roundLabel} #${poCount + 1}`,
    matchIndex: poCount,
    orderInBracket: 10000 + poCount,
    nextWinner: null,
    nextLoser: null,
    eliminatedOrder: 0,
    manualWinner: null,
    startedAt: null,
    completedAt: null,
    senteSide: null,
    playoffPlayerA: playerAId,
    playoffPlayerB: playerBId,
    slotA: playerAId,
    slotB: playerBId,
    isBye: false,
    status: 'ready',
    winner: null,
    loser: null,
  };
}

/**
 * Excelで文字化けしないUTF-8 BOM付きCSVを生成してダウンロードする
 */
export function downloadRankingsCSV(title: string, rows: PlayerRankingRow[]): void {
  const escapeCSV = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const headers = [
    '順位',
    'シード',
    '氏名',
    '状態',
    '勝敗（実戦）',
    '実戦勝',
    '実戦敗',
    '不戦勝',
    '敗退ラウンド / 現在地',
    'ソルコフ値',
    '順位決定根拠',
    '対戦履歴',
  ];

  const lines = [headers.map(escapeCSV).join(',')];

  for (const r of rows) {
    const historyStr = r.history
      .map((h) => `${h.result === 'win' ? '○' : '●'}${h.opponentName}(${h.roundLabel})`)
      .join(' / ');
    lines.push(
      [
        r.rank,
        r.player.seed,
        r.player.name,
        r.statusLabel,
        `${r.actualWins}勝${r.actualLosses}敗`,
        r.actualWins,
        r.actualLosses,
        r.byeWins,
        r.eliminatedLabel,
        r.solkoff,
        r.tieBreakReason,
        historyStr,
      ]
        .map(escapeCSV)
        .join(',')
    );
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTitle = title.replace(/[^\w\u3040-\u30ff\u4e00-\u9faf\-]+/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${safeTitle}_最終順位_${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * JSONバックアップ保存
 */
export function downloadBackupJSON(state: TournamentState): void {
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTitle = state.settings.title.replace(/[^\w\u3040-\u30ff\u4e00-\u9faf\-]+/g, '_');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  a.href = url;
  a.download = `${safeTitle}_バックアップ_${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * JSONバックアップ読込バリデーション
 */
export function parseBackupJSON(text: string): TournamentState {
  const parsed = JSON.parse(text) as Partial<TournamentState>;
  if (
    !parsed ||
    !Array.isArray(parsed.players) ||
    !Array.isArray(parsed.matches) ||
    !parsed.settings
  ) {
    throw new Error('有効なバックアップJSONファイルではありません');
  }
  const settings: TournamentSettings = {
    ...createDefaultSettings(),
    ...parsed.settings,
  };
  const recomputed = recomputeMatches(parsed.matches, settings);
  return {
    version: STATE_VERSION,
    rawInputText: parsed.rawInputText ?? parsed.players.map((p) => p.name).join('\n'),
    players: parsed.players,
    bracketSize: parsed.bracketSize ?? getNextPowerOfTwo(Math.max(2, parsed.players.length)),
    wbRounds: parsed.wbRounds ?? 0,
    lbRounds: parsed.lbRounds ?? 0,
    matches: recomputed,
    settings,
    isStarted: Boolean(parsed.isStarted),
    history: Array.isArray(parsed.history) ? parsed.history.slice(-30) : [],
    lastUpdatedAt: Date.now(),
  };
}

export function formatTimeHHMM(epochMs: number | null): string {
  if (!epochMs) return '--:--';
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatElapsedMMSS(startedAtMs: number | null, nowMs: number): string {
  if (!startedAtMs) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
}

export function formatMinutesAsHourMin(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}分`;
  return `${h}時間${String(rem).padStart(2, '0')}分`;
}
