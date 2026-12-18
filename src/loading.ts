// The loading screen: what the page is downloading, how much of it has come and how long each part took, the speed
// it is coming at and how long the rest should take; then the graphics card's own steps (its programs compiled, the
// land and the block built, the first view drawn). It is in index.html, so it shows from the first paint, and the
// page's panels wait under it until the first view is drawn.
//
// Every download goes through `loader.bytes` or `loader.json`, which count the bytes as they arrive (before
// inflating), so main.ts can ask for everything the first view needs at once, side by side, and the code that needs
// each file takes it when it gets there. A part marked `background` (Mount Rainier and the land round it, which fill in
// after the first view) is listed but kept out of the bar and the time left; `progress` reports it afterwards.

export type PartKey = "page" | "gpu" | "cases" | "run" | "ground" | "land" | "forest" | "live" | "programs" | "model" | "build" | "view";

interface FileCount {
  got: number; // bytes come so far (as sent: before inflating)
  total: number; // the length the server gave (0 not known)
  done: boolean;
}

interface Part {
  label: string;
  download: boolean;
  files: Map<string, FileCount>;
  t0: number; // ms on the page's clock (0 = the page asked for); -1 not begun
  t1: number; // -1 not done
  note: string; // instead of the bytes: the page's own row
}

const ROWS: [PartKey, string, boolean][] = [
  ["page", "The page", true],
  ["gpu", "Your graphics card", false],
  ["cases", "The cases and the report card", true],
  ["run", "My snow model's run", true],
  ["ground", "The ground and the forest round the site", true],
  ["land", "Mount Rainier and the land round it (fills in after)", true],
  ["forest", "The forest", true],
  ["live", "The weather and the snow on 1 October", true],
  ["programs", "Compiling the graphics programs", false],
  ["model", "Running my snow model on your graphics card", false],
  ["build", "Building the land and the block", false],
  ["view", "Drawing the first view", false],
];

// the bar: the downloads by bytes, then the graphics card's steps
const STEP_SHARE: Partial<Record<PartKey, number>> = { programs: 0.05, model: 0.05, build: 0.05, view: 0.05 };

export function mb(bytes: number): string {
  const v = bytes / 1e6;
  return v < 1 ? v.toFixed(2) : v.toFixed(1);
}

export function sec(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  return s < 0.1 ? s.toFixed(2) : s < 10 ? s.toFixed(1) : String(Math.round(s));
}

export class Loader {
  private readonly parts = new Map<PartKey, Part>();
  private readonly shown = new Set<PartKey>();
  private readonly later = new Set<PartKey>(); // parts the first view doesn't wait for
  private settle!: () => void;
  /** Resolves when the first view is up and the loading screen goes. */
  readonly ready = new Promise<void>((res) => (this.settle = res));
  private readonly pending = new Map<string, Promise<ArrayBuffer>>();
  private readonly root: HTMLElement | null;
  private scheduled = false;
  private ticking = false;
  private finished = false;
  private failed = false;
  private firstAsk = -1; // when the first of the counted downloads was asked for
  private firstByte = -1; // and when the first of their bytes came
  private readonly recent: [number, number][] = []; // (time, bytes come so far), for the speed lately
  private readyAt = -1;

  constructor() {
    this.root = document.getElementById("loader");
    for (const [key, label, download] of ROWS) this.parts.set(key, { label, download, files: new Map(), t0: -1, t1: -1, note: "" });
    // the page itself (its HTML, style and script) came before any of this ran: from the browser's own timings
    const page = this.parts.get("page")!;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const own = performance.getEntriesByType("resource").filter((e) => /\/(main\.js|style\.css)(\?|$)/.test(e.name)) as PerformanceResourceTiming[];
    const all = [...(nav ? [nav] : []), ...own];
    const bytes = all.reduce((t, e) => t + (e.encodedBodySize || 0), 0);
    const sent = all.reduce((t, e) => t + (e.transferSize || 0), 0);
    page.t0 = 0;
    page.t1 = Math.max(0, ...all.map((e) => e.responseEnd));
    page.note = bytes > 0 ? `${mb(bytes)} MB · ${sent > 0 ? `${sec(page.t1)} s` : "from the cache"}` : `${sec(page.t1)} s`;
    this.shown.add("page");
  }

