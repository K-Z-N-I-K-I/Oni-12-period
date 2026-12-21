// ==========================================
// 1. スケジュール定義（全12限 ＋ お昼休み・夕食休憩）
// ==========================================
const SCHEDULE = [
  { id: "p1",     label: "1限目",      start: "08:30", end: "09:20", type: "study" },
  { id: "p2",     label: "2限目",      start: "09:30", end: "10:20", type: "study" },
  { id: "p3",     label: "3限目",      start: "10:30", end: "11:20", type: "study" },
  { id: "p4",     label: "4限目",      start: "11:30", end: "12:20", type: "study" },
  { id: "lunch",  label: "お昼休み",   start: "12:20", end: "13:00", type: "break" },
  { id: "p5",     label: "5限目",      start: "13:00", end: "13:50", type: "study" },
  { id: "p6",     label: "6限目",      start: "14:00", end: "14:50", type: "study" },
  { id: "p7",     label: "7限目",      start: "15:00", end: "15:50", type: "study" },
  { id: "p8",     label: "8限目",      start: "16:00", end: "16:50", type: "study" },
  { id: "p9",     label: "9限目",      start: "17:00", end: "17:50", type: "study" },
  { id: "p10",    label: "10限目",     start: "18:00", end: "18:50", type: "study" },
  { id: "dinner", label: "夕食・休憩", start: "18:50", end: "21:00", type: "break" },
  { id: "p11",    label: "11限目",     start: "21:00", end: "21:50", type: "study" },
  { id: "p12",    label: "12限目",     start: "22:00", end: "22:50", type: "study" }
];

const DAY_START_SEC = 8 * 3600 + 30 * 60;  // 08:30
const DAY_END_SEC   = 22 * 3600 + 50 * 60; // 22:50

const CHIME_TIMES = new Set();
SCHEDULE.forEach(item => {
  CHIME_TIMES.add(item.start);
  CHIME_TIMES.add(item.end);
});

const SORTED_CHIME_TIMES = Array.from(CHIME_TIMES)
  .map(str => {
    const [h, m] = str.split(":").map(Number);
    return { str, h, m, totalMin: h * 60 + m };
  })
  .sort((a, b) => a.totalMin - b.totalMin);

const BG_IMAGES = {
  "day":       "img/日中.jpg",
  "evening":   "img/夕方.jpg",
  "night-on":  "img/夜・照明ON.jpg",
  "night-off": "img/夜・照明OFF.jpg"
};

// チャイム前のフェードアウト時間・無音の余韻・合計前倒し時間（ミリ秒）
const PRE_CHIME_FADE_MS    = 1200;
const PRE_CHIME_SILENCE_MS = 300;
const PRE_CHIME_LEAD_MS    = PRE_CHIME_FADE_MS + PRE_CHIME_SILENCE_MS; // 1.5秒前倒し
// チャイム終了後、次の環境音・BGMを始めるまでの余韻（ミリ秒）
const CHIME_AFTER_DELAY_MS = 500;

// ==========================================
// 2. 設定の保存・読み込み（localStorage）
// ==========================================
const STORAGE_KEY = "oni12_settings_v1";
const DEFAULT_SETTINGS = {
  clockMode: "both",           // "both" | "analog" | "digital"
  showPeriodRemaining: true,   // 現在のコマの残り時間＆進捗バー
  showTotalRemaining: true,    // 全日程終了（22:50）までの残り時間
  isAmbientOn: false,
  ambientUrl: "BGM/takibi.mp3",
  ambientVolume: 0.4,
  isBreakBgmEnabled: true,
  breakVolume: 0.4
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {}
}

const settings = loadSettings();

let lastScheduledChimeKey = "";
let lastChimeMinuteKey = "";
let lastRenderedSecondKey = "";
let currentBgKey = "";
let audioUnlocked = false;
let currentModeState = null; // "study" | "break" | "off"

// チャイム再生状態管理
const chimeAudio = document.getElementById("chime-audio");
let isChimePlaying = false;
let isChimeAudioStarted = false;
let chimePreFadeTimer = null;
let chimeAfterDelayTimer = null;
let chimeSafetyTimer = null;

function timeStrToMinutes(str) {
  const [h, m] = str.split(":").map(Number);
  return h * 60 + m;
}

function formatTwoDigits(n) {
  return String(n).padStart(2, "0");
}

function formatDurationHMS(totalSec) {
  const clamped = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) {
    return `${h}時間${formatTwoDigits(m)}分${formatTwoDigits(s)}秒`;
  }
  return `${m}分${formatTwoDigits(s)}秒`;
}

// ==========================================
// 3. ハンバーガーメニュー開閉制御
// ==========================================
const menuOpenBtn = document.getElementById("menu-open-btn");
const menuCloseBtn = document.getElementById("menu-close-btn");
const settingsDrawer = document.getElementById("settings-drawer");
const menuOverlay = document.getElementById("menu-overlay");

