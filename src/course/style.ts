// The course's look (?learn): dark glass cards over the block. Injected
// once by course.ts, so the research page's own style sheet is left as it is.
export const COURSE_CSS = `
body.learn #title, body.learn #readout, body.learn #panel, body.learn #card { display: none !important; }
#course { position: fixed; inset: 0; pointer-events: none; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #e8eef5; }
#course button { font: inherit; color: inherit; }
#course .glass { background: rgba(10, 18, 28, 0.86); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3); }
#course .c-shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8, 14, 22, 0.55), rgba(8, 14, 22, 0) 34%),
  linear-gradient(180deg, rgba(8, 14, 22, 0.5), rgba(8, 14, 22, 0) 120px); }
#course .c-top { position: absolute; left: 0; right: 0; top: 0; height: 58px; display: flex; align-items: center; gap: 12px; padding: 0 20px; pointer-events: none; z-index: 2; }
#course .c-top.c-over { pointer-events: auto; background: rgba(10, 18, 28, 0.86); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
#course .c-brand { display: flex; align-items: center; gap: 10px; white-space: nowrap; }
#course .c-brand b { font-size: 16px; font-weight: 680; letter-spacing: 0.2px; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6); }
#course .c-chip { font-size: 11.5px; font-weight: 650; letter-spacing: 0.4px; text-transform: uppercase; color: #0d1520; background: #8fc1ff; border-radius: 999px; padding: 2px 9px; }
#course .c-steps { margin: 0 auto; display: flex; gap: 4px; padding: 5px 8px; border-radius: 999px; pointer-events: auto; }
#course .c-steps button { border: 0; background: none; font-size: 12px; font-weight: 620; color: #9fb3c8; padding: 4px 10px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
#course .c-steps button.done { color: #cfe0f0; }
#course .c-steps button.done::before { content: "✓ "; color: #8fc1ff; }
#course .c-steps button.on { background: #8fc1ff; color: #0d1520; }
#course .c-steps button:disabled { cursor: default; opacity: 0.55; }
#course .c-dots .c-steps { padding: 4px; gap: 0; }
#course .c-dots .c-steps button { font-size: 0; padding: 0; width: 18px; height: 18px; }
#course .c-dots .c-steps button::after { content: ""; display: block; width: 7px; height: 7px; margin: auto; border-radius: 50%; background: rgba(255, 255, 255, 0.35); }
#course .c-dots .c-steps button.done::before { content: none; }
#course .c-dots .c-steps button.done::after { background: #cfe0f0; }
#course .c-dots .c-steps button.on::after { background: #0d1520; }
#course .c-bare .c-brand { display: none; }
#course .c-top.c-tight { gap: 6px; padding: 0 8px; }
#course .c-top.c-tight .c-topr { gap: 4px; }
#course .c-gloss { position: fixed; inset: auto; top: 64px; right: 20px; margin: 0; width: 360px; max-height: min(70vh, 560px); padding: 0;
  overflow: hidden; color: #e8eef5; background: rgba(10, 18, 28, 0.94); pointer-events: auto; flex-direction: column; }
#course .c-gloss:popover-open { display: flex; }
#course .c-gloss-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 10px 9px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
#course .c-gloss-h b { font-size: 15px; font-weight: 700; }
#course .c-gloss-x { width: 28px; height: 28px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.13); background: rgba(10, 18, 28, 0.75); cursor: pointer; font-size: 12px; line-height: 1; }
#course .c-gloss-x:hover { border-color: rgba(143, 193, 255, 0.6); }
#course .c-gloss-list { overflow-y: auto; overscroll-behavior: contain; padding: 2px 16px 14px; }
#course .c-gloss-list h3 { margin: 12px 0 0; font-size: 11px; letter-spacing: 0.6px; text-transform: uppercase; color: #8fc1ff; font-weight: 700; }
#course .c-gloss-list dl { margin: 0; }
#course .c-ge { margin: 3px -8px 0; padding: 6px 8px 7px; border-radius: 8px; }
#course .c-ge.on { background: rgba(143, 193, 255, 0.14); box-shadow: inset 3px 0 0 #8fc1ff; }
#course .c-gloss-list dt { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 13.5px; font-weight: 680; }
#course .c-gloss-list dd { margin: 2px 0 0; font-size: 13px; line-height: 1.45; color: #c9d6e2; }
#course .c-gl { flex: none; font-size: 11px; font-weight: 600; color: #8a9cb0; }
#course .c-term { -webkit-appearance: none; appearance: none; display: inline; font: inherit; line-height: inherit; color: inherit; background: none; border: 0; border-radius: 0; padding: 0; margin: 0;
  vertical-align: baseline; cursor: help; text-decoration: underline dotted rgba(159, 208, 255, 0.8); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
#course .c-term:hover { color: #cfe6ff; text-decoration-color: #9fd0ff; }
#course .c-topr { display: flex; gap: 8px; pointer-events: auto; }
#course .c-steps[hidden] + .c-topr { margin-left: auto; }
#course .c-btn-s { font-size: 12.5px; padding: 5px 11px; border-radius: 8px; background: rgba(10, 18, 28, 0.75); border: 1px solid rgba(255, 255, 255, 0.13); cursor: pointer; }
#course .c-btn-s:hover { border-color: rgba(143, 193, 255, 0.6); }
#course .c-units { display: flex; border-radius: 8px; background: rgba(10, 18, 28, 0.75); border: 1px solid rgba(255, 255, 255, 0.13); overflow: hidden; }
#course .c-units button { font-size: 12.5px; padding: 5px 10px; background: none; border: 0; color: #9fb3c8; cursor: pointer; }
#course .c-units button + button { border-left: 1px solid rgba(255, 255, 255, 0.13); }
#course .c-units button:hover { color: #e3ecf4; }
#course .c-units button[aria-pressed="true"] { background: rgba(143, 193, 255, 0.22); color: #f2f7fc; font-weight: 650; }
#course .c-card { position: absolute; left: 20px; top: 64px; width: 392px; max-height: calc(100% - 84px); overflow: auto; padding: 20px 20px 16px; pointer-events: auto; }
#course .c-eyebrow { font-size: 11.5px; letter-spacing: 0.6px; text-transform: uppercase; color: #9fb3c8; font-weight: 650; margin-bottom: 6px; }
#course .c-card h2 { margin: 0 0 10px; font-size: 25px; line-height: 1.18; font-weight: 690; letter-spacing: -0.2px; }
#course .c-card p { margin: 0 0 10px; font-size: 14.6px; line-height: 1.52; color: #dde6ef; }
#course .c-card p.lead { font-size: 15.1px; color: #e8eef5; }
#course .c-q { font-size: 15.4px; font-weight: 650; margin: 14px 0 8px; color: #fff; }
#course .c-choices { display: grid; gap: 7px; margin: 8px 0 12px; }
#course .c-choice { display: flex; gap: 10px; align-items: flex-start; width: 100%; text-align: left; padding: 9px 11px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); font-size: 14px; line-height: 1.4; cursor: pointer; }
#course .c-choice:hover:not(:disabled) { border-color: rgba(143, 193, 255, 0.6); }
#course .c-choice:disabled { cursor: default; }
#course .c-choice .l { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: rgba(255, 255, 255, 0.1); color: #cfe0f0; margin-top: -1px; }
#course .c-choice small { display: block; color: #b9c8d7; font-size: 12.8px; margin-top: 3px; }
#course .c-choice.picked { border-color: #8fc1ff; background: rgba(143, 193, 255, 0.12); }
#course .c-choice.right { border-color: #ffd27a; background: rgba(255, 210, 122, 0.1); }
#course .c-choice.right .l { background: #ffd27a; color: #0d1520; }
#course .c-choice.wrong { opacity: 0.8; }
#course .c-choice.wrong .l { background: rgba(255, 255, 255, 0.06); color: #8b9bab; }
#course .c-parts { display: grid; gap: 7px; margin: 10px 0 12px; }
#course .c-part { display: block; width: 100%; text-align: left; padding: 9px 12px; border-radius: 10px; background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.12); cursor: pointer; }
#course .c-part b { font-size: 14.4px; }
#course .c-part b::after { content: " ›"; color: #8fc1ff; }
#course .c-part.seen b::after { content: " ✓"; }
#course .c-part span { display: none; margin-top: 4px; font-size: 13.6px; line-height: 1.5; color: #dde6ef; }
#course .c-part.on { border-color: #ffd27a; background: rgba(255, 210, 122, 0.09); }
#course .c-part.on span { display: block; }
#course .c-part.still { cursor: default; border-color: rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.05); }
#course .c-part.still b::after { content: none; }
#course .c-part.still span { display: block; }
#course .c-card a { color: #9fd0ff; text-underline-offset: 2px; }
#course .c-card a:hover { color: #c4e3ff; }
#course .c-primary { display: inline-flex; align-items: center; gap: 8px; font-size: 14.5px; font-weight: 680; color: #0d1520 !important; background: #8fc1ff;
  border: 0; border-radius: 10px; padding: 10px 16px; cursor: pointer; }
#course .c-primary:disabled { background: rgba(143, 193, 255, 0.28); color: rgba(13, 21, 32, 0.6) !important; cursor: default; }
#course .c-link { border: 0; background: none; color: #cfe0f0; font-weight: 620; font-size: 13px; cursor: pointer; padding: 6px 0; }
#course .c-nav { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; }
#course .c-result { border-left: 3px solid #ffd27a; background: rgba(255, 210, 122, 0.08); padding: 9px 12px; border-radius: 0 8px 8px 0; margin: 0 0 12px; font-size: 14.2px; line-height: 1.5; color: #f3ecd9; }
#course .c-remember { margin: 12px 0 10px; padding-top: 11px; border-top: 1px solid rgba(255, 255, 255, 0.1); }
#course .c-k { display: block; font-size: 11px; letter-spacing: 0.6px; text-transform: uppercase; font-weight: 680; margin-bottom: 3px; color: #8fc1ff; }
#course .c-remember div { font-size: 14.6px; font-weight: 640; line-height: 1.45; }
#course .c-field { font-size: 13.8px; line-height: 1.5; color: #e3ecf4; background: rgba(127, 201, 127, 0.09); border: 1px solid rgba(127, 201, 127, 0.32); border-radius: 9px; padding: 9px 11px; margin: 4px 0 12px; }
#course .c-field .c-k { color: #9fd89f; }
#course .c-feedback { font-size: 13.8px; line-height: 1.5; background: rgba(143, 193, 255, 0.1); border: 1px solid rgba(143, 193, 255, 0.35); border-radius: 9px; padding: 9px 11px; margin: 0 0 12px; }
#course .c-hint { font-size: 12.5px; color: #9fb3c8; margin: 0 0 10px; }
#course .c-q2 { font-size: 14px; font-weight: 650; margin: 12px 0 6px; color: #fff; }
#course .c-fc { font-size: 12.8px; color: #b6c5d4; margin: 0 0 4px; }
#course .c-togs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; }
#course .c-tog { font-size: 13px; padding: 6px 11px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.04); cursor: pointer; text-align: left; }
#course .c-tog:hover:not(:disabled) { border-color: rgba(143, 193, 255, 0.6); }
#course .c-tog[aria-pressed="true"] { background: rgba(143, 193, 255, 0.22); border-color: #8fc1ff; color: #f2f7fc; font-weight: 650; }
#course .c-tog:disabled { cursor: default; }
#course .c-tog.right { border-color: #ffd27a; box-shadow: inset 0 0 0 1px #ffd27a; color: #fff3d6; }
#course .c-tog.wrong { opacity: 0.6; }
#course .c-fcast { border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 10px; padding: 10px 12px 9px; margin: 10px 0 12px; background: rgba(255, 255, 255, 0.03); }
#course .c-fhead { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
#course .c-made { font-size: 10.5px; font-weight: 750; letter-spacing: 0.4px; text-transform: uppercase; background: #ffd27a; color: #0d1520; border-radius: 4px; padding: 1px 6px; }
#course .c-prob { display: grid; grid-template-columns: 80px 1fr; gap: 10px; align-items: start; padding: 8px 0 6px; border-top: 1px solid rgba(255, 255, 255, 0.07); }
#course .c-prob small { display: block; color: #9fb3c8; font-size: 12px; margin-top: 1px; }
#course .c-prob p { margin: 4px 0 0; font-size: 13px; line-height: 1.45; }
#course .c-whys { margin: 10px 0 4px; padding: 0 0 0 18px; font-size: 13.4px; line-height: 1.45; color: #c9d6e2; }
#course .c-whys li { margin: 0 0 5px; }
#course .c-whys li.right::marker { color: #ffd27a; }
#course .c-weeks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 10px 0 12px; }
#course .c-week { display: flex; flex-direction: column; gap: 3px; text-align: left; padding: 10px 10px 9px; border-radius: 11px; min-height: 124px;
  background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); cursor: pointer; }
#course .c-week:hover:not(:disabled) { border-color: rgba(143, 193, 255, 0.6); }
#course .c-week:disabled { cursor: default; opacity: 0.55; }
#course .c-week svg { width: 32px; height: 32px; flex: none; margin-bottom: 2px; }
#course .c-week b { font-size: 13.8px; line-height: 1.25; }
#course .c-week small { font-size: 11.8px; color: #b9c8d7; line-height: 1.35; }
#course .c-week .c-got { margin-top: auto; padding-top: 4px; font-size: 11.8px; font-weight: 680; color: #ffe2a6; }
#course .c-week.tried { border-color: rgba(255, 210, 122, 0.45); }
#course .c-wk-head { display: flex; gap: 10px; align-items: center; margin: 2px 0 10px; }
#course .c-wk-head svg { width: 38px; height: 38px; flex: none; }
#course .c-wk-head b { display: block; font-size: 15px; }
#course .c-wk-head small { display: block; font-size: 12.5px; color: #b9c8d7; }
#course .c-ico { display: inline-block; width: 18px; height: 18px; vertical-align: -4px; margin-right: 6px; }
#course .c-ico svg { width: 18px; height: 18px; }
#course .c-panel { position: absolute; right: 20px; top: 64px; width: 340px; padding: 14px 14px 12px; pointer-events: auto; }
#course .c-panel h3 { margin: 0; font-size: 14px; font-weight: 680; }
#course .c-panel .sub { font-size: 12px; color: #9fb3c8; margin: 2px 0 8px; }
#course .c-legend { display: flex; flex-wrap: wrap; gap: 5px 11px; font-size: 11.5px; color: #b9c7d5; margin-top: 6px; }
#course .c-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; border: 1px solid rgba(255, 255, 255, 0.25); }
#course svg.c-marks { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#course .c-tag { position: absolute; left: 0; top: 0; white-space: nowrap; font-size: 12.6px; font-weight: 650; padding: 4px 9px; border-radius: 7px;
  background: rgba(10, 18, 28, 0.88); color: #e8eef5; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14); }
#course .c-tag.on { color: #ffe2a6; box-shadow: 0 0 0 1px #ffd27a; }
#course .c-sketch { position: absolute; display: none; padding: 14px 16px 10px; pointer-events: none; }
#course .c-sketch.on { display: block; }
#course .c-sketch .c-drawn { font-size: 10.5px; letter-spacing: 0.5px; text-transform: uppercase; font-weight: 750; color: #0d1520; background: #ffd27a; border-radius: 4px; padding: 1px 6px; }
#course .c-map { position: absolute; inset: 0; overflow: auto; pointer-events: auto; background: linear-gradient(180deg, rgba(8, 14, 22, 0.55), rgba(8, 14, 22, 0.94) 38%); }
#course .c-map[hidden] { display: none; }
#course .c-map-in { max-width: 1240px; margin: 0 auto; padding: 66px 24px 40px; }
#course .c-map h1 { margin: 0; font-size: 34px; font-weight: 720; letter-spacing: -0.4px; line-height: 1.12; }
#course .c-map .c-lead { font-size: 15px; color: #c3d0dd; margin: 8px 0 0; max-width: 760px; }
#course .c-go { margin: 18px 0 8px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
#course .c-unit { display: grid; grid-template-columns: 200px 1fr; gap: 16px; margin-top: 22px; }
#course .c-unit h2 { margin: 3px 0 0; font-size: 17px; font-weight: 700; line-height: 1.25; }
#course .c-unit .c-um { font-size: 11.5px; letter-spacing: 0.6px; text-transform: uppercase; color: #9fb3c8; font-weight: 650; }
#course .c-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
#course .c-lc { position: relative; display: block; text-align: left; padding: 0; overflow: hidden; border-radius: 12px; cursor: pointer; }
#course a.c-lc { color: inherit; text-decoration: none; }
#course a.c-lc:hover { box-shadow: 0 0 0 1px rgba(143, 193, 255, 0.6), 0 10px 30px rgba(0, 0, 0, 0.3); }
#course .c-lc .c-ld { display: block; padding: 0 10px 10px; margin-top: -3px; font-size: 12.5px; line-height: 1.4; color: #9fb3c8; }
#course .c-lc:disabled { cursor: default; }
#course .c-lc img { display: block; width: 100%; height: 96px; object-fit: cover; }
#course .c-lc:disabled img { filter: saturate(0.5) brightness(0.6); }
#course .c-lc .c-lt { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px 9px; font-size: 13.4px; font-weight: 650; line-height: 1.3; }
#course .c-lc .c-lt small { font-size: 11.5px; font-weight: 500; color: #9fb3c8; white-space: nowrap; }
#course .c-lc .c-badge { position: absolute; left: 8px; top: 8px; font-size: 10.5px; font-weight: 750; letter-spacing: 0.3px; text-transform: uppercase; border-radius: 4px; padding: 1px 6px; }
#course .c-badge.short { background: #ffd27a; color: #0d1520; }
#course .c-badge.todo { background: rgba(10, 18, 28, 0.8); color: #b9c8d7; left: auto; right: 8px; }
#course .c-badge.done { background: #8fc1ff; color: #0d1520; left: auto; right: 8px; }
#course .c-lc.on { box-shadow: 0 0 0 2px #8fc1ff, 0 10px 30px rgba(0, 0, 0, 0.3); }
#course .c-foot { margin-top: 26px; font-size: 12.5px; color: #9fb3c8; }
#course :focus-visible { outline: 2px solid #ffd27a; outline-offset: 2px; }
#course .c-short { display: none; }
#course [hidden] { display: none !important; }
@media (max-width: 700px) {
  #course .c-shade { background: linear-gradient(180deg, rgba(8, 14, 22, 0.5), rgba(8, 14, 22, 0) 90px); }
  #course .c-top { height: 48px; padding: 0 12px; }
  #course .c-brand b { font-size: 14px; }
  #course .c-brand .c-chip { display: none; }
  #course .c-long { display: none; }
  #course .c-short { display: inline; }
  #course .c-topr .c-btn-s { font-size: 11.5px; padding: 4px 8px; }
  #course .c-topr { gap: 6px; }
  #course .c-units button { font-size: 11.5px; padding: 4px 7px; }
  #course .c-card { left: 0; right: 0; top: auto; bottom: 0; width: auto; max-height: 56%; border-radius: 18px 18px 0 0; padding: 14px 16px 16px; }
  #course .c-card h2 { font-size: 21px; }
  #course .c-week { min-height: 0; padding: 8px 9px 8px; }
  #course .c-week svg { width: 24px; height: 24px; }
  #course .c-panel { display: none; }
  #course .c-gloss { top: 54px; left: 8px; right: 8px; width: auto; max-height: min(46vh, 420px); }
  #course .c-map-in { padding: 56px 14px 30px; }
  #course .c-map h1 { font-size: 26px; }
  #course .c-unit { grid-template-columns: 1fr; gap: 8px; }
  #course .c-cards { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
}
`;
