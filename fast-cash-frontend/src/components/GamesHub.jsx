import React, { useState, useEffect, useCallback, useRef } from 'react';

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
// 4. Cozy Light Snake Arcade
// ============================================================================
const GRID_SIZE = 14;

function SnakeArcadeGame({ level, onBestUpdate }) {
  const tickMs = level === 'easy' ? 165 : level === 'medium' ? 115 : 80;
  const wrapWalls = level === 'easy';

  const [snake, setSnake] = useState([
    { x: 6, y: 7 },
    { x: 5, y: 7 },
    { x: 4, y: 7 },
  ]);
  const [food, setFood] = useState({ x: 10, y: 7 });
  const [dir, setDir] = useState({ x: 1, y: 0 });
  const dirRef = useRef({ x: 1, y: 0 });
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);

  const spawnFood = useCallback((occupied) => {
    for (let tries = 0; tries < 80; tries += 1) {
      const fx = Math.floor(Math.random() * GRID_SIZE);
      const fy = Math.floor(Math.random() * GRID_SIZE);
      if (!occupied.some((p) => p.x === fx && p.y === fy)) {
        return { x: fx, y: fy };
      }
    }
    return { x: 2, y: 2 };
  }, []);

  const startGame = useCallback(() => {
    const initSnake = [
      { x: 6, y: 7 },
      { x: 5, y: 7 },
      { x: 4, y: 7 },
    ];
    setSnake(initSnake);
    setFood(spawnFood(initSnake));
    const initDir = { x: 1, y: 0 };
    setDir(initDir);
    dirRef.current = initDir;
    setScore(0);
    setGameOver(false);
    setRunning(true);
  }, [spawnFood]);

  const changeDirection = useCallback((nx, ny) => {
    const cur = dirRef.current;
    if (cur.x + nx === 0 && cur.y + ny === 0) return;
    dirRef.current = { x: nx, y: ny };
    setDir({ x: nx, y: ny });
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (!running) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); changeDirection(0, -1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); changeDirection(0, 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); changeDirection(-1, 0); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); changeDirection(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, changeDirection]);

  useEffect(() => {
    if (!running || gameOver) return undefined;
    const timer = setInterval(() => {
      setSnake((prev) => {
        const d = dirRef.current;
        let nx = prev[0].x + d.x;
        let ny = prev[0].y + d.y;
        if (wrapWalls) {
          nx = (nx + GRID_SIZE) % GRID_SIZE;
          ny = (ny + GRID_SIZE) % GRID_SIZE;
        } else if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) {
          setGameOver(true);
          setRunning(false);
          onBestUpdate('snake', level, score, false);
          return prev;
        }
        if (prev.some((seg) => seg.x === nx && seg.y === ny)) {
          setGameOver(true);
          setRunning(false);
          onBestUpdate('snake', level, score, false);
          return prev;
        }
        const ate = nx === food.x && ny === food.y;
        const nextSnake = [{ x: nx, y: ny }, ...(ate ? prev : prev.slice(0, -1))];
        if (ate) {
          const nextScore = score + 10;
          setScore(nextScore);
          setFood(spawnFood(nextSnake));
        }
        return nextSnake;
      });
    }, tickMs);
    return () => clearInterval(timer);
  }, [running, gameOver, tickMs, wrapWalls, food, score, level, spawnFood, onBestUpdate]);

  return (
    <div className="max-w-md mx-auto space-y-3">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="px-3 py-1 rounded-full border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
          Score: <strong className="tabular-nums">{score}</strong> &bull; {wrapWalls ? 'Wrap Walls' : 'Solid Walls'}
        </span>
        <button
          type="button"
          onClick={startGame}
          className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          {running ? '↻ Restart' : '▶ Start Snake'}
        </button>
      </div>

      <div
        className="relative grid gap-0.5 p-2 rounded-2xl border mx-auto"
        style={{
          gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          backgroundColor: 'var(--surface-2)',
          borderColor: 'var(--border)',
          maxWidth: '340px',
        }}
      >
        {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
          const x = idx % GRID_SIZE;
          const y = Math.floor(idx / GRID_SIZE);
          const isHead = snake[0]?.x === x && snake[0]?.y === y;
          const isBody = !isHead && snake.some((s) => s.x === x && s.y === y);
          const isFood = food.x === x && food.y === y;
          return (
            <div
              key={`cell-${idx}`}
              className="aspect-square rounded-[4px] flex items-center justify-center text-[10px]"
              style={{
                backgroundColor: isHead
                  ? 'var(--primary)'
                  : isBody
                    ? 'var(--accent)'
                    : isFood
                      ? 'var(--warning-soft)'
                      : 'var(--surface)',
              }}
            >
              {isFood ? '🍎' : ''}
            </div>
          );
        })}

        {(gameOver || !running) && (
          <div className="absolute inset-0 rounded-2xl bg-black/40 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 p-4 text-center">
            <span className="text-lg font-black text-white">
              {gameOver ? `Game Over! Score: ${score}` : 'Cozy Snake Arcade'}
            </span>
            <button
              type="button"
              onClick={startGame}
              className="px-5 py-2 rounded-full text-xs font-extrabold cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
            >
              {gameOver ? 'Play Again' : '▶ Play'}
            </button>
          </div>
        )}
      </div>

      {/* On-screen touch D-pad for mobile & mouse users */}
      <div className="flex flex-col items-center gap-1 pt-1" data-dir={`${dir.x},${dir.y}`}>
        <button
          type="button"
          aria-label="Snake Up"
          onClick={() => changeDirection(0, -1)}
          className="w-10 h-9 rounded-xl border font-bold text-xs cursor-pointer"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          ▲
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Snake Left"
            onClick={() => changeDirection(-1, 0)}
            className="w-10 h-9 rounded-xl border font-bold text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            ◀
          </button>
          <button
            type="button"
            aria-label="Snake Down"
            onClick={() => changeDirection(0, 1)}
            className="w-10 h-9 rounded-xl border font-bold text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            ▼
          </button>
          <button
            type="button"
            aria-label="Snake Right"
            onClick={() => changeDirection(1, 0)}
            className="w-10 h-9 rounded-xl border font-bold text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            ▶
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Main Games Hub Page
// ============================================================================
const GAMES_LIST = [
  { id: 'memory', title: 'Memory Match', icon: '🃏', subtitle: 'Flip & match bright icon pairs' },
  { id: 'math', title: 'Cash & Math Sprint', icon: '🧮', subtitle: 'Fast mental math & % charges' },
  { id: 'puzzle', title: 'Slide & Solve', icon: '🧩', subtitle: 'Classic 3×3 to 5×5 tile puzzle' },
  { id: 'snake', title: 'Cozy Snake', icon: '🐍', subtitle: 'Light grid arcade with wrap/wall modes' },
];

export default function GamesHub() {
  const [activeGame, setActiveGame] = useState('memory');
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

        {activeGame === 'memory' && <MemoryMatchGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'math' && <MathSprintGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'puzzle' && <SlidePuzzleGame level={level} onBestUpdate={handleBestUpdate} />}
        {activeGame === 'snake' && <SnakeArcadeGame level={level} onBestUpdate={handleBestUpdate} />}
      </div>
    </div>
  );
}