function openMenu() {
  settingsDrawer.classList.add("open");
  menuOverlay.classList.add("open");
  settingsDrawer.setAttribute("aria-hidden", "false");
  menuOverlay.setAttribute("aria-hidden", "false");
  menuOpenBtn.setAttribute("aria-expanded", "true");
}

function closeMenu() {
  settingsDrawer.classList.remove("open");
  menuOverlay.classList.remove("open");
  settingsDrawer.setAttribute("aria-hidden", "true");
  menuOverlay.setAttribute("aria-hidden", "true");
  menuOpenBtn.setAttribute("aria-expanded", "false");
}

menuOpenBtn.addEventListener("click", openMenu);
menuCloseBtn.addEventListener("click", closeMenu);
menuOverlay.addEventListener("click", closeMenu);
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && settingsDrawer.classList.contains("open")) {
    closeMenu();
  }
});

// ==========================================
// 4. 表示設定（時計形式・残り時間ON/OFF）
// ==========================================
function applyDisplaySettings() {
  const clockWrapper = document.getElementById("clock-wrapper");
  clockWrapper.setAttribute("data-clock-mode", settings.clockMode);

  document.querySelectorAll(".seg-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.clockChoice === settings.clockMode);
  });

  document.getElementById("toggle-period-remaining").checked = settings.showPeriodRemaining;
  document.getElementById("remaining-time").classList.toggle("is-hidden", !settings.showPeriodRemaining);
  document.getElementById("status-progress-track").classList.toggle("is-hidden", !settings.showPeriodRemaining);

  document.getElementById("toggle-total-remaining").checked = settings.showTotalRemaining;
  document.getElementById("total-remaining-time").classList.toggle("is-hidden", !settings.showTotalRemaining);
}

document.querySelectorAll(".seg-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    settings.clockMode = btn.dataset.clockChoice;
    saveSettings();
    applyDisplaySettings();
  });
});

document.getElementById("toggle-period-remaining").addEventListener("change", (e) => {
  settings.showPeriodRemaining = e.target.checked;
  saveSettings();
  applyDisplaySettings();
});

document.getElementById("toggle-total-remaining").addEventListener("change", (e) => {
  settings.showTotalRemaining = e.target.checked;
  saveSettings();
  applyDisplaySettings();
});

// ==========================================
// 5. 音響エンジン共通コンテキスト（環境音 & 休憩BGM）
// ==========================================
let sharedAudioCtx = null;
let ambientGain = null;

function initSharedAudioCtx() {
  if (!sharedAudioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    sharedAudioCtx = new AudioContext();
    ambientGain = sharedAudioCtx.createGain();
    ambientGain.connect(sharedAudioCtx.destination);
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume();
  }
}

// --- 集中用環境音 ---
let ambientBuffer = null;
let ambientSource = null;
let ambientFadeStopTimer = null;
let fallbackAmbientFadeInterval = null;
let currentAmbientUrl = "";
let fallbackAmbientAudio = null;

function clearAmbientFadeTimer() {
  if (ambientFadeStopTimer) {
    clearTimeout(ambientFadeStopTimer);
    ambientFadeStopTimer = null;
  }
}

function clearFallbackAmbientFade() {
  if (fallbackAmbientFadeInterval) {
    clearInterval(fallbackAmbientFadeInterval);
    fallbackAmbientFadeInterval = null;
  }
}

function stopAmbientSource() {
  clearAmbientFadeTimer();
  clearFallbackAmbientFade();
  if (ambientGain && sharedAudioCtx) {
    ambientGain.gain.cancelScheduledValues(sharedAudioCtx.currentTime);
  }
  if (ambientSource) {
    try {
      ambientSource.stop();
      ambientSource.disconnect();
    } catch (e) {}
    ambientSource = null;
  }
  if (fallbackAmbientAudio) {
    fallbackAmbientAudio.pause();
    fallbackAmbientAudio.currentTime = 0;
    fallbackAmbientAudio.volume = settings.ambientVolume;
  }
}

async function loadAmbientSound(url) {
  initSharedAudioCtx();
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Network response was not ok");
    const arrayBuffer = await response.arrayBuffer();
    ambientBuffer = await sharedAudioCtx.decodeAudioData(arrayBuffer);
    currentAmbientUrl = url;
  } catch (e) {
    // ローカル(file://)でのfetch制限用フォールバック
    ambientBuffer = null;
    currentAmbientUrl = url;
    if (!fallbackAmbientAudio) {
      fallbackAmbientAudio = new Audio();
      fallbackAmbientAudio.loop = true;
    }
    fallbackAmbientAudio.src = url;
  }
}

