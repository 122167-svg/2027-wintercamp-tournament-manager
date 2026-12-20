import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Edit3,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Trophy,
} from 'lucide-react';
import {
  BYE_PLAYER_ID,
  Match,
  Player,
  TournamentState,
} from '../types/tournament';
import {
  buildWaitingForecasts,
  formatElapsedMMSS,
  formatTimeHHMM,
  getPlayerName,
} from '../utils/tournamentEngine';

interface DashboardViewProps {
  state: TournamentState;
  nowMs: number;
  onStartMatch: (matchId: string) => void;
  onCancelStart: (matchId: string) => void;
  onRecordWinner: (matchId: string, winnerId: string) => void;
  onToggleSente: (matchId: string, side: 'a' | 'b' | null) => void;
  onRandomizeSente: (matchId: string) => void;
  onRandomizeAllReadySente: () => void;
  onOpenMatchModal: (match: Match) => void;
  onGoToSetup: () => void;
  onGoToRankings: () => void;
}

export function DashboardView({
  state,
  nowMs,
  onStartMatch,
  onCancelStart,
  onRecordWinner,
  onToggleSente,
  onRandomizeSente,
  onRandomizeAllReadySente,
  onOpenMatchModal,
  onGoToSetup,
  onGoToRankings,
}: DashboardViewProps) {
  const [query, setQuery] = useState('');
  const [bracketFilter, setBracketFilter] = useState<'ALL' | 'WB' | 'LB' | 'GF'>('ALL');
  const [showAllCompleted, setShowAllCompleted] = useState(false);

  const playersById = useMemo(
    () => new Map<string, Player>(state.players.map((p) => [p.id, p])),
    [state.players]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const matchesSearch = (m: Match) => {
    if (bracketFilter !== 'ALL') {
      if (bracketFilter === 'GF' && m.bracket !== 'GF' && m.bracket !== 'PO') return false;
      if (bracketFilter !== 'GF' && m.bracket !== bracketFilter) return false;
    }
    if (!normalizedQuery) return true;
    const aName = getPlayerName(playersById, m.slotA).toLowerCase();
    const bName = getPlayerName(playersById, m.slotB).toLowerCase();
    return (
      aName.includes(normalizedQuery) ||
      bName.includes(normalizedQuery) ||
      m.roundLabel.toLowerCase().includes(normalizedQuery) ||
      m.code.toLowerCase().includes(normalizedQuery)
    );
  };

  const readyMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.status === 'ready' && !m.isBye && matchesSearch(m))
        .sort((a, b) => {
          // 決勝/決定戦/勝者側序盤を優先しつつ見やすく整列
          const p = (m: Match) =>
            m.bracket === 'GF' ? 0 : m.bracket === 'PO' ? 1 : m.bracket === 'WB' ? 2 : 3;
          const diff = p(a) - p(b);
          if (diff !== 0) return diff;
          if (a.round !== b.round) return a.round - b.round;
          return a.matchIndex - b.matchIndex;
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.matches, normalizedQuery, bracketFilter, playersById]
  );

  const inProgressMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.status === 'in_progress' && !m.isBye && matchesSearch(m))
        .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0)), // 長引いている対局を上部に
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.matches, normalizedQuery, bracketFilter, playersById]
  );

  const waitingForecasts = useMemo(() => {
    const all = buildWaitingForecasts(state.matches, state.players);
    return all.filter((item) => {
      if (bracketFilter !== 'ALL') {
        if (bracketFilter === 'GF' && item.match.bracket !== 'GF') return false;
        if (bracketFilter !== 'GF' && item.match.bracket !== bracketFilter) return false;
      }
      if (!normalizedQuery) return true;
      return (
        item.player.name.toLowerCase().includes(normalizedQuery) ||
        item.opponentDescription.toLowerCase().includes(normalizedQuery) ||
        item.match.roundLabel.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [state.matches, state.players, normalizedQuery, bracketFilter]);

  const completedMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.status === 'completed' && !m.isBye && matchesSearch(m))
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.matches, normalizedQuery, bracketFilter, playersById]
  );

  if (!state.isStarted) {
    return (
      <div className="mx-auto max-w-[900px] px-4 py-16 text-center sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white px-8 py-14">
          <h1 className="text-xl font-bold text-slate-900">まだトーナメントが作成されていません</h1>
          <p className="mt-2 text-sm text-slate-600">
            まずは「エントリー・設定」画面で参加者を貼り付けて、トーナメントを生成してください。
          </p>
          <button
            type="button"
            onClick={onGoToSetup}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162C49]"
          >
            <span>エントリー・設定を開く</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const allCompleted =
    state.matches.filter((m) => m.status !== 'skipped' && !m.isBye && m.status !== 'completed')
      .length === 0;

  const displayedCompleted = showAllCompleted
    ? completedMatches
    : completedMatches.slice(0, 12);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {allCompleted && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4">
          <div className="flex items-center gap-3">
            <Trophy className="h-5 w-5 text-emerald-700" />
            <div>
              <h2 className="text-sm font-bold text-emerald-900">全対局が完了しました</h2>
              <p className="text-xs text-emerald-800">
                「最終順位」画面で同率なしの完全順位表とCSV出力を確認できます。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToRankings}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
          >
            <span>最終順位表を見る</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="選手名・回戦で絞り込み"
              className="w-56 rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/15"
            />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
            {([
              { id: 'ALL', label: 'すべて' },
              { id: 'WB', label: '勝者側' },
              { id: 'LB', label: '敗者側' },
              { id: 'GF', label: '決勝・決定戦' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBracketFilter(opt.id)}
                className={`rounded-md px-3 py-1 transition-colors whitespace-nowrap ${
                  bracketFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRandomizeAllReadySente}
            disabled={readyMatches.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:text-slate-400 whitespace-nowrap"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>対局可能の先後を一括決定</span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Operations Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Column 1: Ready to Start */}
        <section className="flex flex-col lg:col-span-4">
          <div className="mb-3 flex items-baseline justify-between border-b border-emerald-200 pb-2">
            <h2 className="text-sm font-bold text-emerald-800">
              対局可能（すぐ始められる）
            </h2>
            <span className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
              {readyMatches.length}局
            </span>
          </div>

          {readyMatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-10 text-center text-xs text-slate-500">
              現在、開始待ちの対局はありません
            </div>
          ) : (
            <div className="space-y-3">
              {readyMatches.map((m) => {
                const pA = m.slotA && m.slotA !== BYE_PLAYER_ID ? playersById.get(m.slotA) : null;
                const pB = m.slotB && m.slotB !== BYE_PLAYER_ID ? playersById.get(m.slotB) : null;
                const bracketLabel =
                  m.bracket === 'WB' ? '勝者側' : m.bracket === 'LB' ? '敗者側' : m.bracket === 'GF' ? '決勝' : '決定戦';

                return (
                  <article
                    key={m.id}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 transition-colors hover:border-emerald-300"
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5 font-medium text-emerald-900">
                        <span className="font-mono">{m.code}</span>
                        <span aria-hidden="true" className="text-emerald-300">·</span>
                        <span>{m.roundLabel}</span>
                      </div>
                      <span className="text-[11px] text-slate-500">{bracketLabel}</span>
                    </div>

                    <div className="space-y-1.5 text-sm">
                      {(['a', 'b'] as const).map((side) => {
                        const player = side === 'a' ? pA : pB;
                        const isSente = m.senteSide === side;
                        const isGote = m.senteSide !== null && m.senteSide !== side;
                        return (
                          <div
                            key={side}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-slate-200/80"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {player && (
                                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                  #{player.seed}
                                </span>
                              )}
                              <span className="truncate font-semibold text-slate-900">
                                {player?.name ?? '未定'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onToggleSente(m.id, isSente ? null : side)}
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                isSente
                                  ? 'bg-slate-800 text-white'
                                  : isGote
                                  ? 'border border-slate-300 text-slate-600 hover:bg-slate-100'
                                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                              }`}
                              title="クリックで先手/後手を切り替え"
                            >
                              {isSente ? '先' : isGote ? '後' : '先?'}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartMatch(m.id)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>対局開始</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRandomizeSente(m.id)}
                        className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-50"
                        title="先手・後手をランダム決定"
                        aria-label="先手・後手をランダム決定"
                      >
                        <Shuffle className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMatchModal(m)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap"
                      >
                        結果
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Column 2: In Progress */}
        <section className="flex flex-col lg:col-span-4">
          <div className="mb-3 flex items-baseline justify-between border-b border-amber-200 pb-2">
            <h2 className="text-sm font-bold text-amber-800">
              対局中（勝者タップで確定）
            </h2>
            <span className="font-mono text-sm font-bold text-amber-800 tabular-nums">
              {inProgressMatches.length}局
            </span>
          </div>

          {inProgressMatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-10 text-center text-xs text-slate-500">
              現在、対局中のカードはありません
            </div>
          ) : (
            <div className="space-y-3">
              {inProgressMatches.map((m) => {
                const pA = m.slotA && m.slotA !== BYE_PLAYER_ID ? playersById.get(m.slotA) : null;
                const pB = m.slotB && m.slotB !== BYE_PLAYER_ID ? playersById.get(m.slotB) : null;
                const elapsedMin = m.startedAt ? (nowMs - m.startedAt) / 60000 : 0;
                const isOverdue = elapsedMin >= state.settings.overdueAlertMinutes;
                const isCaution =
                  !isOverdue && elapsedMin >= state.settings.overdueAlertMinutes * 0.75;

                return (
                  <article
                    key={m.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isOverdue
                        ? 'border-red-300 bg-red-50/40'
                        : 'border-amber-200 bg-amber-50/40'
                    }`}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
                      <div className="flex items-center gap-1.5 font-medium text-slate-800">
                        <span className="font-mono">{m.code}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span>{m.roundLabel}</span>
                      </div>

                      <div
                        className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                          isOverdue
                            ? 'text-red-700'
                            : isCaution
                            ? 'text-amber-800'
                            : 'text-amber-700'
                        }`}
                      >
                        {isOverdue ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        <span>{formatElapsedMMSS(m.startedAt, nowMs)}</span>
                        {isOverdue && <span className="font-sans text-[11px]">長引き</span>}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(['a', 'b'] as const).map((side) => {
                        const player = side === 'a' ? pA : pB;
                        const isSente = m.senteSide === side;
                        const isGote = m.senteSide !== null && m.senteSide !== side;
                        if (!player) return null;

                        return (
                          <div key={side} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onRecordWinner(m.id, player.id)}
                              className="flex flex-1 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm transition-colors hover:border-[#1E3A5F] hover:bg-[#1E3A5F] hover:text-white group"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-400 group-hover:text-white/70 tabular-nums">
                                  #{player.seed}
                                </span>
                                {m.senteSide !== null && (
                                  <span
                                    className={`text-[11px] font-medium ${
                                      isSente
                                        ? 'text-slate-800 group-hover:text-white'
                                        : 'text-slate-500 group-hover:text-white/80'
                                    }`}
                                  >
                                    [{isSente ? '先' : isGote ? '後' : ''}]
                                  </span>
                                )}
                                <span className="truncate font-bold">{player.name}</span>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1E3A5F] group-hover:text-white whitespace-nowrap">
                                <Check className="h-3.5 w-3.5" />
                                勝ち
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>開始 {formatTimeHHMM(m.startedAt)}</span>
                      <button
                        type="button"
                        onClick={() => onCancelStart(m.id)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>対局可能へ戻す</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Column 3: Waiting Players & Forecasts */}
        <section className="flex flex-col lg:col-span-4">
          <div className="mb-3 flex items-baseline justify-between border-b border-slate-300 pb-2">
            <h2 className="text-sm font-bold text-slate-700">
              待機中（次の相手待ち）
            </h2>
            <span className="font-mono text-sm font-bold text-slate-700 tabular-nums">
              {waitingForecasts.length}名
            </span>
          </div>

          {waitingForecasts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-10 text-center text-xs text-slate-500">
              現在、対戦相手待ちの選手はいません
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="divide-y divide-slate-100">
                {waitingForecasts.map((item) => (
                  <button
                    key={`${item.match.id}-${item.player.id}`}
                    type="button"
                    onClick={() => onOpenMatchModal(item.match)}
                    className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          #{item.player.seed}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {item.player.name}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        次は <strong className="font-medium text-slate-800">{item.match.roundLabel}</strong>
                        （対 {item.opponentDescription}）
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400">
                      {item.match.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recent Completed Matches (for quick result correction) */}
      <section className="mt-8 border-t border-slate-200 pt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-sm font-bold text-slate-800">直近の完了対局（結果修正）</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              全{completedMatches.length}局
            </span>
          </div>
          {completedMatches.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAllCompleted((v) => !v)}
              className="text-xs font-medium text-[#1E3A5F] hover:underline"
            >
              {showAllCompleted ? '最新12件のみ表示' : `すべて表示（${completedMatches.length}局）`}
            </button>
          )}
        </div>

        {displayedCompleted.length === 0 ? (
          <p className="text-xs text-slate-500">まだ完了した実戦対局はありません。</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 w-20">番号</th>
                  <th className="px-4 py-2.5 w-44">ラウンド</th>
                  <th className="px-4 py-2.5">対戦結果</th>
                  <th className="px-4 py-2.5 w-28 text-right">終了時刻</th>
                  <th className="px-4 py-2.5 w-24 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {displayedCompleted.map((m) => {
                  const winnerName = getPlayerName(playersById, m.winner);
                  const loserName = getPlayerName(playersById, m.loser);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{m.code}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{m.roundLabel}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-slate-900">○ {winnerName}</span>
                        <span className="mx-2 text-xs text-slate-400">vs</span>
                        <span className="text-slate-500">● {loserName}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500">
                        {formatTimeHHMM(m.completedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenMatchModal(m)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>修正</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
