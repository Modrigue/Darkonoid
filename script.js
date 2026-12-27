(() => {
  'use strict';

  // ============================================================
  // 1. CANVAS & CONSTANTS
  // ============================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;   // 600
  const H = canvas.height;  // 700

  const BRICK_COLS = 12;
  const BRICK_W = 46;
  const BRICK_H = 20;
  const BRICK_GAP = 2;
  const BRICK_OFFSET_X = (W - (BRICK_COLS * BRICK_W + (BRICK_COLS - 1) * BRICK_GAP)) / 2;
  const BRICK_OFFSET_Y = 74;

  const PADDLE_BASE_W = 92;
  const PADDLE_H = 14;
  const PADDLE_Y = H - 46;
  const BALL_R = 6;
  const BALL_SIZES = [BALL_R, 9, 12, 15];
  let ballSize = 0; // index into BALL_SIZES
  const FLY_MIN_Y = 320; // highest point for a free paddle, below the bricks

  // UI refs
  const hudScore = document.getElementById('hud-score');
  const hudHigh = document.getElementById('hud-high');
  const hudLevel = document.getElementById('hud-level');
  const livesDisplay = document.getElementById('lives-display');
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const banner = document.getElementById('banner');
  const startScreen = document.getElementById('start-screen');
  const pauseScreen = document.getElementById('pause-screen');
  const gameoverScreen = document.getElementById('gameover-screen');
  const goScore = document.getElementById('go-score');
  const goHigh = document.getElementById('go-high');
  const goLevel = document.getElementById('go-level');

  const HS_KEY = 'neon_breaker_highscore';
  let highScore = 0;
  try {
    highScore = parseInt(localStorage.getItem(HS_KEY) || '0', 10) || 0;
  } catch (err) { /* storage unavailable: start from zero */ }
  hudHigh.textContent = String(highScore).padStart(6, '0');

  // ============================================================
  // 2. PROCEDURAL WEB AUDIO API SOUND ENGINE
  // ============================================================
  class ArcadeAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }
    init() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }
    playTone(freq, dur, type = 'square', vol = 0.08, slide = 0, delay = 0) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slide !== 0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    }
    paddleHit() { this.playTone(220, 0.07, 'triangle', 0.14, 140); }
    wallHit() { this.playTone(180, 0.04, 'square', 0.05, -40); }
    brickBreak(points, combo) {
      const base = 300 + (points * 1.5) + Math.min(combo, 10) * 35;
      this.playTone(base, 0.085, 'square', 0.07, 160);
    }
    silverClink() {
      this.playTone(980, 0.06, 'triangle', 0.1, 220);
      this.playTone(1480, 0.09, 'sine', 0.08, -200, 0.02);
    }
    goldClink() {
      this.playTone(1250, 0.05, 'square', 0.055, -80);
    }
    laserFire() {
      this.playTone(880, 0.09, 'sawtooth', 0.055, -620);
    }
    powerUp() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((f, i) => this.playTone(f, 0.09, 'square', 0.065, 0, i * 0.05));
    }
    loseLife() {
      this.playTone(300, 0.18, 'sawtooth', 0.09, -120, 0);
      this.playTone(200, 0.22, 'sawtooth', 0.09, -90, 0.16);
      this.playTone(120, 0.3, 'sawtooth', 0.09, -60, 0.34);
    }
    levelClear() {
      const notes = [523, 659, 784, 1046, 784, 1046];
      const delays = [0, 0.09, 0.18, 0.27, 0.42, 0.52];
      notes.forEach((f, i) => this.playTone(f, 0.14, 'square', 0.075, 0, delays[i]));
    }
    gameOver() {
      const notes = [392, 349, 330, 261];
      notes.forEach((f, i) => this.playTone(f, 0.22, 'sawtooth', 0.08, -20, i * 0.2));
    }
  }

  const audio = new ArcadeAudio();

  btnMute.addEventListener('click', () => {
    audio.init();
    audio.muted = !audio.muted;
    btnMute.textContent = audio.muted ? 'SFX: OFF' : 'SFX: ON';
    btnMute.classList.toggle('muted', audio.muted);
  });

  // ============================================================
  // 3. BRICK COLORS & 5 HANDCRAFTED LEVELS
  // Codes:
  //  . = empty
  //  W=White(50), O=Orange(60), C=Cyan(70), G=Green(80),
  //  R=Red(90), B=Blue(100), P=Pink(110), Y=Yellow(120)
  //  S=Silver(multi-hit), X=Gold(indestructible)
  // ============================================================
  const BRICK_DEFS = {
    W: { color: '#f1f5f9', hi: '#ffffff', lo: '#94a3b8', pts: 50,  type: 'normal' },
    O: { color: '#fb923c', hi: '#fed7aa', lo: '#c2410c', pts: 60,  type: 'normal' },
    C: { color: '#22d3ee', hi: '#cffafe', lo: '#0e7490', pts: 70,  type: 'normal' },
    G: { color: '#4ade80', hi: '#dcfce7', lo: '#15803d', pts: 80,  type: 'normal' },
    R: { color: '#f87171', hi: '#fee2e2', lo: '#b91c1c', pts: 90,  type: 'normal' },
    B: { color: '#60a5fa', hi: '#dbeafe', lo: '#1d4ed8', pts: 100, type: 'normal' },
    P: { color: '#f472b6', hi: '#fce7f3', lo: '#be185d', pts: 110, type: 'normal' },
    Y: { color: '#facc15', hi: '#fef9c3', lo: '#a16207', pts: 120, type: 'normal' },
    S: { color: '#cbd5e1', hi: '#f8fafc', lo: '#475569', pts: 150, type: 'silver' },
    X: { color: '#eab308', hi: '#fef08a', lo: '#854d0e', pts: 0,   type: 'gold' }
  };

  const LEVELS = [
    // 1: Classic Arkanoid Wall
    [
      '.SSSSSSSSSS.',
      '.RRRRRRRRRR.',
      '.YYYYYYYYYY.',
      '.BBBBBBBBBB.',
      '.PPPPPPPPPP.',
      '.GGGGGGGGGG.'
    ],
    // 2: Pyramid / Diamond
    [
      '.....SS.....',
      '....RRRR....',
      '...YYYYYY...',
      '..CCCCCCCC..',
      '.GGGGGGGGGG.',
      'BBBBBBBBBBBB',
      '.PPPPPPPPPP.',
      '..OOOOOOOO..',
      '...WWWWWW...'
    ],
    // 3: Castle / Fortress (with Gold pillars)
    [
      'XX..SSSS..XX',
      'XX.RRYYRR.XX',
      'GG..BBBB..GG',
      'GGXXPPPPXXGG',
      'CC..OOOO..CC',
      'SS.WWWWWW.SS',
      'X...GGGG...X'
    ],
    // 4: Checkerboard
    [
      'S.C.P.Y.G.R.',
      '.C.P.Y.G.R.S',
      'B.O.W.S.B.O.',
      '.O.W.S.B.O.W',
      'R.G.Y.P.C.S.',
      '.G.Y.P.C.S.R',
      'XX.OOOOOO.XX'
    ],
    // 5: Space Invader / Retro Icon
    [
      '..X......X..',
      '...X.SS.X...',
      '..CCCCCCCC..',
      '.CC.CCCC.CC.',
      'CCCCCCCCCCCC',
      'C.CCCCCCCC.C',
      'C.C......C.C',
      '...YY..YY...',
      '.RR..PP..RR.'
    ]
  ];

  // Power-up capsule definitions
  const POWERUP_DEFS = [
    { code: 'E', color: '#3b82f6', text: '#fff' },    // Enlarge
    { code: 'C', color: '#22c55e', text: '#050712' }, // Catch
    { code: 'D', color: '#00f0ff', text: '#050712' }, // Disruption (3-ball)
    { code: 'L', color: '#ff4fa3', text: '#fff' },    // Laser
    { code: 'S', color: '#f97316', text: '#fff' },    // Slow
    { code: 'P', color: '#ffd84d', text: '#050712' }, // +1 Player life
    { code: 'V', color: '#a855f7', text: '#fff' },    // Vertical movement
    { code: 'R', color: '#ef4444', text: '#fff' },    // Red ball
    { code: '8', color: '#14b8a6', text: '#050712' }, // 8 balls
    { code: 'T', color: '#84cc16', text: '#050712' }, // Snake tail
    { code: 'G', color: '#e5e7eb', text: '#050712' }, // Bigger balls
    { code: 'N', color: '#991b1b', text: '#fca5a5' }, // Malus: narrow paddle
    { code: 'F', color: '#991b1b', text: '#fca5a5' }  // Malus: faster balls
  ];

  // ============================================================
  // 4. GAME STATE
  // ============================================================
  let state = 'START'; // START | PLAYING | PAUSED | CLEAR | GAMEOVER
  let score = 0;
  let lives = 3;
  let level = 1;
  let combo = 0;
  let clearTimer = 0;
  let speedMult = 1;

  let bricks = [];
  let balls = [];
  let capsules = [];
  let lasers = [];
  let particles = [];
  let floatTexts = [];

  const makePaddle = (id, tint) => ({
    id, tint, x: W / 2 - PADDLE_BASE_W / 2, y: PADDLE_Y, w: PADDLE_BASE_W, h: PADDLE_H,
    speed: 470, enlargeTimer: 0, catchActive: false, laserTimer: 0, laserCooldown: 0,
    padMove: 0, left: false, right: false,
    padMoveY: 0, up: false, down: false, flyTimer: 0, snakeTimer: 0, trail: []
  });
  const paddle1 = makePaddle(0, '#00f0ff');
  const paddle2 = makePaddle(1, '#ffd84d');
  let players = [paddle1];
  let selected = 1;

  const ENEMY_GATES = [W * 0.25, W * 0.75];
  const ENEMY_R = 11;
  const ENEMY_MAX = 3;
  let enemies = [];
  let enemyTimer = 4;
  let fireTimer = 0;      // red ball
  let multiPaddle = null; // set while 3 balls are maintained
  const ENEMY_TYPES = [
    { color: '#fb7185', ghost: true },  // ghost: passes through bricks
    { color: '#4ade80', ghost: false }, // spinning square
    { color: '#fb923c', ghost: false }  // triangle
  ];

  let slowTimer = 0;
  let shake = 0;

  // Ambient background stars
  const stars = Array.from({ length: 55 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.4 + 0.4,
    a: Math.random() * 0.5 + 0.25
  }));

  // ============================================================
  // 5. LEVEL & BALL HELPERS
  // ============================================================
  function updateHud() {
    hudScore.textContent = String(score).padStart(6, '0');
    hudHigh.textContent = String(highScore).padStart(6, '0');
    hudLevel.textContent = String(level).padStart(2, '0');
    livesDisplay.innerHTML = '';
    for (let i = 0; i < Math.min(lives, 6); i++) {
      const el = document.createElement('div');
      el.className = 'life-paddle';
      livesDisplay.appendChild(el);
    }
  }

  function addScore(pts) {
    score += pts;
    if (score > highScore) {
      highScore = score;
      try { localStorage.setItem(HS_KEY, String(highScore)); } catch (err) { /* not saved */ }
    }
    updateHud();
  }

  function buildLevel(lvlNum) {
    bricks = [];
    capsules = [];
    lasers = [];
    const pattern = LEVELS[(lvlNum - 1) % LEVELS.length];
    const loopTier = Math.floor((lvlNum - 1) / LEVELS.length);
    speedMult = 1 + Math.min(0.45, (lvlNum - 1) * 0.06);

    for (let r = 0; r < pattern.length; r++) {
      const row = pattern[r];
      for (let c = 0; c < BRICK_COLS; c++) {
        const ch = row[c] || '.';
        if (ch === '.' || !BRICK_DEFS[ch]) continue;
        const def = BRICK_DEFS[ch];
        const maxHp = def.type === 'silver' ? Math.min(3, 2 + loopTier) : (def.type === 'gold' ? Infinity : 1);
        bricks.push({
          x: BRICK_OFFSET_X + c * (BRICK_W + BRICK_GAP),
          y: BRICK_OFFSET_Y + r * (BRICK_H + BRICK_GAP),
          w: BRICK_W,
          h: BRICK_H,
          color: def.color,
          hi: def.hi,
          lo: def.lo,
          pts: def.pts,
          type: def.type,
          hp: maxHp,
          maxHp,
          flash: 0
        });
      }
    }
  }

  function spawnBall(stuck = true, x = null, y = null, vx = 0, vy = 0, paddle = paddle1) {
    balls.push({
      x: x !== null ? x : paddle.x + paddle.w / 2,
      y: y !== null ? y : paddle.y - BALL_SIZES[ballSize] - 1,
      r: BALL_SIZES[ballSize],
      vx: stuck ? 0 : vx,
      vy: stuck ? 0 : vy,
      speed: 335 * speedMult * (slowTimer > 0 ? 0.68 : 1),
      stuck,
      stuckOffset: 0,
      owner: paddle
    });
  }

  function resetPaddleAndBall() {
    slowTimer = 0;
    balls = [];
    capsules = [];
    lasers = [];
    enemies = [];
    enemyTimer = 4;
    fireTimer = 0;
    multiPaddle = null;
    ballSize = 0;
    players.forEach((paddle, i) => {
      paddle.w = PADDLE_BASE_W;
      paddle.x = W * (i + 1) / (players.length + 1) - paddle.w / 2;
      paddle.enlargeTimer = 0;
      paddle.catchActive = false;
      paddle.laserTimer = 0;
      paddle.flyTimer = 0;
      paddle.snakeTimer = 0;
      paddle.trail = [];
      paddle.y = PADDLE_Y;
      spawnBall(true, null, null, 0, 0, paddle);
    });
  }

  function startGame() {
    audio.init();
    document.activeElement.blur();
    players = selected === 2 ? [paddle1, paddle2] : [paddle1];
    score = 0;
    lives = 3;
    level = 1;
    combo = 0;
    state = 'PLAYING';
    startScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    banner.classList.remove('show');
    buildLevel(level);
    resetPaddleAndBall();
    updateHud();
  }

  function triggerGameOver() {
    state = 'GAMEOVER';
    gameOverAt = performance.now();
    audio.gameOver();
    goScore.textContent = String(score).padStart(6, '0');
    goHigh.textContent = String(highScore).padStart(6, '0');
    goLevel.textContent = String(level).padStart(2, '0');
    gameoverScreen.classList.remove('hidden');
  }

  function togglePause() {
    if (state === 'PLAYING') {
      state = 'PAUSED';
      pauseScreen.classList.remove('hidden');
    } else if (state === 'PAUSED') {
      state = 'PLAYING';
      pauseScreen.classList.add('hidden');
    }
  }

  const menuButtons = [document.getElementById('btn-1p'), document.getElementById('btn-2p')];
  function select(n) {
    selected = n;
    menuButtons.forEach((b, i) => b.classList.toggle('selected', i === n - 1));
  }
  function showMenu() {
    state = 'START';
    gameoverScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
  }
  menuButtons.forEach((b, i) => b.addEventListener('click', () => { select(i + 1); startGame(); }));
  document.getElementById('btn-restart').addEventListener('click', showMenu);
  document.getElementById('btn-resume').addEventListener('click', togglePause);
  btnPause.addEventListener('click', togglePause);

  // ============================================================
  // 6. INPUT HANDLING (MOUSE, TOUCH & KEYBOARD)
  // ============================================================
  function launchOrFire(paddle = paddle1) {
    if (state !== 'PLAYING') return;
    audio.init();

    let launched = false;
    for (const b of balls) {
      if (b.stuck && b.owner === paddle) {
        b.stuck = false;
        const angle = (-Math.PI / 2) + (Math.random() - 0.5) * 0.45;
        b.vx = Math.cos(angle) * b.speed;
        b.vy = Math.sin(angle) * b.speed;
        audio.paddleHit();
        launched = true;
      }
    }

    if (!launched && paddle.laserTimer > 0 && paddle.laserCooldown <= 0) {
      lasers.push({ x: paddle.x + 8, y: paddle.y - 4, vy: -580 });
      lasers.push({ x: paddle.x + paddle.w - 11, y: paddle.y - 4, vy: -580 });
      paddle.laserCooldown = 0.22;
      audio.laserFire();
    }
  }

  // Keeps paddles on screen; they can cross each other freely
  function clampPaddles() {
    for (const p of players) p.x = Math.max(0, Math.min(W - p.w, p.x));
  }

  // Arrows and Enter belong to player 2 in a two-player game
  const second = () => (players.length === 2 ? paddle2 : paddle1);

  window.addEventListener('keydown', (e) => {
    audio.init();
    const confirm = e.code === 'Space' || e.code === 'Enter';
    if (confirm && ['START', 'GAMEOVER', 'PAUSED'].includes(state)
        && !['btn-mute', 'btn-pause'].includes(e.target.id)) {
      e.preventDefault();
      if (e.repeat || (state === 'GAMEOVER' && performance.now() - gameOverAt < 1000)) return;
      if (e.target.id === 'btn-1p') select(1);
      if (e.target.id === 'btn-2p') select(2);
      if (state === 'PAUSED') togglePause();
      else if (state === 'GAMEOVER') showMenu();
      else startGame();
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (state === 'START') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') select(1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') select(2);
    } else {
      if (e.code === 'KeyA') paddle1.left = true;
      if (e.code === 'KeyD') paddle1.right = true;
      if (e.code === 'ArrowLeft') second().left = true;
      if (e.code === 'ArrowRight') second().right = true;
      if (e.code === 'KeyW') paddle1.up = true;
      if (e.code === 'KeyS') paddle1.down = true;
      if (e.code === 'ArrowUp') second().up = true;
      if (e.code === 'ArrowDown') second().down = true;
      if (e.code === 'Space') launchOrFire(paddle1);
      if (e.code === 'Enter') launchOrFire(second());
    }
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    if (e.key.toLowerCase() === 'm') btnMute.click();
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyA') paddle1.left = false;
    if (e.code === 'KeyD') paddle1.right = false;
    if (e.code === 'ArrowLeft') second().left = false;
    if (e.code === 'ArrowRight') second().right = false;
    if (e.code === 'KeyW') paddle1.up = false;
    if (e.code === 'KeyS') paddle1.down = false;
    if (e.code === 'ArrowUp') second().up = false;
    if (e.code === 'ArrowDown') second().down = false;
  });

  function movePaddleToClientX(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / W, rect.height / H);
    const relX = (clientX - rect.left - (rect.width - W * scale) / 2) / scale;
    paddle1.x = relX - paddle1.w / 2;
    if (paddle1.flyTimer > 0) {
      const relY = (clientY - rect.top - (rect.height - H * scale) / 2) / scale;
      paddle1.y = Math.max(FLY_MIN_Y, Math.min(PADDLE_Y, relY));
    }
    clampPaddles();
  }

  canvas.addEventListener('mousemove', (e) => {
    if (state === 'PLAYING') movePaddleToClientX(e.clientX, e.clientY);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (state === 'PLAYING') {
      movePaddleToClientX(e.clientX, e.clientY);
      launchOrFire();
    }
  });
  canvas.addEventListener('touchmove', (e) => {
    if (state === 'PLAYING' && e.touches.length > 0) {
      e.preventDefault();
      movePaddleToClientX(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: false });
  canvas.addEventListener('touchstart', (e) => {
    if (state === 'PLAYING' && e.touches.length > 0) {
      e.preventDefault();
      movePaddleToClientX(e.touches[0].clientX, e.touches[0].clientY);
      launchOrFire();
    }
  }, { passive: false });

  // ---------- USB GAMEPADS ----------
  const PAD_DEADZONE = 0.2;
  const padStatus = document.getElementById('pad-status');
  const padPrev = {};
  let gameOverAt = 0;

  window.addEventListener('pointerdown', () => audio.init());
  window.addEventListener('gamepaddisconnected', () => {
    if (state === 'PLAYING') togglePause();
  });

  function pollGamepad() {
    paddle1.padMove = paddle2.padMove = 0;
    paddle1.padMoveY = paddle2.padMoveY = 0;
    let pads = [];
    try {
      if (navigator.getGamepads) pads = Array.from(navigator.getGamepads()).filter(g => g && g.connected);
    } catch (err) {
      padStatus.textContent = 'Gamepad blocked here: download the file and open it in your browser';
      return;
    }
    padStatus.textContent = pads.length ? `Gamepads detected: ${pads.length}` : 'Press a button on each gamepad';

    pads.forEach((pad, i) => {
      // One player: every pad drives paddle 1. Two players: one pad each.
      const player = players.length === 2 ? players[i] : paddle1;
      const down = (n) => !!(pad.buttons[n] && pad.buttons[n].pressed);
      const standard = pad.mapping === 'standard';

      const ax = pad.axes[0] || 0;
      let move = Math.abs(ax) > PAD_DEADZONE
        ? Math.sign(ax) * Math.min(1, (Math.abs(ax) - PAD_DEADZONE) / (1 - PAD_DEADZONE))
        : 0;
      const hat = standard ? 0 : (pad.axes[6] || 0);
      if ((standard && down(14)) || hat < -0.5) move = -1;
      if ((standard && down(15)) || hat > 0.5) move = 1;

      if (state === 'START') {
        if (move < -0.5) select(1);
        if (move > 0.5) select(2);
      } else if (player && Math.abs(move) > Math.abs(player.padMove)) {
        player.padMove = move;
      }

      const ay = pad.axes[1] || 0;
      let moveY = Math.abs(ay) > PAD_DEADZONE
        ? Math.sign(ay) * Math.min(1, (Math.abs(ay) - PAD_DEADZONE) / (1 - PAD_DEADZONE))
        : 0;
      const hatY = standard ? 0 : (pad.axes[7] || 0);
      if ((standard && down(12)) || hatY < -0.5) moveY = -1;
      if ((standard && down(13)) || hatY > 0.5) moveY = 1;
      if (player && Math.abs(moveY) > Math.abs(player.padMoveY)) player.padMoveY = moveY;

      const prev = padPrev[pad.index] || {};
      const now = { fire: [0, 1, 2, 3, 5, 7].some(down), start: down(9), select: down(8) };
      const firePressed = now.fire && !prev.fire;
      const startPressed = now.start && !prev.start;

      if (firePressed || startPressed) {
        audio.init();
        if (state === 'START') startGame();
        else if (state === 'GAMEOVER') {
          if (performance.now() - gameOverAt > 1000) showMenu();
        }
        else if (state === 'PAUSED' || startPressed) togglePause();
        else if (player) launchOrFire(player);
      } else if (now.fire && player && player.laserTimer > 0
                 && !balls.some(b => b.stuck && b.owner === player)) {
        launchOrFire(player);
      }

      if (now.select && !prev.select) btnMute.click();
      padPrev[pad.index] = now;
    });
  }

  // ============================================================
  // 7. PARTICLES, CAPSULES & BRICK DESTRUCTION
  // ============================================================
  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 170;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.25,
        size: 2 + Math.random() * 3,
        color
      });
    }
  }

  function addFloatText(x, y, text, color = '#ffd84d') {
    floatTexts.push({ x, y, text, color, life: 0.7 });
  }

  function maybeSpawnCapsule(x, y) {
    if (Math.random() > 0.22) return;
    const def = POWERUP_DEFS[Math.floor(Math.random() * POWERUP_DEFS.length)];
    capsules.push({
      x: x - 14,
      y: y - 7,
      w: 28,
      h: 14,
      vy: 125,
      code: def.code,
      color: def.color,
      text: def.text
    });
  }

  function applyPowerUp(code, paddle) {
    audio.powerUp();
    if (code !== 'N' && code !== 'F') addScore(150); // no points for a malus
    const cx = paddle.x + paddle.w / 2;
    if (code === 'E') {
      paddle.w = 136;
      paddle.x = Math.min(paddle.x, W - paddle.w);
      paddle.enlargeTimer = 14;
      addFloatText(cx, paddle.y - 14, 'ENLARGE!', '#60a5fa');
    } else if (code === 'C') {
      paddle.catchActive = true;
      addFloatText(cx, paddle.y - 14, 'CATCH!', '#4ade80');
    } else if (code === 'D') {
      multiPaddle = paddle;
      const ref = balls[0];
      if (ref && balls.length < 5) {
        const baseAngle = ref.stuck ? -Math.PI / 2 : Math.atan2(ref.vy, ref.vx);
        const sp = ref.speed;
        ref.stuck = false;
        spawnBall(false, ref.x, ref.y, Math.cos(baseAngle - 0.38) * sp, Math.sin(baseAngle - 0.38) * sp, paddle);
        spawnBall(false, ref.x, ref.y, Math.cos(baseAngle + 0.38) * sp, Math.sin(baseAngle + 0.38) * sp, paddle);
      }
      addFloatText(cx, paddle.y - 14, 'MULTI-BALL!', '#00f0ff');
    } else if (code === 'L') {
      paddle.laserTimer = 14;
      addFloatText(cx, paddle.y - 14, 'LASER!', '#ff4fa3');
    } else if (code === 'S') {
      slowTimer = 10;
      for (const b of balls) {
        b.speed = Math.max(210, b.speed * 0.72);
        const mag = Math.hypot(b.vx, b.vy);
        if (mag > 0) {
          b.vx = (b.vx / mag) * b.speed;
          b.vy = (b.vy / mag) * b.speed;
        }
      }
      addFloatText(cx, paddle.y - 14, 'SLOW!', '#fb923c');
    } else if (code === 'V') {
      paddle.flyTimer = 14;
      addFloatText(cx, paddle.y - 14, 'FREE MOVE!', '#c084fc');
    } else if (code === 'R') {
      fireTimer = 10;
      addFloatText(cx, paddle.y - 14, 'RED BALL!', '#ef4444');
    } else if (code === '8') {
      const ref = balls.find(b => !b.stuck) || balls[0];
      if (ref) {
        ref.stuck = false;
        for (let k = 0; k < 8; k++) {
          const a = Math.PI / 8 + k * Math.PI / 4;
          const vx = Math.cos(a) * ref.speed;
          const vy = Math.sin(a) * ref.speed;
          if (k === 0) { ref.vx = vx; ref.vy = vy; }
          else spawnBall(false, ref.x, ref.y, vx, vy, paddle);
        }
        spawnParticles(ref.x, ref.y, '#ffffff', 24);
      }
      addFloatText(cx, paddle.y - 14, '8 BALLS!', '#2dd4bf');
    } else if (code === 'T') {
      paddle.snakeTimer = 14;
      addFloatText(cx, paddle.y - 14, 'SNAKE TAIL!', '#a3e635');
    } else if (code === 'G') {
      ballSize = Math.min(BALL_SIZES.length - 1, ballSize + 1);
      balls.forEach(b => { b.r = BALL_SIZES[ballSize]; });
      addFloatText(cx, paddle.y - 14, `BALL SIZE ${ballSize + 1}/4`, '#e5e7eb');
    } else if (code === 'N') {
      paddle.x += (paddle.w - 56) / 2;
      paddle.w = 56;
      paddle.enlargeTimer = 14; // same timer as Enlarge: restores the normal width
      addFloatText(cx, paddle.y - 14, 'NARROW!', '#f87171');
    } else if (code === 'F') {
      for (const b of balls) {
        b.speed = Math.min(540, b.speed * 1.4);
        const mag = Math.hypot(b.vx, b.vy);
        if (mag > 0) {
          b.vx = (b.vx / mag) * b.speed;
          b.vy = (b.vy / mag) * b.speed;
        }
      }
      addFloatText(cx, paddle.y - 14, 'FAST!', '#f87171');
    } else if (code === 'P') {
      lives = Math.min(6, lives + 1);
      updateHud();
      addFloatText(cx, paddle.y - 14, '1-UP!', '#ffd84d');
    }
  }

  // Moves a ball that touches gold to the nearest free spot and sends it away.
  // Also covers a ball left inside (red ball wearing off, ball growing).
  function freeFromGold(ball) {
    const goldAt = (x, y) => bricks.find(b => b.type === 'gold' && Math.hypot(
      x - Math.max(b.x, Math.min(x, b.x + b.w)),
      y - Math.max(b.y, Math.min(y, b.y + b.h))) <= ball.r);
    const gold = goldAt(ball.x, ball.y);
    if (!gold) return;
    hitBrick(gold); // flash and clink only: gold never breaks
    for (let d = 1; d < 300; d++) {
      for (const [ux, uy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
        const x = ball.x + ux * d;
        const y = ball.y + uy * d;
        if (x < ball.r || x > W - ball.r || y < ball.r || goldAt(x, y)) continue;
        ball.x = x;
        ball.y = y;
        if (ux) ball.vx = ux * Math.abs(ball.vx);
        if (uy) ball.vy = uy * Math.abs(ball.vy);
        return;
      }
    }
  }

  function hitBrick(b, index) {
    if (b.type === 'gold') {
      b.flash = 0.14;
      audio.goldClink();
      spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#facc15', 5);
      return;
    }
    b.hp -= 1;
    b.flash = 0.16;
    if (b.hp <= 0) {
      bricks.splice(index, 1);
      combo++;
      addScore(b.pts);
      audio.brickBreak(b.pts, combo);
      spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color, 14);
      maybeSpawnCapsule(b.x + b.w / 2, b.y + b.h / 2);
      shake = Math.max(shake, 2.5);
    } else {
      audio.silverClink();
      spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#e2e8f0', 6);
    }
  }

  function checkLevelClear() {
    const remaining = bricks.some(b => b.type !== 'gold');
    if (!remaining) {
      state = 'CLEAR';
      clearTimer = 1.9;
      enemies = [];
      audio.levelClear();
      addScore(500 * level);
      banner.textContent = `STAGE ${String(level).padStart(2, '0')} CLEAR!`;
      banner.classList.add('show');
    }
  }

  // ---------- SNAKE TAIL ----------
  function updateTail(p, dt) {
    if (p.snakeTimer > 0) p.snakeTimer -= dt;
    const head = { x: p.x + p.w / 2, y: p.y };
    const last = p.trail[0];
    if (!last || Math.hypot(head.x - last.x, head.y - last.y) >= 3) p.trail.unshift(head);
    if (p.trail.length > 120) p.trail.pop();
  }

  // Five segments placed along the path the paddle has travelled
  function tailSegments(p) {
    const segs = [];
    if (p.snakeTimer <= 0) return segs;
    let prev = { x: p.x + p.w / 2, y: p.y };
    let dist = 0;
    let next = p.w / 2 + 16;
    for (const pt of p.trail) {
      const len = Math.hypot(pt.x - prev.x, pt.y - prev.y);
      while (len > 0 && segs.length < 5 && dist + len >= next) {
        const t = (next - dist) / len;
        segs.push({ x: prev.x + (pt.x - prev.x) * t - 12, y: prev.y + (pt.y - prev.y) * t, w: 24, h: p.h });
        next += 28;
      }
      dist += len;
      prev = pt;
    }
    return segs;
  }

  function drawTail(p) {
    tailSegments(p).forEach((t, i) => {
      ctx.globalAlpha = 1 - i * 0.12;
      ctx.fillStyle = p.tint;
      ctx.beginPath();
      ctx.ellipse(t.x + t.w / 2, t.y + t.h / 2, t.w / 2 - i, t.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  // ---------- ENEMIES ----------
  function updateEnemies(dt) {
    enemyTimer -= dt;
    if (enemyTimer <= 0 && enemies.length < ENEMY_MAX) {
      const x = ENEMY_GATES[Math.floor(Math.random() * ENEMY_GATES.length)];
      const kind = Math.floor(Math.random() * ENEMY_TYPES.length);
      enemies.push({ kind, x, y: -ENEMY_R, vx: 0, vy: 70, turn: 0.8, age: 0 });
      enemyTimer = 4 + Math.random() * 5;
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const en = enemies[i];
      en.age += dt;
      en.turn -= dt;
      if (en.turn <= 0) {
        const angle = Math.random() * Math.PI * 2;
        en.vx = Math.cos(angle) * 85;
        en.vy = Math.sin(angle) * 85 + 25; // slight drift down towards the paddles
        en.turn = 0.4 + Math.random();
      }
      // Non-ghost enemies bounce off bricks, one axis at a time
      const blocked = (x, y) => !ENEMY_TYPES[en.kind].ghost && bricks.some(b => Math.hypot(
        x - Math.max(b.x, Math.min(x, b.x + b.w)),
        y - Math.max(b.y, Math.min(y, b.y + b.h))) < ENEMY_R);
      const nextX = en.x + en.vx * dt;
      if (blocked(nextX, en.y)) en.vx = -en.vx; else en.x = nextX;
      const nextY = en.y + en.vy * dt;
      if (blocked(en.x, nextY)) en.vy = -en.vy; else en.y = nextY;
      if (en.x < ENEMY_R) en.vx = Math.abs(en.vx);
      if (en.x > W - ENEMY_R) en.vx = -Math.abs(en.vx);
      if (en.y < ENEMY_R && en.vy < 0) en.vy = -en.vy;
      if (en.y > PADDLE_Y + 8) en.vy = -Math.abs(en.vy);

      const touches = (x, y, w, h) => Math.hypot(
        en.x - Math.max(x, Math.min(en.x, x + w)),
        en.y - Math.max(y, Math.min(en.y, y + h))) <= ENEMY_R;
      let dead = [...players, ...players.flatMap(tailSegments)].some(p => touches(p.x, p.y, p.w, p.h));

      const ball = balls.find(b => !b.stuck && Math.hypot(b.x - en.x, b.y - en.y) <= b.r + ENEMY_R);
      if (!dead && ball) {
        const d = Math.hypot(ball.x - en.x, ball.y - en.y) || 1;
        const nx = (ball.x - en.x) / d;
        const ny = (ball.y - en.y) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
        }
        dead = true;
      }

      const shot = lasers.findIndex(lz => touches(lz.x, lz.y, 3, 14));
      if (!dead && shot >= 0) {
        lasers.splice(shot, 1);
        dead = true;
      }

      if (dead) {
        enemies.splice(i, 1);
        addScore(200);
        audio.playTone(520, 0.12, 'sawtooth', 0.08, -380);
        spawnParticles(en.x, en.y, ENEMY_TYPES[en.kind].color, 16);
        addFloatText(en.x, en.y, '+200');
      }
    }
  }

  // ============================================================
  // 8. UPDATE LOOP
  // ============================================================
  function update(dt) {
    if (state === 'CLEAR') {
      clearTimer -= dt;
      if (clearTimer <= 0) {
        banner.classList.remove('show');
        level++;
        buildLevel(level);
        resetPaddleAndBall();
        updateHud();
        state = 'PLAYING';
      }
      return;
    }

    if (state !== 'PLAYING') return;

    for (const paddle of players) {
      const dir = (paddle.right ? 1 : 0) - (paddle.left ? 1 : 0) + paddle.padMove;
      paddle.x += Math.max(-1, Math.min(1, dir)) * paddle.speed * dt;
      if (paddle.enlargeTimer > 0) {
        paddle.enlargeTimer -= dt;
        if (paddle.enlargeTimer <= 0) {
          paddle.x += (paddle.w - PADDLE_BASE_W) / 2;
          paddle.w = PADDLE_BASE_W;
        }
      }
      if (paddle.laserTimer > 0) paddle.laserTimer -= dt;
      if (paddle.laserCooldown > 0) paddle.laserCooldown -= dt;
      if (paddle.flyTimer > 0) {
        paddle.flyTimer -= dt;
        const dirY = (paddle.down ? 1 : 0) - (paddle.up ? 1 : 0) + paddle.padMoveY;
        const nextY = paddle.y + Math.max(-1, Math.min(1, dirY)) * paddle.speed * dt;
        paddle.y = Math.max(FLY_MIN_Y, Math.min(PADDLE_Y, nextY));
      } else {
        paddle.y = Math.min(PADDLE_Y, paddle.y + paddle.speed * dt); // glide back down
      }
    }
    clampPaddles();
    for (const p of players) updateTail(p, dt);
    if (slowTimer > 0) slowTimer -= dt;
    if (fireTimer > 0) fireTimer -= dt;
    if (shake > 0) shake = Math.max(0, shake - 18 * dt);

    // Update brick flash timers
    for (const b of bricks) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
    }

    // Update balls
    for (let i = balls.length - 1; i >= 0; i--) {
      const ball = balls[i];
      if (ball.stuck) {
        ball.x = ball.owner.x + ball.owner.w / 2 + ball.stuckOffset;
        ball.y = ball.owner.y - ball.r - 1;
        continue;
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Wall bounces
      if (ball.x - ball.r < 0) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx);
        audio.wallHit();
      } else if (ball.x + ball.r > W) {
        ball.x = W - ball.r;
        ball.vx = -Math.abs(ball.vx);
        audio.wallHit();
      }
      if (ball.y - ball.r < 0) {
        ball.y = ball.r;
        ball.vy = Math.abs(ball.vy);
        audio.wallHit();
      }

      // Paddle collision
      const paddle = players.find(p =>
        ball.x + ball.r >= p.x && ball.x - ball.r <= p.x + p.w &&
        ball.y + ball.r >= p.y && ball.y - ball.r <= p.y + p.h);
      if (ball.vy > 0 && paddle) {
        combo = 0;
        if (paddle.catchActive) {
          ball.stuck = true;
          ball.owner = paddle;
          ball.stuckOffset = Math.max(-paddle.w * 0.4, Math.min(paddle.w * 0.4, ball.x - (paddle.x + paddle.w / 2)));
          ball.vx = 0;
          ball.vy = 0;
          audio.paddleHit();
        } else {
          const hit = ((ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2));
          const maxAngle = Math.PI * 0.37; // ~66 deg
          const angle = hit * maxAngle;
          // Slight speed ramp on paddle hits
          ball.speed = Math.min(540, ball.speed + 2.5);
          ball.vx = Math.sin(angle) * ball.speed;
          ball.vy = -Math.cos(angle) * ball.speed;
          ball.y = paddle.y - ball.r - 1;
          audio.paddleHit();
          spawnParticles(ball.x, paddle.y, '#00f0ff', 5);
        }
      }

      // Balls also bounce on snake tails
      if (ball.vy > 0 && players.flatMap(tailSegments).some(t =>
          ball.x + ball.r >= t.x && ball.x - ball.r <= t.x + t.w &&
          ball.y + ball.r >= t.y && ball.y - ball.r <= t.y + t.h)) {
        ball.vy = -Math.abs(ball.vy);
        combo = 0;
        audio.paddleHit();
      }

      // Safeguard against purely horizontal infinite loops
      if (Math.abs(ball.vy) < 48) {
        ball.vy = ball.vy < 0 ? -56 : 56;
        const mag = Math.hypot(ball.vx, ball.vy);
        ball.vx = (ball.vx / mag) * ball.speed;
        ball.vy = (ball.vy / mag) * ball.speed;
      }

      if (fireTimer <= 0) freeFromGold(ball);

      // Brick collisions
      for (let j = bricks.length - 1; j >= 0; j--) {
        const br = bricks[j];
        const closestX = Math.max(br.x, Math.min(ball.x, br.x + br.w));
        const closestY = Math.max(br.y, Math.min(ball.y, br.y + br.h));
        const dx = ball.x - closestX;
        const dy = ball.y - closestY;
        if (dx * dx + dy * dy <= ball.r * ball.r) {
          if (fireTimer > 0) {
            // The red ball goes straight through; gold bricks stay in place
            if (br.type !== 'gold') {
              br.hp = 1;
              hitBrick(br, j);
              checkLevelClear();
            }
            continue;
          }
          const overlapX = (ball.r + br.w / 2) - Math.abs(ball.x - (br.x + br.w / 2));
          const overlapY = (ball.r + br.h / 2) - Math.abs(ball.y - (br.y + br.h / 2));
          if (overlapX < overlapY) {
            ball.vx = -ball.vx;
            ball.x += ball.vx > 0 ? 2 : -2;
          } else {
            ball.vy = -ball.vy;
            ball.y += ball.vy > 0 ? 2 : -2;
          }
          hitBrick(br, j);
          checkLevelClear();
          break;
        }
      }

      // Ball fell below bottom
      if (ball.y - ball.r > H) {
        balls.splice(i, 1);
      }
    }

    // Multi-ball: replace lost balls until the level ends
    while (multiPaddle && state === 'PLAYING' && balls.length < 3) {
      spawnBall(true, null, null, 0, 0, multiPaddle);
      const b = balls[balls.length - 1];
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.9;
      b.stuck = false;
      b.vx = Math.cos(a) * b.speed;
      b.vy = Math.sin(a) * b.speed;
    }

    // Lost all balls
    if (balls.length === 0 && state === 'PLAYING') {
      lives--;
      combo = 0;
      updateHud();
      if (lives <= 0) {
        triggerGameOver();
      } else {
        audio.loseLife();
        resetPaddleAndBall();
      }
    }

    // Update capsules
    for (let i = capsules.length - 1; i >= 0; i--) {
      const cap = capsules[i];
      cap.y += cap.vy * dt;
      const paddle = players.find(p =>
        cap.x + cap.w >= p.x && cap.x <= p.x + p.w &&
        cap.y + cap.h >= p.y && cap.y <= p.y + p.h);
      if (paddle) {
        applyPowerUp(cap.code, paddle);
        capsules.splice(i, 1);
      } else if (cap.y > H) {
        capsules.splice(i, 1);
      }
    }

    // Update lasers
    for (let i = lasers.length - 1; i >= 0; i--) {
      const lz = lasers[i];
      lz.y += lz.vy * dt;
      let hit = false;
      for (let j = bricks.length - 1; j >= 0; j--) {
        const br = bricks[j];
        if (lz.x >= br.x && lz.x <= br.x + br.w && lz.y >= br.y && lz.y <= br.y + br.h) {
          hitBrick(br, j);
          checkLevelClear();
          hit = true;
          break;
        }
      }
      if (hit || lz.y < 0) lasers.splice(i, 1);
    }

    updateEnemies(dt);

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update floating score/powerup text
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.y -= 32 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatTexts.splice(i, 1);
    }
  }

  // ============================================================
  // 9. RENDER LOOP
  // ============================================================
  function drawBackground() {
    ctx.fillStyle = '#060814';
    ctx.fillRect(0, 0, W, H);

    // Subtle metallic hexagonal/square grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.055)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Ambient stars
    for (const s of stars) {
      ctx.fillStyle = `rgba(210, 235, 255, ${s.a})`;
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
  }

  function drawBricks() {
    for (const b of bricks) {
      const flash = b.flash > 0;
      ctx.fillStyle = flash ? '#ffffff' : b.color;
      ctx.fillRect(b.x, b.y, b.w, b.h);

      // Crisp retro bevel highlights
      if (!flash) {
        ctx.fillStyle = b.hi;
        ctx.fillRect(b.x, b.y, b.w, 3);
        ctx.fillRect(b.x, b.y, 3, b.h);

        ctx.fillStyle = b.lo;
        ctx.fillRect(b.x, b.y + b.h - 3, b.w, 3);
        ctx.fillRect(b.x + b.w - 3, b.y, 3, b.h);

        // Crack/rivet indicator on silver & gold bricks
        if (b.type === 'silver' && b.hp < b.maxHp) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(b.x + 12, b.y + 4);
          ctx.lineTo(b.x + 22, b.y + 11);
          ctx.lineTo(b.x + 31, b.y + 16);
          ctx.stroke();
        }
      }
    }
  }

  function drawPaddle(paddle) {
    const px = paddle.x;
    const py = paddle.y;
    const pw = paddle.w;
    const ph = paddle.h;

    // Metallic silver-blue Vaus body
    const grad = ctx.createLinearGradient(px, py, px, py + ph);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.45, '#94a3b8');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 6);
    ctx.fill();

    // Glowing end-caps (magenta when Laser active, green when Catch, cyan default)
    const capColor = paddle.laserTimer > 0 ? '#ff4fa3' : (paddle.catchActive ? '#4ade80' : paddle.tint);
    ctx.save();
    ctx.fillStyle = capColor;
    ctx.shadowColor = capColor;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(px, py, 12, ph, [6, 0, 0, 6]);
    ctx.roundRect(px + pw - 12, py, 12, ph, [0, 6, 6, 0]);
    ctx.fill();
    ctx.restore();

    if (players.length === 2) {
      ctx.fillStyle = '#050712';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P' + (paddle.id + 1), px + pw / 2, py + ph / 2 + 1);
    }

    // Thruster under a free paddle, blinking during the last 3 seconds
    if (paddle.flyTimer > 3 || (paddle.flyTimer > 0 && Math.floor(paddle.flyTimer * 8) % 2)) {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(px + 16, py + ph + 2, pw - 32, 4);
    }

    // Twin laser cannon nozzles
    if (paddle.laserTimer > 0) {
      ctx.fillStyle = '#ff4fa3';
      ctx.fillRect(px + 6, py - 5, 5, 6);
      ctx.fillRect(px + pw - 11, py - 5, 5, 6);
    }
  }

  function drawBalls() {
    for (const ball of balls) {
      ctx.save();
      ctx.fillStyle = fireTimer > 0 ? '#ff2d2d' : '#ffffff';
      ctx.shadowColor = fireTimer > 0 ? '#ff2d2d' : '#00f0ff';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCapsules() {
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const cap of capsules) {
      ctx.save();
      ctx.fillStyle = cap.color;
      ctx.shadowColor = cap.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.roundRect(cap.x, cap.y, cap.w, cap.h, 7);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = cap.text;
      ctx.fillText(cap.code, cap.x + cap.w / 2, cap.y + cap.h / 2 + 0.5);
    }
  }

  function drawLasers() {
    ctx.save();
    ctx.fillStyle = '#ff4fa3';
    ctx.shadowColor = '#ff4fa3';
    ctx.shadowBlur = 10;
    for (const lz of lasers) {
      ctx.fillRect(lz.x, lz.y, 3, 14);
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatTexts() {
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.textAlign = 'center';
    for (const ft of floatTexts) {
      ctx.globalAlpha = Math.max(0, ft.life * 1.4);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawEnemies() {
    for (const x of ENEMY_GATES) {
      ctx.fillStyle = '#354778';
      ctx.fillRect(x - 24, 0, 48, 8);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(x - 16, 8, 32, 2);
    }
    const r = ENEMY_R;
    for (const en of enemies) {
      const type = ENEMY_TYPES[en.kind];
      ctx.save();
      ctx.translate(en.x, en.y);
      ctx.fillStyle = type.color;
      ctx.shadowColor = type.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      if (en.kind === 0) {
        const wave = Math.sin(en.age * 9) * 2;
        ctx.globalAlpha = 0.75;
        ctx.arc(0, -1, r, Math.PI, 0);
        ctx.lineTo(r, r);
        ctx.lineTo(r / 2, r - 4 + wave);
        ctx.lineTo(0, r);
        ctx.lineTo(-r / 2, r - 4 - wave);
        ctx.lineTo(-r, r);
      } else if (en.kind === 1) {
        ctx.rotate(en.age * 3);
        ctx.rect(2 - r, 2 - r, 2 * r - 4, 2 * r - 4);
      } else {
        ctx.rotate(Math.sin(en.age * 5) * 0.35);
        ctx.moveTo(0, -r - 2);
        ctx.lineTo(r + 2, r - 1);
        ctx.lineTo(-r - 2, r - 1);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const eyeY = en.kind === 2 ? en.y : en.y - 4;
      ctx.fillStyle = '#050712';
      ctx.fillRect(en.x - 6, eyeY, 4, 5);
      ctx.fillRect(en.x + 2, eyeY, 4, 5);
    }
  }

  function render() {
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    drawBackground();
    drawBricks();
    drawCapsules();
    drawLasers();
    [...players].reverse().forEach(p => { drawTail(p); drawPaddle(p); });
    drawBalls();
    drawEnemies();
    drawParticles();
    drawFloatTexts();
    ctx.restore();
  }

  // Initialize preview state on load
  buildLevel(1);
  resetPaddleAndBall();
  updateHud();

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.04, (now - lastTime) / 1000);
    lastTime = now;
    pollGamepad();
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