async function startAmbientSound() {
  if (!settings.isAmbientOn || currentModeState !== "study" || isChimePlaying) return;
  initSharedAudioCtx();

  const selectedUrl = document.getElementById("ambient-select").value;
  if ((!ambientBuffer && !fallbackAmbientAudio) || currentAmbientUrl !== selectedUrl) {
    await loadAmbientSound(selectedUrl);
  }

  // 非同期ロード中にチャイム再生やモード変更が起きた場合は再生しない
  if (!settings.isAmbientOn || currentModeState !== "study" || isChimePlaying) return;

  stopAmbientSource();

  if (ambientBuffer) {
    ambientSource = sharedAudioCtx.createBufferSource();
    ambientSource.buffer = ambientBuffer;
    ambientSource.loop = true;
    ambientSource.connect(ambientGain);

    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(0, now);
    ambientGain.gain.linearRampToValueAtTime(settings.ambientVolume, now + 1.0);

    ambientSource.start(0);
    document.getElementById("ambient-status-text").textContent = "再生中（授業中）";
  } else if (fallbackAmbientAudio) {
    fallbackAmbientAudio.volume = settings.ambientVolume;
    fallbackAmbientAudio.play()
      .then(() => {
        document.getElementById("ambient-status-text").textContent = "再生中（授業中）";
      })
      .catch(() => {
        document.getElementById("ambient-status-text").textContent = "画面クリック後に自動再生";
      });
  }
}

function fadeAmbient(targetVol, durationMs) {
  clearAmbientFadeTimer();
  clearFallbackAmbientFade();

  if (ambientGain && sharedAudioCtx && ambientSource) {
    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(ambientGain.gain.value, now);
    ambientGain.gain.linearRampToValueAtTime(targetVol, now + durationMs / 1000);

    if (targetVol === 0) {
      const sourceToStop = ambientSource;
      ambientFadeStopTimer = setTimeout(() => {
        if (ambientSource === sourceToStop) {
          stopAmbientSource();
        }
      }, durationMs);
    }
  } else if (fallbackAmbientAudio && !fallbackAmbientAudio.paused && targetVol === 0) {
    const startTime = Date.now();
    const startVol = fallbackAmbientAudio.volume;
    fallbackAmbientFadeInterval = setInterval(() => {
      const ratio = Math.min(1, (Date.now() - startTime) / durationMs);
      const nextVol = startVol * (1 - ratio);
      if (ratio < 1 && nextVol > 0.005) {
        fallbackAmbientAudio.volume = nextVol;
      } else {
        stopAmbientSource();
      }
    }, 30);
  } else if (fallbackAmbientAudio && targetVol === 0) {
    stopAmbientSource();
  }

  if (targetVol === 0 && !isChimePlaying) {
    document.getElementById("ambient-status-text").textContent = settings.isAmbientOn
      ? "授業中に自動再生"
      : "OFF";
  }
}

// --- 休憩用BGM（Lo-fi シャッフル連続再生） ---
const BGM_LIST = [
  "Lo-fi/1.mp3", "Lo-fi/2.mp3", "Lo-fi/3.mp3", "Lo-fi/4.mp3",
  "Lo-fi/5.mp3", "Lo-fi/6.mp3", "Lo-fi/7.mp3"
];
let unplayedBgmList = [...BGM_LIST];
let fadeInterval = null;

const breakAudio = new Audio();
breakAudio.volume = settings.breakVolume;
breakAudio.loop = false;
breakAudio.addEventListener("ended", playRandomBreakBGM);

function playRandomBreakBGM() {
  if (!settings.isBreakBgmEnabled || currentModeState !== "break" || isChimePlaying) return;

  if (unplayedBgmList.length === 0) {
    unplayedBgmList = [...BGM_LIST];
  }
  const randomIndex = Math.floor(Math.random() * unplayedBgmList.length);
  const selectedBgm = unplayedBgmList.splice(randomIndex, 1)[0];

  breakAudio.volume = settings.breakVolume;
  breakAudio.src = selectedBgm;
  breakAudio.play()
    .then(() => {
      document.getElementById("break-track-name").textContent = `再生中: ${selectedBgm}`;
    })
    .catch(() => {
      document.getElementById("break-track-name").textContent = "画面クリック後に自動再生";
    });
}

function stopBreakBgmImmediate() {
  if (fadeInterval) {
    clearInterval(fadeInterval);
    fadeInterval = null;
  }
  breakAudio.pause();
  breakAudio.currentTime = 0;
  breakAudio.volume = settings.breakVolume;
  if (!isChimePlaying) {
    document.getElementById("break-track-name").textContent = settings.isBreakBgmEnabled
      ? "休憩中にシャッフル再生"
      : "OFF";
  }
}

function fadeOutBGM(durationMs) {
  if (fadeInterval) {
    clearInterval(fadeInterval);
    fadeInterval = null;
  }

  if (!isChimePlaying) {
    document.getElementById("break-track-name").textContent = settings.isBreakBgmEnabled
      ? "休憩中にシャッフル再生"
      : "OFF";
  }

  if (breakAudio.paused) {
    breakAudio.currentTime = 0;
    breakAudio.volume = settings.breakVolume;
    return;
  }

  const startTime = Date.now();
  const startVol = breakAudio.volume;

  fadeInterval = setInterval(() => {
    const ratio = Math.min(1, (Date.now() - startTime) / durationMs);
    const nextVol = startVol * (1 - ratio);
    if (ratio < 1 && nextVol > 0.005) {
      breakAudio.volume = nextVol;
    } else {
      breakAudio.volume = 0;
      breakAudio.pause();
      breakAudio.currentTime = 0;
      breakAudio.volume = settings.breakVolume;
      clearInterval(fadeInterval);
      fadeInterval = null;
    }
  }, 30);
}

