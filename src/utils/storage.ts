import { TournamentState } from '../types/tournament';

const STORAGE_KEY = 'sugamo_shogi_tournament_v1';

export function saveTournamentState(state: TournamentState): void {
  try {
    const payload = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, payload);
  } catch (err) {
    // localStorage容量超過時は履歴を縮めて再試行
    try {
      const trimmed: TournamentState = {
        ...state,
        history: state.history.slice(-15),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      console.warn('localStorageへの自動保存に失敗しました', err);
    }
  }
}

export function loadTournamentState(): TournamentState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TournamentState;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.matches) || !Array.isArray(parsed.players)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearTournamentState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
