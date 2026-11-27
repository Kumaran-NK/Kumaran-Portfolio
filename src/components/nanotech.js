// Canvas particle engine adapted from the approved nanotech demo.
// Each source tile detaches, flies along a curved path and deposits real destination pixels.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function surface(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function snapshot(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return { canvas, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}

export function collectRegions(root) {
  const explicit = [...root.querySelectorAll("[data-nano-order]")];
  const fallback = [...root.querySelectorAll("header, nav")].filter(
    (e) => !e.closest("[data-nano-order]")
  );
  return [
    ...explicit.map((e) => ({
      rect: e.getBoundingClientRect(),
      order: Number(e.dataset.nanoOrder) || 0,
      solid: e.hasAttribute("data-nano-solid"),
    })),
    ...fallback.map((e) => ({
      rect: e.getBoundingClientRect(),
      order: 0,
      solid: false,
    })),
  ];
}

function tileGrid(image, w, h, size, regions, isDest, page) {
  const tiles = [];
  const data = image.data;
  const isAbout = page === "about";
  const threshold = isDest ? 29 : 70;

  for (let y = 0; y < h; y += size) {
    const th = Math.min(size, h - y);
    const cy = y + th * 0.5;
    const py0 = Math.floor(y + 0.1);
    const py1 = Math.floor(y + th - 0.1);
    const cyF = Math.floor(cy);

    for (let x = 0; x < w; x += size) {
      const tw = Math.min(size, w - x);
      const cx = x + tw * 0.5;
      const px0 = Math.floor(x + 0.1);
      const px1 = Math.floor(x + tw - 0.1);
      const cxF = Math.floor(cx);

      const kCenter = (cyF * w + cxF) * 4;
      let cr = data[kCenter];
      let cg = data[kCenter + 1];
      let cb = data[kCenter + 2];
      let strength = 0;

      const sampleOffsets = [kCenter, (py0 * w + px0) * 4, (py1 * w + px1) * 4];
      for (let s = 0; s < 3; s++) {
        const k = sampleOffsets[s];
        const r = data[k];
        const g = data[k + 1];
        const b = data[k + 2];
        const v = isAbout
          ? Math.max(Math.abs(r - 12), Math.abs(g - 12), Math.abs(b - 16))
          : Math.max(Math.abs(r - 232), Math.abs(g - 250), Math.abs(b - 24));
        if (v > strength) {
          strength = v;
          cr = r;
          cg = g;
          cb = b;
        }
      }

      let groupOrder = -1;
      let groupSolid = false;
      for (let g = 0; g < regions.length; g++) {
        const rect = regions[g].rect;
        if (cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom) {
          groupOrder = regions[g].order;
          groupSolid = regions[g].solid;
          break;
        }
      }

      tiles.push({
        x,
        y,
        tw,
        th,
        cx,
        cy,
        cr,
        cg,
        cb,
        color: `rgb(${cr},${cg},${cb})`,
        group: groupOrder,
        active: (isDest && groupSolid) || strength > threshold,
      });
    }
  }
  return tiles;
}

