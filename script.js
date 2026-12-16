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

const CHIME_TIMES = new Set();
SCHEDULE.forEach(item => {
  CHIME_TIMES.add(item.start);
  CHIME_TIMES.add(item.end);
});

const BG_IMAGES = {
  "day":       "img/日中.jpg",
  "evening":   "img/夕方.jpg",
  "night-on":  "img/夜・照明ON.jpg",
  "night-off": "img/夜・照明OFF.jpg"
};

let lastChimeMinuteKey = "";
let currentBgKey = "";
let audioUnlocked = false;
let currentModeState = null; // "study" | "break" | "off"

function timeStrToMinutes(str) {
  const [h, m] = str.split(":").map(Number);
  return h * 60 + m;
}

function formatTwoDigits(n) {
  return String(n).padStart(2, "0");
}

function minutesToTimeStr(totalMin) {
  const h = Math.floor(totalMin / 60);
  const m = Math.round(totalMin % 60);
  return `${formatTwoDigits(h)}:${formatTwoDigits(m)}`;
}

// ==========================================
// 2. 音響エンジン共通コンテキスト（環境音 & 休憩BGM）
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

// --- 集中用環境音（Web Audio API シームレスループ＋ローカル環境フォールバック付） ---
let ambientVolume = 0.4;
let isAmbientOn = false;
let ambientBuffer = null;
let ambientSource = null;
let currentAmbientUrl = "";
let fallbackAmbientAudio = null; // file:// でfetch制限がかかる場合用のフォールバック

function stopAmbientSource() {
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
    // ローカル(file://)で直接開いた場合のフォールバック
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
  if (!isAmbientOn || currentModeState !== "study") return;
  initSharedAudioCtx();

  const selectedUrl = document.getElementById("ambient-select").value;
  if ((!ambientBuffer && !fallbackAmbientAudio) || currentAmbientUrl !== selectedUrl) {
    await loadAmbientSound(selectedUrl);
  }

  stopAmbientSource();

  if (ambientBuffer) {
    ambientSource = sharedAudioCtx.createBufferSource();
    ambientSource.buffer = ambientBuffer;
    ambientSource.loop = true;
    ambientSource.connect(ambientGain);

    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(0, now);
    ambientGain.gain.linearRampToValueAtTime(ambientVolume, now + 1.0);

    ambientSource.start(0);
  } else if (fallbackAmbientAudio) {
    fallbackAmbientAudio.volume = ambientVolume;
    fallbackAmbientAudio.play().catch(() => {});
  }
}

function fadeAmbient(targetVol, durationMs) {
  if (ambientGain && sharedAudioCtx && ambientSource) {
    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(ambientGain.gain.value, now);
    ambientGain.gain.linearRampToValueAtTime(targetVol, now + durationMs / 1000);

    if (targetVol === 0) {
      const sourceToStop = ambientSource;
      setTimeout(() => {
        if (ambientSource === sourceToStop) {
          stopAmbientSource();
        }
      }, durationMs);
    }
  } else if (fallbackAmbientAudio && targetVol === 0) {
    stopAmbientSource();
  }
}

// 環境音UIイベント
document.getElementById("ambient-toggle").addEventListener("change", (e) => {
  initSharedAudioCtx();
  isAmbientOn = e.target.checked;
  const details = document.getElementById("ambient-details");

  if (isAmbientOn) {
    details.classList.remove("collapsed");
    if (currentModeState === "study") {
      startAmbientSound();
    }
  } else {
    details.classList.add("collapsed");
    fadeAmbient(0, 500);
  }
});

document.getElementById("ambient-select").addEventListener("change", async (e) => {
  const selectedUrl = e.target.value;
  if (currentAmbientUrl === selectedUrl) return;

  const wasPlaying = !!ambientSource || (fallbackAmbientAudio && !fallbackAmbientAudio.paused);
  if (wasPlaying) {
    fadeAmbient(0, 300);
    await new Promise((resolve) => setTimeout(resolve, 310));
  }

  await loadAmbientSound(selectedUrl);

  if (isAmbientOn && currentModeState === "study") {
    startAmbientSound();
  }
});

