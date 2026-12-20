import { useMemo, useState } from 'react';
import { Download, PlusCircle, Search } from 'lucide-react';
import { TournamentState } from '../types/tournament';
import {
  computeCompleteRankings,
  downloadRankingsCSV,
} from '../utils/tournamentEngine';

interface RankingsViewProps {
  state: TournamentState;
  onAddPlayoff: (playerAId: string, playerBId: string, playerAName: string, playerBName: string) => void;
  onGoToSetup: () => void;
}

export function RankingsView({
  state,
  onAddPlayoff,
  onGoToSetup,
}: RankingsViewProps) {
  const [query, setQuery] = useState('');

  const rankings = useMemo(() => computeCompleteRankings(state), [state]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rankings;
    return rankings.filter(
      (r) =>
        r.player.name.toLowerCase().includes(q) ||
        r.eliminatedLabel.toLowerCase().includes(q) ||
        String(r.rank).includes(q)
    );
  }, [rankings, query]);

  if (!state.isStarted || state.players.length === 0) {
    return (
      <div className="mx-auto max-w-[900px] px-4 py-16 text-center sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white px-8 py-14">
          <h1 className="text-xl font-bold text-slate-900">まだ順位表を表示できません</h1>
          <p className="mt-2 text-sm text-slate-600">
            大会を開始すると、同率なしの完全順位表・ソルコフ値・対戦履歴が自動で集計されます。
          </p>
          <button
            type="button"
            onClick={onGoToSetup}
            className="mt-6 rounded-lg bg-[#1E3A5F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162C49]"
          >
            エントリー・設定を開く
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">最終順位表（同率なし・全{rankings.length}名）</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            優先順：1〜4位（決勝・敗者側決勝・敗者側準決勝）→ 敗退ラウンドが遅い順 → 実戦勝利数（不戦勝除く）→ ソルコフ値 → 直接対決 → 順位決定戦 / シード順
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="氏名・順位で検索"
              className="w-48 rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => downloadRankingsCSV(state.settings.title, rankings)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#162C49] whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>CSVダウンロード</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="w-16 px-4 py-3 text-right">順位</th>
              <th className="w-44 px-4 py-3">氏名</th>
              <th className="w-48 px-4 py-3">状態 / 敗退ラウンド</th>
              <th className="w-32 px-4 py-3 text-right">戦績（実戦）</th>
              <th className="w-24 px-4 py-3 text-right">ソルコフ</th>
              <th className="px-4 py-3">対戦履歴</th>
              <th className="w-48 px-4 py-3">決定根拠 / 決定戦</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {filtered.map((row) => {
              const isTop3 = row.rank <= 3;
              return (
                <tr
                  key={row.player.id}
                  className={`transition-colors hover:bg-slate-50/80 ${
                    row.rank === 1 ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <td className="px-4 py-3 text-right">
                    <span
                      className={`font-mono text-sm font-bold ${
                        row.rank === 1
                          ? 'text-amber-700'
                          : isTop3
                          ? 'text-[#1E3A5F]'
                          : 'text-slate-800'
                      }`}
                    >
                      {row.rank}位
                    </span>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{row.player.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        #{row.player.seed}
                      </span>
                    </div>
                  </td>

                  <td className="px-4 py-3 text-xs">
                    <span
                      className={
                        row.statusLabel === '優勝'
                          ? 'font-bold text-amber-800'
                          : row.statusLabel === '準優勝'
                          ? 'font-semibold text-[#1E3A5F]'
                          : row.isEliminated
                          ? 'text-slate-600'
                          : 'font-medium text-emerald-700'
                      }
                    >
                      {row.eliminatedLabel}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-800">
                    <span className="font-semibold">{row.actualWins}</span>勝{' '}
                    <span className="font-semibold">{row.actualLosses}</span>敗
                    {row.byeWins > 0 && (
                      <span className="ml-1 text-[11px] text-slate-400">
                        (不戦{row.byeWins})
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-slate-800">
                    {row.solkoff}
                  </td>

                  <td className="px-4 py-3 text-xs text-slate-600">
                    {row.history.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                        {row.history.map((h) => (
                          <span key={h.matchId} className="whitespace-nowrap">
                            <span
                              className={
                                h.result === 'win' ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                              }
                            >
                              {h.result === 'win' ? '○' : '●'}
                            </span>
                            {h.opponentName}
                            {h.isPlayoff && (
                              <span className="ml-0.5 text-[10px] text-[#1E3A5F]">(決)</span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3 text-xs">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={
                          row.tieBreakReason.includes('同値')
                            ? 'font-medium text-amber-700'
                            : 'text-slate-500'
                        }
                      >
                        {row.tieBreakReason}
                      </span>
                      {row.playoffCandidateId && row.playoffCandidateName && (
                        <button
                          type="button"
                          onClick={() =>
                            onAddPlayoff(
                              row.player.id,
                              row.playoffCandidateId!,
                              row.player.name,
                              row.playoffCandidateName!
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#1E3A5F]/30 bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E3A5F] transition-colors hover:bg-[#1E3A5F] hover:text-white whitespace-nowrap"
                        >
                          <PlusCircle className="h-3 w-3" />
                          <span>対 {row.playoffCandidateName} 決定戦</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
