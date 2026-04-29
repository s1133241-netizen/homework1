const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestScoreEl = document.getElementById("bestScore");
const soundToggle = document.getElementById("soundToggle");
const overlay = document.getElementById("overlay");
const messageEl = document.getElementById("message");
const startButton = document.getElementById("startButton");

const storageKey = "sky-sprint-best";
const soundStorageKey = "sky-sprint-sound-muted";

const config = {
  gravity: 0.42,
  flapStrength: -7.2,
  pipeWidth: 72,
  pipeGap: 168,
  pipeSpacing: 220,
  pipeSpeed: 2.7,
  groundHeight: 96,
  spawnX: canvas.width + 40,
};

let audioContext = null;
let musicTimer = null;
let masterGainNode = null;

const state = {
  running: false,
  gameOver: false,
  score: 0,
  bestScore: Number(localStorage.getItem(storageKey)) || 0,
  muted: localStorage.getItem(soundStorageKey) === "true",
  bird: {
    x: 110,
    y: canvas.height / 2,
    radius: 18,
    velocity: 0,
    tilt: 0,
  },
  pipes: [],
  clouds: [],
  frame: 0,
};

function ensureAudioContext() {
  if (state.muted) {
    return null;
  }

  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    audioContext = new AudioContextClass();
    masterGainNode = audioContext.createGain();
    masterGainNode.gain.value = 2.6;
    masterGainNode.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }

  return audioContext;
}

function playTone({ frequency, duration, type, volume, rampTo = frequency }) {
  const context = ensureAudioContext();
  if (!context) {
    return;
  }

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const startTime = context.currentTime;
  const endTime = startTime + duration;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, rampTo), endTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  oscillator.connect(gain);
  gain.connect(masterGainNode);

  oscillator.start(startTime);
  oscillator.stop(endTime);
}