function isAnyAudioPlaying() {
  const ambientPlaying = !!ambientSource || (fallbackAmbientAudio && !fallbackAmbientAudio.paused);
  const bgmPlaying = !breakAudio.paused;
  return ambientPlaying || bgmPlaying;
}

// 現在のモードに応じたBGM／環境音を開始
function startCurrentModeAudio() {
  if (isChimePlaying) return;

  if (currentModeState === "study") {
    if (settings.isAmbientOn) {
      startAmbientSound();
    } else {
      document.getElementById("ambient-status-text").textContent = "OFF";
    }
  } else if (currentModeState === "break") {
    if (settings.isBreakBgmEnabled) {
      if (breakAudio.paused) {
        playRandomBreakBGM();
      }
    } else {
      document.getElementById("break-track-name").textContent = "OFF";
    }
  }
}

// サウンド設定のUI初期反映 & イベント
function applySoundSettingsUI() {
  document.getElementById("ambient-toggle").checked = settings.isAmbientOn;
  document.getElementById("ambient-details").classList.toggle("collapsed", !settings.isAmbientOn);
  document.getElementById("ambient-select").value = settings.ambientUrl;
  document.getElementById("ambient-volume-slider").value = settings.ambientVolume;
  document.getElementById("ambient-volume-val").textContent = `${Math.round(settings.ambientVolume * 100)}%`;
  document.getElementById("ambient-status-text").textContent = settings.isAmbientOn ? "授業中に自動再生" : "OFF";

  document.getElementById("break-bgm-toggle").checked = settings.isBreakBgmEnabled;
  document.getElementById("break-bgm-details").classList.toggle("collapsed", !settings.isBreakBgmEnabled);
  document.getElementById("break-volume-slider").value = settings.breakVolume;
  document.getElementById("break-volume-val").textContent = `${Math.round(settings.breakVolume * 100)}%`;
  document.getElementById("break-track-name").textContent = settings.isBreakBgmEnabled ? "休憩中にシャッフル再生" : "OFF";
}

document.getElementById("ambient-toggle").addEventListener("change", (e) => {
  initSharedAudioCtx();
  settings.isAmbientOn = e.target.checked;
  saveSettings();

  document.getElementById("ambient-details").classList.toggle("collapsed", !settings.isAmbientOn);
  if (settings.isAmbientOn) {
    if (currentModeState === "study") {
      if (isChimePlaying) {
        document.getElementById("ambient-status-text").textContent = "チャイム終了後に再生";
      } else {
        startAmbientSound();
      }
    } else {
      document.getElementById("ambient-status-text").textContent = "授業中に自動再生";
    }
  } else {
    fadeAmbient(0, 500);
    document.getElementById("ambient-status-text").textContent = "OFF";
  }
});

document.getElementById("ambient-select").addEventListener("change", async (e) => {
  const selectedUrl = e.target.value;
  settings.ambientUrl = selectedUrl;
  saveSettings();

  if (currentAmbientUrl === selectedUrl) return;

  const wasPlaying = !!ambientSource || (fallbackAmbientAudio && !fallbackAmbientAudio.paused);
  if (wasPlaying) {
    fadeAmbient(0, 300);
    await new Promise((resolve) => setTimeout(resolve, 310));
  }

  await loadAmbientSound(selectedUrl);

  if (settings.isAmbientOn && currentModeState === "study" && !isChimePlaying) {
    startAmbientSound();
  }
});

document.getElementById("ambient-volume-slider").addEventListener("input", (e) => {
  settings.ambientVolume = parseFloat(e.target.value);
  saveSettings();
  document.getElementById("ambient-volume-val").textContent = `${Math.round(settings.ambientVolume * 100)}%`;

  if (ambientGain && sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(settings.ambientVolume, now);
  }
  if (fallbackAmbientAudio && !fallbackAmbientFadeInterval) {
    fallbackAmbientAudio.volume = settings.ambientVolume;
  }
});

document.getElementById("break-bgm-toggle").addEventListener("change", (e) => {
  settings.isBreakBgmEnabled = e.target.checked;
  saveSettings();

  document.getElementById("break-bgm-details").classList.toggle("collapsed", !settings.isBreakBgmEnabled);
  if (settings.isBreakBgmEnabled) {
    if (currentModeState === "break") {
      if (isChimePlaying) {
        document.getElementById("break-track-name").textContent = "チャイム終了後に再生";
      } else if (breakAudio.paused) {
        playRandomBreakBGM();
      }
    } else {
      document.getElementById("break-track-name").textContent = "休憩中にシャッフル再生";
    }
  } else {
    fadeOutBGM(500);
    document.getElementById("break-track-name").textContent = "OFF";
  }
});

document.getElementById("break-volume-slider").addEventListener("input", (e) => {
  settings.breakVolume = parseFloat(e.target.value);
  saveSettings();
  document.getElementById("break-volume-val").textContent = `${Math.round(settings.breakVolume * 100)}%`;
  if (!fadeInterval) {
    breakAudio.volume = settings.breakVolume;
  }
});