document.getElementById("ambient-volume-slider").addEventListener("input", (e) => {
  ambientVolume = parseFloat(e.target.value);
  document.getElementById("ambient-volume-val").textContent = `${Math.round(ambientVolume * 100)}%`;

  if (ambientGain && sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(ambientVolume, now);
  }
  if (fallbackAmbientAudio) {
    fallbackAmbientAudio.volume = ambientVolume;
  }
});

// --- 休憩用BGM（Lo-fi シャッフル連続再生 & フェードアウト） ---
const BGM_LIST = [
  "Lo-fi/1.mp3", "Lo-fi/2.mp3", "Lo-fi/3.mp3", "Lo-fi/4.mp3",
  "Lo-fi/5.mp3", "Lo-fi/6.mp3", "Lo-fi/7.mp3"
];
let unplayedBgmList = [...BGM_LIST];
let breakVolume = 0.4;
let isBreakBgmEnabled = true;
let bgmStartTimeout = null;
let fadeInterval = null;

const breakAudio = new Audio();
breakAudio.volume = breakVolume;
breakAudio.loop = false;
breakAudio.addEventListener("ended", playRandomBreakBGM);

function playRandomBreakBGM() {
  if (!isBreakBgmEnabled || currentModeState !== "break") return;

  if (unplayedBgmList.length === 0) {
    unplayedBgmList = [...BGM_LIST];
  }
  const randomIndex = Math.floor(Math.random() * unplayedBgmList.length);
  const selectedBgm = unplayedBgmList.splice(randomIndex, 1)[0];

  document.getElementById("break-track-name").textContent = `再生中: ${selectedBgm}`;
  breakAudio.volume = breakVolume;
  breakAudio.src = selectedBgm;
  breakAudio.play().catch((e) => console.log("休憩BGM待機中:", e));
}

function fadeOutBGM(durationMs) {
  if (bgmStartTimeout) {
    clearTimeout(bgmStartTimeout);
    bgmStartTimeout = null;
  }
  if (fadeInterval) clearInterval(fadeInterval);

  if (breakAudio.paused) {
    breakAudio.currentTime = 0;
    return;
  }

  const steps = 20;
  const stepTime = durationMs / steps;
  const volStep = breakAudio.volume / steps;

  fadeInterval = setInterval(() => {
    if (breakAudio.volume - volStep > 0.01) {
      breakAudio.volume -= volStep;
    } else {
      breakAudio.volume = 0;
      breakAudio.pause();
      breakAudio.currentTime = 0;
      breakAudio.volume = breakVolume;
      clearInterval(fadeInterval);
    }
  }, stepTime);
}

document.getElementById("break-bgm-toggle").addEventListener("change", (e) => {
  isBreakBgmEnabled = e.target.checked;
  const details = document.getElementById("break-bgm-details");

  if (isBreakBgmEnabled) {
    details.classList.remove("collapsed");
    if (currentModeState === "break" && breakAudio.paused) {
      playRandomBreakBGM();
    }
  } else {
    details.classList.add("collapsed");
    fadeOutBGM(500);
  }
});

document.getElementById("break-volume-slider").addEventListener("input", (e) => {
  breakVolume = parseFloat(e.target.value);
  document.getElementById("break-volume-val").textContent = `${Math.round(breakVolume * 100)}%`;
  breakAudio.volume = breakVolume;
});

// ==========================================
// 3. 日照時間計算（位置情報不要・日本標準時）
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

const sunTimes = getJapanSunTimes(new Date());
document.getElementById("sun-info").textContent =
  `日の出 ${minutesToTimeStr(sunTimes.sunriseMin)} / 日の入 ${minutesToTimeStr(sunTimes.sunsetMin)}`;