  /** A part the first view doesn't wait for: listed, but out of the bar and the time left. */
  background(key: PartKey) {
    this.later.add(key);
    this.schedule();
  }

  /** A part's bytes so far, its total, whether it is all in, and a guess of the time left at its own speed. */
  progress(key: PartKey) {
    const p = this.parts.get(key)!;
    let got = 0;
    let total = 0;
    let open = p.files.size === 0;
    for (const f of p.files.values()) {
      got += f.got;
      total += Math.max(f.total, f.got);
      if (!f.done) open = true;
    }
    const known = p.files.size > 0 && [...p.files.values()].every((f) => f.total > 0 || f.done);
    const ms = p.t0 >= 0 ? performance.now() - p.t0 : 0;
    const left = known && got > 0 && ms > 500 ? ((total - got) / got) * ms : -1;
    return { got, total: known ? total : 0, done: !open, started: p.t0 >= 0, left };
  }

  /** The rows to show from the start, waiting until their turn. */
  expect(keys: PartKey[]) {
    for (const k of keys) this.shown.add(k);
    this.schedule();
  }

  /** A row's words, once they are known (the run's name). */
  label(key: PartKey, label: string) {
    this.parts.get(key)!.label = label;
    this.schedule();
  }

  begin(key: PartKey) {
    const p = this.parts.get(key)!;
    if (p.t0 < 0) p.t0 = performance.now();
    this.shown.add(key);
    this.schedule();
  }

  end(key: PartKey) {
    const p = this.parts.get(key)!;
    const now = performance.now();
    if (p.t0 < 0) p.t0 = now;
    if (p.t1 < 0) p.t1 = now;
    this.shown.add(key);
    this.schedule();
  }

  /** Start a download now, for the code that needs it to take later (once) with bytes or json. */
  prefetch(url: string, part: PartKey, gz = true): Promise<ArrayBuffer> {
    let p = this.pending.get(url);
    if (!p) {
      p = this.fetch(url, part, gz);
      p.catch(() => undefined); // its failure is reported to whoever takes it
      this.pending.set(url, p);
    }
    return p;
  }

  /** A file's bytes, inflated if it is gzip, counted against `part` as they arrive. */
  bytes(url: string, part: PartKey, gz = true): Promise<ArrayBuffer> {
    const p = this.pending.get(url);
    if (p) {
      this.pending.delete(url);
      return p;
    }
    return this.fetch(url, part, gz);
  }

  async json<T>(url: string, part: PartKey): Promise<T> {
    return JSON.parse(new TextDecoder().decode(await this.bytes(url, part, false))) as T;
  }

