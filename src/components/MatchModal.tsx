import { useState } from 'react';
import { Play, RotateCcw, Shuffle, X } from 'lucide-react';
import { BYE_PLAYER_ID, Match, Player, TournamentSettings } from '../types/tournament';
import {
  formatElapsedMMSS,
  formatTimeHHMM,
  getDownstreamResetMatches,
  getPlayerName,
} from '../utils/tournamentEngine';
import { ConfirmModal } from './ConfirmModal';

interface MatchModalProps {
  match: Match | null;
  allMatches: Match[];
  settings: TournamentSettings;
  playersById: Map<string, Player>;
  nowMs: number;
  onClose: () => void;
  onStartMatch: (matchId: string) => void;
  onCancelStart: (matchId: string) => void;
  onRecordWinner: (matchId: string, winnerId: string) => void;
  onToggleSente: (matchId: string, side: 'a' | 'b' | null) => void;
  onRandomizeSente: (matchId: string) => void;
}

export function MatchModal({
  match,
  allMatches,
  settings,
  playersById,
  nowMs,
  onClose,
  onStartMatch,
  onCancelStart,
  onRecordWinner,
  onToggleSente,
  onRandomizeSente,
}: MatchModalProps) {
  const [pendingEditWinner, setPendingEditWinner] = useState<{
    winnerId: string;
    affectedCount: number;
    affectedLabels: string[];
  } | null>(null);

  if (!match) return null;

  const isRealPair =
    Boolean(match.slotA) &&
    Boolean(match.slotB) &&
    match.slotA !== BYE_PLAYER_ID &&
    match.slotB !== BYE_PLAYER_ID;

  const pA = match.slotA && match.slotA !== BYE_PLAYER_ID ? playersById.get(match.slotA) : null;
  const pB = match.slotB && match.slotB !== BYE_PLAYER_ID ? playersById.get(match.slotB) : null;

  const handleSelectWinner = (winnerId: string) => {
    if (match.status === 'completed' && match.winner !== winnerId) {
      const affected = getDownstreamResetMatches(allMatches, settings, match.id, winnerId);
      if (affected.length > 0) {
        setPendingEditWinner({
          winnerId,
          affectedCount: affected.length,
          affectedLabels: affected.slice(0, 6).map((m) => `${m.roundLabel} (${m.code})`),
        });
        return;
      }
    }
    onRecordWinner(match.id, winnerId);
    onClose();
  };

  const statusText =
    match.status === 'skipped'
      ? '実施なし'
      : match.isBye
      ? '不戦勝 (BYE)'
      : match.status === 'completed'
      ? '完了'
      : match.status === 'in_progress'
      ? '対局中'
      : match.status === 'ready'
      ? '対局可能'
      : '対戦相手待ち';

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-[1px]"
        onClick={onClose}
      >
        <div
          className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-medium text-slate-700">{match.code}</span>
                <span aria-hidden="true">·</span>
                <span>{statusText}</span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900">{match.roundLabel}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              aria-label="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Matchup players */}
          <div className="mt-5 space-y-3">
            {(['a', 'b'] as const).map((side) => {
              const slotId = side === 'a' ? match.slotA : match.slotB;
              const player = side === 'a' ? pA : pB;
              const isWinner = match.status === 'completed' && match.winner === slotId;
              const isSente = match.senteSide === side;
              const isGote = match.senteSide !== null && match.senteSide !== side;

              return (
                <div
                  key={side}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-3.5 ${
                    isWinner
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {player && (
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          #{player.seed}
                        </span>
                      )}
                      <span
                        className={`truncate text-base ${
                          isWinner ? 'font-bold text-emerald-900' : 'font-semibold text-slate-900'
                        }`}
                      >
                        {getPlayerName(playersById, slotId)}
                      </span>
                      {isWinner && (
                        <span className="text-xs font-bold text-emerald-700">勝利</span>
                      )}
                    </div>
                    {isRealPair && (
                      <div className="mt-1.5 flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onToggleSente(match.id, isSente ? null : side)}
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            isSente
                              ? 'border-slate-800 bg-slate-800 text-white'
                              : isGote
                              ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {isSente ? '先手' : isGote ? '後手' : '先手にする'}
                        </button>
                      </div>
                    )}
                  </div>

                  {isRealPair && slotId && (
                    <button
                      type="button"
                      onClick={() => handleSelectWinner(slotId)}
                      className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isWinner
                          ? 'bg-emerald-700 text-white'
                          : 'border border-slate-300 bg-white text-slate-800 hover:border-[#1E3A5F] hover:bg-[#1E3A5F] hover:text-white'
                      }`}
                    >
                      {match.status === 'completed'
                        ? isWinner
                          ? '勝者（現在）'
                          : '勝者に修正'
                        : '勝ちを記録'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Timing & controls */}
          {isRealPair && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600 tabular-nums">
              <div className="flex items-center gap-3">
                {match.startedAt && (
                  <span>開始 {formatTimeHHMM(match.startedAt)}</span>
                )}
                {match.status === 'in_progress' && match.startedAt && (
                  <span className="font-mono font-semibold text-amber-700">
                    経過 {formatElapsedMMSS(match.startedAt, nowMs)}
                  </span>
                )}
                {match.completedAt && (
                  <span>終了 {formatTimeHHMM(match.completedAt)}</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRandomizeSente(match.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>先後ランダム</span>
                </button>
                {match.status === 'ready' && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartMatch(match.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>対局開始</span>
                  </button>
                )}
                {match.status === 'in_progress' && (
                  <button
                    type="button"
                    onClick={() => onCancelStart(match.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>開始前に戻す</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {match.status === 'completed' && !match.isBye && (
            <p className="mt-3 text-xs text-slate-500">
              別の選手を「勝者に修正」すると、以降の関連する対局スロットが自動で再計算されます。
            </p>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(pendingEditWinner)}
        title="下流の対局記録がリセットされます"
        description={`この対局の勝者を変更すると、すでに進行・完了している以下の対局（${pendingEditWinner?.affectedCount ?? 0}件）が再設定されます。\n${(pendingEditWinner?.affectedLabels ?? []).join('、')}${
          (pendingEditWinner?.affectedCount ?? 0) > 6 ? ' など' : ''
        }\n変更を続行しますか？`}
        confirmLabel="修正を適用"
        destructive
        onConfirm={() => {
          if (pendingEditWinner) {
            onRecordWinner(match.id, pendingEditWinner.winnerId);
          }
          setPendingEditWinner(null);
          onClose();
        }}
        onCancel={() => setPendingEditWinner(null)}
      />
    </>
  );
}
