import { useCallback, useEffect, useMemo, useState } from 'react';
import { Match, Player, TabId, TournamentSettings, TournamentSnapshot, TournamentState } from './types/tournament';
import {
  calculatePaceSummary,
  createEmptyState,
  createPlayoffMatch,
  generateDoubleEliminationTournament,
  recomputeMatches,
} from './utils/tournamentEngine';
import {
  clearTournamentState,
  loadTournamentState,
  saveTournamentState,
} from './utils/storage';
import { Header } from './components/Header';
import { SetupView } from './components/SetupView';
import { DashboardView } from './components/DashboardView';
import { BracketView } from './components/BracketView';
import { RankingsView } from './components/RankingsView';
import { MonitorView } from './components/MonitorView';
import { MatchModal } from './components/MatchModal';

const MAX_HISTORY = 50;

function makeSnapshot(state: TournamentState, label: string): TournamentSnapshot {
  return {
    label,
    timestamp: Date.now(),
    matches: state.matches.map((m) => ({ ...m })),
    settings: { ...state.settings },
  };
}

export default function App() {
  const [state, setState] = useState<TournamentState>(() => {
    const saved = loadTournamentState();
    if (saved) {
      return {
        ...saved,
        matches: recomputeMatches(saved.matches, saved.settings),
      };
    }
    return createEmptyState();
  });

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const saved = loadTournamentState();
    return saved?.isStarted ? 'dashboard' : 'setup';
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
  }, []);

  // Toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Auto-save to localStorage whenever state updates
  useEffect(() => {
    saveTournamentState(state);
  }, [state]);

  // 1-second clock for live elapsed timers and pace header
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const playersById = useMemo(
    () => new Map<string, Player>(state.players.map((p) => [p.id, p])),
    [state.players]
  );

  const pace = useMemo(() => calculatePaceSummary(state, nowMs), [state, nowMs]);

  const selectedMatch = useMemo(
    () => (selectedMatchId ? state.matches.find((m) => m.id === selectedMatchId) ?? null : null),
    [selectedMatchId, state.matches]
  );

  const handleUndo = useCallback(() => {
    setState((prev) => {
      if (prev.history.length === 0) return prev;
      const last = prev.history[prev.history.length - 1];
      const restored = recomputeMatches(last.matches, last.settings);
      notify(`元に戻しました：${last.label}`);
      return {
        ...prev,
        matches: restored,
        settings: last.settings,
        history: prev.history.slice(0, -1),
        lastUpdatedAt: Date.now(),
      };
    });
  }, [notify]);

  // Keyboard shortcut Ctrl+Z / Cmd+Z for Undo (ignore inside inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (state.history.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, state.history.length]);

  const handleChangeRawText = (rawInputText: string) => {
    setState((prev) => ({
      ...prev,
      rawInputText,
      lastUpdatedAt: Date.now(),
    }));
  };

  const handleUpdateSettings = (partial: Partial<TournamentSettings>) => {
    setState((prev) => {
      const nextSettings: TournamentSettings = { ...prev.settings, ...partial };
      const shouldPushHistory =
        prev.isStarted &&
        partial.enableGrandFinalReset !== undefined &&
        partial.enableGrandFinalReset !== prev.settings.enableGrandFinalReset;
      const nextHistory = shouldPushHistory
        ? [...prev.history.slice(-(MAX_HISTORY - 1)), makeSnapshot(prev, '決勝リセット設定変更')]
        : prev.history;
      const nextMatches = prev.isStarted
        ? recomputeMatches(prev.matches, nextSettings)
        : prev.matches;
      return {
        ...prev,
        settings: nextSettings,
        matches: nextMatches,
        history: nextHistory,
        lastUpdatedAt: Date.now(),
      };
    });
  };

  const handleGenerateTournament = (rawText: string, settings: TournamentSettings) => {
    try {
      const next = generateDoubleEliminationTournament(rawText, settings);
      setState(next);
      setActiveTab('dashboard');
      notify(`トーナメントを作成しました（${next.players.length}名・${next.bracketSize}枠）`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '生成に失敗しました', 'error');
    }
  };

  const handleStartMatch = (matchId: string) => {
    setState((prev) => {
      const target = prev.matches.find((m) => m.id === matchId);
      if (!target || target.status !== 'ready') return prev;
      const snap = makeSnapshot(prev, `${target.roundLabel} 対局開始`);
      const nextMatches = recomputeMatches(
        prev.matches.map((m) =>
          m.id === matchId ? { ...m, startedAt: Date.now() } : m
        ),
        prev.settings
      );
      return {
        ...prev,
        matches: nextMatches,
        history: [...prev.history.slice(-(MAX_HISTORY - 1)), snap],
        lastUpdatedAt: Date.now(),
      };
    });
  };

  const handleCancelStart = (matchId: string) => {
    setState((prev) => {
      const target = prev.matches.find((m) => m.id === matchId);
      if (!target || target.status !== 'in_progress') return prev;
      const snap = makeSnapshot(prev, `${target.roundLabel} 開始取り消し`);
      const nextMatches = recomputeMatches(
        prev.matches.map((m) =>
          m.id === matchId ? { ...m, startedAt: null } : m
        ),
        prev.settings
      );
      return {
        ...prev,
        matches: nextMatches,
        history: [...prev.history.slice(-(MAX_HISTORY - 1)), snap],
        lastUpdatedAt: Date.now(),
      };
    });
  };

  const handleRecordWinner = (matchId: string, winnerId: string) => {
    setState((prev) => {
      const target = prev.matches.find((m) => m.id === matchId);
      if (!target) return prev;
      const winnerName = prev.players.find((p) => p.id === winnerId)?.name ?? '';
      const actionLabel =
        target.status === 'completed'
          ? `${target.roundLabel} 結果修正`
          : `${target.roundLabel} ${winnerName} 勝ち`;
      const snap = makeSnapshot(prev, actionLabel);
      const now = Date.now();
      const nextMatches = recomputeMatches(
        prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                manualWinner: winnerId,
                startedAt: m.startedAt ?? now,
                completedAt: now,
              }
            : m
        ),
        prev.settings
      );
      return {
        ...prev,
        matches: nextMatches,
        history: [...prev.history.slice(-(MAX_HISTORY - 1)), snap],
        lastUpdatedAt: now,
      };
    });
  };

  const handleToggleSente = (matchId: string, side: 'a' | 'b' | null) => {
    setState((prev) => ({
      ...prev,
      matches: prev.matches.map((m) =>
        m.id === matchId ? { ...m, senteSide: side } : m
      ),
      lastUpdatedAt: Date.now(),
    }));
  };

  const handleRandomizeSente = (matchId: string) => {
    const side: 'a' | 'b' = Math.random() < 0.5 ? 'a' : 'b';
    handleToggleSente(matchId, side);
    notify('先手・後手をランダム決定しました');
  };

  const handleRandomizeAllReadySente = () => {
    setState((prev) => ({
      ...prev,
      matches: prev.matches.map((m) =>
        m.status === 'ready' && !m.isBye
          ? { ...m, senteSide: Math.random() < 0.5 ? 'a' : 'b' }
          : m
      ),
      lastUpdatedAt: Date.now(),
    }));
    notify('対局可能な全カードの先後を決定しました');
  };

  const handleAddPlayoff = (
    playerAId: string,
    playerBId: string,
    playerAName: string,
    playerBName: string
  ) => {
    setState((prev) => {
      const exists = prev.matches.find(
        (m) =>
          m.bracket === 'PO' &&
          m.status !== 'completed' &&
          ((m.playoffPlayerA === playerAId && m.playoffPlayerB === playerBId) ||
            (m.playoffPlayerA === playerBId && m.playoffPlayerB === playerAId))
      );
      if (exists) {
        notify('この2名の順位決定戦はすでに進行リストにあります', 'error');
        return prev;
      }
      const snap = makeSnapshot(prev, `順位決定戦追加（${playerAName} vs ${playerBName}）`);
      const poMatch = createPlayoffMatch(prev.matches, playerAId, playerBId);
      const nextMatches = recomputeMatches([...prev.matches, poMatch], prev.settings);
      notify(`順位決定戦を追加しました：${playerAName} vs ${playerBName}`);
      return {
        ...prev,
        matches: nextMatches,
        history: [...prev.history.slice(-(MAX_HISTORY - 1)), snap],
        lastUpdatedAt: Date.now(),
      };
    });
    setActiveTab('dashboard');
  };

  const handleImportBackup = (imported: TournamentState) => {
    setState(imported);
    setActiveTab(imported.isStarted ? 'dashboard' : 'setup');
  };

  const handleResetAll = () => {
    clearTournamentState();
    setState(createEmptyState());
    setActiveTab('setup');
    notify('すべてのデータを初期化しました');
  };

  const handleOpenMatchModal = (match: Match) => {
    setSelectedMatchId(match.id);
  };

  // Dedicated full-viewport spectator/projector view
  if (activeTab === 'monitor') {
    return (
      <MonitorView
        state={state}
        pace={pace}
        nowMs={nowMs}
        onExit={() => setActiveTab(state.isStarted ? 'dashboard' : 'setup')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      <Header
        title={state.settings.title}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pace={pace}
        isStarted={state.isStarted}
        canUndo={state.history.length > 0}
        onUndo={handleUndo}
        nowMs={nowMs}
        targetDurationMinutes={state.settings.targetDurationMinutes}
      />

      <main className="pb-12">
        {activeTab === 'setup' && (
          <SetupView
            state={state}
            onChangeRawText={handleChangeRawText}
            onUpdateSettings={handleUpdateSettings}
            onGenerateTournament={handleGenerateTournament}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
            onNotify={notify}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            state={state}
            nowMs={nowMs}
            onStartMatch={handleStartMatch}
            onCancelStart={handleCancelStart}
            onRecordWinner={handleRecordWinner}
            onToggleSente={handleToggleSente}
            onRandomizeSente={handleRandomizeSente}
            onRandomizeAllReadySente={handleRandomizeAllReadySente}
            onOpenMatchModal={handleOpenMatchModal}
            onGoToSetup={() => setActiveTab('setup')}
            onGoToRankings={() => setActiveTab('rankings')}
          />
        )}

        {activeTab === 'bracket' && (
          <BracketView
            state={state}
            nowMs={nowMs}
            onOpenMatchModal={handleOpenMatchModal}
          />
        )}

        {activeTab === 'rankings' && (
          <RankingsView
            state={state}
            onAddPlayoff={handleAddPlayoff}
            onGoToSetup={() => setActiveTab('setup')}
          />
        )}
      </main>

      <MatchModal
        match={selectedMatch}
        allMatches={state.matches}
        settings={state.settings}
        playersById={playersById}
        nowMs={nowMs}
        onClose={() => setSelectedMatchId(null)}
        onStartMatch={handleStartMatch}
        onCancelStart={handleCancelStart}
        onRecordWinner={handleRecordWinner}
        onToggleSente={handleToggleSente}
        onRandomizeSente={handleRandomizeSente}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-lg border px-4 py-2.5 text-sm font-medium shadow-lg transition-all ${
            toast.tone === 'error'
              ? 'border-red-200 bg-red-600 text-white'
              : 'border-slate-700 bg-slate-900 text-white'
          }`}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