// ==========================================
// 6. 日照時間計算（内部データ専用・非表示）
// ==========================================
function getJapanSunTimes(date) {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - startOfYear) / (1000 * 60 * 60 * 24));

  const lat = 35.0 * (Math.PI / 180);
  const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81)) * (Math.PI / 180);
  const zenith = 90.833 * (Math.PI / 180);

  const cosH = (Math.cos(zenith) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl));
  const clampedCosH = Math.max(-1, Math.min(1, cosH));
  const hourAngleDeg = Math.acos(clampedCosH) * (180 / Math.PI);

  const b = ((2 * Math.PI) / 365) * (dayOfYear - 81);
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);

  const solarNoonMin = 12 * 60 - eot;
  const halfDayMin = hourAngleDeg * 4;

  return {
    sunriseMin: Math.round(solarNoonMin - halfDayMin),
    sunsetMin: Math.round(solarNoonMin + halfDayMin)
  };
}

let lastSunDateKey = new Date().toDateString();
let sunTimes = getJapanSunTimes(new Date());

// ==========================================
// 7. アナログ時計の目盛り・数字生成
// ==========================================
function initAnalogClock() {
  const face = document.getElementById("clock-face");
  const center = 124;
  const numberRadius = 88;

  for (let i = 1; i <= 12; i++) {
    const angle = (i * 30 - 90) * (Math.PI / 180);
    const x = center + numberRadius * Math.cos(angle);
    const y = center + numberRadius * Math.sin(angle);

    const numEl = document.createElement("div");
    numEl.className = "clock-number";
    numEl.textContent = i;
    numEl.style.left = `${x}px`;
    numEl.style.top = `${y}px`;
    face.appendChild(numEl);
  }

  for (let m = 0; m < 60; m++) {
    const tick = document.createElement("div");
    tick.className = m % 5 === 0 ? "clock-tick major" : "clock-tick";
    tick.style.transform = `translateX(-50%) rotate(${m * 6}deg)`;
    face.appendChild(tick);
  }
}

// ==========================================
// 8. 右側・帯グラフ（時間割）の初期描画
// ==========================================
function initScheduleList() {
  const listEl = document.getElementById("schedule-list");
  listEl.innerHTML = "";

  SCHEDULE.forEach(item => {
    const row = document.createElement("div");
    row.className = `band-item ${item.type === "break" ? "is-break-row" : ""}`;
    row.id = `band-${item.id}`;

    row.innerHTML = `
      <div class="band-fill" id="fill-${item.id}"></div>
      <div class="band-content">
        <span class="band-title">
          <span class="state-pill" id="tag-${item.id}" style="display:none;"></span>
          ${item.label}
        </span>
        <span class="band-time">${item.start} - ${item.end}</span>
      </div>
    `;
    listEl.appendChild(row);
  });
}

// ==========================================
// 9. 背景画像の自動切替（日照連動＋23:00消灯）
// ==========================================
function updateBackground(nowMinutes) {
  let targetKey = "day";

  if (nowMinutes >= 23 * 60 || nowMinutes < 7 * 60) {
    targetKey = "night-off";
  } else if (nowMinutes < sunTimes.sunriseMin) {
    targetKey = "night-on";
  } else if (nowMinutes < sunTimes.sunsetMin - 45) {
    targetKey = "day";
  } else if (nowMinutes < sunTimes.sunsetMin + 20) {
    targetKey = "evening";
  } else {
    targetKey = "night-on";
  }

  if (targetKey !== currentBgKey) {
    currentBgKey = targetKey;
    const bgLayer = document.getElementById("bg-layer");
    const encodedPath = encodeURI(BG_IMAGES[targetKey]);
    bgLayer.style.backgroundImage = `url("${encodedPath}")`;
  }
}

// ==========================================
// 10. チャイム制御（前倒しフェード → 00秒ちょうどにチャイム → 再生）
// ==========================================
function clearChimeTimers() {
  if (chimePreFadeTimer) {
    clearTimeout(chimePreFadeTimer);
    chimePreFadeTimer = null;
  }
  if (chimeAfterDelayTimer) {
    clearTimeout(chimeAfterDelayTimer);
    chimeAfterDelayTimer = null;
  }
  if (chimeSafetyTimer) {
    clearTimeout(chimeSafetyTimer);
    chimeSafetyTimer = null;
  }
}

function getNextChimeTarget(now) {
  const nowMs = now.getTime();
  for (const item of SORTED_CHIME_TIMES) {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), item.h, item.m, 0, 0);
    // 2秒以上過去のチャイムはスキップ（遅延検知用の猶予を残す）
    if (target.getTime() >= nowMs - 2000) {
      return {
        targetMs: target.getTime(),
        minuteKey: `${target.toDateString()}-${item.str}`
      };
    }
  }
  const first = SORTED_CHIME_TIMES[0];
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, first.h, first.m, 0, 0);
  return {
    targetMs: tomorrow.getTime(),
    minuteKey: `${tomorrow.toDateString()}-${first.str}`
  };
}

