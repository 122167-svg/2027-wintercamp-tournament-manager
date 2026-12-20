import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Maximize, Minimize, Pause, Play } from 'lucide-react';
import { BYE_PLAYER_ID, PaceSummary, Player, TournamentState } from '../types/tournament';
import {
  buildWaitingForecasts,
  computeCompleteRankings,
  formatElapsedMMSS,
  formatTimeHHMM,
} from '../utils/tournamentEngine';
import { BracketView } from './BracketView';

interface MonitorViewProps {
  state: TournamentState;
  pace: PaceSummary;
  nowMs: number;
  onExit: () => void;
}

type MonitorSection = 'live' | 'bracket' | 'rankings';

export function MonitorView({ state, pace, nowMs, onExit }: MonitorViewProps) {
  const [section, setSection] = useState<MonitorSection>('live');
  const [autoRotate, setAutoRotate] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const playersById = useMemo(
    () => new Map<string, Player>(state.players.map((p) => [p.id, p])),
    [state.players]
  );

  const readyMatches = useMemo(
    () => state.matches.filter((m) => m.status === 'ready' && !m.isBye),
    [state.matches]
  );

  const inProgressMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.status === 'in_progress' && !m.isBye)
        .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0)),
    [state.matches]
  );

  const waitingForecasts = useMemo(
    () => buildWaitingForecasts(state.matches, state.players),
    [state.matches, state.players]
  );

  const rankings = useMemo(() => computeCompleteRankings(state), [state]);

  useEffect(() => {
    if (!autoRotate) return;
    const order: MonitorSection[] = ['live', 'bracket', 'rankings'];
    const id = window.setInterval(() => {
      setSection((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 15000);
    return () => window.clearInterval(id);
  }, [autoRotate]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreenがiframe等で制限されている場合は無視
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Large, clean projector header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {state.settings.title}
            </h1>
            <div className="hidden items-center gap-3 text-base text-slate-600 lg:flex tabular-nums">
              <span>
                残り <strong className="font-mono text-xl font-bold text-[#1E3A5F]">{pace.remainingTotal}</strong> 局
              </span>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span>
                予測終了 <strong className="font-mono text-xl font-bold text-slate-900">{formatTimeHHMM(pace.projectedEndMs)}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span className="font-mono text-lg text-slate-500">{formatTimeHHMM(nowMs)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-sm font-medium">
              {([
                { id: 'live', label: 'ライブ対局' },
                { id: 'bracket', label: 'ブラケット' },
                { id: 'rankings', label: '現在の順位' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`rounded-md px-3.5 py-1.5 transition-colors whitespace-nowrap ${
                    section === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                autoRotate
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="15秒ごとに表示画面を自動切替"
            >
              {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>自動切替</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
              aria-label={isFullscreen ? '全画面解除' : '全画面表示'}
              title={isFullscreen ? '全画面解除' : '全画面表示'}
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>運営画面へ</span>
            </button>
          </div>
        </div>
      </header>

      {/* Content */}
      {section === 'live' && (
        <main className="mx-auto max-w-[1600px] px-6 py-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* Ready matches - huge text */}
            <section>
              <div className="mb-4 flex items-baseline justify-between border-b-2 border-emerald-600 pb-2">
                <h2 className="text-2xl font-bold text-emerald-800">
                  今すぐ対局開始（盤へ移動してください）
                </h2>
                <span className="font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                  {readyMatches.length}局
                </span>
              </div>

              {readyMatches.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-lg text-slate-500">
                  現在、呼び出し待ちの対局はありません
                </div>
              ) : (
                <div className="space-y-4">
                  {readyMatches.map((m) => {
                    const pA = m.slotA && m.slotA !== BYE_PLAYER_ID ? playersById.get(m.slotA) : null;
                    const pB = m.slotB && m.slotB !== BYE_PLAYER_ID ? playersById.get(m.slotB) : null;
                    return (
                      <div
                        key={m.id}
                        className="rounded-xl border border-emerald-300 bg-emerald-50/70 px-6 py-5"
                      >
                        <div className="mb-2 text-sm font-semibold text-emerald-800">
                          {m.roundLabel} · {m.code}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-4 text-3xl font-bold text-slate-900">
                          <span>
                            {m.senteSide === 'a' && (
                              <span className="mr-2 text-lg font-semibold text-slate-600">[先]</span>
                            )}
                            {m.senteSide === 'b' && (
                              <span className="mr-2 text-lg font-semibold text-slate-600">[後]</span>
                            )}
                            {pA?.name ?? '未定'}
                          </span>
                          <span className="text-xl font-medium text-slate-400">vs</span>
                          <span>
                            {m.senteSide === 'b' && (
                              <span className="mr-2 text-lg font-semibold text-slate-600">[先]</span>
                            )}
                            {m.senteSide === 'a' && (
                              <span className="mr-2 text-lg font-semibold text-slate-600">[後]</span>
                            )}
                            {pB?.name ?? '未定'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* In Progress matches */}
            <section>
              <div className="mb-4 flex items-baseline justify-between border-b-2 border-amber-500 pb-2">
                <h2 className="text-2xl font-bold text-amber-800">現在対局中</h2>
                <span className="font-mono text-2xl font-bold text-amber-800 tabular-nums">
                  {inProgressMatches.length}局
                </span>
              </div>

              {inProgressMatches.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-lg text-slate-500">
                  現在、進行中の対局はありません
                </div>
              ) : (
                <div className="space-y-4">
                  {inProgressMatches.map((m) => {
                    const pA = m.slotA && m.slotA !== BYE_PLAYER_ID ? playersById.get(m.slotA) : null;
                    const pB = m.slotB && m.slotB !== BYE_PLAYER_ID ? playersById.get(m.slotB) : null;
                    return (
                      <div
                        key={m.id}
                        className="rounded-xl border border-amber-200 bg-white px-6 py-4"
                      >
                        <div className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-600">
                          <span>
                            {m.roundLabel} · {m.code}
                          </span>
                          <span className="font-mono text-lg font-bold text-amber-700 tabular-nums">
                            {formatElapsedMMSS(m.startedAt, nowMs)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-4 text-2xl font-bold text-slate-900">
                          <span>{pA?.name ?? '未定'}</span>
                          <span className="text-base font-medium text-slate-400">vs</span>
                          <span>{pB?.name ?? '未定'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Waiting forecast strip */}
          {waitingForecasts.length > 0 && (
            <section className="mt-10 border-t border-slate-200 pt-6">
              <h2 className="mb-4 text-xl font-bold text-slate-800">次の対局待機中</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {waitingForecasts.slice(0, 12).map((item) => (
                  <div
                    key={`${item.match.id}-${item.player.id}`}
                    className="rounded-lg border border-slate-200 bg-white px-5 py-3.5"
                  >
                    <div className="text-xl font-bold text-slate-900">{item.player.name}</div>
                    <div className="mt-1 text-sm text-slate-600">
                      {item.match.roundLabel}（対 {item.opponentDescription}）
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      )}

      {section === 'bracket' && (
        <div className="py-2">
          <BracketView state={state} nowMs={nowMs} readOnly />
        </div>
      )}

      {section === 'rankings' && (
        <main className="mx-auto max-w-[1400px] px-6 py-8">
          <h2 className="mb-5 text-2xl font-bold text-slate-900">
            現在の順位表（全{rankings.length}名）
          </h2>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-lg">
              <thead className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-600">
                <tr>
                  <th className="w-24 px-5 py-3 text-right">順位</th>
                  <th className="px-5 py-3">氏名</th>
                  <th className="px-5 py-3">状態 / 敗退ラウンド</th>
                  <th className="w-40 px-5 py-3 text-right">戦績</th>
                  <th className="w-32 px-5 py-3 text-right">ソルコフ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rankings.map((row) => (
                  <tr
                    key={row.player.id}
                    className={row.rank === 1 ? 'bg-amber-50/50' : ''}
                  >
                    <td className="px-5 py-3 text-right font-mono text-xl font-bold text-[#1E3A5F]">
                      {row.rank}位
                    </td>
                    <td className="px-5 py-3 text-xl font-bold text-slate-900">
                      {row.player.name}
                    </td>
                    <td className="px-5 py-3 text-base text-slate-600">
                      {row.eliminatedLabel}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-lg text-slate-800">
                      {row.actualWins}勝{row.actualLosses}敗
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-lg font-semibold text-slate-800">
                      {row.solkoff}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>
      )}
    </div>
  );
}
