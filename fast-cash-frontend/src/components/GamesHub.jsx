import React, { useState, useEffect, useCallback } from 'react';

const BEST_SCORES_KEY = 'fastcash_games_best_v1';

const readBestScores = () => {
  try {
    const raw = window.localStorage.getItem(BEST_SCORES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const saveBestScore = (gameKey, level, score, lowerIsBetter = false) => {
  try {
    const all = readBestScores();
    const k = `${gameKey}:${level}`;
    const prev = all[k];
    const shouldSave =
      prev === undefined ||
      (lowerIsBetter ? score < prev : score > prev);
    if (shouldSave) {
      all[k] = score;
      window.localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(all));
    }
    return all;
  } catch {
    return {};
  }
};

const LEVELS = [
  { key: 'easy', label: 'Easy', color: 'var(--success)', soft: 'var(--success-soft)' },
  { key: 'medium', label: 'Medium', color: 'var(--warning)', soft: 'var(--warning-soft)' },
  { key: 'hard', label: 'Hard', color: 'var(--danger)', soft: 'var(--danger-soft)' },
];

// ============================================================================
// 1. Memory Card Match (Light SVG Graphics)
// ============================================================================
const MEMORY_SYMBOLS = [
  { id: 'gem', label: 'Gem', icon: '💎', bg: '#E0F2FE', fg: '#0284C7' },
  { id: 'sun', label: 'Sun', icon: '☀️', bg: '#FEF3C7', fg: '#D97706' },
  { id: 'leaf', label: 'Leaf', icon: '🌿', bg: '#DCFCE7', fg: '#15803D' },
  { id: 'star', label: 'Star', icon: '⭐', bg: '#FEF9C3', fg: '#CA8A04' },
  { id: 'flower', label: 'Blossom', icon: '🌸', bg: '#FCE7F3', fg: '#DB2777' },
  { id: 'bolt', label: 'Spark', icon: '⚡', bg: '#EDE9FE', fg: '#7C3AED' },
  { id: 'rocket', label: 'Rocket', icon: '🚀', bg: '#FFE4E6', fg: '#E11D48' },
  { id: 'coin', label: 'Coin', icon: '🪙', bg: '#FFEDD5', fg: '#EA580C' },
  { id: 'moon', label: 'Moon', icon: '🌙', bg: '#E0E7FF', fg: '#4338CA' },
  { id: 'crown', label: 'Crown', icon: '👑', bg: '#FEF3C7', fg: '#B45309' },
  { id: 'heart', label: 'Heart', icon: '💜', bg: '#F3E8FF', fg: '#9333EA' },
  { id: 'clover', label: 'Clover', icon: '🍀', bg: '#D1FAE5', fg: '#047857' },
];

function MemoryMatchGame({ level, onBestUpdate }) {
  const pairCount = level === 'easy' ? 6 : level === 'medium' ? 8 : 12;
  const colsClass = level === 'easy' ? 'grid-cols-3 sm:grid-cols-4' : level === 'medium' ? 'grid-cols-4' : 'grid-cols-4 sm:grid-cols-6';

  const createDeck = useCallback(() => {
    const picked = MEMORY_SYMBOLS.slice(0, pairCount);
    const doubled = [...picked, ...picked].map((item, idx) => ({
      ...item,
      uid: `${item.id}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      matched: false,
    }));
    for (let i = doubled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
    }
    return doubled;
  }, [pairCount]);

  const [cards, setCards] = useState(() => createDeck());
  const [flippedIndices, setFlippedIndices] = useState([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [won, setWon] = useState(false);

  const resetGame = useCallback(() => {
    setCards(createDeck());
    setFlippedIndices([]);
    setMoves(0);
    setSeconds(0);
    setWon(false);
  }, [createDeck]);

  useEffect(() => {
    resetGame();
  }, [level, resetGame]);

  useEffect(() => {
    if (won) return undefined;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won]);

  const handleFlip = (idx) => {
    if (won || flippedIndices.length >= 2) return;
    if (flippedIndices.includes(idx) || cards[idx].matched) return;

    const nextFlipped = [...flippedIndices, idx];
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [a, b] = nextFlipped;
      if (cards[a].id === cards[b].id) {
        setTimeout(() => {
          setCards((prev) => {
            const updated = prev.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
            if (updated.every((c) => c.matched)) {
              setWon(true);
              onBestUpdate('memory', level, nextMoves, true);
            }
            return updated;
          });
          setFlippedIndices([]);
        }, 280);
      } else {
        setTimeout(() => setFlippedIndices([]), 650);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs font-bold">
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Moves: <strong className="tabular-nums">{moves}</strong>
          </span>
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Time: <strong className="tabular-nums">{seconds}s</strong>
          </span>
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Pairs: <strong className="tabular-nums">{cards.filter((c) => c.matched).length / 2} / {pairCount}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={resetGame}
          className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition hover:-translate-y-0.5"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          ↻ New Shuffle
        </button>
      </div>

      {won && (
        <div
          className="p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }}
        >
          <span>🎉 Nicely done! Solved {pairCount} pairs in {moves} moves ({seconds}s).</span>
          <button type="button" onClick={resetGame} className="underline cursor-pointer">
            Play Again
          </button>
        </div>
      )}

      <div className={`grid ${colsClass} gap-2.5 sm:gap-3 max-w-xl mx-auto`}>
        {cards.map((card, idx) => {
          const isOpen = card.matched || flippedIndices.includes(idx);
          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleFlip(idx)}
              className="aspect-square rounded-2xl border-2 flex flex-col items-center justify-center transition duration-200 cursor-pointer select-none shadow-xs hover:-translate-y-0.5"
              style={
                isOpen
                  ? {
                      backgroundColor: card.bg,
                      borderColor: card.matched ? 'var(--success)' : 'var(--primary)',
                      color: card.fg,
                    }
                  : {
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-muted)',
                    }
              }
              aria-label={isOpen ? card.label : 'Hidden card'}
            >
              {isOpen ? (
                <>
                  <span className="text-2xl sm:text-3xl leading-none">{card.icon}</span>
                  <span className="text-[10px] font-extrabold mt-1">{card.label}</span>
                </>
              ) : (
                <span className="text-lg font-black opacity-50">✦</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 2. Quick Math & Cash Sprint
// ============================================================================
function buildMathQuestion(level) {
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  let prompt = '';
  let answer = 0;

  if (level === 'easy') {
    const a = rand(12, 85);
    const b = rand(10, 65);
    if (Math.random() > 0.45) {
      prompt = `${a} + ${b} = ?`;
      answer = a + b;
    } else {
      const big = Math.max(a, b);
      const small = Math.min(a, b);
      prompt = `${big} − ${small} = ?`;
      answer = big - small;
    }
  } else if (level === 'medium') {
    const mode = rand(1, 3);
    if (mode === 1) {
      const a = rand(12, 28);
      const b = rand(4, 14);
      prompt = `${a} × ${b} = ?`;
      answer = a * b;
    } else if (mode === 2) {
      const pct = rand(1, 5);
      const base = rand(1, 9) * 1000;
      prompt = `${pct}% of ₹${base.toLocaleString('en-IN')} = ?`;
      answer = (base * pct) / 100;
    } else {
      const b = rand(4, 15);
      const q = rand(6, 25);
      prompt = `${b * q} ÷ ${b} = ?`;
      answer = q;
    }
  } else {
    const mode = rand(1, 3);
    if (mode === 1) {
      const a = rand(15, 45);
      const b = rand(6, 18);
      const c = rand(10, 75);
      prompt = `(${a} × ${b}) + ${c} = ?`;
      answer = a * b + c;
    } else if (mode === 2) {
      const pct = [1.5, 2, 2.5, 3][rand(0, 3)];
      const base = rand(2, 12) * 2000;
      prompt = `Net after ${pct}% on ₹${base.toLocaleString('en-IN')}?`;
      answer = Math.round(base - (base * pct) / 100);
    } else {
      const a = rand(120, 480);
      const b = rand(40, 180);
      const c = rand(15, 60);
      prompt = `${a} + ${b} − ${c} = ?`;
      answer = a + b - c;
    }
  }

  const opts = new Set([answer]);
  while (opts.size < 4) {
    const offset = rand(-25, 25);
    const candidate = Math.max(0, answer + (offset === 0 ? 7 : offset));
    opts.add(candidate);
  }
  const choices = Array.from(opts).sort(() => Math.random() - 0.5);
  return { prompt, answer, choices };
}

function MathSprintGame({ level, onBestUpdate }) {
  const totalTime = level === 'hard' ? 35 : 45;
  const [running, setRunning] = useState(false);
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [question, setQuestion] = useState(() => buildMathQuestion(level));
  const [flash, setFlash] = useState('');

  const startSprint = useCallback(() => {
    setScore(0);
    setStreak(0);
    setTimeLeft(totalTime);
    setQuestion(buildMathQuestion(level));
    setFlash('');
    setRunning(true);
  }, [level, totalTime]);

  useEffect(() => {
    setRunning(false);
    setTimeLeft(totalTime);
    setScore(0);
    setStreak(0);
    setQuestion(buildMathQuestion(level));
  }, [level, totalTime]);

  useEffect(() => {
    if (!running) return undefined;
    if (timeLeft <= 0) {
      setRunning(false);
      onBestUpdate('math', level, score, false);
      return undefined;
    }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [running, timeLeft, score, level, onBestUpdate]);

  const handleAnswer = (val) => {
    if (!running) return;
    if (val === question.answer) {
      const nextStreak = streak + 1;
      const pts = 10 + Math.min(20, nextStreak * 2);
      setScore((s) => s + pts);
      setStreak(nextStreak);
      setFlash('correct');
    } else {
      setStreak(0);
      setFlash('wrong');
    }
    setQuestion(buildMathQuestion(level));
    setTimeout(() => setFlash(''), 220);
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Score: <strong className="tabular-nums">{score}</strong>
          </span>
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Streak: <strong className="tabular-nums">{streak}🔥</strong>
          </span>
        </div>
        <span
          className="px-3 py-1 rounded-full border tabular-nums"
          style={{
            backgroundColor: timeLeft <= 10 && running ? 'var(--danger-soft)' : 'var(--primary-soft)',
            color: timeLeft <= 10 && running ? 'var(--danger)' : 'var(--text)',
            borderColor: 'var(--border)',
          }}
        >
          ⏱ {timeLeft}s
        </span>
      </div>

      <div
        className="rounded-3xl border p-6 text-center space-y-5 transition"
        style={{
          backgroundColor:
            flash === 'correct'
              ? 'var(--success-soft)'
              : flash === 'wrong'
                ? 'var(--danger-soft)'
                : 'var(--surface-2)',
          borderColor: 'var(--border)',
        }}
      >
        {!running && timeLeft === totalTime ? (
          <div className="space-y-3 py-4">
            <div className="text-4xl">🧮</div>
            <h4 className="text-lg font-extrabold" style={{ color: 'var(--text)' }}>
              Ready for {level.toUpperCase()} Cash &amp; Math Sprint?
            </h4>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Answer as many questions as possible in {totalTime} seconds!
            </p>
            <button
              type="button"
              onClick={startSprint}
              className="px-6 py-2.5 rounded-full text-xs font-extrabold cursor-pointer transition hover:-translate-y-0.5"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
            >
              ▶ Start Sprint
            </button>
          </div>
        ) : !running && timeLeft === 0 ? (
          <div className="space-y-3 py-4">
            <div className="text-4xl">🏆</div>
            <h4 className="text-xl font-black" style={{ color: 'var(--text)' }}>
              Time&apos;s Up! Final Score: {score}
            </h4>
            <button
              type="button"
              onClick={startSprint}
              className="px-6 py-2.5 rounded-full text-xs font-extrabold cursor-pointer transition hover:-translate-y-0.5"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
            >
              ↻ Play Again
            </button>
          </div>
        ) : (
          <>
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Solve Fast
            </div>
            <div className="text-2xl sm:text-3xl font-black tabular-nums" style={{ color: 'var(--text)' }}>
              {question.prompt}
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              {question.choices.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleAnswer(ch)}
                  className="py-3.5 px-4 rounded-2xl border text-base font-extrabold tabular-nums cursor-pointer transition hover:-translate-y-0.5 active:scale-95"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  {ch.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. Slide & Solve Number Puzzle (3x3 Easy, 4x4 Medium, 5x5 Hard)
// ============================================================================
function makeSolvableTiles(size) {
  const total = size * size;
  const arr = Array.from({ length: total }, (_, i) => (i + 1) % total);
  let emptyIdx = total - 1;
  // Make guaranteed solvable random valid moves from solved board
  const steps = size * size * 18;
  for (let s = 0; s < steps; s += 1) {
    const r = Math.floor(emptyIdx / size);
    const c = emptyIdx % size;
    const neighbors = [];
    if (r > 0) neighbors.push(emptyIdx - size);
    if (r < size - 1) neighbors.push(emptyIdx + size);
    if (c > 0) neighbors.push(emptyIdx - 1);
    if (c < size - 1) neighbors.push(emptyIdx + 1);
    const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
    [arr[emptyIdx], arr[pick]] = [arr[pick], arr[emptyIdx]];
    emptyIdx = pick;
  }
  return arr;
}

function SlidePuzzleGame({ level, onBestUpdate }) {
  const size = level === 'easy' ? 3 : level === 'medium' ? 4 : 5;
  const [tiles, setTiles] = useState(() => makeSolvableTiles(size));
  const [moves, setMoves] = useState(0);
  const [solved, setSolved] = useState(false);

  const resetPuzzle = useCallback(() => {
    setTiles(makeSolvableTiles(size));
    setMoves(0);
    setSolved(false);
  }, [size]);

  useEffect(() => {
    resetPuzzle();
  }, [level, resetPuzzle]);

  const isSolvedBoard = (arr) =>
    arr.every((v, idx) => (idx === arr.length - 1 ? v === 0 : v === idx + 1));

  const handleTileClick = (idx) => {
    if (solved) return;
    const emptyIdx = tiles.indexOf(0);
    const r1 = Math.floor(idx / size);
    const c1 = idx % size;
    const r2 = Math.floor(emptyIdx / size);
    const c2 = emptyIdx % size;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

    const next = [...tiles];
    [next[idx], next[emptyIdx]] = [next[emptyIdx], next[idx]];
    const nextMoves = moves + 1;
    setTiles(next);
    setMoves(nextMoves);
    if (isSolvedBoard(next)) {
      setSolved(true);
      onBestUpdate('puzzle', level, nextMoves, true);
    }
  };

  return (
    <div className="max-w-md mx-auto space-y-4">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
          Grid: <strong>{size}×{size}</strong> &bull; Moves: <strong className="tabular-nums">{moves}</strong>
        </span>
        <button
          type="button"
          onClick={resetPuzzle}
          className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          ↻ Shuffle
        </button>
      </div>

      {solved && (
        <div
          className="p-3 rounded-2xl border text-xs font-bold text-center"
          style={{ backgroundColor: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }}
        >
          🎉 Puzzle Solved in {moves} moves!
        </div>
      )}

      <div
        className="grid gap-2 p-3 rounded-2xl border"
        style={{
          gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
          backgroundColor: 'var(--surface-2)',
          borderColor: 'var(--border)',
        }}
      >
        {tiles.map((val, idx) => {
          const isCorrectPos = val !== 0 && val === idx + 1;
          return (
            <button
              key={`tile-${idx}`}
              type="button"
              disabled={val === 0}
              onClick={() => handleTileClick(idx)}
              className={`aspect-square rounded-xl border font-black tabular-nums flex items-center justify-center transition ${
                val === 0 ? 'opacity-0 cursor-default' : 'cursor-pointer hover:-translate-y-0.5 active:scale-95 text-base sm:text-lg shadow-xs'
              }`}
              style={
                val === 0
                  ? {}
                  : {
                      backgroundColor: isCorrectPos ? 'var(--success-soft)' : 'var(--surface)',
                      borderColor: isCorrectPos ? 'var(--success)' : 'var(--border)',
                      color: isCorrectPos ? 'var(--success)' : 'var(--text)',
                    }
              }
            >
              {val || ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 4. Brain Out (15 Easy + 15 Medium + 15 Hard — Sentence + Image Only, No Clues)
// ============================================================================
const BRAIN_OUT_LEVELS = {
  easy: [
    {
      id: 'e1',
      title: 'Wake the Sleepy Owl',
      sentenceParts: ['It is ', { word: 'dark', key: 'dark' }, ' night, so the owl is sleeping.'],
      wordKey: 'dark',
      requiredTaps: 1,
      scene: { bgBefore: '#1E1B4B', bgAfter: '#E0F2FE', groundBefore: '#312E81', groundAfter: '#BBF7D0', mainEmojiBefore: '🦉💤', mainEmojiAfter: '🦉☀️', propEmojiBefore: '☁️', propEmojiAfter: '🌤️', labelBefore: 'Sleeping...', labelAfter: 'Wide Awake!' },
    },
    {
      id: 'e2',
      title: 'Bloom the Flower',
      sentenceParts: ['The little sprout is ', { word: 'dry', key: 'dry' }, ' under the sun.'],
      wordKey: 'dry',
      requiredTaps: 1,
      scene: { bgBefore: '#FFFBEB', bgAfter: '#F0FDF4', groundBefore: '#FDE68A', groundAfter: '#BBF7D0', mainEmojiBefore: '🌱', mainEmojiAfter: '🌸', propEmojiBefore: '☁️', propEmojiAfter: '🌧️', labelBefore: 'Thirsty Sprout', labelAfter: 'Bloomed!' },
    },
    {
      id: 'e3',
      title: 'Open the Vault',
      sentenceParts: ['Keep the ', { word: 'locked', key: 'locked' }, ' vault door shut.'],
      wordKey: 'locked',
      requiredTaps: 1,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#ECFDF5', groundBefore: '#CBD5E1', groundAfter: '#A7F3D0', mainEmojiBefore: '🔒', mainEmojiAfter: '🔓💎', propEmojiBefore: '🚪', propEmojiAfter: '✨', labelBefore: 'Vault Shut', labelAfter: 'Vault Open!' },
    },
    {
      id: 'e4',
      title: 'Save the Ice Cream',
      sentenceParts: ['The ', { word: 'hot', key: 'hot' }, ' sun is melting the ice cream!'],
      wordKey: 'hot',
      requiredTaps: 1,
      scene: { bgBefore: '#FFF7ED', bgAfter: '#ECFEFF', groundBefore: '#FDBA74', groundAfter: '#A5F3FC', mainEmojiBefore: '🍦🥵', mainEmojiAfter: '🍦😊', propEmojiBefore: '☀️', propEmojiAfter: '☂️', labelBefore: 'Melting!', labelAfter: 'Cool & Safe!' },
    },
    {
      id: 'e5',
      title: 'Calm the Cat',
      sentenceParts: ['The room is too ', { word: 'noisy', key: 'noisy' }, ' for the cat to relax.'],
      wordKey: 'noisy',
      requiredTaps: 1,
      scene: { bgBefore: '#FFF1F2', bgAfter: '#F5F3FF', groundBefore: '#FECDD3', groundAfter: '#DDD6FE', mainEmojiBefore: '🙀', mainEmojiAfter: '😺🎵', propEmojiBefore: '📢', propEmojiAfter: '🔇', labelBefore: 'Too Loud!', labelAfter: 'Peaceful!' },
    },
    {
      id: 'e6',
      title: 'Inflate the Balloon',
      sentenceParts: ['The party balloon is completely ', { word: 'flat', key: 'flat' }, '.'],
      wordKey: 'flat',
      requiredTaps: 1,
      scene: { bgBefore: '#F8FAFC', bgAfter: '#FDF2F8', groundBefore: '#E2E8F0', groundAfter: '#FBCFE8', mainEmojiBefore: '🎈💨', mainEmojiAfter: '🎈✨', propEmojiBefore: '🗜️', propEmojiAfter: '🎉', labelBefore: 'Deflated', labelAfter: 'Floating High!' },
    },
    {
      id: 'e7',
      title: 'Sweeten the Tea',
      sentenceParts: ['This cup of tea tastes very ', { word: 'bitter', key: 'bitter' }, '.'],
      wordKey: 'bitter',
      requiredTaps: 1,
      scene: { bgBefore: '#FEF3C7', bgAfter: '#ECFDF5', groundBefore: '#FDE68A', groundAfter: '#A7F3D0', mainEmojiBefore: '🍵😖', mainEmojiAfter: '🍵😋', propEmojiBefore: '🍋', propEmojiAfter: '🍯', labelBefore: 'Sour & Bitter', labelAfter: 'Sweet & Warm!' },
    },
    {
      id: 'e8',
      title: 'Free the Bird',
      sentenceParts: ['The little bird sits inside a ', { word: 'closed', key: 'closed' }, ' cage.'],
      wordKey: 'closed',
      requiredTaps: 1,
      scene: { bgBefore: '#EFF6FF', bgAfter: '#E0F2FE', groundBefore: '#BFDBFE', groundAfter: '#BAE6FD', mainEmojiBefore: '🐦🏛️', mainEmojiAfter: '🕊️☁️', propEmojiBefore: '⛓️', propEmojiAfter: '🌤️', labelBefore: 'Trapped', labelAfter: 'Flying Free!' },
    },
    {
      id: 'e9',
      title: 'Melt the Ice Block',
      sentenceParts: ['The gold coin is ', { word: 'frozen', key: 'frozen' }, ' inside the ice.'],
      wordKey: 'frozen',
      requiredTaps: 1,
      scene: { bgBefore: '#ECFEFF', bgAfter: '#FEFCE8', groundBefore: '#A5F3FC', groundAfter: '#FEF08A', mainEmojiBefore: '🧊🪙', mainEmojiAfter: '🪙✨', propEmojiBefore: '❄️', propEmojiAfter: '🔥', labelBefore: 'Frozen Solid', labelAfter: 'Coin Freed!' },
    },
    {
      id: 'e10',
      title: 'Start the Race Car',
      sentenceParts: ['The race car has an ', { word: 'empty', key: 'empty' }, ' fuel tank.'],
      wordKey: 'empty',
      requiredTaps: 1,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#EFF6FF', groundBefore: '#CBD5E1', groundAfter: '#93C5FD', mainEmojiBefore: '🏎️🛑', mainEmojiAfter: '🏎️💨', propEmojiBefore: '🪫', propEmojiAfter: '⛽', labelBefore: 'Out of Fuel', labelAfter: 'Full Speed!' },
    },
    {
      id: 'e11',
      title: 'Light the Campfire',
      sentenceParts: ['The forest camp is ', { word: 'freezing', key: 'freezing' }, ' at night.'],
      wordKey: 'freezing',
      requiredTaps: 1,
      scene: { bgBefore: '#1E293B', bgAfter: '#FFF7ED', groundBefore: '#334155', groundAfter: '#FED7AA', mainEmojiBefore: '🪵🥶', mainEmojiAfter: '🔥⛺', propEmojiBefore: '❄️', propEmojiAfter: '✨', labelBefore: 'Chilly Camp', labelAfter: 'Warm & Cozy!' },
    },
    {
      id: 'e12',
      title: 'Calm the Ocean',
      sentenceParts: ['The ocean waves are too ', { word: 'stormy', key: 'stormy' }, ' to sail.'],
      wordKey: 'stormy',
      requiredTaps: 1,
      scene: { bgBefore: '#334155', bgAfter: '#E0F2FE', groundBefore: '#0F172A', groundAfter: '#38BDF8', mainEmojiBefore: '⛵🌊', mainEmojiAfter: '⛵☀️', propEmojiBefore: '⛈️', propEmojiAfter: '🌈', labelBefore: 'Rough Storm', labelAfter: 'Smooth Sailing!' },
    },
    {
      id: 'e13',
      title: 'Ripen the Apple',
      sentenceParts: ['The apple on the tree is still ', { word: 'unripe', key: 'unripe' }, '.'],
      wordKey: 'unripe',
      requiredTaps: 1,
      scene: { bgBefore: '#F0FDF4', bgAfter: '#FFF1F2', groundBefore: '#BBF7D0', groundAfter: '#FECDD3', mainEmojiBefore: '🍏🌳', mainEmojiAfter: '🍎🌳', propEmojiBefore: '☁️', propEmojiAfter: '☀️', labelBefore: 'Sour Green', labelAfter: 'Sweet Red!' },
    },
    {
      id: 'e14',
      title: 'Tidy the Desk',
      sentenceParts: ['The office desk is covered in ', { word: 'messy', key: 'messy' }, ' papers.'],
      wordKey: 'messy',
      requiredTaps: 1,
      scene: { bgBefore: '#FEF2F2', bgAfter: '#F0FDF4', groundBefore: '#FECACA', groundAfter: '#BBF7D0', mainEmojiBefore: '🗂️📄💥', mainEmojiAfter: '💻☕✨', propEmojiBefore: '🌀', propEmojiAfter: '⭐', labelBefore: 'Cluttered', labelAfter: 'Spotless!' },
    },
    {
      id: 'e15',
      title: 'Raise the Flag',
      sentenceParts: ['The victory flag is hanging ', { word: 'down', key: 'down' }, ' on the pole.'],
      wordKey: 'down',
      requiredTaps: 1,
      scene: { bgBefore: '#F8FAFC', bgAfter: '#FEFCE8', groundBefore: '#CBD5E1', groundAfter: '#FDE047', mainEmojiBefore: '🏳️⬇️', mainEmojiAfter: '🚩🏆', propEmojiBefore: '⚓', propEmojiAfter: '🎊', labelBefore: 'Lowered', labelAfter: 'Flying High!' },
    },
  ],
  medium: [
    {
      id: 'm1',
      title: 'Free the Golden Key',
      sentenceParts: ['A ', { word: 'solid', key: 'solid' }, ' boulder is hiding the key.'],
      wordKey: 'solid',
      requiredTaps: 3,
      scene: { bgBefore: '#FEFCE8', bgAfter: '#ECFDF5', groundBefore: '#E5E7EB', groundAfter: '#A7F3D0', mainEmojiBefore: '🪨', mainEmojiAfter: '🗝️✨', propEmojiBefore: '🔨', propEmojiAfter: '💎', labelBefore: 'Crack Rock', labelAfter: 'Key Freed!' },
    },
    {
      id: 'm2',
      title: 'Cross the River',
      sentenceParts: ['The wooden bridge is ', { word: 'broken', key: 'broken' }, ' in the middle.'],
      wordKey: 'broken',
      requiredTaps: 2,
      scene: { bgBefore: '#F0F9FF', bgAfter: '#ECFDF5', groundBefore: '#38BDF8', groundAfter: '#34D399', mainEmojiBefore: '🚗⚠️', mainEmojiAfter: '🚗🌉', propEmojiBefore: '🪵', propEmojiAfter: '✅', labelBefore: 'Gap in Bridge', labelAfter: 'Crossed Safely!' },
    },
    {
      id: 'm3',
      title: 'Clean the Window',
      sentenceParts: ['The window looks ', { word: 'muddy', key: 'muddy' }, ' after the storm.'],
      wordKey: 'muddy',
      requiredTaps: 3,
      scene: { bgBefore: '#FEF9C3', bgAfter: '#E0F2FE', groundBefore: '#D97706', groundAfter: '#BAE6FD', mainEmojiBefore: '🪟🟤', mainEmojiAfter: '🪟🌈', propEmojiBefore: '🧽', propEmojiAfter: '🌻', labelBefore: 'Wipe Mud', labelAfter: 'Crystal Clear!' },
    },
    {
      id: 'm4',
      title: 'Balance the Scale',
      sentenceParts: ['The right side has an ', { word: 'extra', key: 'extra' }, ' stone weighing it down.'],
      wordKey: 'extra',
      requiredTaps: 2,
      scene: { bgBefore: '#F8FAFC', bgAfter: '#F0FDF4', groundBefore: '#CBD5E1', groundAfter: '#BBF7D0', mainEmojiBefore: '⚖️🪨', mainEmojiAfter: '⚖️✨', propEmojiBefore: '🏋️', propEmojiAfter: '🎯', labelBefore: 'Tilted Right', labelAfter: 'Balanced!' },
    },
    {
      id: 'm5',
      title: 'Lower the Wall',
      sentenceParts: ['A ', { word: 'tall', key: 'tall' }, ' wall blocks the sunny view.'],
      wordKey: 'tall',
      requiredTaps: 2,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#FFFBEB', groundBefore: '#94A3B8', groundAfter: '#FDE68A', mainEmojiBefore: '🧱🧱', mainEmojiAfter: '🏞️☀️', propEmojiBefore: '⛏️', propEmojiAfter: '🦅', labelBefore: 'Blocked View', labelAfter: 'Clear Horizon!' },
    },
    {
      id: 'm6',
      title: 'Fix the Traffic Signal',
      sentenceParts: ['The traffic light is stuck on ', { word: 'red', key: 'red' }, '.'],
      wordKey: 'red',
      requiredTaps: 2,
      scene: { bgBefore: '#FFF1F2', bgAfter: '#ECFDF5', groundBefore: '#FECDD3', groundAfter: '#A7F3D0', mainEmojiBefore: '🚦🔴', mainEmojiAfter: '🚦🟢', propEmojiBefore: '🛵', propEmojiAfter: '💨', labelBefore: 'Traffic Jam', labelAfter: 'Go Green!' },
    },
    {
      id: 'm7',
      title: 'Dry the Laundry',
      sentenceParts: ['The clean shirt is still soaking ', { word: 'wet', key: 'wet' }, '.'],
      wordKey: 'wet',
      requiredTaps: 2,
      scene: { bgBefore: '#EFF6FF', bgAfter: '#FEFCE8', groundBefore: '#BFDBFE', groundAfter: '#FEF08A', mainEmojiBefore: '👕💧', mainEmojiAfter: '👕✨', propEmojiBefore: '🌬️', propEmojiAfter: '☀️', labelBefore: 'Dripping Wet', labelAfter: 'Crisp & Dry!' },
    },
    {
      id: 'm8',
      title: 'Clear the Launch Path',
      sentenceParts: ['Three ', { word: 'floating', key: 'floating' }, ' bubbles block the rocket.'],
      wordKey: 'floating',
      requiredTaps: 3,
      scene: { bgBefore: '#F5F3FF', bgAfter: '#E0F2FE', groundBefore: '#DDD6FE', groundAfter: '#BAE6FD', mainEmojiBefore: '🚀🫧', mainEmojiAfter: '🚀🌕', propEmojiBefore: '🫧', propEmojiAfter: '⭐', labelBefore: 'Pop Bubbles', labelAfter: 'Blast Off!' },
    },
    {
      id: 'm9',
      title: 'Open the Stage',
      sentenceParts: ['Heavy ', { word: 'velvet', key: 'velvet' }, ' curtains cover the stage.'],
      wordKey: 'velvet',
      requiredTaps: 2,
      scene: { bgBefore: '#FFF1F2', bgAfter: '#FEFCE8', groundBefore: '#FDA4AF', groundAfter: '#FDE047', mainEmojiBefore: '🎭🟥', mainEmojiAfter: '🎭🌟', propEmojiBefore: '🕯️', propEmojiAfter: '🎉', labelBefore: 'Curtains Shut', labelAfter: 'Showtime!' },
    },
    {
      id: 'm10',
      title: 'Free the Kite',
      sentenceParts: ['The paper kite is ', { word: 'stuck', key: 'stuck' }, ' in the branches.'],
      wordKey: 'stuck',
      requiredTaps: 3,
      scene: { bgBefore: '#F0FDF4', bgAfter: '#E0F2FE', groundBefore: '#86EFAC', groundAfter: '#BAE6FD', mainEmojiBefore: '🪁🌳', mainEmojiAfter: '🪁☁️', propEmojiBefore: '🍃', propEmojiAfter: '💨', labelBefore: 'Tangled', labelAfter: 'Soaring High!' },
    },
    {
      id: 'm11',
      title: 'Charge the Phone',
      sentenceParts: ['The phone screen shows ', { word: 'zero', key: 'zero' }, ' battery.'],
      wordKey: 'zero',
      requiredTaps: 2,
      scene: { bgBefore: '#FEF2F2', bgAfter: '#ECFDF5', groundBefore: '#FECACA', groundAfter: '#A7F3D0', mainEmojiBefore: '📱🪫', mainEmojiAfter: '📱🔋', propEmojiBefore: '🔌', propEmojiAfter: '⚡', labelBefore: 'Low Power', labelAfter: '100% Charged!' },
    },
    {
      id: 'm12',
      title: 'Quiet the Alarm',
      sentenceParts: ['The ', { word: 'loud', key: 'loud' }, ' alarm clock keeps ringing!'],
      wordKey: 'loud',
      requiredTaps: 2,
      scene: { bgBefore: '#FFF7ED', bgAfter: '#F5F3FF', groundBefore: '#FED7AA', groundAfter: '#DDD6FE', mainEmojiBefore: '⏰🔔', mainEmojiAfter: '🕰️😌', propEmojiBefore: '🔊', propEmojiAfter: '💤', labelBefore: 'Ringing!', labelAfter: 'Snoozed!' },
    },
    {
      id: 'm13',
      title: 'Harvest the Carrots',
      sentenceParts: ['Tall weeds ', { word: 'crowd', key: 'crowd' }, ' the carrot patch.'],
      wordKey: 'crowd',
      requiredTaps: 3,
      scene: { bgBefore: '#ECFDF5', bgAfter: '#FFF7ED', groundBefore: '#6EE7B7', groundAfter: '#FDBA74', mainEmojiBefore: '🌿🌱', mainEmojiAfter: '🥕🥕', propEmojiBefore: '🧤', propEmojiAfter: '🧺', labelBefore: 'Pull Weeds', labelAfter: 'Fresh Harvest!' },
    },
    {
      id: 'm14',
      title: 'Fix the Leaky Pipe',
      sentenceParts: ['A ', { word: 'leaky', key: 'leaky' }, ' pipe wastes water on the floor.'],
      wordKey: 'leaky',
      requiredTaps: 2,
      scene: { bgBefore: '#EFF6FF', bgAfter: '#F0FDF4', groundBefore: '#93C5FD', groundAfter: '#BBF7D0', mainEmojiBefore: '🚰💦', mainEmojiAfter: '🔧✨', propEmojiBefore: '💧', propEmojiAfter: '✅', labelBefore: 'Dripping', labelAfter: 'Sealed Tight!' },
    },
    {
      id: 'm15',
      title: 'Spot the Wishing Star',
      sentenceParts: ['Three ', { word: 'grey', key: 'grey' }, ' clouds hide the wishing star.'],
      wordKey: 'grey',
      requiredTaps: 3,
      scene: { bgBefore: '#1E293B', bgAfter: '#312E81', groundBefore: '#334155', groundAfter: '#4338CA', mainEmojiBefore: '☁️☁️', mainEmojiAfter: '🌠✨', propEmojiBefore: '🌫️', propEmojiAfter: '🌙', labelBefore: 'Cloudy Sky', labelAfter: 'Starlight!' },
    },
  ],
  hard: [
    {
      id: 'h1',
      title: 'Light All 3 Bulbs',
      sentenceParts: ['Bulb #2 is ', { word: 'covered', key: 'covered' }, ' by tape so the circuit stalls.'],
      wordKey: 'covered',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#FEF9C3', groundBefore: '#CBD5E1', groundAfter: '#FDE047', mainEmojiBefore: '💡🩹', mainEmojiAfter: '💡💡💡', propEmojiBefore: '🔌', propEmojiAfter: '⚡', labelBefore: 'Circuit Open', labelAfter: 'All Lit!' },
    },
    {
      id: 'h2',
      title: 'Lift the Giant Crate',
      sentenceParts: ['This ', { word: 'heavy', key: 'heavy' }, ' crate is impossible to lift.'],
      wordKey: 'heavy',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#F5F3FF', bgAfter: '#ECFEFF', groundBefore: '#DDD6FE', groundAfter: '#A5F3FC', mainEmojiBefore: '📦🪨', mainEmojiAfter: '📦🎈', propEmojiBefore: '🏗️', propEmojiAfter: '☁️', labelBefore: '500 KG', labelAfter: 'Floating!' },
    },
    {
      id: 'h3',
      title: 'Spot the Real Diamond',
      sentenceParts: ['The diamond is ', { word: 'hidden', key: 'hidden' }, ' behind decoy bushes.'],
      wordKey: 'hidden',
      requiredTaps: 3,
      requireBoth: true,
      scene: { bgBefore: '#ECFDF5', bgAfter: '#EFF6FF', groundBefore: '#6EE7B7', groundAfter: '#BFDBFE', mainEmojiBefore: '🌳🌳', mainEmojiAfter: '💎✨', propEmojiBefore: '🔍', propEmojiAfter: '👑', labelBefore: 'Hidden', labelAfter: 'Found Gem!' },
    },
    {
      id: 'h4',
      title: 'Cool Down the Engine',
      sentenceParts: ['The machine is ', { word: 'overheating', key: 'overheating' }, ' at full speed!'],
      wordKey: 'overheating',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#FFF1F2', bgAfter: '#ECFEFF', groundBefore: '#FDA4AF', groundAfter: '#A5F3FC', mainEmojiBefore: '⚙️🔥', mainEmojiAfter: '⚙️❄️', propEmojiBefore: '🌀', propEmojiAfter: '✅', labelBefore: '99°C Hot', labelAfter: '24°C Cool!' },
    },
    {
      id: 'h5',
      title: 'Crack the Safe Dial',
      sentenceParts: ['The safe stays ', { word: 'sealed', key: 'sealed' }, ' until the dial spins.'],
      wordKey: 'sealed',
      requiredTaps: 3,
      requireBoth: true,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#FEFCE8', groundBefore: '#94A3B8', groundAfter: '#FDE047', mainEmojiBefore: '🎛️🔒', mainEmojiAfter: '💰🏆', propEmojiBefore: '🔢', propEmojiAfter: '✨', labelBefore: 'Safe Locked', labelAfter: 'Unlocked!' },
    },
    {
      id: 'h6',
      title: 'Stop the Dam Flood',
      sentenceParts: ['The ', { word: 'cracked', key: 'cracked' }, ' dam lets water pour in.'],
      wordKey: 'cracked',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#EFF6FF', bgAfter: '#ECFDF5', groundBefore: '#60A5FA', groundAfter: '#34D399', mainEmojiBefore: '🌊💥', mainEmojiAfter: '🛡️🏞️', propEmojiBefore: '🧱', propEmojiAfter: '✅', labelBefore: 'Flooding!', labelAfter: 'Town Safe!' },
    },
    {
      id: 'h7',
      title: 'Break the Sleep Spell',
      sentenceParts: ['A ', { word: 'drowsy', key: 'drowsy' }, ' potion keeps the knight asleep.'],
      wordKey: 'drowsy',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#F3E8FF', bgAfter: '#FEF3C7', groundBefore: '#D8B4FE', groundAfter: '#FDE68A', mainEmojiBefore: '🧪😴', mainEmojiAfter: '🛡️⚔️', propEmojiBefore: '✨', propEmojiAfter: '☀️', labelBefore: 'Under Spell', labelAfter: 'Awakened!' },
    },
    {
      id: 'h8',
      title: 'Launch the Shuttle',
      sentenceParts: ['The countdown is ', { word: 'paused', key: 'paused' }, ' on the launchpad.'],
      wordKey: 'paused',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#0F172A', bgAfter: '#1E1B4B', groundBefore: '#334155', groundAfter: '#4F46E5', mainEmojiBefore: '🛸⏸️', mainEmojiAfter: '🚀🔥', propEmojiBefore: '🎛️', propEmojiAfter: '🌟', labelBefore: 'Paused', labelAfter: 'Liftoff!' },
    },
    {
      id: 'h9',
      title: 'Reverse the Gravity',
      sentenceParts: ['Strong ', { word: 'downward', key: 'downward' }, ' gravity pins the astronaut.'],
      wordKey: 'downward',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#1E293B', bgAfter: '#312E81', groundBefore: '#475569', groundAfter: '#6366F1', mainEmojiBefore: '🧑‍🚀⬇️', mainEmojiAfter: '🧑‍🚀🌌', propEmojiBefore: '🧲', propEmojiAfter: '✨', labelBefore: 'Pinned Down', labelAfter: 'Zero-G!' },
    },
    {
      id: 'h10',
      title: 'Reveal the Real Gold',
      sentenceParts: ['Two ', { word: 'fake', key: 'fake' }, ' coins copy the real treasure.'],
      wordKey: 'fake',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#FFFBEB', bgAfter: '#FEF9C3', groundBefore: '#FDE68A', groundAfter: '#FACC15', mainEmojiBefore: '🪙❓', mainEmojiAfter: '👑🪙', propEmojiBefore: '🧪', propEmojiAfter: '✨', labelBefore: 'Find Real', labelAfter: 'Pure Gold!' },
    },
    {
      id: 'h11',
      title: 'Clear the Glacier Path',
      sentenceParts: ['An ', { word: 'icy', key: 'icy' }, ' barrier blocks the rescue boat.'],
      wordKey: 'icy',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#ECFEFF', bgAfter: '#E0F2FE', groundBefore: '#67E8F9', groundAfter: '#38BDF8', mainEmojiBefore: '🚢🧊', mainEmojiAfter: '🚢🌊', propEmojiBefore: '🔥', propEmojiAfter: '🌈', labelBefore: 'Ice Blocked', labelAfter: 'Path Clear!' },
    },
    {
      id: 'h12',
      title: 'Boot the Helper Bot',
      sentenceParts: ['A ', { word: 'cut', key: 'cut' }, ' wire stops the robot from booting.'],
      wordKey: 'cut',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#F1F5F9', bgAfter: '#ECFDF5', groundBefore: '#CBD5E1', groundAfter: '#6EE7B7', mainEmojiBefore: '🤖✂️', mainEmojiAfter: '🤖⚡', propEmojiBefore: '🔌', propEmojiAfter: '💚', labelBefore: 'Offline', labelAfter: 'Online!' },
    },
    {
      id: 'h13',
      title: 'Reveal the Secret Map',
      sentenceParts: ['Invisible ', { word: 'blank', key: 'blank' }, ' ink hides the treasure X.'],
      wordKey: 'blank',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#FEF3C7', bgAfter: '#FFFBEB', groundBefore: '#FDE68A', groundAfter: '#F59E0B', mainEmojiBefore: '📜❓', mainEmojiAfter: '🗺️❌', propEmojiBefore: '🏮', propEmojiAfter: '💎', labelBefore: 'Empty Page', labelAfter: 'Map Revealed!' },
    },
    {
      id: 'h14',
      title: 'Calm the Dragon',
      sentenceParts: ['The ', { word: 'angry', key: 'angry' }, ' dragon guards the golden crown.'],
      wordKey: 'angry',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#FFF1F2', bgAfter: '#F0FDF4', groundBefore: '#FECDD3', groundAfter: '#BBF7D0', mainEmojiBefore: '🐉🔥', mainEmojiAfter: '🐲🎵', propEmojiBefore: '🎶', propEmojiAfter: '👑', labelBefore: 'Fierce!', labelAfter: 'Friendly!' },
    },
    {
      id: 'h15',
      title: 'Complete the Trophy',
      sentenceParts: ['A ', { word: 'missing', key: 'missing' }, ' piece keeps the trophy unfinished.'],
      wordKey: 'missing',
      requiredTaps: 2,
      requireBoth: true,
      scene: { bgBefore: '#F8FAFC', bgAfter: '#FEFCE8', groundBefore: '#E2E8F0', groundAfter: '#FDE047', mainEmojiBefore: '🥈🧩', mainEmojiAfter: '🏆🌟', propEmojiBefore: '⭐', propEmojiAfter: '🎉', labelBefore: 'Incomplete', labelAfter: 'Champion!' },
    },
  ],
};

function BrainOutGame({ level, onBestUpdate }) {
  const puzzles = BRAIN_OUT_LEVELS[level] || BRAIN_OUT_LEVELS.easy;
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [solvedIds, setSolvedIds] = useState({});
  const [removedWords, setRemovedWords] = useState({});
  const [tapCount, setTapCount] = useState(0);

  const puzzle = puzzles[puzzleIdx] || puzzles[0];
  const isSolved = Boolean(solvedIds[puzzle.id]);
  const wordRemoved = Boolean(removedWords[puzzle.wordKey]);

  const resetScene = useCallback(() => {
    setRemovedWords({});
    setTapCount(0);
  }, []);

  useEffect(() => {
    setPuzzleIdx(0);
    resetScene();
  }, [level, resetScene]);

  useEffect(() => {
    resetScene();
  }, [puzzleIdx, resetScene]);

  const markSolved = useCallback(() => {
    setSolvedIds((prev) => {
      if (prev[puzzle.id]) return prev;
      const next = { ...prev, [puzzle.id]: true };
      const count = puzzles.filter((p) => next[p.id]).length;
      onBestUpdate('brainout', level, count * 20, false);
      return next;
    });
  }, [puzzle.id, puzzles, level, onBestUpdate]);

  const handleToggleWord = (wordKey) => {
    if (isSolved) return;
    const nextRemoved = { ...removedWords, [wordKey]: !removedWords[wordKey] };
    setRemovedWords(nextRemoved);
    if (nextRemoved[wordKey]) {
      if (!puzzle.requireBoth || tapCount >= puzzle.requiredTaps) {
        markSolved();
      }
    }
  };

  const handleTapSceneObject = () => {
    if (isSolved) return;
    const nextTaps = tapCount + 1;
    setTapCount(nextTaps);
    if (nextTaps >= puzzle.requiredTaps) {
      if (!puzzle.requireBoth || wordRemoved) {
        markSolved();
      }
    }
  };

  const sc = puzzle.scene;
  const modified = isSolved || (!puzzle.requireBoth && (wordRemoved || tapCount >= puzzle.requiredTaps));
  const solvedCount = puzzles.filter((p) => solvedIds[p.id]).length;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Puzzle <strong className="tabular-nums">{puzzleIdx + 1} / {puzzles.length}</strong> &bull; {puzzle.title}
          </span>
          <span
            className="px-3 py-1 rounded-full border tabular-nums"
            style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--border)' }}
          >
            Solved: {solvedCount}/{puzzles.length}
          </span>
        </div>
        <button
          type="button"
          onClick={resetScene}
          className="px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text)', borderColor: 'var(--border)' }}
        >
          ↻ Reset
        </button>
      </div>

      {/* Plain Sentence Prompt (No highlight / border / giveaway on any word) */}
      <div
        className="rounded-2xl border p-4 text-center"
        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
      >
        <p className="text-sm sm:text-base font-extrabold leading-relaxed" style={{ color: 'var(--text)' }}>
          {puzzle.sentenceParts.flatMap((part, i) => {
            if (typeof part === 'string') {
              return part.split(/(\s+)/).map((tok, j) => {
                if (!tok) return null;
                if (/^\s+$/.test(tok)) return <span key={`sp-${i}-${j}`}>{tok}</span>;
                return (
                  <button
                    key={`dec-${i}-${j}`}
                    type="button"
                    onClick={() => {}}
                    className="inline bg-transparent border-0 p-0 font-inherit cursor-pointer focus:outline-none"
                    style={{ color: 'inherit', font: 'inherit' }}
                  >
                    {tok}
                  </button>
                );
              });
            }
            const removed = Boolean(removedWords[part.key]);
            return (
              <button
                key={`w-${part.key}`}
                type="button"
                onClick={() => handleToggleWord(part.key)}
                className={`inline bg-transparent border-0 p-0 font-inherit transition cursor-pointer focus:outline-none ${
                  removed ? 'line-through opacity-40' : ''
                }`}
                style={{
                  color: removed ? 'var(--danger)' : 'inherit',
                  font: 'inherit',
                }}
              >
                {part.word}
              </button>
            );
          })}
        </p>
      </div>

      {/* Light Interactive SVG Scene */}
      <div className="py-1">
        <svg
          viewBox="0 0 360 200"
          className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden select-none"
          style={{ borderColor: 'var(--border)' }}
        >
          <rect
            width="360"
            height="200"
            fill={modified ? sc.bgAfter : sc.bgBefore}
            className="transition-colors duration-500"
          />
          <rect
            x="0"
            y="148"
            width="360"
            height="52"
            fill={modified ? sc.groundAfter : sc.groundBefore}
            className="transition-colors duration-500"
          />

          {/* Decorative subtle clouds/stars */}
          <circle cx="52" cy="40" r="14" fill="#FFFFFF" opacity="0.45" />
          <circle cx="308" cy="46" r="18" fill="#FFFFFF" opacity="0.35" />

          {/* Main Scene Object */}
          <g
            onClick={handleTapSceneObject}
            className="cursor-pointer"
            transform={modified ? 'translate(180, 96) scale(1.08)' : 'translate(180, 102) scale(1)'}
          >
            <circle
              cx="0"
              cy="0"
              r="46"
              fill={modified ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.55)'}
              stroke={modified ? '#10B981' : '#94A3B8'}
              strokeWidth="2.5"
            />
            <text x="0" y="10" textAnchor="middle" fontSize="34">
              {modified ? sc.mainEmojiAfter : sc.mainEmojiBefore}
            </text>
          </g>

          {/* Interactive Tool / Prop */}
          <g
            onClick={handleTapSceneObject}
            className="cursor-pointer"
            transform="translate(292, 92)"
          >
            <rect
              x="-32"
              y="-26"
              width="64"
              height="52"
              rx="14"
              fill="#FFFFFF"
              fillOpacity="0.85"
              stroke={tapCount >= puzzle.requiredTaps ? '#10B981' : '#64748B'}
              strokeWidth="2"
            />
            <text x="0" y="4" textAnchor="middle" fontSize="24">
              {modified ? sc.propEmojiAfter : sc.propEmojiBefore}
            </text>
            {!modified && puzzle.requiredTaps > 1 && (
              <text x="0" y="20" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#334155">
                {tapCount}/{puzzle.requiredTaps}
              </text>
            )}
          </g>

          {/* Scene State Label */}
          <rect x="115" y="162" width="130" height="24" rx="12" fill="#FFFFFF" fillOpacity="0.9" />
          <text
            x="180"
            y="178"
            textAnchor="middle"
            fontSize="11"
            fontWeight="bold"
            fill={modified ? '#047857' : '#334155'}
          >
            {modified ? sc.labelAfter : sc.labelBefore}
          </text>
        </svg>
      </div>

      {/* Navigation & Quick Jump Dots */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setPuzzleIdx((i) => (i - 1 + puzzles.length) % puzzles.length)}
          className="px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          ← Previous
        </button>

        {isSolved ? (
          <span
            className="px-4 py-1.5 rounded-full text-xs font-extrabold border"
            style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--success)' }}
          >
            🎉 Modified &amp; Solved!
          </span>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-1 max-w-[230px]">
            {puzzles.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Puzzle ${idx + 1}`}
                onClick={() => setPuzzleIdx(idx)}
                className="w-2.5 h-2.5 rounded-full transition cursor-pointer"
                style={{
                  backgroundColor: solvedIds[p.id]
                    ? 'var(--success)'
                    : idx === puzzleIdx
                      ? 'var(--primary)'
                      : 'var(--border)',
                }}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setPuzzleIdx((i) => (i + 1) % puzzles.length)}
          className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          Next Puzzle →
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Main Games Hub Page
// ============================================================================
const GAMES_LIST = [
  { id: 'brainout', title: 'Brain Out', icon: '🧠', subtitle: '15 puzzles per level — tap & modify' },
  { id: 'memory', title: 'Memory Match', icon: '🃏', subtitle: 'Flip & match bright icon pairs' },
  { id: 'math', title: 'Cash & Math Sprint', icon: '🧮', subtitle: 'Fast mental math & % charges' },
  { id: 'puzzle', title: 'Slide & Solve', icon: '🧩', subtitle: 'Classic 3×3 to 5×5 tile puzzle' },
];

export default function GamesHub() {
  const [activeGame, setActiveGame] = useState('brainout');
  const [level, setLevel] = useState('easy');
  const [bestScores, setBestScores] = useState(() => readBestScores());

  const handleBestUpdate = useCallback((gameKey, lvl, score, lowerIsBetter) => {
    setBestScores(saveBestScore(gameKey, lvl, score, lowerIsBetter));
  }, []);

  const currentBest = bestScores[`${activeGame}:${level}`];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div
        className="rounded-2xl border p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 theme-surface"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          color: 'var(--text)',
        }}
      >
        <div>
          <h3 className="text-lg sm:text-xl font-extrabold flex items-center gap-2" style={{ color: 'var(--text)' }}>
            <span>🎮</span>
            <span>Fast Cash Brain Games</span>
          </h3>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Take a quick breather with light, crisp mini-games from Easy to Hard difficulty.
          </p>
        </div>

        {/* Difficulty Selector */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
          {LEVELS.map((lvl) => {
            const active = level === lvl.key;
            return (
              <button
                key={lvl.key}
                type="button"
                onClick={() => setLevel(lvl.key)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer"
                style={
                  active
                    ? { backgroundColor: lvl.color, color: '#FFFFFF' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {lvl.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Game Selector Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {GAMES_LIST.map((g) => {
          const active = activeGame === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setActiveGame(g.id)}
              className="p-4 rounded-2xl border text-left transition cursor-pointer hover:-translate-y-0.5 theme-card"
              style={{
                backgroundColor: active ? 'var(--primary-soft)' : 'var(--surface)',
                borderColor: active ? 'var(--primary)' : 'var(--border)',
                color: 'var(--text)',
                boxShadow: active ? '0 8px 22px -8px var(--glow)' : 'none',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{g.icon}</span>
                {active && (
                  <span
                    className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
                  >
                    Playing
                  </span>
                )}
              </div>
              <div className="mt-2 text-sm font-extrabold" style={{ color: 'var(--text)' }}>{g.title}</div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{g.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Active Game Arena */}
      <div
        className="rounded-2xl border p-5 sm:p-7 theme-surface"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          color: 'var(--text)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center gap-2">
            <span className="text-xl">{GAMES_LIST.find((g) => g.id === activeGame)?.icon}</span>
            <h4 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>
              {GAMES_LIST.find((g) => g.id === activeGame)?.title} ({level.toUpperCase()})
            </h4>
          </div>
          {currentBest !== undefined && (
            <span
              className="text-xs font-bold px-3 py-1 rounded-full border tabular-nums"
              style={{
                backgroundColor: 'var(--success-soft)',
                color: 'var(--success)',
                borderColor: 'var(--border)',
              }}
            >
              🏅 Best ({level}): {currentBest} {activeGame === 'memory' || activeGame === 'puzzle' ? 'moves' : 'pts'}
            </span>
          )}
        </div>

        {activeGame === 'brainout' && <BrainOutGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'memory' && <MemoryMatchGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'math' && <MathSprintGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'puzzle' && <SlidePuzzleGame level={level} onBestUpdate={handleBestUpdate} />}
      </div>
    </div>
  );
}
