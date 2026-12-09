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
// 4. Brain Out Clues (Interactive Object & Sentence-Modify Puzzles)
// ============================================================================
const BRAIN_OUT_LEVELS = {
  easy: [
    {
      id: 'e1',
      title: 'Wake the Sleepy Owl',
      sentenceParts: ['It is ', { word: 'dark', key: 'dark' }, ' night, so the owl is sleeping.'],
      clue: 'Tap the word "dark" in the sentence (or tap the dark cloud) to bring morning light!',
      type: 'dark-owl',
    },
    {
      id: 'e2',
      title: 'Bloom the Flower',
      sentenceParts: ['The little sprout is ', { word: 'dry', key: 'dry' }, ' under the sun.'],
      clue: 'Tap the rain cloud (or remove "dry" from the sentence) to water the sprout!',
      type: 'dry-flower',
    },
    {
      id: 'e3',
      title: 'Open the Heavy Door',
      sentenceParts: ['Keep the ', { word: 'locked', key: 'locked' }, ' vault door shut.'],
      clue: 'Try tapping the word "locked" in the sentence to modify the vault door!',
      type: 'locked-door',
    },
    {
      id: 'e4',
      title: 'Save the Ice Cream',
      sentenceParts: ['The ', { word: 'hot', key: 'hot' }, ' sun is melting the ice cream!'],
      clue: 'Tap the sun to push it away, or remove "hot" from the sentence!',
      type: 'melting-cone',
    },
  ],
  medium: [
    {
      id: 'm1',
      title: 'Free the Golden Key',
      sentenceParts: ['A ', { word: 'solid', key: 'solid' }, ' boulder is hiding the key.'],
      clue: 'Tap the boulder 3 times to crack & clear it, or remove "solid" from the sentence!',
      type: 'crack-boulder',
    },
    {
      id: 'm2',
      title: 'Cross the River',
      sentenceParts: ['The wooden bridge is ', { word: 'broken', key: 'broken' }, ' in the middle.'],
      clue: 'Remove "broken" from the sentence or tap the spare plank to fix the bridge!',
      type: 'broken-bridge',
    },
    {
      id: 'm3',
      title: 'Clean the Window',
      sentenceParts: ['The window looks ', { word: 'muddy', key: 'muddy' }, ' after the storm.'],
      clue: 'Tap each mud spot on the glass to wipe it off (or remove "muddy")!',
      type: 'muddy-window',
    },
    {
      id: 'm4',
      title: 'Balance the Scale',
      sentenceParts: ['The right side has an ', { word: 'extra', key: 'extra' }, ' stone weighing it down.'],
      clue: 'Tap the extra weight on the right pan (or remove "extra") to balance!',
      type: 'balance-scale',
    },
  ],
  hard: [
    {
      id: 'h1',
      title: 'Light All 3 Bulbs',
      sentenceParts: ['Bulb #2 is ', { word: 'covered', key: 'covered' }, ' by tape so the circuit stalls.'],
      clue: 'Peel the tape off Bulb #2 (or remove "covered"), then tap the master switch!',
      type: 'three-bulbs',
    },
    {
      id: 'h2',
      title: 'Lift the Giant Weight',
      sentenceParts: ['This ', { word: 'heavy', key: 'heavy' }, ' crate is impossible to lift.'],
      clue: 'Remove the word "heavy" from the sentence so the crate floats like a balloon!',
      type: 'heavy-crate',
    },
    {
      id: 'h3',
      title: 'Spot the Real Diamond',
      sentenceParts: ['The diamond is ', { word: 'hidden', key: 'hidden' }, ' behind the decoy bushes.'],
      clue: 'Move the decoy bushes aside OR remove "hidden" to reveal the real gem!',
      type: 'hidden-gem',
    },
    {
      id: 'h4',
      title: 'Cool Down the Engine',
      sentenceParts: ['The machine is ', { word: 'overheating', key: 'overheating' }, ' at full speed!'],
      clue: 'Tap the cooling fan 2 times AND remove "overheating" from the sentence!',
      type: 'cool-engine',
    },
  ],
};