function finishChimeAndResumeAudio(withDelay) {
  clearChimeTimers();
  isChimeAudioStarted = false;
  if (withDelay) {
    chimeAfterDelayTimer = setTimeout(() => {
      chimeAfterDelayTimer = null;
      const now = new Date();
      const nowTotalSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      // 再生前にモード状態だけ最新化し、二重起動を防ぐ
      updateScheduleUI(nowTotalSec, true);
      isChimePlaying = false;
      startCurrentModeAudio();
    }, CHIME_AFTER_DELAY_MS);
  } else {
    const now = new Date();
    const nowTotalSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    updateScheduleUI(nowTotalSec, true);
    isChimePlaying = false;
    startCurrentModeAudio();
  }
}

chimeAudio.addEventListener("ended", () => {
  if (!isChimePlaying || !isChimeAudioStarted) return;
  finishChimeAndResumeAudio(true);
});

chimeAudio.addEventListener("error", () => {
  if (!isChimePlaying || chimePreFadeTimer !== null) return;
  finishChimeAndResumeAudio(false);
});

function unlockAudioSilently() {
  initSharedAudioCtx();

  if (audioUnlocked || isChimePlaying) return;
  const stateEl = document.getElementById("chime-state");

  chimeAudio.volume = 0;
  const playPromise = chimeAudio.play();
  if (playPromise !== undefined) {
    playPromise.then(() => {
      chimeAudio.pause();
      chimeAudio.currentTime = 0;
      chimeAudio.volume = 1.0;
      audioUnlocked = true;
      stateEl.textContent = "🔔 チャイム有効";
      stateEl.classList.add("unlocked");

      startCurrentModeAudio();
    }).catch(() => {
      chimeAudio.volume = 1.0;
    });
  }
}

window.addEventListener("DOMContentLoaded", unlockAudioSilently);
["pointerdown", "click", "touchstart", "keydown"].forEach(evt => {
  window.addEventListener(evt, unlockAudioSilently, { passive: true });
});

function startChimePlayback(minuteKey) {
  chimePreFadeTimer = null;
  lastChimeMinuteKey = minuteKey;

  // フェードアウト完了後の最終停止（音量0からの停止なので無音）
  stopAmbientSource();
  stopBreakBgmImmediate();

  chimeAudio.volume = 1.0;
  chimeAudio.currentTime = 0;
  isChimeAudioStarted = false;

  const playPromise = chimeAudio.play();
  if (playPromise !== undefined) {
    playPromise.then(() => {
      isChimeAudioStarted = true;
      audioUnlocked = true;
      const stateEl = document.getElementById("chime-state");
      stateEl.textContent = "🔔 チャイム有効";
      stateEl.classList.add("unlocked");

      // 何らかの理由で ended が発火しない場合の安全タイマー（実際の長さ + 2秒）
      if (Number.isFinite(chimeAudio.duration) && chimeAudio.duration > 0) {
        chimeSafetyTimer = setTimeout(() => {
          if (isChimePlaying) {
            finishChimeAndResumeAudio(true);
          }
        }, chimeAudio.duration * 1000 + 2000);
      }
    }).catch(err => {
      console.warn("チャイム自動再生待機中:", err);
      finishChimeAndResumeAudio(false);
    });
  } else {
    isChimeAudioStarted = true;
    if (Number.isFinite(chimeAudio.duration) && chimeAudio.duration > 0) {
      chimeSafetyTimer = setTimeout(() => {
        if (isChimePlaying) {
          finishChimeAndResumeAudio(true);
        }
      }, chimeAudio.duration * 1000 + 2000);
    }
  }
}

function checkChimeSchedule(now) {
  const { targetMs, minuteKey } = getNextChimeTarget(now);
  if (lastChimeMinuteKey === minuteKey || lastScheduledChimeKey === minuteKey) return;

  const remainingMs = targetMs - now.getTime();
  if (remainingMs > PRE_CHIME_LEAD_MS) return;

  clearChimeTimers();
  lastScheduledChimeKey = minuteKey;
  isChimePlaying = true;
  isChimeAudioStarted = false;

  if (remainingMs <= 0) {
    // 省電力機能等で前倒し時刻を過ぎてしまった場合は遅延を最小限にしてすぐ鳴らす
    startChimePlayback(minuteKey);
    return;
  }

  if (isAnyAudioPlaying()) {
    // 00.0秒ちょうどに終わるようフェード時間を残り時間に収める
    const fadeMs = remainingMs > PRE_CHIME_SILENCE_MS
      ? Math.min(PRE_CHIME_FADE_MS, remainingMs - PRE_CHIME_SILENCE_MS)
      : Math.max(30, remainingMs - 20);
    fadeAmbient(0, fadeMs);
    fadeOutBGM(fadeMs);
  }

  // 00.000秒ちょうどにチャイムを鳴らす
  chimePreFadeTimer = setTimeout(() => {
    startChimePlayback(minuteKey);
  }, remainingMs);
}

