import {
  ArrowRight,
  Check,
  CircleAlert,
  Copy,
  Home,
  Play,
  RotateCcw,
  Settings,
  Share2,
  Shuffle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { OddnessMeter } from './components/OddnessMeter';
import { Range } from './components/Range';
import { RingChip, Target, type PlacedArrow } from './components/Target';
import {
  categories,
  easternDateKey,
  findAnswer,
  pickPrompts,
  prompts as allPrompts,
  scoreAnswer,
  type Answer,
  type CategoryId,
  type Prompt,
} from './lib/game';
import { computeShot, scoreToRing, ringZone, shareGlyph, zoneLabel, zoneVerdict, type RingZone, type Shot } from './lib/shot';


type GameMode = 'daily' | 'focus' | 'free';
type Screen = 'home' | 'play' | 'results';
type QuestionPhase = 'answering' | 'feedback';
type ResolveKind = 'submit' | 'skip' | 'timeout';

type RoundRecord = {
  promptId: string;
  question: string;
  category: CategoryId;
  input: string;
  matchedText: string | null;
  rarity: number | null;
  score: number;
  kind: ResolveKind;
};

type ActiveSession = {
  mode: GameMode;
  focus: CategoryId[];
  prompts: Prompt[];
  index: number;
  records: RoundRecord[];
  startedAt: number;
};

type HistoryEntry = {
  id: string;
  dateKey: string;
  completedAt: number;
  mode: GameMode;
  score: number;
  correct: number;
  total: number;
  focus: CategoryId[];
};

type FocusPreset = {
  id: string;
  name: string;
  categories: CategoryId[];
};

const HISTORY_KEY = 'odd-one-history-v1';
const FOCUS_KEY = 'odd-one-focus-v1';
const FOCUS_PRESETS_KEY = 'odd-one-focus-presets-v1';
const SOUND_KEY = 'odd-one-sound-v1';
const DAILY_KEY = 'odd-one-daily-v1';
const QUESTION_SECONDS = 25;
const SESSION_SIZE = 7;

function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && categories.some((category) => category.id === value);
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is HistoryEntry => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Partial<HistoryEntry>;
      return (
        typeof candidate.id === 'string' &&
        typeof candidate.dateKey === 'string' &&
        typeof candidate.completedAt === 'number' &&
        (candidate.mode === 'daily' || candidate.mode === 'focus' || candidate.mode === 'free') &&
        typeof candidate.score === 'number' &&
        typeof candidate.correct === 'number' &&
        typeof candidate.total === 'number' &&
        Array.isArray(candidate.focus) &&
        candidate.focus.every(isCategoryId)
      );
    }).slice(0, 40);
  } catch {
    return [];
  }
}

function loadFocus(): CategoryId[] {
  try {
    const raw = localStorage.getItem(FOCUS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isCategoryId);
        if (valid.length) return valid;
      }
    }
  } catch {
    // Fall through to a useful default.
  }
  return categories.slice(0, 2).map((category) => category.id);
}

function loadFocusPresets(): FocusPreset[] {
  try {
    const raw = localStorage.getItem(FOCUS_PRESETS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is FocusPreset => {
      if (!entry || typeof entry !== 'object') return false;
      const item = entry as Partial<FocusPreset>;
      return typeof item.id === 'string' &&
        typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 40 &&
        Array.isArray(item.categories) && item.categories.length > 0 && item.categories.every(isCategoryId);
    }).slice(0, 12);
  } catch {
    return [];
  }
}

function loadSound(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function loadDailyAttempts(): Record<string, true> {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, value]) => value === true),
    ) as Record<string, true>;
  } catch {
    return {};
  }
}

function modeLabel(mode: GameMode): string {
  if (mode === 'daily') return 'Daily Seven';
  if (mode === 'focus') return 'Focus Run';
  return 'Freeplay';
}

function formatPlayedAt(timestamp: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
}

function sessionPercent(entry: Pick<HistoryEntry, 'score' | 'total'>): number {
  if (!entry.total) return 0;
  return Math.round((entry.score / (entry.total * 100)) * 100);
}

function recordShot(startedAt: number, record: RoundRecord): Shot {
  return computeShot({
    seed: `${startedAt}-${record.promptId}`,
    score: record.score,
    rarity: record.rarity,
    loosed: record.kind === 'submit',
  });
}