function BrainOutGame({ level, onBestUpdate }) {
  const puzzles = BRAIN_OUT_LEVELS[level] || BRAIN_OUT_LEVELS.easy;
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [solvedIds, setSolvedIds] = useState({});
  const [showClue, setShowClue] = useState(false);

  // Interactive object states per puzzle
  const [removedWords, setRemovedWords] = useState({});
  const [tapCount, setTapCount] = useState(0);
  const [mudSpots, setMudSpots] = useState([true, true, true]);
  const [bushesMoved, setBushesMoved] = useState([false, false, false]);
  const [switchOn, setSwitchOn] = useState(false);

  const puzzle = puzzles[puzzleIdx] || puzzles[0];
  const isSolved = Boolean(solvedIds[puzzle.id]);

  const resetScene = useCallback(() => {
    setRemovedWords({});
    setTapCount(0);
    setMudSpots([true, true, true]);
    setBushesMoved([false, false, false]);
    setSwitchOn(false);
    setShowClue(false);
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
      onBestUpdate('brainout', level, count * 25, false);
      return next;
    });
  }, [puzzle.id, puzzles, level, onBestUpdate]);

  const handleToggleWord = (wordKey) => {
    if (isSolved) return;
    const nextRemoved = { ...removedWords, [wordKey]: !removedWords[wordKey] };
    setRemovedWords(nextRemoved);

    // Check if removing the sentence word directly modifies & solves the puzzle
    if (nextRemoved[wordKey]) {
      if (
        ['dark-owl', 'dry-flower', 'locked-door', 'melting-cone', 'crack-boulder', 'broken-bridge', 'muddy-window', 'balance-scale', 'heavy-crate', 'hidden-gem'].includes(puzzle.type)
      ) {
        markSolved();
      } else if (puzzle.type === 'three-bulbs' && switchOn) {
        markSolved();
      } else if (puzzle.type === 'cool-engine' && tapCount >= 2) {
        markSolved();
      }
    }
  };

  const wordRemoved = (k) => Boolean(removedWords[k]);

  const renderInteractiveScene = () => {
    switch (puzzle.type) {
      case 'dark-owl': {
        const bright = isSolved || wordRemoved('dark');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill={bright ? '#E0F2FE' : '#1E1B4B'} className="transition-colors duration-500" />
            {!bright ? (
              <g onClick={markSolved} className="cursor-pointer">
                <circle cx="70" cy="48" r="20" fill="#FEF08A" />
                <circle cx="78" cy="44" r="17" fill="#1E1B4B" />
                <ellipse cx="115" cy="58" rx="34" ry="16" fill="#64748B" />
                <text x="115" y="62" textAnchor="middle" fontSize="10" fill="#F8FAFC" fontWeight="bold">Tap Cloud</text>
              </g>
            ) : (
              <g>
                <circle cx="72" cy="48" r="24" fill="#FBBF24" />
                <circle cx="72" cy="48" r="32" fill="#FDE68A" opacity="0.35" />
              </g>
            )}
            {/* Branch & Owl */}
            <rect x="0" y="160" width="360" height="40" fill={bright ? '#BBF7D0' : '#312E81'} />
            <path d="M120 142 L265 142" stroke="#92400E" strokeWidth="8" strokeLinecap="round" />
            <g transform="translate(175, 86)">
              <ellipse cx="25" cy="34" rx="24" ry="28" fill="#A16207" />
              <ellipse cx="25" cy="40" rx="15" ry="18" fill="#FEF3C7" />
              <circle cx="16" cy="22" r="7" fill="#FFFFFF" />
              <circle cx="34" cy="22" r="7" fill="#FFFFFF" />
              {bright ? (
                <>
                  <circle cx="16" cy="22" r="3.5" fill="#1E293B" />
                  <circle cx="34" cy="22" r="3.5" fill="#1E293B" />
                  <text x="58" y="10" fontSize="14" fontWeight="bold" fill="#0369A1">Hoo! ☀️</text>
                </>
              ) : (
                <>
                  <path d="M11 22 Q16 26 21 22" stroke="#1E293B" strokeWidth="2" fill="none" />
                  <path d="M29 22 Q34 26 39 22" stroke="#1E293B" strokeWidth="2" fill="none" />
                  <text x="54" y="14" fontSize="12" fontWeight="bold" fill="#CBD5E1">Zzz...</text>
                </>
              )}
              <polygon points="22,27 28,27 25,33" fill="#F59E0B" />
            </g>
          </svg>
        );
      }

      case 'dry-flower': {
        const bloomed = isSolved || wordRemoved('dry');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#F0FDF4" />
            <rect x="0" y="158" width="360" height="42" fill="#D9F99D" />
            <g onClick={markSolved} className="cursor-pointer">
              <ellipse cx="180" cy="42" rx="44" ry="18" fill={bloomed ? '#60A5FA' : '#CBD5E1'} />
              <circle cx="156" cy="36" r="16" fill={bloomed ? '#60A5FA' : '#CBD5E1'} />
              <circle cx="202" cy="38" r="15" fill={bloomed ? '#60A5FA' : '#CBD5E1'} />
              <text x="180" y="46" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0F172A">
                {bloomed ? '💧 Raining!' : 'Tap Cloud'}
              </text>
              {bloomed && (
                <g fill="#3B82F6">
                  <circle cx="162" cy="74" r="3" />
                  <circle cx="180" cy="84" r="3" />
                  <circle cx="198" cy="72" r="3" />
                </g>
              )}
            </g>
            {/* Flower */}
            <path
              d={bloomed ? 'M180 162 L180 105' : 'M180 162 Q178 135 196 128'}
              stroke="#16A34A"
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
            />
            {bloomed ? (
              <g transform="translate(180, 100)">
                {[0, 60, 120, 180, 240, 300].map((ang) => (
                  <ellipse key={ang} cx="0" cy="-14" rx="8" ry="12" fill="#F472B6" transform={`rotate(${ang})`} />
                ))}
                <circle cx="0" cy="0" r="9" fill="#FACC15" />
              </g>
            ) : (
              <circle cx="198" cy="128" r="8" fill="#86EFAC" />
            )}
          </svg>
        );
      }

      case 'locked-door': {
        const opened = isSolved || wordRemoved('locked');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#EFF6FF" />
            <rect x="115" y="28" width="130" height="150" rx="14" fill={opened ? '#FEF3C7' : '#CBD5E1'} stroke="#475569" strokeWidth="4" />
            {!opened ? (
              <g>
                <rect x="164" y="92" width="32" height="26" rx="5" fill="#F59E0B" stroke="#78350F" strokeWidth="2" />
                <path d="M170 92 V82 A10 10 0 0 1 190 82 V92" fill="none" stroke="#78350F" strokeWidth="3.5" />
                <text x="180" y="148" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#334155">LOCKED</text>
              </g>
            ) : (
              <g>
                <rect x="118" y="31" width="36" height="144" rx="6" fill="#94A3B8" />
                <text x="196" y="102" textAnchor="middle" fontSize="28">💎</text>
                <text x="196" y="132" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#047857">OPEN!</text>
              </g>
            )}
          </svg>
        );
      }

      case 'melting-cone': {
        const cool = isSolved || wordRemoved('hot');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill={cool ? '#ECFEFF' : '#FFF7ED'} />
            <g onClick={markSolved} className="cursor-pointer" transform={cool ? 'translate(-120, -40)' : 'translate(0,0)'}>
              <circle cx="82" cy="52" r="24" fill="#F97316" />
              <text x="82" y="56" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#FFF">
                {cool ? '' : 'Tap Sun'}
              </text>
            </g>
            {cool && (
              <path d="M135 88 Q180 42 225 88 Z" fill="#38BDF8" stroke="#0284C7" strokeWidth="2.5" />
            )}
            <g transform="translate(158, 95)">
              <polygon points="8,36 36,36 22,82" fill="#F59E0B" stroke="#B45309" strokeWidth="2" />
              <circle cx="22" cy="24" r="18" fill="#F472B6" />
              {!cool && <ellipse cx="22" cy="40" rx="18" ry="4" fill="#F472B6" opacity="0.6" />}
              <text x="22" y="28" textAnchor="middle" fontSize="12">{cool ? '😊' : '🥵'}</text>
            </g>
          </svg>
        );
      }

      case 'crack-boulder': {
        const broken = isSolved || wordRemoved('solid') || tapCount >= 3;
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#FEFCE8" />
            <rect x="0" y="156" width="360" height="44" fill="#E5E7EB" />
            <text x="180" y="138" textAnchor="middle" fontSize="34">🗝️</text>
            {!broken && (
              <g
                onClick={() => {
                  const next = tapCount + 1;
                  setTapCount(next);
                  if (next >= 3) markSolved();
                }}
                className="cursor-pointer"
              >
                <ellipse cx="180" cy="122" rx="54" ry="40" fill="#64748B" stroke="#334155" strokeWidth="3" />
                {tapCount >= 1 && <path d="M168 92 L182 118 L172 138" stroke="#F8FAFC" strokeWidth="3" fill="none" />}
                {tapCount >= 2 && <path d="M202 100 L184 122 L205 142" stroke="#F8FAFC" strokeWidth="3" fill="none" />}
                <text x="180" y="126" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFFFF">
                  Tap Rock ({tapCount}/3)
                </text>
              </g>
            )}
          </svg>
        );
      }

      case 'broken-bridge': {
        const fixed = isSolved || wordRemoved('broken');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#F0F9FF" />
            <rect x="0" y="148" width="360" height="52" fill="#38BDF8" />
            <rect x="0" y="120" width="115" height="32" fill="#86EFAC" />
            <rect x="245" y="120" width="115" height="32" fill="#86EFAC" />
            <rect x="115" y="120" width="38" height="12" fill="#B45309" />
            <rect x="207" y="120" width="38" height="12" fill="#B45309" />
            {fixed ? (
              <rect x="152" y="120" width="56" height="12" fill="#D97706" />
            ) : (
              <g onClick={markSolved} className="cursor-pointer">
                <rect x="150" y="42" width="62" height="16" rx="4" fill="#D97706" stroke="#78350F" strokeWidth="2" />
                <text x="181" y="53" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#FFF">Tap Plank</text>
              </g>
            )}
            <text x={fixed ? 285 : 65} y="114" textAnchor="middle" fontSize="28">🚗</text>
          </svg>
        );
      }

      case 'muddy-window': {
        const clean = isSolved || wordRemoved('muddy') || mudSpots.every((m) => !m);
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#FEF9C3" />
            <rect x="75" y="25" width="210" height="150" rx="12" fill="#E0F2FE" stroke="#0284C7" strokeWidth="4" />
            <line x1="180" y1="25" x2="180" y2="175" stroke="#0284C7" strokeWidth="3" />
            <line x1="75" y1="100" x2="285" y2="100" stroke="#0284C7" strokeWidth="3" />
            <text x="230" y="75" textAnchor="middle" fontSize="26">🌈</text>
            <text x="130" y="145" textAnchor="middle" fontSize="24">🌻</text>
            {!clean &&
              [
                { cx: 128, cy: 64 },
                { cx: 225, cy: 132 },
                { cx: 175, cy: 102 },
              ].map((spot, i) =>
                mudSpots[i] ? (
                  <g
                    key={`mud-${i}`}
                    className="cursor-pointer"
                    onClick={() => {
                      const next = mudSpots.map((v, idx) => (idx === i ? false : v));
                      setMudSpots(next);
                      if (next.every((v) => !v)) markSolved();
                    }}
                  >
                    <ellipse cx={spot.cx} cy={spot.cy} rx="26" ry="18" fill="#78350F" opacity="0.9" />
                    <text x={spot.cx} y={spot.cy + 4} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#FEF3C7">
                      Wipe
                    </text>
                  </g>
                ) : null
              )}
          </svg>
        );
      }

      case 'balance-scale': {
        const balanced = isSolved || wordRemoved('extra');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#F8FAFC" />
            <polygon points="160,175 200,175 180,120" fill="#475569" />
            <g transform={balanced ? 'rotate(0 180 120)' : 'rotate(12 180 120)'}>
              <line x1="75" y1="120" x2="285" y2="120" stroke="#1E293B" strokeWidth="6" strokeLinecap="round" />
              <rect x="55" y="92" width="44" height="26" rx="6" fill="#3B82F6" />
              <text x="77" y="109" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFF">10 kg</text>
              <rect x="260" y="92" width="44" height="26" rx="6" fill="#3B82F6" />
              <text x="282" y="109" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFF">10 kg</text>
              {!balanced && (
                <g onClick={markSolved} className="cursor-pointer">
                  <rect x="264" y="64" width="36" height="24" rx="5" fill="#EF4444" />
                  <text x="282" y="80" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#FFF">+5 kg</text>
                </g>
              )}
            </g>
          </svg>
        );
      }

      case 'three-bulbs': {
        const tapeOff = wordRemoved('covered') || tapCount >= 1;
        const lit = isSolved || (tapeOff && switchOn);
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill={lit ? '#FEF9C3' : '#F1F5F9'} />
            {[95, 180, 265].map((bx, idx) => (
              <g key={`bulb-${idx}`}>
                <circle
                  cx={bx}
                  cy="76"
                  r="24"
                  fill={lit ? '#FACC15' : '#CBD5E1'}
                  stroke="#475569"
                  strokeWidth="2.5"
                />
                <rect x={bx - 10} y="98" width="20" height="12" rx="3" fill="#64748B" />
                {idx === 1 && !tapeOff && (
                  <g onClick={() => setTapCount(1)} className="cursor-pointer">
                    <rect x={bx - 28} y="66" width="56" height="18" rx="4" fill="#F97316" transform={`rotate(-12 ${bx} 76)`} />
                    <text x={bx} y="79" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#FFF">Peel Tape</text>
                  </g>
                )}
              </g>
            ))}
            <g
              onClick={() => {
                const nextSw = !switchOn;
                setSwitchOn(nextSw);
                if (nextSw && tapeOff) markSolved();
              }}
              className="cursor-pointer"
            >
              <rect x="135" y="140" width="90" height="32" rx="10" fill={switchOn ? '#10B981' : '#334155'} />
              <text x="180" y="160" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFFFF">
                {switchOn ? '⚡ POWER ON' : 'TAP SWITCH'}
              </text>
            </g>
          </svg>
        );
      }

      case 'heavy-crate': {
        const floating = isSolved || wordRemoved('heavy');
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#F5F3FF" />
            <rect x="0" y="156" width="360" height="44" fill="#DDD6FE" />
            <g transform={floating ? 'translate(0, -68)' : 'translate(0, 0)'} className="transition-transform duration-500">
              <rect x="135" y="96" width="90" height="60" rx="10" fill="#A78BFA" stroke="#5B21B6" strokeWidth="3" />
              <text x="180" y="130" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#FFFFFF">
                {floating ? '🎈 LIGHT!' : '500 KG'}
              </text>
            </g>
          </svg>
        );
      }

      case 'hidden-gem': {
        const found = isSolved || wordRemoved('hidden') || bushesMoved.every(Boolean);
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill="#ECFDF5" />
            <text x="180" y="128" textAnchor="middle" fontSize="42">💎</text>
            {!found &&
              [105, 180, 255].map((bx, i) =>
                !bushesMoved[i] ? (
                  <g
                    key={`bush-${i}`}
                    className="cursor-pointer"
                    onClick={() => {
                      const next = bushesMoved.map((v, idx) => (idx === i ? true : v));
                      setBushesMoved(next);
                      if (next.every(Boolean)) markSolved();
                    }}
                  >
                    <circle cx={bx} cy="116" r="28" fill="#16A34A" />
                    <circle cx={bx - 16} cy="124" r="20" fill="#15803D" />
                    <circle cx={bx + 16} cy="124" r="20" fill="#22C55E" />
                    <text x={bx} y="122" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#FFF">Move</text>
                  </g>
                ) : null
              )}
          </svg>
        );
      }

      case 'cool-engine':
      default: {
        const cooled = isSolved || (wordRemoved('overheating') && tapCount >= 2);
        return (
          <svg viewBox="0 0 360 200" className="w-full max-w-md mx-auto rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <rect width="360" height="200" fill={cooled ? '#ECFEFF' : '#FFF1F2'} />
            <rect x="80" y="65" width="120" height="80" rx="14" fill={cooled ? '#0EA5E9' : '#E11D48'} />
            <text x="140" y="110" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#FFFFFF">
              {cooled ? '❄️ 24°C COOL' : '🔥 99°C HOT'}
            </text>
            <g
              className="cursor-pointer"
              onClick={() => {
                const next = tapCount + 1;
                setTapCount(next);
                if (next >= 2 && wordRemoved('overheating')) markSolved();
              }}
            >
              <circle cx="268" cy="105" r="34" fill="#FFFFFF" stroke="#0284C7" strokeWidth="3" />
              <text x="268" y="103" textAnchor="middle" fontSize="22">🌀</text>
              <text x="268" y="124" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#0369A1">
                Fan ({tapCount}/2)
              </text>
            </g>
          </svg>
        );
      }
    }
  };

  const solvedCount = puzzles.filter((p) => solvedIds[p.id]).length;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Top Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            Puzzle <strong className="tabular-nums">{puzzleIdx + 1} / {puzzles.length}</strong>: {puzzle.title}
          </span>
          <span
            className="px-3 py-1 rounded-full border tabular-nums"
            style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--border)' }}
          >
            Solved: {solvedCount}/{puzzles.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowClue((v) => !v)}
            className="px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)', borderColor: 'var(--border)' }}
          >
            💡 {showClue ? 'Hide Clue' : 'Clue'}
          </button>
          <button
            type="button"
            onClick={resetScene}
            className="px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text)', borderColor: 'var(--border)' }}
          >
            ↻ Reset
          </button>
        </div>
      </div>

      {/* Modifiable Sentence Prompt (Tap to remove key word & modify scene!) */}
      <div
        className="rounded-2xl border p-4 text-center space-y-1.5"
        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
      >
        <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Brain Out Clue — Tap a highlighted word to remove it, or modify objects below
        </div>
        <p className="text-sm sm:text-base font-extrabold leading-relaxed" style={{ color: 'var(--text)' }}>
          {puzzle.sentenceParts.map((part, i) => {
            if (typeof part === 'string') return <span key={`txt-${i}`}>{part}</span>;
            const removed = wordRemoved(part.key);
            return (
              <button
                key={`w-${part.key}`}
                type="button"
                onClick={() => handleToggleWord(part.key)}
                title={removed ? 'Removed!' : `Tap to remove "${part.word}"`}
                className={`inline-block mx-1 px-2 py-0.5 rounded-lg border text-sm font-black transition cursor-pointer ${
                  removed ? 'line-through opacity-45 scale-95' : 'hover:-translate-y-0.5'
                }`}
                style={{
                  backgroundColor: removed ? 'var(--danger-soft)' : 'var(--primary-soft)',
                  borderColor: removed ? 'var(--danger)' : 'var(--primary)',
                  color: removed ? 'var(--danger)' : 'var(--primary)',
                }}
              >
                {part.word}
              </button>
            );
          })}
        </p>
        {showClue && (
          <p className="text-xs font-semibold pt-1" style={{ color: 'var(--warning)' }}>
            💡 {puzzle.clue}
          </p>
        )}
      </div>

      {/* Light Interactive SVG Canvas */}
      <div className="py-1">{renderInteractiveScene()}</div>

      {/* Solved Banner & Next Puzzle */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setPuzzleIdx((i) => (i - 1 + puzzles.length) % puzzles.length)}
          className="px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          ← Previous
        </button>

        {isSolved && (
          <span
            className="px-4 py-1.5 rounded-full text-xs font-extrabold border"
            style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--success)' }}
          >
            🎉 Clever! Object Modified &amp; Solved!
          </span>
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
  { id: 'brainout', title: 'Brain Out Clues', icon: '🧠', subtitle: 'Remove words & modify light scenes' },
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