// ==========================================
// 11. モード切替ハンドラ（環境音 ⇄ 休憩BGM の自動連携）
// ==========================================
function handleModeTransition(newMode, isChimeMoment) {
  if (currentModeState === newMode) return;
  currentModeState = newMode;

  // チャイム前フェード中・再生中・余韻中は新規再生せず待機（終了後に開始）
  if (isChimePlaying || isChimeMoment) {
    if (newMode === "study") {
      document.getElementById("ambient-status-text").textContent = settings.isAmbientOn
        ? "チャイム終了後に再生"
        : "OFF";
    } else if (newMode === "break") {
      document.getElementById("break-track-name").textContent = settings.isBreakBgmEnabled
        ? "チャイム終了後に再生"
        : "OFF";
    }
    return;
  }

  if (newMode === "study") {
    fadeOutBGM(1500);
    if (settings.isAmbientOn) {
      startAmbientSound();
    }
  } else if (newMode === "break") {
    fadeAmbient(0, 500);
    if (settings.isBreakBgmEnabled) {
      playRandomBreakBGM();
    }
  } else {
    fadeAmbient(0, 500);
    fadeOutBGM(1500);
  }
}

// ==========================================
// 12. メイン更新処理（監視は0.2秒ごと、描画は1秒ごと）
// ==========================================
function tick() {
  const now = new Date();

  // 先に前倒しフェードアウト・チャイム予約を精密判定
  checkChimeSchedule(now);

  const dateKey = now.toDateString();
  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();
  const secondKey = `${dateKey}-${h}:${m}:${s}`;
  if (secondKey === lastRenderedSecondKey) return;
  lastRenderedSecondKey = secondKey;

  if (dateKey !== lastSunDateKey) {
    lastSunDateKey = dateKey;
    sunTimes = getJapanSunTimes(now);
  }

  const nowMinutes = h * 60 + m;
  const nowTotalSeconds = nowMinutes * 60 + s;

  // アナログ時計の針を更新
  const secDeg = s * 6;
  const minDeg = m * 6 + s * 0.1;
  const hourDeg = (h % 12) * 30 + m * 0.5;

  document.getElementById("second-hand").style.transform = `rotate(${secDeg}deg)`;
  document.getElementById("minute-hand").style.transform = `rotate(${minDeg}deg)`;
  document.getElementById("hour-hand").style.transform = `rotate(${hourDeg}deg)`;

  // デジタル時刻表示
  const hhmm = `${formatTwoDigits(h)}:${formatTwoDigits(m)}`;
  document.getElementById("digital-clock").textContent = `${hhmm}:${formatTwoDigits(s)}`;

  // 背景更新（自動のみ）
  updateBackground(nowMinutes);

  // スケジュール・帯グラフ・音響モード更新
  const isChimeMoment = isChimePlaying || (s === 0 && CHIME_TIMES.has(hhmm));
  updateScheduleUI(nowTotalSeconds, isChimeMoment);
}

