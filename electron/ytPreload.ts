import { ipcRenderer, webFrame } from 'electron';

const BRIDGE_NONCE = Math.random().toString(36).slice(2) + Date.now().toString(36);

const PAGE_BOOTSTRAP = `(() => {
  if (window.__amYtBootstrapped) return;
  window.__amYtBootstrapped = true;

  const NONCE = ${JSON.stringify(BRIDGE_NONCE)};
  window.__amYtExpectedId = '';
  window.__amYtStartedId = '';
  window.__amYtEndedForId = '';
  window.__amYtErrorForId = '';
  window.__amYtDesiredVol = { volume: 85, muted: false };
  window.__amYtDesiredSpeed = 1.0;

  const pruneAds = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    if ('adPlacements' in obj) delete obj.adPlacements;
    if ('playerAds' in obj) delete obj.playerAds;
    if ('adSlots' in obj) delete obj.adSlots;
    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      pruneAds(obj.playerResponse);
    }
    return obj;
  };

  const origParse = JSON.parse;
  JSON.parse = function(...args) {
    return pruneAds(origParse.apply(this, args));
  };

  const origJson = Response.prototype.json;
  Response.prototype.json = async function(...args) {
    const data = await origJson.apply(this, args);
    return pruneAds(data);
  };

  let cachedInitialPlayer = undefined;
  try {
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get() {
        return cachedInitialPlayer;
      },
      set(val) {
        cachedInitialPlayer = pruneAds(val);
      },
    });
  } catch {
    // Ignore if already defined non-configurable
  }

  const getPlayer = () => document.querySelector('#movie_player');
  const getVideo = () => document.querySelector('video');

  const applyVolume = (p, v) => {
    const { volume, muted } = window.__amYtDesiredVol;
    try {
      if (p) {
        if (muted) p.mute?.();
        else {
          p.unMute?.();
          p.setVolume?.(Math.max(0, Math.min(100, volume)));
        }
      }
      if (v) {
        v.muted = Boolean(muted);
        v.volume = Math.max(0, Math.min(1, volume / 100));
      }
    } catch {
      // ignore volume sync error
    }
  };

  const applySpeed = (p, v) => {
    const spd = Math.max(0.5, Math.min(2.0, Number(window.__amYtDesiredSpeed || 1)));
    try {
      if (p && typeof p.setPlaybackRate === 'function') p.setPlaybackRate(spd);
      if (v) v.playbackRate = spd;
    } catch {}
  };

  window.__amYtCmd = (cmd) => {
    const p = getPlayer();
    const v = getVideo();
    if (!cmd || typeof cmd !== 'object') return false;

    if (typeof cmd.volume === 'number' || typeof cmd.muted === 'boolean') {
      window.__amYtDesiredVol = {
        volume: typeof cmd.volume === 'number' ? cmd.volume : window.__amYtDesiredVol.volume,
        muted: typeof cmd.muted === 'boolean' ? cmd.muted : window.__amYtDesiredVol.muted,
      };
    }
    if (typeof cmd.speed === 'number') {
      window.__amYtDesiredSpeed = Math.max(0.5, Math.min(2.0, cmd.speed));
    }

    if (cmd.cmd === 'load' && cmd.videoId) {
      window.__amYtExpectedId = cmd.videoId;
      window.__amYtStartedId = '';
      window.__amYtEndedForId = '';
      window.__amYtErrorForId = '';
      if (p && typeof p.loadVideoById === 'function') {
        applyVolume(p, v);
        applySpeed(p, v);
        const curVid = typeof p.getVideoData === 'function' ? p.getVideoData()?.video_id : '';
        if (curVid === cmd.videoId && typeof p.seekTo === 'function') {
          p.seekTo(0, true);
          p.playVideo?.();
        } else {
          p.loadVideoById(cmd.videoId);
        }
        return true;
      }
      return false;
    }

    if (cmd.cmd === 'stop') {
      window.__amYtExpectedId = '';
      window.__amYtStartedId = '';
      window.__amYtEndedForId = '';
      window.__amYtErrorForId = '';
      try {
        p?.stopVideo?.();
        v?.pause();
      } catch {}
      return true;
    }

    if (cmd.cmd === 'play') {
      applyVolume(p, v);
      try { p?.playVideo?.(); } catch {}
      return true;
    }

    if (cmd.cmd === 'pause') {
      try { p?.pauseVideo?.(); } catch {}
      return true;
    }

    if (cmd.cmd === 'seek') {
      const sec = Number(cmd.seconds || 0);
      try {
        if (p && typeof p.seekTo === 'function') p.seekTo(sec, true);
        else if (v) v.currentTime = sec;
      } catch {}
      return true;
    }

    if (cmd.cmd === 'setVolume') {
      applyVolume(p, v);
      return true;
    }

    if (cmd.cmd === 'setSpeed') {
      applySpeed(p, v);
      return true;
    }

    return false;
  };

  const emitEnded = (expected, p, v) => {
    if (!expected || window.__amYtEndedForId === expected) return;
    window.__amYtEndedForId = expected;
    try {
      p?.stopVideo?.();
      v?.pause();
    } catch {}
    window.postMessage({ __amYtEv: true, __nonce: NONCE, type: 'ended', videoId: expected }, '*');
  };

  const emitError = (expected, code) => {
    if (!expected || window.__amYtErrorForId === expected) return;
    window.__amYtErrorForId = expected;
    window.postMessage({ __amYtEv: true, __nonce: NONCE, type: 'error', videoId: expected, code: Number(code) || -1 }, '*');
  };

  const hookPlayer = (p, v) => {
    if (p && !p.__amStateHooked && typeof p.addEventListener === 'function') {
      p.__amStateHooked = true;
      try {
        p.addEventListener('onStateChange', (st) => {
          const expected = window.__amYtExpectedId;
          if (!expected || window.__amYtStartedId !== expected) return;
          if (Number(st) === 0 && !document.querySelector('.ad-showing, .ad-interrupting')) {
            emitEnded(expected, getPlayer(), getVideo());
          }
        });
        p.addEventListener('onError', (errCode) => {
          const expected = window.__amYtExpectedId;
          if (expected) emitError(expected, errCode);
        });
      } catch {}
    }
    if (v && !v.__amEndedHooked) {
      v.__amEndedHooked = true;
      v.addEventListener('ended', () => {
        const expected = window.__amYtExpectedId;
        if (!expected || window.__amYtStartedId !== expected) return;
        if (!document.querySelector('.ad-showing, .ad-interrupting')) {
          emitEnded(expected, getPlayer(), getVideo());
        }
      });
      v.addEventListener('error', () => {
        const expected = window.__amYtExpectedId;
        if (expected) emitError(expected, v.error?.code || -1);
      });
    }
  };

  if (window.__amYtTimer) {
    clearInterval(window.__amYtTimer);
  }
  window.__amYtTimer = setInterval(() => {
    const expected = window.__amYtExpectedId;
    const p = getPlayer();
    const v = getVideo();
    hookPlayer(p, v);
    if (!p || typeof p.getPlayerState !== 'function') return;

    const isAd = Boolean(document.querySelector('.ad-showing, .ad-interrupting'));
    if (isAd) {
      try {
        if (v) {
          v.muted = true;
          if (Number.isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.3) {
            v.currentTime = Math.max(0, v.duration - 0.1);
          }
        }
        const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern');
        if (skipBtn instanceof HTMLElement) skipBtn.click();
      } catch {}
      return;
    }

    const vid = typeof p.getVideoData === 'function' ? (p.getVideoData()?.video_id || '') : '';
    if (!expected) {
      // Stopped locally; prevent YouTube's autoplay from playing in background
      if (v && !v.paused) {
        try { p.stopVideo?.(); v.pause(); } catch {}
      }
      return;
    }

    if (vid && vid !== expected) {
      // If the expected song ALREADY started playing and YouTube Music auto-advanced to another song,
      // treat that transition as song completion so our queue advances cleanly instead of stalling.
      if (window.__amYtStartedId === expected) {
        emitEnded(expected, p, v);
      }
      return;
    }

    const st = Number(p.getPlayerState());
    const pos = Number(typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : (v?.currentTime || 0));
    const dur = Number(typeof p.getDuration === 'function' ? p.getDuration() : (v?.duration || 0));

    if ((!vid || vid === expected) && (st === 1 || pos > 0.25)) {
      window.__amYtStartedId = expected;
    }

    if (
      window.__amYtStartedId === expected &&
      (st === 0 || (v?.ended && dur > 0 && pos >= dur - 1.5))
    ) {
      emitEnded(expected, p, v);
      return;
    }

    // Keep volume synced in case player initialized after command
    if (st === 1 || st === 3) {
      const wantMuted = Boolean(window.__amYtDesiredVol.muted);
      const wantVol = Math.max(0, Math.min(100, Number(window.__amYtDesiredVol.volume)));
      if (v && v.muted !== wantMuted) {
        applyVolume(p, v);
      } else if (v && !wantMuted && Math.abs(v.volume * 100 - wantVol) > 2) {
        applyVolume(p, v);
      }
      const wantSpeed = Math.max(0.5, Math.min(2.0, Number(window.__amYtDesiredSpeed || 1)));
      if (v && Math.abs(v.playbackRate - wantSpeed) > 0.02) {
        applySpeed(p, v);
      }
    }

    window.postMessage(
      {
        __amYtEv: true,
        __nonce: NONCE,
        type: 'state',
        videoId: expected,
        playing: st === 1 || st === 2 || st === 3,
        paused: st === 2,
        positionSec: Number.isFinite(pos) ? pos : 0,
        durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
      },
      '*'
    );
  }, 250);

  window.addEventListener('beforeunload', () => {
    if (window.__amYtTimer) {
      clearInterval(window.__amYtTimer);
      window.__amYtTimer = 0;
    }
  });
})();`;

void webFrame.executeJavaScript(PAGE_BOOTSTRAP, true);

const win = globalThis as unknown as {
  addEventListener: (
    type: string,
    listener: (ev: { source?: unknown; data?: unknown }) => void
  ) => void;
};

win.addEventListener('message', (ev) => {
  if (ev.source !== win) return;
  const d = ev.data as { __amYtEv?: boolean; __nonce?: string } | null;
  if (!d || d.__amYtEv !== true || d.__nonce !== BRIDGE_NONCE) return;
  ipcRenderer.send('ytp:event', d);
});