// ==========================================
// 4. アナログ時計の目盛り・数字生成
// ==========================================
function initAnalogClock() {
  const face = document.getElementById("clock-face");
  // 外径226px - 枠線5px*2 = 内径216px（中心108px, 108px）
  const center = 108;
  const numberRadius = 77;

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
// 5. 右側・帯グラフ（時間割）の初期描画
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
// 6. 背景画像の判定と切り替え
// ==========================================
function updateBackground(nowMinutes) {
  const modeSelect = document.getElementById("bg-mode-select").value;
  let targetKey = "day";

  if (modeSelect !== "auto") {
    targetKey = modeSelect;
  } else {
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
  }

  if (targetKey !== currentBgKey) {
    currentBgKey = targetKey;
    const bgLayer = document.getElementById("bg-layer");
    const encodedPath = encodeURI(BG_IMAGES[targetKey]);
    bgLayer.style.backgroundImage = `url("${encodedPath}")`;
  }
}

// ==========================================
// 7. チャイム＆オーディオ自動ロック解除
// ==========================================
function unlockAudioSilently() {
  initSharedAudioCtx();

  if (audioUnlocked) return;
  const audio = document.getElementById("chime-audio");
  const stateEl = document.getElementById("chime-state");

  audio.volume = 0;
  const playPromise = audio.play();
  if (playPromise !== undefined) {
    playPromise.then(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 1.0;
      audioUnlocked = true;
      stateEl.textContent = "🔔 チャイム有効";
      stateEl.classList.add("unlocked");

      // ロック解除時に休憩中かつBGMがまだ鳴っていなければ再生開始
      if (currentModeState === "break" && isBreakBgmEnabled && breakAudio.paused) {
        playRandomBreakBGM();
      }
    }).catch(() => {
      audio.volume = 1.0;
    });
  }
}

window.addEventListener("DOMContentLoaded", unlockAudioSilently);
["pointerdown", "click", "touchstart", "keydown"].forEach(evt => {
  window.addEventListener(evt, unlockAudioSilently, { passive: true });
});

function playChime() {
  const audio = document.getElementById("chime-audio");
  audio.volume = 1.0;
  audio.currentTime = 0;
  audio.play().catch(err => {
    console.warn("チャイム自動再生待機中:", err);
  });
}

document.getElementById("bg-mode-select").addEventListener("change", () => {
  const now = new Date();
  updateBackground(now.getHours() * 60 + now.getMinutes());
});

// ==========================================
// 8. モード切替ハンドラ（環境音 ⇄ 休憩BGM の自動連携）
// ==========================================
function handleModeTransition(newMode, isChimeMoment) {
  if (currentModeState === newMode) return;
  const prevMode = currentModeState;
  currentModeState = newMode;

  const breakControlEl = document.getElementById("break-bgm-control");

  if (newMode === "study") {
    // 休憩BGMを閉じ、1.5秒かけてフェードアウト
    breakControlEl.classList.remove("active");
    fadeOutBGM(1500);

    // 環境音がONならフェードイン開始
    if (isAmbientOn) {
      startAmbientSound();
    }
  } else if (newMode === "break") {
    // 環境音を0.5秒かけてフェードアウト
    fadeAmbient(0, 500);

    // 休憩BGMコントロールを展開
    breakControlEl.classList.add("active");

    if (isBreakBgmEnabled) {
      if (bgmStartTimeout) clearTimeout(bgmStartTimeout);
      // チャイム鳴動の瞬間は4秒待ってからBGM開始（チャイムと被らないようにする）
      const delayMs = (prevMode !== null && isChimeMoment) ? 4000 : 200;
      bgmStartTimeout = setTimeout(() => {
        playRandomBreakBGM();
      }, delayMs);
    }
  } else {
    // 時間外（登校前・22:50以降）：両方停止
    breakControlEl.classList.remove("active");
    fadeAmbient(0, 500);
    fadeOutBGM(1500);
  }
}

