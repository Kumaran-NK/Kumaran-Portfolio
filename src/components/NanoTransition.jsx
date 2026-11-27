import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toCanvas, getFontEmbedCSS } from "html-to-image";
import { introMarkup } from "./introMarkup";
import { animateNanotech, collectRegions, snapshot } from "./nanotech";
import "./intro.css";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
function within(promise, ms, label) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  })]).finally(() => clearTimeout(timer));
}
async function ready(root) {
  const images = [...root.querySelectorAll("img")].filter((img) => {
    const r = img.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  });
  await Promise.race([Promise.allSettled([document.fonts?.ready, ...images.map((img) => img.decode())]), delay(1500)]);
}

// Mount around your complete portfolio, including its existing navigation.
// The app stays mounted, so anchors, React state, links and modals remain live.
export default function NanoTransition({ children, density = 18000 }) {
  const [active, setActive] = useState(true);
  const shell = useRef(null), app = useRef(null), overlay = useRef(null);
  const running = useRef(false), controller = useRef(null), mounted = useRef(false);
  const fontCache = useRef(null);

  useLayoutEffect(() => {
    if (!active) return;
    const old = document.body.style.overflow;
    window.scrollTo(0, 0);
    document.body.style.overflow = "hidden";
    if (app.current) app.current.inert = true;
    return () => {
      document.body.style.overflow = old;
      if (app.current) app.current.inert = false;
    };
  }, [active]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  // Pre-warm font embedding after the 2.2s intro entrance animation finishes so
  // font parsing/base64 work never competes with intro keyframes on the main thread.
  useEffect(() => {
    if (!active || !app.current) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled || !app.current || running.current) return;
      fontCache.current = within(
        ready(app.current).then(() => getFontEmbedCSS(app.current)),
        3500,
        "Font embedding"
      ).catch(() => "");
    }, 2400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active]);

  useEffect(() => {
    if (!active || !shell.current) return;
    const root = shell.current;
    const stage = root.querySelector(".stage");
    // Match the original demo's vector glitch layer.
    for (const line of root.querySelectorAll(".title .line")) {
      if (line.querySelector(".echo")) continue;
      const echo = line.querySelector("svg").cloneNode(true);
      echo.classList.add("echo");
      line.appendChild(echo);
    }
    const enter = root.querySelector(".enter");
    const replay = root.querySelector(".replay");
    let alive = true;
    const finish = () => {
      if (!alive || !mounted.current) return;
      // Hide the intro shell synchronously before React unmounts it so it can
      // never flash underneath as the canvas overlay clears.
      if (shell.current) {
        shell.current.style.display = "none";
        shell.current.style.visibility = "hidden";
      }
      if (app.current) app.current.dataset.paused = "false";
      running.current = false;
      setActive(false);
    };
    const start = async (event) => {
      event?.preventDefault();
      if (running.current || !alive) return;
      running.current = true;
      if (app.current) app.current.dataset.paused = "false";
      const abort = new AbortController();
      controller.current = abort;
      enter.setAttribute("aria-disabled", "true");
      root.setAttribute("aria-busy", "true");
      const resize = () => abort.abort();
      window.addEventListener("resize", resize);
      try {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        window.scrollTo(0, 0);
        await ready(app.current);
        await nextPaint();
        if (abort.signal.aborted || !alive) return;
        const w = window.innerWidth, h = window.innerHeight;
        // Skip off-screen sections and videos so html-to-image does not clone or inline ~20MB of below-the-fold media.
        const offscreenSections = new Set(
          [...app.current.querySelectorAll("main > section")].filter(
            (s) => s.getBoundingClientRect().top >= h
          )
        );
        const opts = {
          width: w,
          height: h,
          canvasWidth: w,
          canvasHeight: h,
          pixelRatio: 1,
          skipAutoScale: true,
          backgroundColor: "#0c0c10",
          style: { margin: "0", overflow: "hidden" },
          filter: (node) =>
            !node.hasAttribute?.("data-nano-ignore") &&
            node.tagName !== "VIDEO" &&
            !offscreenSections.has(node),
        };
        const fontEmbedCSS = await (
          fontCache.current ??
          within(getFontEmbedCSS(app.current), 2500, "Font embedding").catch(() => "")
        );
        if (abort.signal.aborted || !alive) return;
        const regions = collectRegions(app.current);
        const body = getComputedStyle(document.body);
        const appStyle = getComputedStyle(app.current);
        const background = appStyle.backgroundColor === "rgba(0, 0, 0, 0)" ? body.backgroundColor : appStyle.backgroundColor;
        const destStyle = { ...opts.style, backgroundColor: background, ...(appStyle.backgroundImage === "none" && body.backgroundImage !== "none" ? { backgroundImage: body.backgroundImage, backgroundSize: body.backgroundSize, backgroundPosition: body.backgroundPosition, backgroundRepeat: body.backgroundRepeat } : {}) };
        // Source and destination are real DOM captures, not screenshots bundled with the project.
        const [from, to] = await within(Promise.all([
          toCanvas(root, { ...opts, backgroundColor: "#11130e", fontEmbedCSS: "", style: { ...opts.style, position: "relative", inset: "auto" } }),
          toCanvas(app.current, { ...opts, fontEmbedCSS, style: destStyle })
        ]), 9000, "Page capture");
        if (abort.signal.aborted || !alive) return;
        await animateNanotech({ canvas: overlay.current, src: snapshot(from), dst: snapshot(to), destGroups: regions, signal: abort.signal, density });
      } catch (err) {
        // Always allow entry if fonts, CORS, canvas, or snapshot rendering fail.
        console.warn("Nanotech transition fallback:", err);
      } finally {
        window.removeEventListener("resize", resize);
        finish();
      }
    };
    const replayIntro = (event) => {
      event.preventDefault();
      if (running.current) return;
      stage.classList.remove("play");
      void stage.offsetWidth;
      stage.classList.add("play");
    };
    const keyboard = (event) => {
      if (event.key === "Escape" && !running.current) { event.preventDefault(); finish(); }
      if (event.key === "Enter" && !running.current) { event.preventDefault(); start(event); }
    };
    enter.addEventListener("click", start);
    replay.addEventListener("click", replayIntro);
    window.addEventListener("keydown", keyboard);
    enter.focus({ preventScroll: true });
    return () => {
      alive = false;
      controller.current?.abort();
      enter.removeEventListener("click", start);
      replay.removeEventListener("click", replayIntro);
      window.removeEventListener("keydown", keyboard);
    };
  }, [active, density]);

  useEffect(() => {
    if (active) return;
    const home = app.current?.querySelector("#home");
    if (home) {
      home.setAttribute("tabindex", "-1");
      home.style.outline = "none";
      home.focus({ preventScroll: true });
    }
    // Wait until the live portfolio has painted underneath before hiding the
    // canvas overlay so there is zero flash between snapshot and live DOM.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (overlay.current) overlay.current.dataset.active = "false";
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [active]);

  return <>
    <div className="nano-app" ref={app} data-paused={active ? "true" : "false"}>{children}</div>
    {active && <div ref={shell} className="nano-intro-shell" role="dialog" aria-modal="true" aria-label="Portfolio introduction" dangerouslySetInnerHTML={{ __html: introMarkup }} />}
    <canvas ref={overlay} className="nano-canvas" data-active="false" aria-hidden="true" />
  </>;
}
