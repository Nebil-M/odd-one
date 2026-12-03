import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Copy,
  Flame,
  Gauge,
  History,
  Home,
  Layers3,
  Play,
  RotateCcw,
  Settings2,
  Share2,
  Shuffle,
  Sparkles,
  Target,
  TimerReset,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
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
import {
  categories,
  easternDateKey,
  findAnswer,
  pickPrompts,
  scoreAnswer,
  type Answer,
  type CategoryId,
  type Prompt,
} from './lib/game';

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

function rarityLabel(rarity: number): string {
  if (rarity <= 15) return 'deep cut';
  if (rarity <= 35) return 'rare pick';
  if (rarity <= 65) return 'solid odd one';
  return 'crowd favorite';
}

function sessionPercent(entry: Pick<HistoryEntry, 'score' | 'total'>): number {
  if (!entry.total) return 0;
  return Math.round((entry.score / (entry.total * 100)) * 100);
}

function buildShareText(entry: HistoryEntry): string {
  const blocks = Math.max(1, Math.min(7, Math.round((entry.score / Math.max(1, entry.total * 100)) * 7)));
  return [
    `Odd One · ${modeLabel(entry.mode)}`,
    `${entry.score} pts · ${entry.correct}/${entry.total} found`,
    `${'◆'.repeat(blocks)}${'◇'.repeat(7 - blocks)}`,
    'Curated rarity. One answer at a time.',
  ].join('\n');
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
      await copyText(buildShareText(lastResult));
      setShareStatus('Copied to clipboard');
    } catch {
      setShareStatus('Could not copy on this browser');
    }
  };

  const shareResult = async () => {
    if (!lastResult) return;
    const text = buildShareText(lastResult);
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
  const rareExamples = activePrompt
    ? [...activePrompt.answers].sort((a, b) => a.rarity - b.rarity).slice(0, 4)
    : [];

  return (
    <div className="app-shell">
      <div className="ambient-orb ambient-orb--one" aria-hidden="true" />
      <div className="ambient-orb ambient-orb--two" aria-hidden="true" />

      <header className="topbar">
        <button
          className="brand"
          type="button"
          onClick={() => setScreen('home')}
          aria-label="Odd One home"
        >
          <span className="brand-mark" aria-hidden="true"><Sparkles size={18} /></span>
          <span>Odd One</span>
        </button>

        <nav className="desktop-nav" aria-label="Primary navigation">
          <button type="button" onClick={() => setScreen('home')}><Home size={16} /> Home</button>
          <a href="#focus" onClick={() => setScreen('home')}><Target size={16} /> Focus</a>
          <a href="#stats" onClick={() => setScreen('home')}><Gauge size={16} /> Stats</a>
        </nav>

        <div className="topbar-actions">
          {session && screen === 'home' && (
            <button className="resume-chip" type="button" onClick={() => setScreen('play')}>
              <Play size={14} fill="currentColor" /> Resume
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
            <Settings2 size={19} />
          </button>
        </div>

        {settingsOpen && (
          <div className="settings-popover" id="odd-one-settings" role="group" aria-label="Settings" ref={settingsPanelRef}>
            <div>
              <strong>Settings</strong>
              <span>Saved on this device</span>
            </div>
            <button className="setting-row" type="button" aria-pressed={soundEnabled} onClick={() => setSoundEnabled((value) => !value)}>
              <span>{soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />} Sound cues</span>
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
              <span><History size={18} /> Clear session history</span>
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
                <span className="eyebrow"><Flame size={15} /> Find the answer nobody else thinks of</span>
                <h1>Common answers are easy.<br /><em>Odd ones score.</em></h1>
                <p>
                  Seven quick prompts. Twenty-five seconds each. Give a valid answer, then see how unusual your pick is in our curated rarity set.
                </p>
                <div className="hero-actions">
                  <button
                    className="primary-button primary-button--coral"
                    type="button"
                    onClick={() => startSession('daily')}
                    disabled={dailyDone}
                  >
                    {dailyDone ? <Check size={18} /> : <Zap size={18} fill="currentColor" />}
                    {dailyDone ? 'Daily complete' : 'Play today’s seven'}
                  </button>
                  <button className="secondary-button" type="button" onClick={() => startSession('free')}>
                    <Shuffle size={18} /> Freeplay
                  </button>
                </div>
                <div className="hero-footnote">
                  <span><Clock3 size={15} /> ~4 minutes</span>
                  <span><Layers3 size={15} /> 6 categories</span>
                  <span><Sparkles size={15} /> Curated rarity estimates</span>
                </div>
              </div>

              <div className="daily-card-wrap">
                <div className="daily-card">
                  <div className="daily-card-top">
                    <div>
                      <span className="kicker">Daily Seven</span>
                      <strong>{todayKey}</strong>
                    </div>
                    <span className={`daily-state ${dailyDone ? 'is-done' : ''}`}>
                      {dailyDone ? 'Completed' : 'Fresh today'}
                    </span>
                  </div>
                  <div className="mock-question">
                    <span className="mock-index">01</span>
                    <p>Name a country whose flag includes a star.</p>
                    <div className="mock-answer"><span>Vietnam</span><span>?</span></div>
                  </div>
                  <div className="rarity-ruler" aria-hidden="true">
                    <span>rarer</span>
                    <div><i /><i /><i /><i /><i /></div>
                    <span>common</span>
                  </div>
                  <div className="daily-card-score">
                    <div><span>Score rare</span><strong>+90</strong></div>
                    <div><span>Keep moving</span><strong>25s</strong></div>
                  </div>
                </div>
                <div className="floating-tag floating-tag--violet">one answer</div>
                <div className="floating-tag floating-tag--lime">no lookup</div>
              </div>
            </section>

            <section className="stats-strip" id="stats" aria-label="Your Odd One stats">
              <article>
                <span className="stat-icon stat-icon--coral"><Play size={17} fill="currentColor" /></span>
                <div><strong>{stats.games}</strong><span>sessions played</span></div>
              </article>
              <article>
                <span className="stat-icon stat-icon--violet"><Trophy size={18} /></span>
                <div><strong>{stats.best}%</strong><span>best rarity score</span></div>
              </article>
              <article>
                <span className="stat-icon stat-icon--lime"><Gauge size={18} /></span>
                <div><strong>{stats.average}%</strong><span>average score</span></div>
              </article>
              <article>
                <span className="stat-icon stat-icon--navy"><Flame size={18} /></span>
                <div><strong>{stats.dailyCount}</strong><span>daily finishes</span></div>
              </article>
            </section>

            <section className="focus-section" id="focus">
              <div className="section-heading">
                <div>
                  <span className="eyebrow"><Target size={15} /> Build a focus run</span>
                  <h2>Pick your knowledge pockets.</h2>
                  <p>Select one or several. Your next seven prompts will stay inside that mix.</p>
                </div>
                <span className="selection-count">{selectedFocus.length} selected</span>
              </div>

              <div className="category-grid">
                {categories.map((category, index) => {
                  const selected = selectedFocus.includes(category.id);
                  return (
                    <button
                      className={`category-card ${selected ? 'is-selected' : ''}`}
                      type="button"
                      key={category.id}
                      onClick={() => toggleFocus(category.id)}
                      aria-pressed={selected}
                      style={{ '--category-color': category.color, '--stagger': `${index * 35}ms` } as CSSProperties}
                    >
                      <span className="category-emoji" aria-hidden="true">{category.emoji}</span>
                      <span className="category-copy"><strong>{category.label}</strong><small>{category.description}</small></span>
                      <span className="category-check">{selected ? <Check size={16} /> : <span />}</span>
                    </button>
                  );
                })}
              </div>

              <div className="focus-preset-section">
                <div className="focus-preset-heading">
                  <strong>Make it your focus.</strong>
                  <span>Name a mix and save it for another round.</span>
                </div>
                <form
                  className="focus-save-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveFocusPreset();
                  }}
                >
                  <label className="sr-only" htmlFor="focus-preset-name">Focus name</label>
                  <input
                    id="focus-preset-name"
                    value={focusName}
                    maxLength={40}
                    onChange={(event) => setFocusName(event.target.value)}
                    placeholder="e.g. My science & world mix"
                  />
                  <button type="submit" className="secondary-button" disabled={!focusName.trim() || selectedFocus.length === 0}>
                    <Check size={16} /> Save focus
                  </button>
                </form>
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
                          <Play size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="saved-focus-remove"
                          aria-label={`Remove ${preset.name}`}
                          onClick={() => setFocusPresets((current) => current.filter((item) => item.id !== preset.id))}
                        >
                          <X size={17} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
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
                  <RotateCcw size={16} /> Reset picks
                </button>
              </div>
            </section>

            <section className="bottom-grid">
              <article className="freeplay-card">
                <div className="freeplay-art" aria-hidden="true"><span>?</span><span>!</span><span>◎</span></div>
                <div>
                  <span className="eyebrow"><Shuffle size={15} /> No plan required</span>
                  <h2>Mix everything.</h2>
                  <p>Freeplay pulls seven prompts from across the full deck. Great for a fast warm-up.</p>
                  <button className="secondary-button secondary-button--dark" type="button" onClick={() => startSession('free')}>
                    Shuffle a round <ChevronRight size={18} />
                  </button>
                </div>
              </article>

              <article className="history-card">
                <div className="history-heading">
                  <div><span className="eyebrow"><History size={15} /> On this device</span><h2>Recent runs</h2></div>
                  <span>{history.length} total</span>
                </div>
                {recentHistory.length === 0 ? (
                  <div className="empty-history">
                    <span>◇</span>
                    <p>Your first scorecard will land here.</p>
                  </div>
                ) : (
                  <div className="history-list">
                    {recentHistory.map((entry) => (
                      <div className="history-row" key={entry.id}>
                        <span className={`mode-dot mode-dot--${entry.mode}`} aria-hidden="true" />
                        <div><strong>{modeLabel(entry.mode)}</strong><small>{formatPlayedAt(entry.completedAt)}</small></div>
                        <div className="history-score"><strong>{entry.score}</strong><small>{entry.correct}/{entry.total}</small></div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </section>
          </div>
        )}

        {screen === 'play' && session && activePrompt && (
          <section className="play-view">
            <div className="play-meta">
              <button className="text-button" type="button" onClick={() => setScreen('home')}>
                <Home size={16} /> Home
              </button>
              <div className="play-mode"><span>{modeLabel(session.mode)}</span><strong>{session.index + 1} / {session.prompts.length}</strong></div>
            </div>

            <div className="progress-track" aria-label={`Question ${session.index + 1} of ${session.prompts.length}`}>
              {session.prompts.map((prompt, index) => (
                <span
                  key={prompt.id}
                  className={index < session.index ? 'is-done' : index === session.index ? 'is-current' : ''}
                />
              ))}
            </div>

            <article className={`question-card ${phase === 'feedback' ? 'is-feedback' : ''}`}>
              <div className="question-card-head">
                <span
                  className="question-category"
                  style={{ '--category-color': currentCategory?.color ?? '#6f65db' } as CSSProperties}
                >
                  <span aria-hidden="true">{currentCategory?.emoji}</span> {currentCategory?.label}
                </span>
                <div
                  className={`timer ${secondsLeft <= 7 && phase === 'answering' ? 'is-low' : ''}`}
                  style={{ '--timer-ratio': timerRatio } as CSSProperties}
                  aria-label={`${secondsLeft} seconds remaining`}
                >
                  <svg viewBox="0 0 44 44" aria-hidden="true">
                    <circle cx="22" cy="22" r="19" />
                    <circle className="timer-progress" cx="22" cy="22" r="19" pathLength="100" />
                  </svg>
                  <strong>{phase === 'feedback' ? '✓' : secondsLeft}</strong>
                </div>
              </div>

              <div className="question-copy">
                <span className="question-number">Question {String(session.index + 1).padStart(2, '0')}</span>
                <h1>{activePrompt.question}</h1>
                <p><Sparkles size={15} /> {activePrompt.hint}</p>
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
                      placeholder="Type one valid answer…"
                      autoComplete="off"
                      maxLength={80}
                    />
                    <button className="submit-answer" type="button" onClick={() => resolveQuestion('submit')}>
                      Lock in <ArrowRight size={18} />
                    </button>
                  </div>
                  <div className="answer-tools">
                    <span><kbd>Enter</kbd> to submit</span>
                    <button type="button" onClick={() => resolveQuestion('skip')}>Skip this one</button>
                  </div>
                </div>
              ) : currentRecord && (
                <div className="feedback-zone" aria-live="polite">
                  <div className={`feedback-result ${currentRecord.matchedText ? 'is-hit' : 'is-miss'}`}>
                    <span className="feedback-icon">{currentRecord.matchedText ? <Check size={22} /> : <X size={22} />}</span>
                    <div>
                      <span>
                        {currentRecord.kind === 'timeout'
                          ? 'Time ran out'
                          : currentRecord.kind === 'skip'
                            ? 'Skipped'
                            : currentRecord.matchedText
                              ? 'That counts'
                              : 'Not in this set'}
                      </span>
                      <strong>{currentRecord.matchedText ?? (currentRecord.input || 'No answer')}</strong>
                      {currentRecord.matchedText && currentRecord.rarity !== null && (
                        <small>{rarityLabel(currentRecord.rarity)} · curated rarity {currentRecord.rarity}/100</small>
                      )}
                    </div>
                    <div className="feedback-score"><span>score</span><strong>+{currentRecord.score}</strong></div>
                  </div>

                  <div className="example-panel">
                    <div className="example-heading"><span>Rare answers from this prompt</span><small>curated estimates</small></div>
                    <div className="example-grid">
                      {rareExamples.map((answer) => (
                        <div className="example-answer" key={answer.text}>
                          <span>{answer.text}</span>
                          <strong>+{scoreAnswer(answer)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button className="primary-button next-button" type="button" onClick={continueFromFeedback}>
                    {session.index >= session.prompts.length - 1 ? 'See results' : 'Next question'} <ArrowRight size={18} />
                  </button>
                </div>
              )}
            </article>

            <div className="play-footnote">
              <TimerReset size={16} /> Answers are checked against this prompt’s curated set; rarity is an estimate, not live player data.
            </div>
          </section>
        )}

        {screen === 'results' && lastResult && session && (
          <section className="results-view">
            <div className="result-burst" aria-hidden="true"><span>✦</span><span>◆</span><span>●</span><span>✧</span></div>
            <div className="results-heading">
              <span className="eyebrow"><Trophy size={16} /> {modeLabel(lastResult.mode)} complete</span>
              <h1>You found your <em>odd ones.</em></h1>
              <p>Seven prompts down. Here’s how your curated rarity picks stacked up.</p>
            </div>

            <div className="score-hero">
              <div className="score-ring" style={{ '--score-percent': sessionPercent(lastResult) } as CSSProperties}>
                <div><strong>{lastResult.score}</strong><span>points</span></div>
              </div>
              <div className="score-copy">
                <span>Rarity score</span>
                <strong>{sessionPercent(lastResult)}%</strong>
                <p>{lastResult.correct} of {lastResult.total} prompts matched an answer in the curated set.</p>
              </div>
            </div>

            <div className="round-recap">
              {session.records.map((record, index) => {
                const category = categoryMap.get(record.category);
                return (
                  <div className="recap-row" key={`${record.promptId}-${index}`}>
                    <span className="recap-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="recap-emoji" aria-hidden="true">{category?.emoji}</span>
                    <div className="recap-answer"><strong>{record.matchedText ?? (record.input || 'Skipped')}</strong><small>{record.question}</small></div>
                    <strong className="recap-score">+{record.score}</strong>
                  </div>
                );
              })}
            </div>

            <div className="share-card">
              <div><span className="eyebrow"><Sparkles size={15} /> Keep the answers secret</span><h2>Share the score, not the spoilers.</h2></div>
              <div className="share-actions">
                <button className="primary-button" type="button" onClick={shareResult}><Share2 size={17} /> Share</button>
                <button className="secondary-button" type="button" onClick={copyResult}><Copy size={17} /> Copy</button>
              </div>
              {shareStatus && <span className="share-status" role="status">{shareStatus}</span>}
            </div>

            <div className="result-actions">
              {lastResult.mode === 'focus' && (
                <button className="primary-button primary-button--coral" type="button" onClick={() => startSession('focus', lastResult.focus)}>
                  <RotateCcw size={17} /> Replay this focus
                </button>
              )}
              {lastResult.mode === 'free' && (
                <button className="primary-button primary-button--coral" type="button" onClick={() => startSession('free')}>
                  <Shuffle size={17} /> Shuffle another
                </button>
              )}
              <button className="secondary-button" type="button" onClick={() => setScreen('home')}><Home size={17} /> Back home</button>
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <span className="brand brand--footer"><span className="brand-mark" aria-hidden="true"><Sparkles size={15} /></span>Odd One</span>
        <span>Curated rarity trivia · built for quick thinking</span>
      </footer>
    </div>
  );
}

export default App;
