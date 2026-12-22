/**
 * 晚风路 · 雨夜手机 + 耳机听歌
 * ------------------------------------------------------------------
 * 雨夜模式里按 P 掏出手机、戴上耳机听《东京不太热》（封茗囧菌翻唱）：
 *   - 歌曲音频放在 media/music/dongjing-butai-re.m4a（.gitignore 的 media/ 目录，不随公开仓库分发）；
 *   - 本地双击 index.html 游玩时直接播放；线上部署若没有这个文件，手机界面会提示并允许
 *     「从本机选择音频文件」（只读取到浏览器内存里的 object URL，不上传）。
 *   - 歌曲走独立的 HTMLAudioElement，由 Weather/Ambience 之外单独淡入淡出；雨声不会被关掉，
 *     只把风声 / 铺底 / 鸟鸣等压低一点，让雨声托着音乐。
 */

export const PHONE_TRACK = {
  title: '东京不太热',
  artist: '翻唱 · 封茗囧菌',
  sub: 'Bilibili BV1as411D7rn',
  src: 'media/music/dongjing-butai-re.m4a',
  fallbackDuration: 225.2,
  // 默认 false：这是翻唱作品，音频只放本地 media/（已 gitignore），不随公开仓库 / Pages 分发。
  // 若日后确认拥有线上分发权、把音频一并部署，把这里改成 true 即可让公开站点直接播放。
  published: false,
};