export async function animateNanotech({
  canvas,
  src,
  dst,
  destGroups,
  signal,
  density = 18000,
}) {
  const w = src.canvas.width;
  const h = src.canvas.height;
  const page = "about";
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D unavailable");

  canvas.width = w;
  canvas.height = h;
  canvas.dataset.active = "true";
  ctx.drawImage(src.canvas, 0, 0);

  const size = Math.max(5, Math.ceil(Math.sqrt((w * h) / density)));
  const sources = tileGrid(src, w, h, size, [], false, "intro");
  const targets = tileGrid(dst, w, h, size, destGroups, true, page);

  const remaining = surface(w, h);
  const remain = remaining.getContext("2d");
  remain.drawImage(src.canvas, 0, 0);

  const assembled = surface(w, h);
  const built = assembled.getContext("2d");
  built.fillStyle = "#0c0c10";
  built.fillRect(0, 0, w, h);

  const significant = shuffle(targets.filter((t) => t.active));
  const unused = shuffle(sources.slice());
  const n = significant.length;
  const count = unused.length;
  const particles = new Array(count);
  const minDim = Math.min(w, h);
  const halfW = w * 0.52;
  const halfH = h * 0.48;

  // Slightly snappier overall duration (~2.8s) with identical wave proportions
  const speed = 0.78;

  for (let i = 0; i < count; i++) {
    const s = unused[i];
    const d = i < n ? significant[i] : null;
    const sx = s.cx;
    const sy = s.cy;
    const angle = Math.random() * Math.PI * 2;
    const radius = (0.06 + Math.random() * 0.2) * minDim;
    const wx = halfW + Math.cos(angle) * radius;
    const wy = halfH + Math.sin(angle) * radius;

    const release = (0.05 + (sx / w) * 0.48 + (sy / h) * 0.22 + Math.random() * 0.27) * speed;
    const launch = release + (s.active ? 0.02 * speed : 0);
    const group = d ? Math.max(0, d.group) : 0;
    const phase = Math.min(1.26, group * 0.14);
    const land = d
      ? (1.61 + phase + (d.cx / w) * 0.23 + Math.random() * 0.36) * speed
      : (1.31 + Math.random() * 0.58) * speed;
    const travel = d
      ? Math.max(0.68 * speed, land - launch - 0.15 * speed)
      : (0.72 + Math.random() * 0.26) * speed;

    const bright = Math.max(s.cr, s.cg, s.cb);
    const spark = Math.random();
    const flying =
      bright < 85
        ? spark < 0.18
          ? "#00dcca"
          : "#7f8d73"
        : spark < 0.08
          ? "#00dcca"
          : s.color;

    particles[i] = {
      s,
      d,
      sx,
      sy,
      wx,
      wy,
      angle,
      radius,
      launch,
      land,
      travel,
      invFlight: d ? 1 / (land - launch) : 1 / travel,
      spark,
      flying,
      settled: false,
      show: Boolean(d) || Math.random() < 0.3,
    };
  }

  const base = targets
    .filter((t) => !t.active)
    .map((t) => ({
      t,
      at: (1.38 + (t.cx / w) * 0.45 + (t.cy / h) * 0.18 + Math.random() * 0.38) * speed,
    }))
    .sort((a, b) => a.at - b.at);

  const byLaunch = particles.slice().sort((a, b) => a.launch - b.launch);
  const byLand = particles.filter((p) => p.d).sort((a, b) => a.land - b.land);
  const inFlight = [];

  let launchIdx = 0;
  let landIdx = 0;
  let baseIdx = 0;

  const duration = 3.6 * speed;
  const bg = "#0c0c10";

  await new Promise((resolve) => {
    let start;
    function frame(now) {
      if (signal?.aborted) {
        resolve();
        return;
      }
      if (start === undefined) start = now;
      const time = (now - start) / 1000;

      while (launchIdx < byLaunch.length && byLaunch[launchIdx].launch <= time) {
        const p = byLaunch[launchIdx++];
        remain.clearRect(p.s.x, p.s.y, p.s.tw, p.s.th);
        if (p.show) inFlight.push(p);
      }

      while (landIdx < byLand.length && byLand[landIdx].land <= time) {
        const p = byLand[landIdx++];
        const t = p.d;
        built.drawImage(dst.canvas, t.x, t.y, t.tw, t.th, t.x, t.y, t.tw, t.th);
        p.settled = true;
      }

      while (baseIdx < base.length && base[baseIdx].at <= time) {
        const t = base[baseIdx++].t;
        built.drawImage(dst.canvas, t.x, t.y, t.tw, t.th, t.x, t.y, t.tw, t.th);
      }

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(assembled, 0, 0);
      if (launchIdx < byLaunch.length) {
        ctx.drawImage(remaining, 0, 0);
      }

      let lastAlpha = 1;
      for (let i = inFlight.length - 1; i >= 0; i--) {
        const p = inFlight[i];
        if (p.settled || (!p.d && time - p.launch >= p.travel)) {
          inFlight[i] = inFlight[inFlight.length - 1];
          inFlight.pop();
          continue;
        }

        const t = time - p.launch;
        if (t < 0) continue;

        let x, y, alpha = 1, scale = 1, fill;
        if (p.d) {
          const f = clamp(t * p.invFlight);
          const bend = Math.sin(Math.PI * f);
          const a = smooth(f);
          const swirl = p.angle + f * 4.2;
          x = mix(p.sx, p.d.cx, a) + Math.cos(swirl) * p.radius * bend * 0.9 + (p.wx - halfW) * bend * 0.24;
          y = mix(p.sy, p.d.cy, a) + Math.sin(swirl) * p.radius * bend * 0.9 + (p.wy - halfH) * bend * 0.24;
          scale = mix(0.85, 0.48, bend);
          if (f > 0.8) scale = mix(scale, 1, smooth((f - 0.8) * 5));
          fill = f > 0.78 ? p.d.color : p.flying;
        } else {
          const f = clamp(t * p.invFlight);
          const a = smooth(f);
          x = mix(p.sx, p.wx, a) + Math.sin(f * 5 + p.angle) * p.radius * 0.38 * f;
          y = mix(p.sy, p.wy, a) + Math.cos(f * 5 + p.angle) * p.radius * 0.38 * f;
          alpha = 1 - smooth((f - 0.22) / 0.78);
          scale = 1 - f * 0.77;
          fill = p.flying;
        }

        const r = Math.max(1, size * scale * 0.59);
        const hRect = p.spark < 0.2 ? r * 0.62 : r;

        if (p.spark < 0.065 && t > 0.07) {
          const trailAlpha = alpha * 0.23;
          if (trailAlpha !== lastAlpha) {
            ctx.globalAlpha = trailAlpha;
            lastAlpha = trailAlpha;
          }
          ctx.fillStyle = fill;
          ctx.fillRect(x - r * 2.7, y - r * 0.22, r * 3.1, Math.max(1, r * 0.35));
        }

        if (alpha !== lastAlpha) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }
        ctx.fillStyle = fill;
        ctx.fillRect(x - r * 0.5, y - r * 0.5, r, hRect);
      }

      if (lastAlpha !== 1) ctx.globalAlpha = 1;

      if (time < duration) {
        requestAnimationFrame(frame);
      } else {
        ctx.drawImage(dst.canvas, 0, 0);
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });
}