function buildShareText(entry: HistoryEntry, shots: Shot[]): string {
  return [
    `Odd One · ${modeLabel(entry.mode)}`,
    shots.map((shot) => shareGlyph(shot.zone)).join(''),
    `${entry.score} pts · ${entry.correct}/${entry.total} on target`,
  ].join('\n');
}

function resultHeadline(percent: number): { lead: string; mark: string } {
  if (percent >= 60) return { lead: 'Dead', mark: 'centre.' };
  if (percent >= 35) return { lead: 'You found your', mark: 'odd ones.' };
  if (percent >= 15) return { lead: 'A few', mark: 'odd ones landed.' };
  return { lead: 'Warm-up', mark: 'round.' };
}

function verdict(record: RoundRecord): string {
  if (record.kind === 'timeout') return 'Time ran out';
  if (record.kind === 'skip') return 'Skipped';
  if (!record.matchedText) return 'Not in this set';
  return 'That counts';
}

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [phase, setPhase] = useState<QuestionPhase>('answering');
  const [selectedFocus, setSelectedFocus] = useState<CategoryId[]>(loadFocus);
  const [todayKey, setTodayKey] = useState(easternDateKey);
  const [focusPresets, setFocusPresets] = useState<FocusPreset[]>(loadFocusPresets);
  const [focusName, setFocusName] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(loadSound);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [dailyAttempts, setDailyAttempts] = useState<Record<string, true>>(loadDailyAttempts);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [lastResult, setLastResult] = useState<HistoryEntry | null>(null);
  const [input, setInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(QUESTION_SECONDS);
  const [notice, setNotice] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [landed, setLanded] = useState(false);
  const resolvedRef = useRef(false);
  const completionRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);

  const categoryMap = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [],
  );
  const allCategoryIds = useMemo(() => categories.map((category) => category.id), []);
  const dailyDone = Boolean(dailyAttempts[todayKey]) || history.some(
    (entry) => entry.mode === 'daily' && entry.dateKey === todayKey,
  );

  const stats = useMemo(() => {
    const games = history.length;
    const best = games ? Math.max(...history.map(sessionPercent)) : 0;
    const average = games
      ? Math.round(history.reduce((sum, entry) => sum + sessionPercent(entry), 0) / games)
      : 0;
    const dailyCount = history.filter((entry) => entry.mode === 'daily').length;
    return { games, best, average, dailyCount };
  }, [history]);

  const activePrompt = session?.prompts[session.index] ?? null;
  const currentRecord = session?.records.at(-1) ?? null;
  const currentCategory = activePrompt ? categoryMap.get(activePrompt.category) : undefined;
  const timerRatio = secondsLeft / QUESTION_SECONDS;

  const sessionShots = useMemo(
    () => session ? session.records.map((record) => recordShot(session.startedAt, record)) : [],
    [session],
  );
  const currentShot = phase === 'feedback' ? sessionShots.at(-1) ?? null : null;

  useEffect(() => {
    const refreshDate = () => {
      const currentKey = easternDateKey();
      setTodayKey((previous) => previous === currentKey ? previous : currentKey);
    };
    // Keep a home screen left open overnight in sync with the Eastern daily reset.
    const timer = window.setInterval(refreshDate, 1000);
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', refreshDate);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 40)));
    } catch {
      setNotice('Your session is safe for now, but this browser could not save history.');
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(FOCUS_KEY, JSON.stringify(selectedFocus));
    } catch {
      // Focus persistence is helpful but nonessential.
    }
  }, [selectedFocus]);

  useEffect(() => {
    try {
      localStorage.setItem(FOCUS_PRESETS_KEY, JSON.stringify(focusPresets));
    } catch {
      setNotice('Saved focuses could not be stored by this browser.');
    }
  }, [focusPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_KEY, String(soundEnabled));
    } catch {
      // Sound preference can safely fall back to the in-memory value.
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(DAILY_KEY, JSON.stringify(dailyAttempts));
    } catch {
      setNotice('Daily completion could not be saved in this browser.');
    }
  }, [dailyAttempts]);

  useEffect(() => {
    if (screen !== 'play' || phase !== 'answering' || secondsLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phase, screen, secondsLeft, session?.index]);

  useEffect(() => {
    if (screen === 'play' && phase === 'answering') {
      inputRef.current?.focus();
    }
  }, [phase, screen, session?.index]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!settingsOpen) return;
    function dismissOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (settingsButtonRef.current?.contains(target) || settingsPanelRef.current?.contains(target)) return;
      setSettingsOpen(false);
    }
    function dismissOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setSettingsOpen(false);
      settingsButtonRef.current?.focus();
    }
    document.addEventListener('pointerdown', dismissOnOutsideClick);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOnOutsideClick);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [settingsOpen]);

  const playTone = useCallback((kind: 'good' | 'soft' | 'done') => {
    if (!soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = kind === 'good' ? 520 : kind === 'done' ? 660 : 240;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.15);
      oscillator.addEventListener('ended', () => void context.close());
    } catch {
      // Audio feedback should never block play.
    }
  }, [soundEnabled]);

  const startSession = useCallback((mode: GameMode, focusOverride?: CategoryId[]) => {
    const focus = mode === 'focus' ? (focusOverride ?? selectedFocus) : allCategoryIds;
    if (mode === 'focus' && focus.length === 0) {
      setNotice('Pick at least one focus category first.');
      return;
    }
    if (mode === 'daily' && dailyAttempts[easternDateKey()]) {
      setNotice('Today’s Daily Seven is already complete. Come back tomorrow for a new set.');
      return;
    }
    if (mode === 'daily' && session?.mode === 'daily' &&
        easternDateKey(new Date(session.startedAt)) === easternDateKey() && !lastResult) {
      setScreen('play');
      setNotice('Resumed today’s Daily Seven.');
      return;
    }

    try {
      const prompts = pickPrompts({
        mode,
        focus,
        dateKey: mode === 'daily' ? easternDateKey() : undefined,
        seed: mode === 'daily' ? undefined : Math.floor(Date.now() % 2_147_483_647),
        count: SESSION_SIZE,
      });
      if (prompts.length === 0) {
        setNotice('No prompts are available for that mix yet. Try another category.');
        return;
      }
      resolvedRef.current = false;
      completionRef.current = false;
      setSession({ mode, focus, prompts, index: 0, records: [], startedAt: Date.now() });
      setInput('');
      setSecondsLeft(QUESTION_SECONDS);
      setPhase('answering');
      setLastResult(null);
      setShareStatus(null);
      setScreen('play');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setNotice('Odd One could not start that round. Please try again.');
    }
  }, [allCategoryIds, dailyAttempts, lastResult, selectedFocus, session]);

  const resolveQuestion = useCallback((kind: ResolveKind) => {
    if (!session || !activePrompt || screen !== 'play' || phase !== 'answering') return;
    if (kind === 'submit' && input.trim().length === 0) {
      setNotice('Type an answer, or use Skip if nothing comes to mind.');
      inputRef.current?.focus();
      return;
    }
    if (resolvedRef.current) return;
    resolvedRef.current = true;

    const cleanedInput = input.trim();
    let matched: Answer | null = null;
    try {
      matched = kind === 'submit' ? findAnswer(activePrompt, cleanedInput) : null;
    } catch {
      matched = null;
    }
    const score = matched ? scoreAnswer(matched) : 0;
    const record: RoundRecord = {
      promptId: activePrompt.id,
      question: activePrompt.question,
      category: activePrompt.category,
      input: cleanedInput,
      matchedText: matched?.text ?? null,
      rarity: matched?.rarity ?? null,
      score,
      kind,
    };

    setSession((current) => current ? { ...current, records: [...current.records, record] } : current);
    setLanded(false);
    setPhase('feedback');
    playTone(matched ? 'good' : 'soft');
  }, [activePrompt, input, phase, playTone, screen, session]);

  useEffect(() => {
    if (screen === 'play' && phase === 'answering' && secondsLeft === 0) {
      resolveQuestion('timeout');
    }
  }, [phase, resolveQuestion, screen, secondsLeft]);

  const finishSession = useCallback((finished: ActiveSession) => {
    if (completionRef.current) return;
    completionRef.current = true;
    const score = finished.records.reduce((sum, record) => sum + record.score, 0);
    const correct = finished.records.filter((record) => record.matchedText !== null).length;
    const entry: HistoryEntry = {
      id: `${finished.startedAt}-${finished.mode}`,
      dateKey: finished.mode === 'daily'
        ? easternDateKey(new Date(finished.startedAt))
        : easternDateKey(),
      completedAt: Date.now(),
      mode: finished.mode,
      score,
      correct,
      total: finished.prompts.length,
      focus: finished.focus,
    };
    setHistory((items) => [entry, ...items.filter((item) => item.id !== entry.id)].slice(0, 40));
    if (finished.mode === 'daily') {
      setDailyAttempts((attempts) => ({ ...attempts, [entry.dateKey]: true }));
    }
    setLastResult(entry);
    setShareStatus(null);
    setScreen('results');
    playTone('done');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [playTone]);

  const continueFromFeedback = useCallback(() => {
    if (!session || phase !== 'feedback') return;
    if (session.index >= session.prompts.length - 1) {
      finishSession(session);
      return;
    }
    resolvedRef.current = false;
    setSession((current) => current ? { ...current, index: current.index + 1 } : current);
    setInput('');
    setSecondsLeft(QUESTION_SECONDS);
    setPhase('answering');
  }, [finishSession, phase, session]);

  const toggleFocus = (id: CategoryId) => {
    setSelectedFocus((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const saveFocusPreset = () => {
    const name = focusName.trim();
    if (!name || selectedFocus.length === 0) {
      setNotice('Give this focus a name and select at least one category.');
      return;
    }
    setFocusPresets((current) => {
      const existing = current.find((preset) => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (existing) {
        return current.map((preset) => preset.id === existing.id
          ? { ...preset, name, categories: [...selectedFocus] }
          : preset);
      }
      const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return [{ id, name, categories: [...selectedFocus] }, ...current].slice(0, 12);
    });
    setFocusName('');
    setNotice(`${name} saved for next time.`);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && phase === 'answering') {
      event.preventDefault();
      resolveQuestion('submit');
    }
  };

  const copyText = async (text: string) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) throw new Error('Copy failed');
  };

  const copyResult = async () => {
    if (!lastResult) return;
    try {
      await copyText(buildShareText(lastResult, sessionShots));
      setShareStatus('Copied to clipboard');
    } catch {
      setShareStatus('Could not copy on this browser');
    }
  };

  const shareResult = async () => {
    if (!lastResult) return;
    const text = buildShareText(lastResult, sessionShots);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Odd One', text });
        setShareStatus('Shared');
      } else {
        await copyText(text);
        setShareStatus('Copied to clipboard');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setShareStatus('Share did not complete');
    }
  };


  const recentHistory = history.slice(0, 5);
  // Answers rarer than the one given (or the rarest few after a miss).
  const rareExamples = activePrompt
    ? [...activePrompt.answers]
      .sort((a, b) => a.rarity - b.rarity)
      .filter((answer) => currentRecord?.rarity == null || answer.rarity < currentRecord.rarity)
      .slice(0, 4)
    : [];
  const tension = Math.min(1, input.trim().length / 9);
  const resultArrows: PlacedArrow[] = sessionShots
    .map((shot, index) => ({ shot, index }))
    .filter(({ shot }) => shot.ring > 0)
    .map(({ shot, index }) => ({ id: `end-${index}`, x: shot.x, y: shot.y, zone: shot.zone }));
  const resultMisses = sessionShots.filter((shot) => shot.ring === 0).length;
  const resultUnshot = sessionShots.filter((shot) => shot.ring < 0).length;
  const previousBest = lastResult
    ? history
      .filter((entry) => entry.mode === lastResult.mode && entry.id !== lastResult.id)
      .reduce<number | null>((best, entry) => best === null ? entry.score : Math.max(best, entry.score), null)
    : null;
  const headline = resultHeadline(lastResult ? sessionPercent(lastResult) : 0);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand"
          type="button"
          onClick={() => setScreen('home')}
          aria-label="Odd One home"
        >
          <BrandMark />
          <span>Odd One</span>
        </button>

        <nav className="desktop-nav" aria-label="Primary navigation">
          <button type="button" onClick={() => { setScreen('home'); window.scrollTo({ top: 0 }); }}>Daily</button>
          <a href="#focus" onClick={() => setScreen('home')}>Topics</a>
          {history.length > 0 && <a href="#history" onClick={() => setScreen('home')}>History</a>}
        </nav>

        <div className="topbar-actions">
          {session && !lastResult && screen === 'home' && (
            <button className="resume-chip" type="button" onClick={() => setScreen('play')}>
              <Play size={13} fill="currentColor" /> Resume
            </button>
          )}
          <button
            className="icon-button"
            type="button"
            ref={settingsButtonRef}
            onClick={() => setSettingsOpen((value) => !value)}
            aria-label="Open settings"
            aria-expanded={settingsOpen}
            aria-controls="odd-one-settings"
          >
            <Settings size={19} />
          </button>
        </div>

        {settingsOpen && (
          <div className="settings-popover" id="odd-one-settings" role="group" aria-label="Settings" ref={settingsPanelRef}>
            <div className="settings-head">
              <strong>Settings</strong>
              <span>Saved on this device</span>
            </div>
            <button className="setting-row" type="button" aria-pressed={soundEnabled} onClick={() => setSoundEnabled((value) => !value)}>
              <span>{soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />} Sound cues</span>
              <span className={`switch ${soundEnabled ? 'is-on' : ''}`} aria-hidden="true"><span /></span>
            </button>
            <button
              className="setting-row setting-row--danger"
              type="button"
              disabled={history.length === 0}
              onClick={() => {
                setHistory([]);
                setSettingsOpen(false);
                setNotice('Session history cleared. Daily locks stay in place.');
              }}
            >
              <span><RotateCcw size={17} /> Clear session history</span>
            </button>
          </div>
        )}
      </header>

      {notice && (
        <div className="toast" role="status" aria-live="polite">
          <CircleAlert size={17} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button>
        </div>
      )}

      <main>
        {screen === 'home' && (
          <div className="home-view">
            <section className="hero-section">
              <div className="hero-copy">
                <h1>
                  <span className="hero-line">Common answers</span>
                  <span className="hero-line">are easy.</span>
                  <span className="hero-line"><mark className="gold-mark">Odd ones score.</mark></span>
                </h1>
                <p className="hero-lede">
                  Seven prompts, twenty-five seconds each. Give a valid answer nobody else would reach for. The rarer it is, the closer your arrow lands to the gold.
                </p>
                <div className="hero-actions">
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => startSession('daily')}
                    disabled={dailyDone}
                  >
                    {dailyDone ? <Check size={18} /> : <ArrowRight size={18} />}
                    {dailyDone ? 'Daily complete' : 'Play today’s seven'}
                  </button>
                  <button className="secondary-button" type="button" onClick={() => startSession('free')}>
                    <Shuffle size={17} /> Freeplay
                  </button>
                </div>
                <p className="hero-note">The daily is the same seven prompts for everyone, once a day. Freeplay shuffles every topic, as often as you like.</p>
              </div>

              <div className="daily-card">
                <div className="daily-card-top">
                  <span className="kicker">Daily seven</span>
                  <strong>{todayKey}</strong>
                  <span className={`daily-state ${dailyDone ? 'is-done' : ''}`}>
                    {dailyDone ? 'Shot' : 'Open'}
                  </span>
                </div>
                <div className="daily-card-body">
                  <div className="daily-card-example">
                    <p className="example-prompt">Example: <strong>Name a Beatle.</strong></p>
                    <Target
                      className="hero-target"
                      arrows={[
                        { id: 'demo-gold', x: 0.06, y: -0.1, zone: 'gold', label: 'Stuart Sutcliffe' },
                        { id: 'demo-blue', x: -0.46, y: 0.2, zone: 'blue', label: 'Ringo' },
                        { id: 'demo-white', x: 0.58, y: 0.68, zone: 'white', label: 'Paul' },
                      ]}
                      title="Example target for Name a Beatle: Stuart Sutcliffe lands in the gold, Ringo in the blue, Paul in the white."
                    />
                  </div>
                  <div className="ring-legend-wrap">
                    <table className="ring-legend">
                      <caption>How a shot scores</caption>
                      <tbody>
                        {LEGEND.map((row) => (
                          <tr key={row.zone}>
                            <td><RingChip zone={row.zone} label="" /></td>
                            <td>{row.label}</td>
                            <td className="ring-legend-pts">{row.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="ring-legend-note">Up to 100 a prompt, 700 a round. Rarity is our editorial estimate, not live player data.</p>
                  </div>
                </div>
              </div>
            </section>

            {stats.games > 0 && (
              <section className="stats-strip" id="stats" aria-label="Your Odd One stats">
                <div className="stat"><strong>{stats.games}</strong><span>rounds played</span></div>
                <div className="stat"><strong>{stats.best}<small>%</small></strong><span>best round</span></div>
                <div className="stat"><strong>{stats.average}<small>%</small></strong><span>average</span></div>
                <div className="stat"><strong>{stats.dailyCount}</strong><span>dailies done</span></div>
              </section>
            )}

            <section className="focus-section" id="focus">
              <div className="section-heading">
                <h2>Pick your topics</h2>
                <p>Choose one or more topics for a focus round. All seven prompts stay inside your mix.</p>
              </div>

              <div className="category-grid">
                {categories.map((category) => {
                  const selected = selectedFocus.includes(category.id);
                  return (
                    <button
                      className={`category-card ${selected ? 'is-selected' : ''}`}
                      type="button"
                      key={category.id}
                      onClick={() => toggleFocus(category.id)}
                      aria-pressed={selected}
                    >
                      <span className="category-check" aria-hidden="true">{selected && <Check size={15} strokeWidth={3} />}</span>
                      <span className="category-copy"><strong>{category.label}</strong><small>{category.description}</small></span>
                    </button>
                  );
                })}
              </div>

              <div className="focus-actions">
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => startSession('focus')}
                  disabled={selectedFocus.length === 0}
                >
                  Start 7-question focus <ArrowRight size={18} />
                </button>
                <button className="text-button" type="button" onClick={() => setSelectedFocus([])} disabled={!selectedFocus.length}>
                  Clear topics
                </button>
              </div>

              <details className="focus-preset-section">
                <summary>Save this mix as a preset</summary>
                <form
                  className="focus-save-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveFocusPreset();
                  }}
                >
                  <label htmlFor="focus-preset-name">Save this mix</label>
                  <div className="focus-save-row">
                    <input
                      id="focus-preset-name"
                      value={focusName}
                      maxLength={40}
                      onChange={(event) => setFocusName(event.target.value)}
                      placeholder="Name it, e.g. Maps and molecules"
                    />
                    <button type="submit" className="secondary-button" disabled={!focusName.trim() || selectedFocus.length === 0}>
                      Save focus
                    </button>
                  </div>
                </form>
              </details>
              {focusPresets.length > 0 && (
                  <div className="saved-focus-list" aria-label="Saved focuses">
                    {focusPresets.map((preset) => (
                      <div className="saved-focus-item" key={preset.id}>
                        <button
                          type="button"
                          className="saved-focus-play"
                          onClick={() => {
                            setSelectedFocus(preset.categories);
                            startSession('focus', preset.categories);
                          }}
                        >
                          <span>
                            <strong>{preset.name}</strong>
                            <small>{preset.categories.map((id) => categoryMap.get(id)?.label ?? id).join(' + ')}</small>
                          </span>
                          <Play size={15} fill="currentColor" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="saved-focus-remove"
                          aria-label={`Remove ${preset.name}`}
                          onClick={() => setFocusPresets((current) => current.filter((item) => item.id !== preset.id))}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
            </section>

            {history.length > 0 && (
            <section className="history-card" id="history">
              <div className="history-heading">
                <h2>Recent rounds</h2>
                <span>Saved in this browser only</span>
              </div>
                <table className="history-table">
                  <thead>
                    <tr><th scope="col">Round</th><th scope="col">When</th><th scope="col">Hits</th><th scope="col">Pts</th></tr>
                  </thead>
                  <tbody>
                    {recentHistory.map((entry) => (
                      <tr className="history-row" key={entry.id}>
                        <td>{modeLabel(entry.mode)}</td>
                        <td>{formatPlayedAt(entry.completedAt)}</td>
                        <td>{entry.correct}/{entry.total}</td>
                        <td><strong>{entry.score}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
            </section>
            )}
          </div>
        )}

        {screen === 'play' && session && activePrompt && (
          <section className="play-view">
            <div className="play-meta">
              <button className="text-button" type="button" onClick={() => setScreen('home')}>
                <Home size={16} /> Home
              </button>
              <div className="quiver" aria-label={`Question ${session.index + 1} of ${session.prompts.length}`}>
                {session.prompts.map((prompt, index) => {
                  const shot = sessionShots[index];
                  const state = index === session.index && phase === 'answering'
                    ? 'is-current'
                    : shot ? `is-${shot.zone}` : '';
                  return <span key={prompt.id} className={`quiver-slot ${state}`} />;
                })}
              </div>
              <div className="play-mode"><span>{modeLabel(session.mode)}</span><strong>{session.index + 1}/{session.prompts.length}</strong></div>
            </div>

            <article className={`question-card ${phase === 'feedback' ? 'is-feedback' : ''}`}>
              <div className="question-card-head">
                <span className="question-category">{currentCategory?.label}</span>
                {(
                  <div
                    className={`timer ${secondsLeft <= 7 && phase === 'answering' ? 'is-low' : ''} ${phase === 'feedback' ? 'is-frozen' : ''}`}
                    style={{ '--timer-ratio': timerRatio } as CSSProperties}
                    aria-label={`${secondsLeft} seconds remaining`}
                  >
                    <strong>{secondsLeft}s</strong>
                    <span className="timer-bar" aria-hidden="true"><span /></span>
                  </div>
                )}
              </div>

              <div className="question-copy">
                <h1>{activePrompt.question}</h1>
                <p>{activePrompt.hint}</p>
              </div>

              <div className="range-wrap">
                <Range
                  tension={phase === 'answering' ? tension : 1}
                  shot={currentShot}
                  shotKey={`${session.startedAt}-${session.index}`}
                  previous={[]}
                  remaining={session.prompts.length - session.index - (phase === 'feedback' ? 1 : 0)}
                  onLanded={() => setLanded(true)}
                />
              </div>

              {phase === 'answering' ? (
                <div className="answer-zone">
                  <label htmlFor="odd-answer">Your odd one</label>
                  <div className="answer-input-wrap">
                    <input
                      ref={inputRef}
                      id="odd-answer"
                      type="text"
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={handleInputKeyDown}
                      placeholder="One valid answer"
                      autoComplete="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      maxLength={80}
                    />
                    <button className="submit-answer" type="button" onClick={() => resolveQuestion('submit')}>
                      Lock in <ArrowRight size={18} />
                    </button>
                  </div>
                  <div className="answer-tools">
                    <span><kbd>Enter</kbd> to loose the arrow</span>
                    <button type="button" onClick={() => resolveQuestion('skip')}>Skip this one</button>
                  </div>
                </div>
              ) : currentRecord && currentShot && (
                <div className={`feedback-zone ${landed ? 'is-landed' : ''}`} aria-live="polite">
                  <div className={`feedback-result is-${currentShot.zone} ${currentRecord.matchedText ? 'is-hit' : 'is-miss'}`}>
                    <div className="feedback-score" aria-label={`${currentRecord.score} points`}>
                      <strong>{landed ? `+${currentRecord.score}` : ''}</strong>
                    </div>
                    <div className="feedback-copy">
                      <span className="feedback-verdict">{landed ? verdict(currentRecord) : 'Arrow in flight'}</span>
                      <strong>{currentRecord.matchedText ?? (currentRecord.input || 'No answer')}</strong>
                      <small>
                        {!landed
                          ? '\u00a0'
                          : currentRecord.matchedText
                            ? `${zoneVerdict(currentShot.zone)}: ${zoneLabel(currentShot.zone).toLowerCase()} ring.`
                            : currentRecord.kind === 'submit'
                              ? 'Missed the face. That answer isn’t on our list for this prompt.'
                              : 'No shot. The arrow stays in the quiver.'}
                      </small>
                    </div>
                  </div>

                  <OddnessMeter shot={currentShot} armed={landed} />

                  {rareExamples.length === 0 ? (
                    <p className="example-panel example-top">Nobody gets rarer than that. You found the rarest answer on our list.</p>
                  ) : (
                  <div className="example-panel">
                    <div className="example-heading">{currentRecord.matchedText ? 'Rarer picks you could have had' : 'Answers that would have scored'}</div>
                    <ul className="example-grid">
                      {rareExamples.map((answer) => {
                        const ring = scoreToRing(scoreAnswer(answer));
                        return (
                          <li className="example-answer" key={answer.text}>
                            <RingChip zone={ringZone(ring)} label="" />
                            <span>{answer.text}</span>
                            <strong>+{scoreAnswer(answer)}</strong>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  )}

                  <button className="primary-button next-button" type="button" onClick={continueFromFeedback}>
                    {session.index >= session.prompts.length - 1 ? 'See results' : 'Next question'} <ArrowRight size={18} />
                  </button>
                </div>
              )}
            </article>

          </section>
        )}

        {screen === 'results' && lastResult && session && (
          <section className="results-view">
            <div className="results-heading">
              <span className="kicker">{modeLabel(lastResult.mode)} complete</span>
              <h1>{headline.lead} <mark className="gold-mark">{headline.mark}</mark></h1>
            </div>

            <div className="score-hero">
              <Target
                className="results-target"
                arrows={resultArrows}
                title={`Your round: ${resultArrows.length} arrows on target${resultMisses ? `, ${resultMisses} missed` : ''}${resultUnshot ? `, ${resultUnshot} not shot` : ''}.`}
              />
              <div className="score-copy">
                <strong className="score-total">{lastResult.score}<small> / {lastResult.total * 100}</small></strong>
                <p>{lastResult.correct} of {lastResult.total} answers on the target.</p>
                <p className="score-benchmark">
                  {previousBest === null
                    ? `Your first ${modeLabel(lastResult.mode)} on record.`
                    : lastResult.score > previousBest
                      ? `New best. Your previous ${modeLabel(lastResult.mode)} best was ${previousBest}.`
                      : `Your ${modeLabel(lastResult.mode)} best: ${previousBest}.`}
                </p>
                <div className="share-block">
                  <span className="share-label">Your share card. Colours only, no answers.</span>
                  <span className="share-preview">
                    {sessionShots.map((shot, index) => <ShareDot key={index} zone={shot.zone} />)}
                  </span>
                  <div className="share-actions">
                    <button className="primary-button" type="button" onClick={shareResult}><Share2 size={17} /> Share result</button>
                    <button className="text-button" type="button" onClick={copyResult}><Copy size={16} /> Copy text</button>
                  </div>
                  {shareStatus && <span className="share-status" role="status">{shareStatus}</span>}
                </div>
              </div>
            </div>

            <ol className="round-recap">
              {session.records.map((record, index) => {
                const shot = sessionShots[index];
                return (
                  <li className="recap-row" key={`${record.promptId}-${index}`}>
                    <span className="recap-index">{index + 1}</span>
                    <RingChip zone={shot?.zone ?? 'none'} label="" />
                    <div className={`recap-answer${record.matchedText ? '' : ' is-missed'}`}>
                      {record.matchedText ? (
                        <strong>{record.matchedText}</strong>
                      ) : (
                        <strong>
                          Rarest pick: “{bestAnswer(record.promptId)}”
                          <s>{record.input || (record.kind === 'timeout' ? 'Time ran out' : 'Skipped')}</s>
                        </strong>
                      )}
                      <small>{record.question}</small>
                    </div>
                    <strong className="recap-score">+{record.score}</strong>
                  </li>
                );
              })}
            </ol>

            <div className="result-actions">
              {lastResult.mode === 'focus' && (
                <button className="primary-button" type="button" onClick={() => startSession('focus', lastResult.focus)}>
                  <RotateCcw size={17} /> Replay this focus
                </button>
              )}
              {lastResult.mode === 'free' && (
                <button className="primary-button" type="button" onClick={() => startSession('free')}>
                  <Shuffle size={17} /> Shuffle another
                </button>
              )}
              <button className="secondary-button" type="button" onClick={() => setScreen('home')}><Home size={17} /> Back home</button>
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <span className="brand brand--footer"><BrandMark />Odd One</span>
        <span>One odd answer at a time.</span>
      </footer>
    </div>
  );
}

const LEGEND: Array<{ zone: RingZone; rings: string; label: string; points: string }> = [
  { zone: 'gold', rings: '', label: 'Deep cut', points: '80–100' },
  { zone: 'red', rings: '', label: 'Rare pick', points: '50–65' },
  { zone: 'blue', rings: '', label: 'Solid odd one', points: '35' },
  { zone: 'black', rings: '', label: 'Familiar', points: '10–20' },
  { zone: 'white', rings: '', label: 'Crowd pick', points: '5' },
];

const promptById = new Map(allPrompts.map((prompt) => [prompt.id, prompt]));

function bestAnswer(promptId: string): string | null {
  const prompt = promptById.get(promptId);
  if (!prompt) return null;
  return [...prompt.answers].sort((a, b) => a.rarity - b.rarity)[0]?.text ?? null;
}

function ShareDot({ zone }: { zone: RingZone }) {
  return <span className={`share-dot share-dot--${zone}`} title={zoneLabel(zone)} />;
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--ring-white)" stroke="var(--ink)" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="11.5" fill="var(--ring-black)" />
      <circle cx="16" cy="16" r="8.5" fill="var(--ring-blue)" />
      <circle cx="16" cy="16" r="5.5" fill="var(--ring-red)" />
      <circle cx="16" cy="16" r="2.8" fill="var(--ring-gold)" />
      <circle cx="21.5" cy="12" r="1.6" fill="var(--ink)" stroke="var(--ring-white)" strokeWidth="0.8" />
    </svg>
  );
}

export default App;
