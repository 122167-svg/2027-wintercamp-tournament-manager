import { useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { BYE_PLAYER_ID, Match, Player, TournamentState } from '../types/tournament';
import { formatElapsedMMSS, getPlayerName } from '../utils/tournamentEngine';

interface BracketViewProps {
  state: TournamentState;
  nowMs: number;
  onOpenMatchModal?: (match: Match) => void;
  readOnly?: boolean;
}

interface PositionedMatch {
  match: Match;
  x: number;
  y: number; // center Y of the card
}

const CARD_W = 196;
const CARD_H = 58;
const COL_GAP = 48;
const ROW_UNIT = 78;

function buildSectionLayout(
  rounds: Match[][],
  isLosersBracket: boolean
): {
  positions: PositionedMatch[];
  roundHeaders: Array<{ x: number; label: string }>;
  width: number;
  height: number;
  connectors: Array<{ from: PositionedMatch; to: PositionedMatch }>;
} {
  const positions: PositionedMatch[] = [];
  const posById = new Map<string, PositionedMatch>();
  const roundHeaders: Array<{ x: number; label: string }> = [];

  if (rounds.length === 0) {
    return { positions: [], roundHeaders: [], width: 0, height: 0, connectors: [] };
  }

  const firstCount = rounds[0].length;
  const totalHeight = Math.max(firstCount * ROW_UNIT + 56, 160);
  const topOffset = 40;

  rounds.forEach((matchesInRound, rIdx) => {
    const x = rIdx * (CARD_W + COL_GAP) + 16;
    roundHeaders.push({
      x,
      label: matchesInRound[0]?.roundLabel ?? `${rIdx + 1}回戦`,
    });

    if (rIdx === 0) {
      matchesInRound.forEach((match, i) => {
        const y = topOffset + i * ROW_UNIT + ROW_UNIT / 2;
        const p = { match, x, y };
        positions.push(p);
        posById.set(match.id, p);
      });
    } else if (!isLosersBracket) {
      // 勝者側: 前ラウンド2試合の中間Yに配置
      matchesInRound.forEach((match, i) => {
        const p1 = posById.get(rounds[rIdx - 1][i * 2]?.id ?? '');
        const p2 = posById.get(rounds[rIdx - 1][i * 2 + 1]?.id ?? '');
        const y =
          p1 && p2 ? (p1.y + p2.y) / 2 : topOffset + i * ROW_UNIT + ROW_UNIT / 2;
        const p = { match, x, y };
        positions.push(p);
        posById.set(match.id, p);
      });
    } else {
      // 敗者側: 偶数ラウンドは直前と同じ高さ、奇数ラウンドは前2試合の中間Y
      const sameCountAsPrev = matchesInRound.length === rounds[rIdx - 1].length;
      matchesInRound.forEach((match, i) => {
        let y: number;
        if (sameCountAsPrev) {
          y = posById.get(rounds[rIdx - 1][i]?.id ?? '')?.y ?? topOffset + i * ROW_UNIT + ROW_UNIT / 2;
        } else {
          const p1 = posById.get(rounds[rIdx - 1][i * 2]?.id ?? '');
          const p2 = posById.get(rounds[rIdx - 1][i * 2 + 1]?.id ?? '');
          y =
            p1 && p2 ? (p1.y + p2.y) / 2 : topOffset + i * ROW_UNIT + ROW_UNIT / 2;
        }
        const p = { match, x, y };
        positions.push(p);
        posById.set(match.id, p);
      });
    }
  });

  const connectors: Array<{ from: PositionedMatch; to: PositionedMatch }> = [];
  for (const pm of positions) {
    if (pm.match.nextWinner) {
      const target = posById.get(pm.match.nextWinner.matchId);
      if (target) {
        connectors.push({ from: pm, to: target });
      }
    }
  }

  const width = rounds.length * (CARD_W + COL_GAP) + 32;
  return { positions, roundHeaders, width, height: totalHeight, connectors };
}

export function BracketView({
  state,
  nowMs,
  onOpenMatchModal,
  readOnly = false,
}: BracketViewProps) {
  const [zoom, setZoom] = useState(1);
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'WB' | 'LB'>('ALL');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const playersById = useMemo(
    () => new Map<string, Player>(state.players.map((p) => [p.id, p])),
    [state.players]
  );

  // 未確定スロットの供給元コード（例: "W2-1敗"）を引く
  const feederHintMap = useMemo(() => {
    const hints = new Map<string, { a?: string; b?: string }>();
    for (const m of state.matches) {
      if (m.nextWinner) {
        const entry = hints.get(m.nextWinner.matchId) ?? {};
        entry[m.nextWinner.slot] = `${m.code}勝`;
        hints.set(m.nextWinner.matchId, entry);
      }
      if (m.nextLoser) {
        const entry = hints.get(m.nextLoser.matchId) ?? {};
        entry[m.nextLoser.slot] = `${m.code}敗`;
        hints.set(m.nextLoser.matchId, entry);
      }
    }
    return hints;
  }, [state.matches]);

  const wbRoundsData = useMemo(() => {
    const groups: Match[][] = [];
    for (let r = 1; r <= state.wbRounds; r++) {
      groups.push(
        state.matches
          .filter((m) => m.bracket === 'WB' && m.round === r)
          .sort((a, b) => a.matchIndex - b.matchIndex)
      );
    }
    return groups;
  }, [state.matches, state.wbRounds]);

  const lbRoundsData = useMemo(() => {
    const groups: Match[][] = [];
    for (let r = 1; r <= state.lbRounds; r++) {
      groups.push(
        state.matches
          .filter((m) => m.bracket === 'LB' && m.round === r)
          .sort((a, b) => a.matchIndex - b.matchIndex)
      );
    }
    return groups;
  }, [state.matches, state.lbRounds]);

  const gfMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.bracket === 'GF' && (m.id === 'GF-1' || m.status !== 'skipped'))
        .sort((a, b) => a.round - b.round),
    [state.matches]
  );

  const poMatches = useMemo(
    () => state.matches.filter((m) => m.bracket === 'PO').sort((a, b) => a.round - b.round),
    [state.matches]
  );

  const wbLayout = useMemo(() => buildSectionLayout(wbRoundsData, false), [wbRoundsData]);
  const lbLayout = useMemo(() => buildSectionLayout(lbRoundsData, true), [lbRoundsData]);

  const handleFitWidth = () => {
    const containerW = containerRef.current?.clientWidth ?? 1100;
    const maxNeededW = Math.max(wbLayout.width + 240, lbLayout.width, 600);
    const next = Math.max(0.45, Math.min(1.1, Math.floor(((containerW - 32) / maxNeededW) * 100) / 100));
    setZoom(next);
  };

  const renderMatchCard = (m: Match, style?: React.CSSProperties) => {
    const hints = feederHintMap.get(m.id);
    const isCompleted = m.status === 'completed' && !m.isBye;
    const isInProgress = m.status === 'in_progress';
    const isReady = m.status === 'ready';

    const borderClass = isInProgress
      ? 'border-amber-400 bg-amber-50/70'
      : isReady
      ? 'border-emerald-400 bg-emerald-50/50'
      : m.isBye
      ? 'border-slate-200 bg-slate-50/80 opacity-70'
      : isCompleted
      ? 'border-slate-300 bg-white'
      : 'border-slate-200 bg-white/80';

    const interactive = !readOnly && Boolean(onOpenMatchModal) && m.status !== 'skipped';

    const slotLabel = (slotId: string | null, side: 'a' | 'b') => {
      if (slotId === BYE_PLAYER_ID) return '不戦勝';
      if (slotId) return getPlayerName(playersById, slotId);
      return hints?.[side] ?? '未定';
    };

    const isWinnerA = isCompleted && m.winner === m.slotA;
    const isWinnerB = isCompleted && m.winner === m.slotB;

    return (
      <div
        key={m.id}
        style={{ width: CARD_W, height: CARD_H, ...style }}
        onClick={() => interactive && onOpenMatchModal?.(m)}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        onKeyDown={(e) => {
          if (interactive && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpenMatchModal?.(m);
          }
        }}
        className={`flex flex-col justify-between overflow-hidden rounded-lg border text-xs transition-colors ${borderClass} ${
          interactive ? 'cursor-pointer hover:border-[#1E3A5F] hover:shadow-sm' : ''
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100/90 px-2 py-0.5 text-[10px] text-slate-500">
          <span className="font-mono font-medium">{m.code}</span>
          <span className="tabular-nums">
            {isInProgress
              ? `対局中 ${formatElapsedMMSS(m.startedAt, nowMs)}`
              : isReady
              ? '対局可能'
              : m.isBye
              ? 'BYE'
              : isCompleted
              ? '終了'
              : ''}
          </span>
        </div>

        <div className="divide-y divide-slate-100 flex-1 flex flex-col justify-center">
          <div
            className={`flex items-center justify-between px-2 py-0.5 leading-tight ${
              isWinnerA
                ? 'bg-emerald-50/80 font-bold text-slate-900'
                : m.slotA && m.slotA !== BYE_PLAYER_ID
                ? 'text-slate-800'
                : 'text-slate-400'
            }`}
          >
            <span className="truncate">
              {m.slotA && m.slotA !== BYE_PLAYER_ID && playersById.get(m.slotA) && (
                <span className="mr-1 font-mono text-[10px] text-slate-400">
                  {playersById.get(m.slotA)!.seed}
                </span>
              )}
              {slotLabel(m.slotA, 'a')}
            </span>
            {isWinnerA && <span className="ml-1 shrink-0 text-[10px] text-emerald-700">勝</span>}
          </div>

          <div
            className={`flex items-center justify-between px-2 py-0.5 leading-tight ${
              isWinnerB
                ? 'bg-emerald-50/80 font-bold text-slate-900'
                : m.slotB && m.slotB !== BYE_PLAYER_ID
                ? 'text-slate-800'
                : 'text-slate-400'
            }`}
          >
            <span className="truncate">
              {m.slotB && m.slotB !== BYE_PLAYER_ID && playersById.get(m.slotB) && (
                <span className="mr-1 font-mono text-[10px] text-slate-400">
                  {playersById.get(m.slotB)!.seed}
                </span>
              )}
              {slotLabel(m.slotB, 'b')}
            </span>
            {isWinnerB && <span className="ml-1 shrink-0 text-[10px] text-emerald-700">勝</span>}
          </div>
        </div>
      </div>
    );
  };

  if (!state.isStarted) {
    return (
      <div className="mx-auto max-w-[900px] px-4 py-16 text-center text-sm text-slate-600">
        トーナメントを生成すると、ここに勝者側・敗者側のブラケット図が表示されます。
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
            {([
              { id: 'ALL', label: '全体' },
              { id: 'WB', label: '勝者側のみ' },
              { id: 'LB', label: '敗者側のみ' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSectionFilter(opt.id)}
                className={`rounded-md px-3 py-1 transition-colors whitespace-nowrap ${
                  sectionFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-emerald-400 bg-emerald-50" />
              対局可能
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-amber-400 bg-amber-50" />
              対局中
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-300 bg-white" />
              完了/待機
            </span>
            {!readOnly && (
              <span className="hidden text-slate-400 sm:inline">
                （各カードをクリックして開始・勝者修正が可能）
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 tabular-nums">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.1) * 100) / 100))}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
            aria-label="縮小"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 text-center font-mono text-xs font-medium text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 100) / 100))}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
            aria-label="拡大"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="ml-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            100%
          </button>
          <button
            type="button"
            onClick={handleFitWidth}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Maximize2 className="h-3 w-3" />
            <span>幅に合わせる</span>
          </button>
        </div>
      </div>

      {/* Scrollable zoomable canvas */}
      <div
        ref={containerRef}
        className="bracket-scroll overflow-auto rounded-xl border border-slate-200 bg-white p-5"
        style={{ maxHeight: readOnly ? 'calc(100vh - 180px)' : 'calc(100vh - 230px)' }}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            width: Math.max(wbLayout.width + 260, lbLayout.width + 40),
          }}
        >
          {/* Winners Bracket + Grand Final */}
          {(sectionFilter === 'ALL' || sectionFilter === 'WB') && (
            <section className="mb-10">
              <div className="mb-2 flex items-center gap-3">
                <h2 className="text-sm font-bold text-[#1E3A5F]">
                  勝者側ブラケット（Winners Bracket）
                </h2>
                <span className="text-xs text-slate-400">
                  ※負けると敗者側ブラケットへ進みます
                </span>
              </div>

              <div className="flex items-start gap-6">
                <div
                  className="relative shrink-0"
                  style={{ width: wbLayout.width, height: wbLayout.height }}
                >
                  {/* Round labels */}
                  {wbLayout.roundHeaders.map((rh) => (
                    <div
                      key={rh.label}
                      className="absolute top-1 text-xs font-semibold text-slate-500 whitespace-nowrap"
                      style={{ left: rh.x, width: CARD_W }}
                    >
                      {rh.label}
                    </div>
                  ))}

                  {/* SVG Connectors */}
                  <svg
                    className="pointer-events-none absolute inset-0"
                    width={wbLayout.width}
                    height={wbLayout.height}
                  >
                    {wbLayout.connectors.map(({ from, to }) => {
                      const x1 = from.x + CARD_W;
                      const y1 = from.y;
                      const x2 = to.x;
                      const y2 = to.y;
                      const midX = x1 + (x2 - x1) / 2;
                      return (
                        <path
                          key={`${from.match.id}->${to.match.id}`}
                          d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                          fill="none"
                          stroke="#CBD5E1"
                          strokeWidth="1.5"
                        />
                      );
                    })}
                  </svg>

                  {/* Match Cards */}
                  {wbLayout.positions.map((pm) =>
                    renderMatchCard(pm.match, {
                      position: 'absolute',
                      left: pm.x,
                      top: pm.y - CARD_H / 2,
                    })
                  )}
                </div>

                {/* Grand Final Box */}
                <div className="shrink-0 pt-10">
                  <div className="mb-2 text-xs font-bold text-slate-800">
                    グランドファイナル（決勝）
                  </div>
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    {gfMatches.map((m) => (
                      <div key={m.id}>
                        <div className="mb-1 text-[11px] font-medium text-slate-600">
                          {m.roundLabel}
                        </div>
                        {renderMatchCard(m)}
                      </div>
                    ))}
                    <div className="text-[11px] text-slate-500">
                      {state.settings.enableGrandFinalReset
                        ? '設定：リセット戦あり'
                        : '設定：リセット戦なし（一発決勝）'}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Losers Bracket */}
          {state.lbRounds > 0 && (sectionFilter === 'ALL' || sectionFilter === 'LB') && (
            <section className="border-t border-slate-200 pt-6">
              <div className="mb-2 flex items-center gap-3">
                <h2 className="text-sm font-bold text-slate-800">
                  敗者側ブラケット（Losers Bracket）
                </h2>
                <span className="text-xs text-slate-400">
                  ※負けると敗退（最終順位確定）· 各カードの「W2-1敗」等は勝者側からの合流元
                </span>
              </div>

              <div
                className="relative"
                style={{ width: lbLayout.width, height: lbLayout.height }}
              >
                {lbLayout.roundHeaders.map((rh) => (
                  <div
                    key={rh.label}
                    className="absolute top-1 text-xs font-semibold text-slate-500 whitespace-nowrap"
                    style={{ left: rh.x, width: CARD_W }}
                  >
                    {rh.label}
                  </div>
                ))}

                <svg
                  className="pointer-events-none absolute inset-0"
                  width={lbLayout.width}
                  height={lbLayout.height}
                >
                  {lbLayout.connectors.map(({ from, to }) => {
                    const x1 = from.x + CARD_W;
                    const y1 = from.y;
                    const x2 = to.x;
                    const y2 = to.y;
                    const midX = x1 + (x2 - x1) / 2;
                    return (
                      <path
                        key={`${from.match.id}->${to.match.id}`}
                        d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                        fill="none"
                        stroke="#CBD5E1"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                </svg>

                {lbLayout.positions.map((pm) =>
                  renderMatchCard(pm.match, {
                    position: 'absolute',
                    left: pm.x,
                    top: pm.y - CARD_H / 2,
                  })
                )}
              </div>
            </section>
          )}

          {/* Playoff matches if any */}
          {poMatches.length > 0 && (
            <section className="mt-8 border-t border-slate-200 pt-6">
              <h2 className="mb-3 text-sm font-bold text-slate-800">順位決定戦</h2>
              <div className="flex flex-wrap gap-4">
                {poMatches.map((m) => (
                  <div key={m.id}>{renderMatchCard(m)}</div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
