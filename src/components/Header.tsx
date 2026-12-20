import { Undo2 } from 'lucide-react';
import { PaceSummary, TabId } from '../types/tournament';
import { formatMinutesAsHourMin, formatTimeHHMM } from '../utils/tournamentEngine';

interface HeaderProps {
  title: string;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  pace: PaceSummary;
  isStarted: boolean;
  canUndo: boolean;
  onUndo: () => void;
  nowMs: number;
  targetDurationMinutes: number;
}

const NAV_TABS: Array<{ id: TabId; label: string }> = [
  { id: 'setup', label: 'エントリー・設定' },
  { id: 'dashboard', label: '進行管理' },
  { id: 'bracket', label: 'ブラケット図' },
  { id: 'rankings', label: '最終順位' },
  { id: 'monitor', label: 'モニター表示' },
];

export function Header({
  title,
  activeTab,
  onSelectTab,
  pace,
  isStarted,
  canUndo,
  onUndo,
  nowMs,
  targetDurationMinutes,
}: HeaderProps) {
  const diffMin = pace.diffMinutesFromTarget;
  const isOverTime = diffMin !== null && diffMin > 0;
  const isTight = diffMin !== null && diffMin > -15 && diffMin <= 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      {/* Row 1: Clean 3-zone top bar */}
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectTab(isStarted ? 'dashboard' : 'setup')}
          className="text-left text-base font-bold tracking-tight text-slate-900 transition-colors hover:text-[#1E3A5F] whitespace-nowrap shrink-0"
        >
          {title || '巣鴨学園 将棋部内大会'}
        </button>

        <nav className="flex items-center gap-1 overflow-x-auto sm:gap-2" aria-label="メインナビゲーション">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`relative rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E3A5F]/10 text-[#1E3A5F]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              canUndo
                ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                : 'border-slate-200 bg-slate-50 text-slate-400'
            }`}
            title="直前の操作を取り消す (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>1手戻る</span>
          </button>
        </div>
      </div>

      {/* Row 2: Always-visible pace & remaining matches strip */}
      <div className="border-t border-slate-100 bg-slate-50/90">
        <div className="mx-auto flex min-h-[38px] max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-1.5 text-xs text-slate-600 sm:px-6 tabular-nums">
          {isStarted ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  残り対局{' '}
                  <strong className="font-mono text-sm font-semibold text-slate-900">
                    {pace.remainingTotal}
                  </strong>{' '}
                  局
                </span>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span>
                  勝者側 <strong className="font-mono font-semibold text-slate-800">{pace.remainingWB}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  敗者側 <strong className="font-mono font-semibold text-slate-800">{pace.remainingLB}</strong>
                </span>
                {pace.remainingGF > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>
                      決勝 <strong className="font-mono font-semibold text-slate-800">{pace.remainingGF}</strong>
                    </span>
                  </>
                )}
                {pace.remainingPO > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>
                      決定戦 <strong className="font-mono font-semibold text-slate-800">{pace.remainingPO}</strong>
                    </span>
                  </>
                )}
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span>
                  完了{' '}
                  <strong className="font-mono font-semibold text-slate-800">
                    {pace.completedReal}/{pace.totalRealPlanned}
                  </strong>{' '}
                  局
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  経過 <strong className="font-mono font-medium text-slate-700">{formatMinutesAsHourMin(pace.elapsedMinutes)}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {pace.isComplete ? (
                  <span className="font-semibold text-emerald-700">全対局終了</span>
                ) : (
                  <>
                    <span>
                      予測終了{' '}
                      <strong
                        className={`font-mono text-sm font-semibold ${
                          isOverTime
                            ? 'text-red-700'
                            : isTight
                            ? 'text-amber-700'
                            : 'text-[#1E3A5F]'
                        }`}
                      >
                        {formatTimeHHMM(pace.projectedEndMs)}
                      </strong>
                    </span>
                    {pace.targetEndMs && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span>
                          目標 <span className="font-mono font-medium text-slate-700">{formatTimeHHMM(pace.targetEndMs)}</span>
                          {diffMin !== null && (
                            <span
                              className={`ml-1.5 font-medium ${
                                isOverTime
                                  ? 'text-red-700'
                                  : isTight
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              ({diffMin > 0 ? `+${diffMin}分超過見込み` : diffMin === 0 ? 'ちょうど' : `${Math.abs(diffMin)}分余裕`})
                            </span>
                          )}
                        </span>
                      </>
                    )}
                    {pace.completedReal < 2 && (
                      <span className="text-slate-400">※2局完了後に実測予測</span>
                    )}
                  </>
                )}
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span className="font-mono text-slate-500">現在 {formatTimeHHMM(nowMs)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span>大会開始前</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>目標時間 {formatMinutesAsHourMin(targetDurationMinutes)}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>自動保存有効（ブラウザ内）</span>
              </div>
              <span className="font-mono text-slate-500">現在 {formatTimeHHMM(nowMs)}</span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
