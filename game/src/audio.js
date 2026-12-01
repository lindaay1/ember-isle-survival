// Synthesised sound effects with WebAudio. No audio files are shipped: every
// sound is an oscillator or a short noise burst built at run time. Anything
// here must never throw, so a browser without audio still plays silently.
export function createAudio() {
  let ctx = null;
  let master = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const ac = ensure();
    if (!ac || !master) return;
    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ac.currentTime + dur);
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ac.currentTime + dur + 0.02);
    } catch {
      // Silence on any audio failure.
    }
  }

  function noise(dur, vol, lowpass) {
    const ac = ensure();
    if (!ac || !master) return;
    try {
      const len = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buffer = ac.createBuffer(1, len, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const gain = ac.createGain();
      gain.gain.value = vol;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch {
      // Silence on any audio failure.
    }
  }

  return {
    unlock() {
      ensure();
    },
    click() {
      tone(660, 0.06, 'sine', 0.5);
    },
    chop() {
      noise(0.09, 0.9, 900);
      tone(140, 0.08, 'triangle', 0.7, 70);
    },
    pickup() {
      tone(520, 0.07, 'sine', 0.6);
      setTimeout(() => tone(780, 0.09, 'sine', 0.6), 60);
    },
    craft() {
      tone(392, 0.08, 'triangle', 0.6);
      setTimeout(() => tone(523, 0.08, 'triangle', 0.6), 80);
      setTimeout(() => tone(659, 0.12, 'triangle', 0.6), 160);
    },
    hurt() {
      tone(220, 0.22, 'sawtooth', 0.7, 70);
      noise(0.12, 0.5, 500);
    },
    swing() {
      noise(0.1, 0.35, 2400);
    },
    houndHit() {
      tone(180, 0.12, 'square', 0.5, 90);
    },
    growl() {
      tone(70, 0.5, 'sawtooth', 0.55, 48);
    },
    cook() {
      noise(0.35, 0.4, 3200);
    },
    splash() {
      noise(0.18, 0.5, 1400);
    },
    dawn() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sine', 0.55), i * 110));
    },
    win() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.6), i * 130));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'sine', 0.55), i * 150));
    },
  };
}