// ==========================================
// 9. 毎秒のメイン更新処理
// ==========================================
function tick() {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();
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

  // チャイム判定
  const minuteKey = `${now.toDateString()}-${hhmm}`;
  const isChimeMoment = (s === 0 && CHIME_TIMES.has(hhmm));
  if (isChimeMoment && lastChimeMinuteKey !== minuteKey) {
    lastChimeMinuteKey = minuteKey;
    playChime();
  }

  // 背景更新
  updateBackground(nowMinutes);

  // スケジュール・帯グラフ・音響モード更新
  updateScheduleUI(nowTotalSeconds, isChimeMoment);
}

function updateScheduleUI(nowTotalSeconds, isChimeMoment) {
  const statusBox = document.getElementById("status-box");
  const statusBadge = document.getElementById("status-badge");
  const statusLabel = document.getElementById("current-status-label");
  const statusDetail = document.getElementById("current-status-detail");
  const statusProgressFill = document.getElementById("status-progress-fill");
  const remainingEl = document.getElementById("remaining-time");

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
    const remMin = Math.floor(diff / 60);
    const remSec = diff % 60;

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
    remainingEl.textContent = `終了まで 残り ${remMin}分${formatTwoDigits(remSec)}秒`;
  } else if (nowTotalSeconds >= 8 * 3600 + 30 * 60 && nowTotalSeconds < 22 * 3600 + 50 * 60 && nextStudyItem) {
    // 10分休憩中
    handleModeTransition("break", isChimeMoment);
    statusBox.classList.add("is-break");
    statusBadge.textContent = "INTERVAL";
    const nextStartSec = timeStrToMinutes(nextStudyItem.start) * 60;
    const breakStartSec = nextStartSec - 10 * 60;
    const progress = Math.max(0, Math.min(100, ((nowTotalSeconds - breakStartSec) / 600) * 100));
    const diff = nextStartSec - nowTotalSeconds;
    const remMin = Math.floor(diff / 60);
    const remSec = diff % 60;

    statusProgressFill.style.width = `${progress.toFixed(1)}%`;
    statusLabel.textContent = "10分休憩中";
    statusDetail.textContent = `次は ${nextStudyItem.label}（${nextStudyItem.start} 開始）`;
    remainingEl.textContent = `次の授業まで ${remMin}分${formatTwoDigits(remSec)}秒`;
  } else if (nowTotalSeconds >= 23 * 3600 || nowTotalSeconds < 8 * 3600 + 30 * 60) {
    handleModeTransition("off", isChimeMoment);
    statusProgressFill.style.width = "0%";
    if (nowTotalSeconds >= 23 * 3600 || nowTotalSeconds < 7 * 3600) {
      statusBadge.textContent = "LIGHTS OUT";
      statusLabel.textContent = "消灯時間（全日程終了）";
      statusDetail.textContent = "23:00 消灯 / 翌 08:30 1限開始";
    } else {
      statusBadge.textContent = "MORNING";
      statusLabel.textContent = "登校・朝自習時間";
      statusDetail.textContent = "08:30 から 1限目が開始します";
    }
    remainingEl.textContent = "本日の12限に備えて待機中";
  } else {
    // 22:50 〜 23:00 の間
    handleModeTransition("off", isChimeMoment);
    statusBadge.textContent = "COMPLETED";
    statusLabel.textContent = "全12限終了（下校準備）";
    statusDetail.textContent = "23:00 になると教室が消灯します";
    const diff = 23 * 3600 - nowTotalSeconds;
    statusProgressFill.style.width = `${(((600 - diff) / 600) * 100).toFixed(1)}%`;
    remainingEl.textContent = `消灯まで ${Math.floor(diff / 60)}分${formatTwoDigits(diff % 60)}秒`;
  }
}

// ==========================================
// 10. 画面スリープ防止（Wake Lock API）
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
tick();
setInterval(tick, 1000);