function updateScheduleUI(nowTotalSeconds, isChimeMoment) {
  const statusBox = document.getElementById("status-box");
  const statusBadge = document.getElementById("status-badge");
  const statusLabel = document.getElementById("current-status-label");
  const statusDetail = document.getElementById("current-status-detail");
  const statusProgressFill = document.getElementById("status-progress-fill");
  const remainingEl = document.getElementById("remaining-time");
  const totalRemainingEl = document.getElementById("total-remaining-time");

  let activeItem = null;
  let nextStudyItem = null;
  let completedStudyCount = 0;

  SCHEDULE.forEach(item => {
    const startSec = timeStrToMinutes(item.start) * 60;
    const endSec = timeStrToMinutes(item.end) * 60;
    const rowEl = document.getElementById(`band-${item.id}`);
    const fillEl = document.getElementById(`fill-${item.id}`);
    const tagEl = document.getElementById(`tag-${item.id}`);

    rowEl.classList.remove("is-active", "is-done");
    tagEl.classList.remove("now", "done");
    tagEl.style.display = "none";

    if (nowTotalSeconds >= endSec) {
      rowEl.classList.add("is-done");
      fillEl.style.width = "100%";
      tagEl.textContent = "完了";
      tagEl.classList.add("done");
      tagEl.style.display = "inline-block";
      if (item.type === "study") completedStudyCount++;
    } else if (nowTotalSeconds >= startSec && nowTotalSeconds < endSec) {
      activeItem = item;
      rowEl.classList.add("is-active");
      tagEl.textContent = "NOW";
      tagEl.classList.add("now");
      tagEl.style.display = "inline-block";

      const progress = ((nowTotalSeconds - startSec) / (endSec - startSec)) * 100;
      fillEl.style.width = `${progress.toFixed(1)}%`;
    } else {
      fillEl.style.width = "0%";
      if (!nextStudyItem && item.type === "study") {
        nextStudyItem = item;
      }
    }
  });

  // 全体の12コマ達成率バー更新
  let currentFraction = 0;
  if (activeItem && activeItem.type === "study") {
    const sSec = timeStrToMinutes(activeItem.start) * 60;
    const eSec = timeStrToMinutes(activeItem.end) * 60;
    currentFraction = (nowTotalSeconds - sSec) / (eSec - sSec);
  }
  const overallPercent = Math.min(100, Math.round(((completedStudyCount + currentFraction) / 12) * 100));
  document.getElementById("overall-bar-fill").style.width = `${overallPercent}%`;
  document.getElementById("total-progress-text").textContent = `${completedStudyCount} / 12限完了（${overallPercent}%）`;

  // ステータス表示 & 音響モード判定
  statusBox.classList.remove("is-studying", "is-break");

  if (activeItem) {
    const startSec = timeStrToMinutes(activeItem.start) * 60;
    const endSec = timeStrToMinutes(activeItem.end) * 60;
    const progress = ((nowTotalSeconds - startSec) / (endSec - startSec)) * 100;
    const diff = endSec - nowTotalSeconds;

    statusProgressFill.style.width = `${progress.toFixed(1)}%`;

    if (activeItem.type === "study") {
      handleModeTransition("study", isChimeMoment);
      statusBox.classList.add("is-studying");
      statusBadge.textContent = "IN SESSION";
      statusLabel.textContent = `${activeItem.label} 授業中`;
    } else {
      handleModeTransition("break", isChimeMoment);
      statusBox.classList.add("is-break");
      statusBadge.textContent = "BREAK TIME";
      statusLabel.textContent = activeItem.label;
    }
    statusDetail.textContent = `${activeItem.start} 〜 ${activeItem.end}`;
    remainingEl.textContent = `終了まで 残り ${formatDurationHMS(diff)}`;
  } else if (nowTotalSeconds >= DAY_START_SEC && nowTotalSeconds < DAY_END_SEC && nextStudyItem) {
    // 10分休憩中
    handleModeTransition("break", isChimeMoment);
    statusBox.classList.add("is-break");
    statusBadge.textContent = "INTERVAL";
    const nextStartSec = timeStrToMinutes(nextStudyItem.start) * 60;
    const breakStartSec = nextStartSec - 10 * 60;
    const progress = Math.max(0, Math.min(100, ((nowTotalSeconds - breakStartSec) / 600) * 100));
    const diff = nextStartSec - nowTotalSeconds;

    statusProgressFill.style.width = `${progress.toFixed(1)}%`;
    statusLabel.textContent = "10分休憩中";
    statusDetail.textContent = `次は ${nextStudyItem.label}（${nextStudyItem.start} 開始）`;
    remainingEl.textContent = `次の授業まで ${formatDurationHMS(diff)}`;
  } else if (nowTotalSeconds >= 23 * 3600 || nowTotalSeconds < DAY_START_SEC) {
    handleModeTransition("off", isChimeMoment);
    statusProgressFill.style.width = "0%";
    if (nowTotalSeconds >= 23 * 3600 || nowTotalSeconds < 7 * 3600) {
      statusBadge.textContent = "LIGHTS OUT";
      statusLabel.textContent = "消灯時間（全日程終了）";
      statusDetail.textContent = "23:00 消灯 / 翌 08:30 1限開始";
      remainingEl.textContent = "本日の全12限は終了しました";
    } else {
      statusBadge.textContent = "MORNING";
      statusLabel.textContent = "登校・朝自習時間";
      statusDetail.textContent = "08:30 から 1限目が開始します";
      remainingEl.textContent = `1限開始まで 残り ${formatDurationHMS(DAY_START_SEC - nowTotalSeconds)}`;
    }
  } else {
    // 22:50 〜 23:00 の間
    handleModeTransition("off", isChimeMoment);
    statusBadge.textContent = "COMPLETED";
    statusLabel.textContent = "全12限終了（下校準備）";
    statusDetail.textContent = "23:00 になると教室が消灯します";
    const diff = 23 * 3600 - nowTotalSeconds;
    statusProgressFill.style.width = `${(((600 - diff) / 600) * 100).toFixed(1)}%`;
    remainingEl.textContent = `消灯まで ${formatDurationHMS(diff)}`;
  }

  // 全12限終了（22:50）までの合計残り時間
  if (nowTotalSeconds >= DAY_START_SEC && nowTotalSeconds < DAY_END_SEC) {
    totalRemainingEl.textContent = `全12限終了（22:50）まで 残り ${formatDurationHMS(DAY_END_SEC - nowTotalSeconds)}`;
  } else {
    totalRemainingEl.textContent = "";
  }
}

// ==========================================
// 13. 画面スリープ防止（Wake Lock API）
// ==========================================
let wakeLock = null;
async function requestWakeLock() {
  if ("wakeLock" in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch (err) {
      console.log("Wake Lock:", err);
    }
  }
}
document.addEventListener("visibilitychange", async () => {
  if (wakeLock !== null && document.visibilityState === "visible") {
    requestWakeLock();
  }
});
requestWakeLock();

// 初期化実行
initAnalogClock();
initScheduleList();
applyDisplaySettings();
applySoundSettingsUI();
tick();
setInterval(tick, 200);