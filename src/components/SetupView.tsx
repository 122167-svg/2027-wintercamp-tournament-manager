import { useRef, useState } from 'react';
import { Download, Shuffle, Trash2, Upload } from 'lucide-react';
import { TournamentSettings, TournamentState } from '../types/tournament';
import {
  SAMPLE_PLAYERS_16,
  SAMPLE_PLAYERS_30,
  downloadBackupJSON,
  formatTimeHHMM,
  getNextPowerOfTwo,
  parseBackupJSON,
  parsePlayerNames,
  shufflePlayerNames,
} from '../utils/tournamentEngine';
import { ConfirmModal } from './ConfirmModal';

interface SetupViewProps {
  state: TournamentState;
  onChangeRawText: (raw: string) => void;
  onUpdateSettings: (partial: Partial<TournamentSettings>) => void;
  onGenerateTournament: (rawText: string, settings: TournamentSettings) => void;
  onImportBackup: (imported: TournamentState) => void;
  onResetAll: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

function toTimeInputValue(epochMs: number | null): string {
  const base = epochMs ? new Date(epochMs) : new Date();
  return `${String(base.getHours()).padStart(2, '0')}:${String(base.getMinutes()).padStart(2, '0')}`;
}

function parseTimeInputToTodayMs(hhmm: string): number | null {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  const d = new Date();
  d.setHours(h, min, 0, 0);
  return d.getTime();
}

export function SetupView({
  state,
  onChangeRawText,
  onUpdateSettings,
  onGenerateTournament,
  onImportBackup,
  onResetAll,
  onNotify,
}: SetupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const parsedNames = parsePlayerNames(state.rawInputText);
  const count = parsedNames.length;
  const bracketSize = count >= 2 ? getNextPowerOfTwo(count) : 0;
  const byeCount = count >= 2 ? bracketSize - count : 0;

  // 重複名の警告
  const dupNames = Array.from(
    parsedNames.reduce((map, name) => {
      map.set(name, (map.get(name) ?? 0) + 1);
      return map;
    }, new Map<string, number>())
  )
    .filter(([, c]) => c > 1)
    .map(([name]) => name);

  const handleStartClick = () => {
    if (count < 2) {
      onNotify('参加者を2名以上入力してください', 'error');
      return;
    }
    if (state.isStarted) {
      setConfirmRegenerate(true);
    } else {
      onGenerateTournament(state.rawInputText, {
        ...state.settings,
        startTimeMs: state.settings.startTimeMs ?? Date.now(),
      });
    }
  };

  const handleShuffle = () => {
    if (count < 2) return;
    onChangeRawText(shufflePlayerNames(state.rawInputText));
    onNotify('シード順をシャッフルしました');
  };

  const handleTargetEndChange = (hhmm: string) => {
    const endMs = parseTimeInputToTodayMs(hhmm);
    if (!endMs) return;
    const startMs = state.settings.startTimeMs ?? Date.now();
    let diffMin = Math.round((endMs - startMs) / 60000);
    if (diffMin <= 0) diffMin += 24 * 60;
    onUpdateSettings({ targetDurationMinutes: Math.max(30, Math.min(720, diffMin)) });
  };

  const handleFileImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseBackupJSON(text);
      onImportBackup(imported);
      onNotify('バックアップを読み込みました');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'JSONファイルの読み込みに失敗しました',
        'error'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const startMsForDisplay = state.settings.startTimeMs ?? Date.now();
  const targetEndMsForDisplay =
    startMsForDisplay + state.settings.targetDurationMinutes * 60000;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">エントリー・大会設定</h1>
          <p className="mt-1 text-sm text-slate-600">
            参加者名を1行1名で貼り付けてください。上から順にシード上位として自動配置し、ダブルエリミネーションの山を生成します。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadBackupJSON(state)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>JSON保存</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>JSON読込</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => handleFileImport(e.target.files?.[0])}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Paste-only player list */}
        <section className="lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <h2 className="text-base font-bold text-slate-900">参加者リスト（1行1名）</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {count}名登録
                  {count >= 2 && ` · ${bracketSize}枠 · 不戦勝 ${byeCount}枠`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShuffle}
                  disabled={count < 2}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:text-slate-400 whitespace-nowrap"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>シャッフル</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRawText('')}
                  disabled={!state.rawInputText}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:text-slate-400 whitespace-nowrap"
                >
                  クリア
                </button>
              </div>
            </div>

            <textarea
              value={state.rawInputText}
              onChange={(e) => onChangeRawText(e.target.value)}
              rows={15}
              placeholder={'佐藤 健太\n高橋 蓮\n田中 翔\n...（上から順に第1シード、第2シード…）'}
              className="w-full rounded-lg border border-slate-300 bg-slate-50/40 px-4 py-3 text-sm leading-7 text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/15 font-sans"
              spellCheck={false}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>空行や前後の空白は自動で除去されます。並べ替えはこの欄上で編集してください。</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onChangeRawText(SAMPLE_PLAYERS_16.join('\n'))}
                  className="font-medium text-[#1E3A5F] hover:underline whitespace-nowrap"
                >
                  サンプル16名
                </button>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() => onChangeRawText(SAMPLE_PLAYERS_30.join('\n'))}
                  className="font-medium text-[#1E3A5F] hover:underline whitespace-nowrap"
                >
                  サンプル30名
                </button>
              </div>
            </div>

            {dupNames.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                同名の入力があります：<strong>{dupNames.join('、')}</strong>（運営時に見分けがつくよう学年・イニシャル等の追記をおすすめします）
              </div>
            )}

            {/* Compact seed preview */}
            {count > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-600">
                  シード順プレビュー（上位から不戦勝を自動配分）
                </h3>
                <div className="grid max-h-40 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto pr-1 text-xs sm:grid-cols-3 tabular-nums">
                  {parsedNames.map((name, i) => (
                    <div key={`${i}-${name}`} className="flex items-center gap-2 truncate py-0.5 text-slate-700">
                      <span className="w-6 text-right font-mono text-slate-400">#{i + 1}</span>
                      <span className="truncate font-medium">{name}</span>
                      {i < byeCount && (
                        <span className="ml-auto shrink-0 text-[11px] font-medium text-emerald-700">
                          不戦勝
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Settings & Actions */}
        <section className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-5 text-base font-bold text-slate-900">大会ルール・時間設定</h2>

            <div className="space-y-5">
              <div>
                <label htmlFor="tournament-title" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  大会名
                </label>
                <input
                  id="tournament-title"
                  type="text"
                  value={state.settings.title}
                  onChange={(e) => onUpdateSettings({ title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/15"
                  placeholder="巣鴨学園 将棋部内大会"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="start-time" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    大会開始時刻
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="start-time"
                      type="time"
                      value={toTimeInputValue(startMsForDisplay)}
                      onChange={(e) => {
                        const ms = parseTimeInputToTodayMs(e.target.value);
                        if (ms) onUpdateSettings({ startTimeMs: ms });
                      }}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="target-end" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    目標終了時刻
                  </label>
                  <input
                    id="target-end"
                    type="time"
                    value={formatTimeHHMM(targetEndMsForDisplay)}
                    onChange={(e) => handleTargetEndChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="duration-min" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    制限時間（分）
                  </label>
                  <input
                    id="duration-min"
                    type="number"
                    min={30}
                    max={720}
                    step={15}
                    value={state.settings.targetDurationMinutes}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val) && val >= 30 && val <= 720) {
                        onUpdateSettings({ targetDurationMinutes: val });
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="overdue-min" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    長時間警告（分）
                  </label>
                  <input
                    id="overdue-min"
                    type="number"
                    min={5}
                    max={120}
                    step={5}
                    value={state.settings.overdueAlertMinutes}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val) && val >= 5 && val <= 120) {
                        onUpdateSettings({ overdueAlertMinutes: val });
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      決勝リセット（再戦）
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                      敗者側上がりが決勝で勝った場合にもう1局行うかを設定します。進行途中でも切替可能です。
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={state.settings.enableGrandFinalReset}
                    onClick={() =>
                      onUpdateSettings({
                        enableGrandFinalReset: !state.settings.enableGrandFinalReset,
                      })
                    }
                    className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      state.settings.enableGrandFinalReset ? 'bg-[#1E3A5F]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        state.settings.enableGrandFinalReset ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                <div className="mt-2 text-xs font-medium text-slate-700">
                  現在の設定：
                  {state.settings.enableGrandFinalReset
                    ? 'リセットあり（勝者側は1勝、敗者側は2勝で優勝）'
                    : 'リセットなし（決勝は一発勝負・時間短縮優先）'}
                </div>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={handleStartClick}
                disabled={count < 2}
                className="w-full rounded-lg bg-[#1E3A5F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#162C49] disabled:bg-slate-300"
              >
                {state.isStarted
                  ? 'トーナメントを再生成する'
                  : `トーナメントを生成して開始（${count}名）`}
              </button>
              {state.isStarted && (
                <p className="mt-2 text-center text-xs text-slate-500">
                  ※大会進行中です。再生成すると現在の対局記録は上書きされます。
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">データ管理・初期化</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  すべての操作はこのブラウザのlocalStorageに自動保存されます。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>全データ削除</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={confirmRegenerate}
        title="トーナメントを再生成しますか？"
        description={`現在進行中の対局結果・タイマー記録は破棄され、テキストエリアの参加者（${count}名）で新しいブラケットを生成します。\n必要であれば先に「JSON保存」でバックアップを取得してください。`}
        confirmLabel="再生成する"
        destructive
        onConfirm={() => {
          setConfirmRegenerate(false);
          onGenerateTournament(state.rawInputText, {
            ...state.settings,
            startTimeMs: state.settings.startTimeMs ?? Date.now(),
          });
        }}
        onCancel={() => setConfirmRegenerate(false)}
      />

      <ConfirmModal
        open={confirmReset}
        title="全データを初期化しますか？"
        description="参加者リスト・対局結果・履歴・設定がすべて消去されます。この操作は取り消せません。"
        confirmLabel="初期化する"
        destructive
        onConfirm={() => {
          setConfirmReset(false);
          onResetAll();
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