const BASE_VOL = 0.55; // 歌曲最终音量（音频已归一化到约 -15 LUFS；比雨声略低一点，让雨声托着音乐）

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function createPhoneMusic() {
  const root = document.getElementById('phone-ui');
  const fill = document.getElementById('phone-fill');
  const curEl = document.getElementById('phone-cur');
  const durEl = document.getElementById('phone-dur');
  const noteEl = document.getElementById('phone-note');
  const pickBtn = document.getElementById('phone-pick');
  const fileInput = document.getElementById('phone-file');
  if (!root) return null;

  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true;
  audio.volume = 0;

  const st = {
    on: false,
    muted: false,
    prepared: false,
    checking: false,
    available: false,
    sourceKind: 'none', // none | default | picked
    missing: false,
    vol: 0,
    starting: false,
  };
  let objectUrl = null;
  durEl.textContent = fmtTime(PHONE_TRACK.fallbackDuration);

  function setNote(text, warn = false) {
    noteEl.textContent = text;
    noteEl.classList.toggle('warn', !!warn);
  }

  function markMissing() {
    st.available = false;
    st.missing = true;
    root.classList.add('no-audio');
    root.classList.remove('playing');
    // 行走时鼠标被指针锁定、点不到按钮，所以给一个键盘入口（Enter）来打开文件选择器
    setNote('手机里还没有这首歌的音频文件 · 按 Enter 或点下面从本机选一个', true);
  }

  // 线上未部署音频时：用户从本机选过一次后，把音频 Blob 记在浏览器 IndexedDB 里（只留在本机浏览器，不上传），
  // 以后刷新/重新打开线上页面，按 P 就能直接听，不用每次重选。
  const IDB_NAME = 'wanfeng-phone-music';
  const IDB_STORE = 'files';
  const IDB_KEY = 'dongjing-butai-re';
  const PICKED_MARK = 'wanfeng-phone-music-picked'; // localStorage 小标记：本机浏览器里已经选过音频
  function hasPickedMark() {
    try {
      return window.localStorage.getItem(PICKED_MARK) === '1';
    } catch {
      return false;
    }
  }
  function setPickedMark() {
    try {
      window.localStorage.setItem(PICKED_MARK, '1');
    } catch {
      /* 隐私模式禁用 localStorage：下次按 P 再选一次即可 */
    }
  }
  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('no indexedDB'));
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function savePickedBlob(blob, name) {
    try {
      const db = await openIDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ blob, name, savedAt: Date.now() }, IDB_KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      setPickedMark();
    } catch {
      /* 隐私模式禁用了 IndexedDB 也不影响本次播放 */
    }
  }
  async function loadPickedBlob() {
    try {
      const db = await openIDB();
      const rec = await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const r = tx.objectStore(IDB_STORE).get(IDB_KEY);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      db.close();
      return rec && rec.blob ? rec : null;
    } catch {
      return null;
    }
  }

  function attachPicked(blob, name) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob);
    st.sourceKind = 'picked';
    st.available = false;
    st.missing = false;
    st.fileName = name || '';
    root.classList.remove('no-audio');
    setNote('正在读取本地音频…');
    audio.src = objectUrl;
    try {
      audio.load();
    } catch {
      /* ignore */
    }
  }

  function requestPlay() {
    if (!st.on || st.muted || !st.available) return;
    if (audio.paused && !st.starting) {
      st.starting = true;
      try {
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        st.starting = false;
      }, 500);
    }
  }

  function attachDefault() {
    st.sourceKind = 'default';
    st.available = false;
    st.missing = false;
    root.classList.remove('no-audio');
    audio.src = PHONE_TRACK.src;
    setNote('正在连接耳机…');
    try {
      audio.load();
    } catch {
      /* ignore */
    }
  }

  async function fallbackToPickedOrMissing() {
    if (st.sourceKind !== 'none') return;
    const saved = await loadPickedBlob();
    if (st.sourceKind !== 'none') return;
    if (saved) attachPicked(saved.blob, saved.name);
    else markMissing();
  }

  function ensurePrepared() {
    if (st.prepared) return;
    st.prepared = true;
    if (window.location.protocol === 'file:') {
      // 本地离线：直接挂相对路径（media/ 不随公开仓库发布，但本机文件在）
      attachDefault();
      return;
    }
    const localHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
    if (PHONE_TRACK.published || localHost) {
      // 已部署音频（或本机 http 服务）：HEAD 探测一下再挂默认路径
      st.checking = true;
      setNote('正在连接耳机…');
      fetch(PHONE_TRACK.src, { method: 'HEAD', cache: 'no-store' })
        .then((res) => {
          st.checking = false;
          if (res && res.ok) attachDefault();
          else fallbackToPickedOrMissing();
        })
        .catch(() => {
          st.checking = false;
          fallbackToPickedOrMissing();
        });
      return;
    }
    // 公开站点且未部署音频：不发请求（避免 404），先找本机浏览器里记住的音频，否则提示选择。
    // 如果本机浏览器还没选过音频，就借按 P 的这次用户手势直接把文件选择器弹出来（手机同时滑出）；
    // 选过一次后 localStorage 有标记，以后刷新不再弹选择器，直接从 IndexedDB 载入。
    if (!hasPickedMark() && pickBtn && fileInput) fileInput.click();
    fallbackToPickedOrMissing();
  }

  audio.addEventListener('loadedmetadata', () => {
    st.available = true;
    root.classList.remove('no-audio');
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : PHONE_TRACK.fallbackDuration;
    durEl.textContent = fmtTime(dur);
    setNote(st.sourceKind === 'picked' ? '本地音频已载入 · 雨声还在' : '耳机已连接 · 雨声还在');
    if (st.on) requestPlay();
  });

  audio.addEventListener('error', () => {
    // 默认路径缺失或用户选的文件无法解码
    markMissing();
  });

  audio.addEventListener('playing', () => {
    if (st.on) root.classList.add('playing');
  });
  audio.addEventListener('pause', () => root.classList.remove('playing'));

  function canPickFile() {
    return !!(st.on && st.missing && pickBtn && fileInput);
  }
  function pickFile() {
    if (!canPickFile()) return false;
    fileInput.click();
    return true;
  }

  // 手机屏幕上的「从本机选择音频」按钮（仅未载入音频时出现）
  if (pickBtn && fileInput) {
    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      attachPicked(f, f.name);
      savePickedBlob(f, f.name);
    });
  }

  function open() {
    ensurePrepared();
    st.on = true;
    root.classList.add('show');
    root.setAttribute('aria-hidden', 'false');
    if (st.sourceKind !== 'none') {
      // 在按键的用户手势里立刻尝试播放，浏览器更愿意放行自动播放
      if (st.available) requestPlay();
      else if (st.sourceKind === 'default') {
        try {
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
          /* ignore */
        }
      }
    }
  }

  function close() {
    st.on = false;
    root.classList.remove('show', 'playing');
    root.setAttribute('aria-hidden', 'true');
  }

  function toggle() {
    if (st.on) close();
    else open();
    return st.on;
  }

  function setMuted(m) {
    st.muted = !!m;
    if (!st.muted && st.on) requestPlay();
  }

  function update(dt) {
    const wantOn = st.on && !st.muted && st.available;
    const target = wantOn ? BASE_VOL : 0;
    const k = 1 - Math.exp(-Math.max(0, dt) * 3.2);
    st.vol += (target - st.vol) * k;
    if (st.vol < 0.0015) st.vol = 0;
    if (target === 0 && st.vol === 0 && !audio.paused) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
    }
    audio.volume = Math.min(1, Math.max(0, st.vol));
    root.classList.toggle('playing', wantOn && !audio.paused && st.vol > 0.035);
    if (wantOn && audio.paused) requestPlay();

    if (st.available) {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : PHONE_TRACK.fallbackDuration;
      curEl.textContent = fmtTime(audio.currentTime);
      durEl.textContent = fmtTime(dur);
      fill.style.width = `${Math.min(100, (audio.currentTime / dur) * 100).toFixed(2)}%`;
    } else {
      fill.style.width = '0%';
    }
  }

  function info() {
    return {
      open: st.on,
      muted: st.muted,
      available: st.available,
      missing: st.missing,
      source: st.sourceKind,
      playing: !audio.paused && st.vol > 0.02,
      volume: Math.round(st.vol * 1000) / 1000,
      currentTime: Math.round((audio.currentTime || 0) * 100) / 100,
      duration: Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration * 100) / 100 : PHONE_TRACK.fallbackDuration,
      track: `${PHONE_TRACK.title} · ${PHONE_TRACK.artist}`,
    };
  }

  return { open, close, toggle, setMuted, update, info, canPickFile, pickFile, audioEl: audio };
}
