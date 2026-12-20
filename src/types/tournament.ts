export const BYE_PLAYER_ID = '__BYE__';

export type BracketType = 'WB' | 'LB' | 'GF' | 'PO';

export type MatchStatus =
  | 'pending'     // 片方または両方が未確定
  | 'ready'       // 両者確定・未開始（今すぐ対局可能）
  | 'in_progress' // 対局中（タイマー計測中）
  | 'completed'   // 完了（またはBYE自動通過）
  | 'skipped';    // リセット戦なし等により実施しない

export type TabId = 'setup' | 'dashboard' | 'bracket' | 'rankings' | 'monitor';

export interface Player {
  id: string;
  name: string;
  seed: number; // 1-indexed (貼り付け順)
}

export interface MatchDestination {
  matchId: string;
  slot: 'a' | 'b';
}

export interface Match {
  id: string;
  code: string;            // 短縮表示用（例: W1-1, L2-3, GF1）
  bracket: BracketType;
  round: number;           // 1-indexed
  roundLabel: string;      // 例: "勝者側 1回戦", "敗者側 準決勝"
  matchIndex: number;      // 0-indexed within round
  orderInBracket: number;  // 全体表示順

  // 初期シード配置（WB R1のみ）
  initialSlotA?: string | null;
  initialSlotB?: string | null;

  // 接続情報
  nextWinner: MatchDestination | null;
  nextLoser: MatchDestination | null;
  /** 敗退時の優先度（数値が大きいほど遅く敗退＝上位） */
  eliminatedOrder: number;

  // ユーザー操作による状態（永続化される真実）
  manualWinner: string | null;
  startedAt: number | null;    // epoch ms
  completedAt: number | null;  // epoch ms
  senteSide: 'a' | 'b' | null; // 先手側（任意メモ）

  // 決定戦（PO）用メタデータ
  playoffPlayerA?: string;
  playoffPlayerB?: string;

  // 導出フィールド（recomputeTournamentで毎回正確に再計算）
  slotA: string | null;
  slotB: string | null;
  isBye: boolean;
  status: MatchStatus;
  winner: string | null;
  loser: string | null;
}

export interface TournamentSettings {
  title: string;
  startTimeMs: number | null;       // 大会開始時刻（epoch ms）
  targetDurationMinutes: number;    // デフォルト240分
  enableGrandFinalReset: boolean;   // 敗者側優勝時のリセット（再戦）有無
  overdueAlertMinutes: number;      // 長時間対局警告（分）
}

export interface TournamentSnapshot {
  label: string;
  timestamp: number;
  matches: Match[];
  settings: TournamentSettings;
}

export interface TournamentState {
  version: number;
  rawInputText: string;
  players: Player[];
  bracketSize: number;      // 2のべき乗
  wbRounds: number;
  lbRounds: number;
  matches: Match[];
  settings: TournamentSettings;
  isStarted: boolean;
  history: TournamentSnapshot[];
  lastUpdatedAt: number;
}

export interface MatchHistoryItem {
  matchId: string;
  roundLabel: string;
  opponentId: string;
  opponentName: string;
  result: 'win' | 'loss';
  isPlayoff?: boolean;
}

export interface PlayerRankingRow {
  rank: number;
  player: Player;
  statusLabel: string;       // "優勝", "準優勝", "対局中", "敗退" etc.
  eliminatedLabel: string;   // 例: "敗者側 4回戦" / "勝者側 勝ち残り"
  isEliminated: boolean;
  actualWins: number;
  actualLosses: number;
  byeWins: number;
  solkoff: number;
  history: MatchHistoryItem[];
  tieBreakReason: string;    // "順位決定", "実戦勝利数", "ソルコフ", "直接対決", "順位決定戦", "シード順(同値)"
  /** 直後の選手と(a)(b)(c)および決定戦まで含めて同値のため、決定戦追加が可能な相手 */
  playoffCandidateId?: string;
  playoffCandidateName?: string;
}

export interface WaitingForecastItem {
  player: Player;
  match: Match;
  opponentDescription: string;
  waitingType: 'waiting_opponent' | 'ready_unstarted';
}

export interface PaceSummary {
  remainingWB: number;
  remainingLB: number;
  remainingGF: number;
  remainingPO: number;
  remainingTotal: number;
  completedReal: number;
  totalRealPlanned: number;
  inProgressCount: number;
  readyCount: number;
  elapsedMinutes: number;
  targetEndMs: number | null;
  projectedEndMs: number | null;
  diffMinutesFromTarget: number | null; // 負=余裕あり、正=超過見込み
  avgMatchDurationMinutes: number | null;
  isComplete: boolean;
}