  private async fetch(url: string, part: PartKey, gz: boolean): Promise<ArrayBuffer> {
    const P = this.parts.get(part)!;
    const f: FileCount = { got: 0, total: 0, done: false };
    P.files.set(url, f);
    P.t1 = -1;
    if (P.t0 < 0) P.t0 = performance.now();
    if (this.firstAsk < 0) this.firstAsk = performance.now();
    this.shown.add(part);
    this.schedule();
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`${url.split("/").pop()}: HTTP ${res.status}`);
    f.total = Number(res.headers.get("content-length")) || 0;
    const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform: (chunk, out) => {
        if (this.firstByte < 0) this.firstByte = performance.now();
        f.got += chunk.byteLength;
        this.schedule();
        out.enqueue(chunk);
      },
    });
    let body: ReadableStream<Uint8Array<ArrayBuffer>> = res.body.pipeThrough(count);
    if (gz) body = body.pipeThrough(new DecompressionStream("gzip"));
    const buf = await new Response(body).arrayBuffer();
    f.done = true;
    f.total = f.got; // what came is the size (a server compressing on the fly gives the compressed length)
    if ([...P.files.values()].every((x) => x.done)) P.t1 = performance.now();
    this.schedule();
    return buf;
  }

  /** The first view is on the screen: the loading screen fades and the page's panels come up. */
  finish() {
    if (this.finished || this.failed) return;
    this.finished = true;
    this.readyAt = performance.now();
    this.settle();
    this.render();
    document.body.classList.remove("loading");
    if (!this.root) return;
    this.root.classList.add("gone");
    window.setTimeout(() => (this.root!.hidden = true), 600);
  }

  /** Out of the way at once (no WebGPU: its own screen says so). */
  hide() {
    this.finished = true;
    this.settle();
    document.body.classList.remove("loading");
    if (this.root) this.root.hidden = true;
  }

  fail(message: string) {
    if (this.finished) return;
    this.failed = true;
    this.render();
    if (!this.root) return;
    this.root.classList.add("failed");
    const what = this.root.querySelector(".what");
    if (what) what.textContent = "The Snow Column Demonstration couldn't load";
    const sum = this.root.querySelector(".sum");
    if (sum) {
      sum.textContent = `${message}. `;
      const again = document.createElement("button");
      again.type = "button";
      again.textContent = "Try again";
      again.addEventListener("click", () => location.reload());
      sum.append(again);
    }
  }

  /** Each row's times and bytes (checks/loading.mjs). */
  timeline() {
    const rows = [...this.parts.entries()].filter(([k]) => this.shown.has(k)).map(([key, p]) => ({
      key, label: p.label, later: this.later.has(key), t0: p.t0, t1: p.t1, got: [...p.files.values()].reduce((t, f) => t + f.got, 0),
      total: [...p.files.values()].reduce((t, f) => t + f.total, 0), files: [...p.files.keys()],
    }));
    return { rows, fraction: this.fraction(), finished: this.finished, failed: this.failed, readyAt: this.readyAt };
  }

  private downloads(): Part[] {
    return [...this.parts.entries()].filter(([k, p]) => p.download && k !== "page" && !this.later.has(k) && this.shown.has(k)).map(([, p]) => p);
  }

  /** How far along it is, 0 to 1 (-1 while the downloads' sizes aren't all known yet). */
  private fraction(): number {
    const dl = this.downloads();
    const known = dl.every((p) => p.files.size > 0 && [...p.files.values()].every((f) => f.total > 0 || f.done));
    let steps = 0;
    let share = 0;
    for (const [k, s] of Object.entries(STEP_SHARE) as [PartKey, number][]) {
      if (!this.shown.has(k)) continue;
      share += s;
      if (this.parts.get(k)!.t1 >= 0) steps += s;
    }
    if (!known) return this.finished ? 1 : -1;
    let got = 0;
    let total = 0;
    for (const p of dl) {
      for (const f of p.files.values()) {
        got += Math.min(f.got, Math.max(f.total, f.got));
        total += Math.max(f.total, f.got);
      }
    }
    return Math.min(1, (1 - share) * (total > 0 ? got / total : 1) + steps);
  }

  private schedule() {
    if (this.scheduled || !this.root || (this.finished && this.readyAt >= 0 && performance.now() - this.readyAt > 1000)) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.render();
    });
  }

  private render() {
    const root = this.root;
    if (!root) return;
    const now = performance.now();
    const rows: string[] = [];
    let busyStep = false;
    for (const [key, p] of this.parts) {
      if (!this.shown.has(key)) continue;
      let state = "wait";
      let value = "";
      if (p.note) {
        state = "done";
        value = p.note;
      } else if (p.download) {
        const got = [...p.files.values()].reduce((t, f) => t + f.got, 0);
        const total = [...p.files.values()].reduce((t, f) => t + Math.max(f.total, f.got), 0);
        if (p.t1 >= 0) {
          state = "done";
          value = `${mb(total)} MB · ${sec(p.t1 - p.t0)} s`;
        } else if (p.t0 >= 0) {
          state = "busy";
          value = total > 0 && [...p.files.values()].every((f) => f.total > 0 || f.done) ? `${mb(got)} of ${mb(total)} MB` : `${mb(got)} MB`;
        } else {
          value = "waiting";
        }
      } else if (p.t1 >= 0) {
        state = "done";
        value = `${sec(p.t1 - p.t0)} s`;
      } else if (p.t0 >= 0) {
        state = "busy";
        busyStep = true;
        value = `${sec(now - p.t0)} s`;
      }
      rows.push(`<li class="${state}${this.later.has(key) ? " later" : ""}"><span class="l">${p.label}</span><span class="v">${value}</span></li>`);
    }
    const list = root.querySelector("ul");
    const html = rows.join("");
    if (list && list.innerHTML !== html) list.innerHTML = html;

    // the line under the bar: the bytes, the speed and the time left; then the wait as a whole
    const dl = this.downloads();
    let got = 0;
    let total = 0;
    let open = false;
    for (const p of dl) {
      for (const f of p.files.values()) {
        got += f.got;
        total += Math.max(f.total, f.got);
        if (!f.done) open = true;
      }
      if (p.files.size === 0) open = true;
    }
    let sum = "";
    if (this.failed) return;
    if (this.finished) {
      sum = `Ready in ${sec(this.readyAt)} s`;
    } else if (open && this.firstAsk >= 0) {
      // the speed over the last 1.5 s once there is that much, before then since the first bytes came (not since
      // the first ask: the connection's start would make the first guesses of the time left far too long)
      this.recent.push([now, got]);
      while (this.recent.length > 2 && now - this.recent[0][0] > 1500) this.recent.shift();
      const [ta, ga] = this.recent[0];
      const rate = now - ta >= 500 ? (got - ga) / (now - ta) : this.firstByte >= 0 ? got / Math.max(now - this.firstByte, 1) : 0; // bytes a ms
      sum = total > 0 ? `${mb(got)} of ${mb(total)} MB` : `${mb(got)} MB`;
      if (this.firstByte >= 0 && now - this.firstByte > 300 && rate > 0) {
        sum += ` · ${(rate / 1000).toFixed(rate > 1000 ? 1 : 2)} MB/s`;
        if (total > got && now - this.firstByte > 700) sum += ` · about ${sec((total - got) / rate)} s to go`;
      }
    } else if (this.firstAsk >= 0) {
      const last = Math.max(...dl.map((p) => p.t1));
      sum = `${mb(got)} MB downloaded in ${sec(last - this.firstAsk)} s · ${sec(now)} s so far`;
    } else {
      sum = "Starting";
    }
    const sumEl = root.querySelector(".sum");
    if (sumEl && sumEl.textContent !== sum) sumEl.textContent = sum;
    const f = this.fraction();
    const box = root.querySelector<HTMLElement>(".bar");
    const bar = root.querySelector<HTMLElement>(".bar i");
    if (box && bar) {
      box.classList.toggle("indet", f < 0);
      if (f >= 0) {
        bar.style.width = `${(f * 100).toFixed(1)}%`;
        box.setAttribute("aria-valuenow", String(Math.round(f * 100)));
      }
    }
    // a running step's clock keeps going between other changes
    if ((busyStep || open) && !this.finished && !this.ticking) {
      this.ticking = true;
      window.setTimeout(() => {
        this.ticking = false;
        this.schedule();
      }, 100);
    }
  }
}

export const loader = new Loader();
// for checks/loading.mjs, which watches it before the page's own hooks exist
(window as unknown as { __loading: () => ReturnType<Loader["timeline"]> }).__loading = () => loader.timeline();