function playSequence(notes, noteLength = 0.16, startOffset = 0) {
  const context = ensureAudioContext();
  if (!context) {
    return;
  }

  const startTime = context.currentTime + startOffset;

  notes.forEach((note, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const noteStart = startTime + index * noteLength;
    const noteEnd = noteStart + noteLength * 0.92;

    oscillator.type = note.type || "square";
    oscillator.frequency.setValueAtTime(note.frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(note.volume, noteStart + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

    oscillator.connect(gain);
    gain.connect(masterGainNode);

    oscillator.start(noteStart);
    oscillator.stop(noteEnd);
  });
}

function playFlapSound() {
  playTone({
    frequency: 640,
    rampTo: 480,
    duration: 0.09,
    type: "square",
    volume: 0.12,
  });
}

function playScoreSound() {
  playSequence([
    { frequency: 784, volume: 0.14, type: "square" },
    { frequency: 988, volume: 0.13, type: "square" },
  ], 0.08);
}

function playCrashSound() {
  playSequence([
    { frequency: 220, volume: 0.14, type: "square" },
    { frequency: 164, volume: 0.13, type: "square" },
    { frequency: 110, volume: 0.12, type: "sawtooth" },
  ], 0.08);
}

function stopBackgroundMusic() {
  if (musicTimer) {
    clearTimeout(musicTimer);
    musicTimer = null;
  }
}

function scheduleBackgroundMusic() {
  stopBackgroundMusic();

  if (state.muted) {
    return;
  }

  playSequence([
    { frequency: 523.25, volume: 0.055, type: "square" },
    { frequency: 659.25, volume: 0.055, type: "square" },
    { frequency: 783.99, volume: 0.055, type: "square" },
    { frequency: 659.25, volume: 0.048, type: "square" },
    { frequency: 587.33, volume: 0.048, type: "square" },
    { frequency: 659.25, volume: 0.055, type: "square" },
    { frequency: 698.46, volume: 0.055, type: "square" },
    { frequency: 659.25, volume: 0.048, type: "square" },
  ], 0.2);

  musicTimer = window.setTimeout(scheduleBackgroundMusic, 1600);
}

function syncSoundButton() {
  soundToggle.textContent = state.muted ? "靜音中" : "開啟";
  soundToggle.setAttribute("aria-pressed", String(state.muted));
}

function toggleSound() {
  state.muted = !state.muted;
  localStorage.setItem(soundStorageKey, String(state.muted));
  syncSoundButton();

  if (state.muted) {
    stopBackgroundMusic();
    if (audioContext && audioContext.state === "running") {
      audioContext.suspend();
    }
    return;
  }

  ensureAudioContext();
  scheduleBackgroundMusic();
  playScoreSound();
}

function resetClouds() {
  state.clouds = Array.from({ length: 5 }, (_, index) => ({
    x: index * 110 + 30,
    y: 60 + (index % 3) * 58,
    width: 58 + (index % 2) * 24,
    speed: 0.3 + index * 0.04,
  }));
}

function resetGame() {
  state.running = true;
  state.gameOver = false;
  state.score = 0;
  state.frame = 0;
  state.pipes = [];
  state.bird.y = canvas.height / 2;
  state.bird.velocity = 0;
  state.bird.tilt = 0;
  scoreEl.textContent = "0";
  hideOverlay();
  scheduleBackgroundMusic();
}

function showOverlay(title, buttonLabel) {
  messageEl.textContent = title;
  startButton.textContent = buttonLabel;
  overlay.classList.remove("hidden");
}

function hideOverlay() {
  overlay.classList.add("hidden");
}

function updateBestScore() {
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    localStorage.setItem(storageKey, String(state.bestScore));
  }

  bestScoreEl.textContent = String(state.bestScore);
}

function createPipe() {
  const safeTop = 90;
  const safeBottom = canvas.height - config.groundHeight - config.pipeGap - 90;
  const topHeight = safeTop + Math.random() * (safeBottom - safeTop);

  state.pipes.push({
    x: config.spawnX,
    topHeight,
    scored: false,
  });
}

function flap() {
  if (!state.running) {
    resetGame();
  }

  if (state.gameOver) {
    return;
  }

  state.bird.velocity = config.flapStrength;
  playFlapSound();
}

function endGame() {
  if (state.gameOver) {
    return;
  }

  state.running = false;
  state.gameOver = true;
  stopBackgroundMusic();
  playCrashSound();
  updateBestScore();
  showOverlay(`遊戲結束，你得到 ${state.score} 分。`, "再玩一次");
}

function updateBird() {
  state.bird.velocity += config.gravity;
  state.bird.y += state.bird.velocity;
  state.bird.tilt = Math.max(-0.5, Math.min(1.1, state.bird.velocity / 10));

  const ceilingHit = state.bird.y - state.bird.radius <= 0;
  const groundHit = state.bird.y + state.bird.radius >= canvas.height - config.groundHeight;

  if (ceilingHit) {
    state.bird.y = state.bird.radius;
    state.bird.velocity = 0;
  }

  if (groundHit) {
    state.bird.y = canvas.height - config.groundHeight - state.bird.radius;
    endGame();
  }
}

function updatePipes() {
  if (state.frame % 100 === 0) {
    createPipe();
  }

  state.pipes.forEach((pipe) => {
    pipe.x -= config.pipeSpeed;

    if (!pipe.scored && pipe.x + config.pipeWidth < state.bird.x) {
      pipe.scored = true;
      state.score += 1;
      scoreEl.textContent = String(state.score);
      playScoreSound();
      updateBestScore();
    }
  });

  state.pipes = state.pipes.filter((pipe) => pipe.x + config.pipeWidth > -20);
}

function updateClouds() {
  state.clouds.forEach((cloud) => {
    cloud.x -= cloud.speed;
    if (cloud.x + cloud.width * 1.4 < 0) {
      cloud.x = canvas.width + 40;
    }
  });
}

function collidesWithPipe(pipe) {
  const birdLeft = state.bird.x - state.bird.radius;
  const birdRight = state.bird.x + state.bird.radius;
  const birdTop = state.bird.y - state.bird.radius;
  const birdBottom = state.bird.y + state.bird.radius;
  const gapStart = pipe.topHeight;
  const gapEnd = pipe.topHeight + config.pipeGap;
  const withinPipeX = birdRight > pipe.x && birdLeft < pipe.x + config.pipeWidth;
  const withinTopPipe = birdTop < gapStart;
  const withinBottomPipe = birdBottom > gapEnd;

  return withinPipeX && (withinTopPipe || withinBottomPipe);
}

function checkCollisions() {
  if (state.pipes.some(collidesWithPipe)) {
    endGame();
  }
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#7fd6ff");
  sky.addColorStop(0.6, "#d7f3ff");
  sky.addColorStop(0.6001, "#f2d07b");
  sky.addColorStop(1, "#e0ae49");

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  state.clouds.forEach((cloud) => {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    drawCloud(cloud.x, cloud.y, cloud.width);
  });
}

function drawCloud(x, y, width) {
  ctx.beginPath();
  ctx.arc(x, y, width * 0.22, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(x + width * 0.22, y - width * 0.12, width * 0.28, Math.PI, 0);
  ctx.arc(x + width * 0.52, y, width * 0.24, Math.PI * 1.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
}

function drawPipes() {
  state.pipes.forEach((pipe) => {
    const gapStart = pipe.topHeight;
    const gapEnd = pipe.topHeight + config.pipeGap;

    drawPipe(pipe.x, 0, config.pipeWidth, gapStart, true);
    drawPipe(pipe.x, gapEnd, config.pipeWidth, canvas.height - gapEnd - config.groundHeight, false);
  });
}

function drawPipe(x, y, width, height, upsideDown) {
  const gradient = ctx.createLinearGradient(x, y, x + width, y);
  gradient.addColorStop(0, "#3f8f3f");
  gradient.addColorStop(0.55, "#8fe36f");
  gradient.addColorStop(1, "#2e6e2f");

  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  const capHeight = 18;
  const capY = upsideDown ? y + height - capHeight : y;
  ctx.fillStyle = "#9ff07a";
  ctx.fillRect(x - 6, capY, width + 12, capHeight);
}

function drawGround() {
  ctx.fillStyle = "#c48f3a";
  ctx.fillRect(0, canvas.height - config.groundHeight, canvas.width, config.groundHeight);

  ctx.fillStyle = "#ddb35e";
  ctx.fillRect(0, canvas.height - config.groundHeight, canvas.width, 18);

  ctx.strokeStyle = "rgba(123, 70, 11, 0.28)";
  ctx.lineWidth = 3;

  for (let x = -20; x < canvas.width + 40; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, canvas.height - 18);
    ctx.lineTo(x + 22, canvas.height - config.groundHeight + 28);
    ctx.stroke();
  }
}

function drawBird() {
  ctx.save();
  ctx.translate(state.bird.x, state.bird.y);
  ctx.rotate(state.bird.tilt);

  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.arc(0, 0, state.bird.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f4a261";
  ctx.beginPath();
  ctx.ellipse(-6, 3, 10, 7, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ff7b00";
  ctx.beginPath();
  ctx.moveTo(12, -1);
  ctx.lineTo(28, 5);
  ctx.lineTo(12, 11);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(6, -5, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.arc(8, -5, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawScoreBanner() {
  ctx.fillStyle = "rgba(9, 27, 43, 0.3)";
  ctx.fillRect(18, 18, 108, 42);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px Bahnschrift, 'Trebuchet MS', sans-serif";
  ctx.fillText(`Score ${state.score}`, 28, 46);
}

function render() {
  drawBackground();
  drawPipes();
  drawGround();
  drawBird();
  drawScoreBanner();
}

function tick() {
  if (state.running && !state.gameOver) {
    state.frame += 1;
    updateClouds();
    updateBird();
    updatePipes();
    checkCollisions();
  } else {
    updateClouds();
  }

  render();
  requestAnimationFrame(tick);
}

function handlePress(event) {
  if (event) {
    event.preventDefault();
  }
  flap();
}

bestScoreEl.textContent = String(state.bestScore);
syncSoundButton();
resetClouds();
showOverlay("點擊、空白鍵或向上鍵，讓小鳥穿過管道。", "開始遊戲");
render();
tick();

startButton.addEventListener("click", () => resetGame());
soundToggle.addEventListener("click", () => toggleSound());
canvas.addEventListener("pointerdown", handlePress);
window.addEventListener("keydown", (event) => {
  if (event.code === "Space" || event.code === "ArrowUp") {
    handlePress(event);
  }
});




