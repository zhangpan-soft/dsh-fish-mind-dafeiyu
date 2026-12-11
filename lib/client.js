/**
 * dsh-fish-mind —— 客户端半边：左侧栏「记忆星图」面板。
 *
 * 宿主契约（照 dsh-fish-soul 的写法）：window.__ModuleLoader__.load({ id, factory })，
 * exports.apply / inject；inject: ["slots"]。不依赖构建，直接给宿主加载。
 *
 * 面板不 iframe、不引外部库：自己 fetch /api/fish-mind/graph，画在一张 canvas 上。
 */
window.__ModuleLoader__.load({
  id: "dsh-fish-mind-dafeiyu",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const h = react.createElement;
    const inject = ["slots"];
    const PLUGIN_ID = "dsh-fish-mind-dafeiyu";
    const API = "/api/fish-star";

    const COLOR = { person: "#7dd3fc", fact: "#a5b4fc", event: "#fbbf24", feeling: "#fb7185", topic: "#5eead4" };
    const KIND_CN = { fact: "事实", event: "事件", feeling: "感受" };
    const hexA = (hex, a) => {
      const v = String(hex).replace("#", "");
      const r = parseInt(v.slice(0, 2), 16), g = parseInt(v.slice(2, 4), 16), b = parseInt(v.slice(4, 6), 16);
      return "rgba(" + r + "," + g + "," + b + "," + a + ")";
    };

    const CSS = `
      .fm-root { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 320px;
        background: radial-gradient(900px 600px at 75% -10%, #12203a 0%, #070b14 55%, #04060b 100%);
        color: #e8eefc; font: 13px/1.5 "PingFang SC","Microsoft YaHei",system-ui,sans-serif; overflow: hidden; }
      .fm-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px 8px; flex: none; }
      .fm-title { font-size: 13px; letter-spacing: .12em; font-weight: 600; }
      .fm-title span { color: #7dd3fc; }
      .fm-search { margin-left: auto; width: 180px; padding: 6px 10px; border-radius: 999px;
        border: 1px solid rgba(126,160,220,.18); background: rgba(10,16,28,.8); color: inherit; outline: none; font-size: 12px; }
      .fm-search:focus { border-color: rgba(125,211,252,.5); }
      .fm-canvas-wrap { position: relative; flex: 1 1 auto; min-height: 0; }
      .fm-canvas { display: block; width: 100%; height: 100%; cursor: grab; }
      .fm-canvas.dragging { cursor: grabbing; }
      .fm-empty { position: absolute; inset: 0; display: grid; place-items: center; text-align: center;
        color: #8091b5; font-size: 12.5px; line-height: 2; pointer-events: none; padding: 24px; }
      .fm-empty b { color: #e8eefc; font-weight: 600; display: block; margin-bottom: 2px; }
      .fm-detail { position: absolute; right: 10px; top: 10px; width: min(260px, 72%); max-height: calc(100% - 20px);
        overflow: auto; background: rgba(14,22,38,.92); border: 1px solid rgba(126,160,220,.18);
        border-radius: 12px; padding: 12px 14px; backdrop-filter: blur(10px); }
      .fm-detail .k { font-size: 10px; letter-spacing: .16em; color: #8091b5; text-transform: uppercase; }
      .fm-detail h3 { margin: 5px 0 8px; font-size: 13px; font-weight: 600; line-height: 1.5; word-break: break-word; }
      .fm-detail .body { font-size: 12px; color: #c8d5ee; white-space: pre-wrap; word-break: break-word; }
      .fm-detail .tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 8px 0; }
      .fm-detail .tag { font-size: 10px; color: #8091b5; border: 1px solid rgba(126,160,220,.18); border-radius: 999px; padding: 1px 7px; }
      .fm-detail .x { position: absolute; right: 8px; top: 6px; border: 0; background: none; color: #8091b5; font-size: 16px; cursor: pointer; }
      .fm-foot { display: flex; gap: 14px; padding: 6px 14px 10px; color: #8091b5; font-size: 11px; flex: none; flex-wrap: wrap; }
      .fm-foot b { color: #e8eefc; font-weight: 600; margin-right: 3px; }
      .fm-legend { margin-left: auto; display: flex; gap: 10px; }
      .fm-legend i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; }
      .fm-err { color: #fca5a5; font-size: 12px; padding: 10px 14px; }
      .fm-note { margin-top: 10px; border-top: 1px solid rgba(126,160,220,.16); padding-top: 8px; }
      .fm-note textarea { width: 100%; box-sizing: border-box; resize: vertical; min-height: 56px; padding: 6px 8px;
        border-radius: 8px; border: 1px solid rgba(126,160,220,.22); background: rgba(8,12,22,.85);
        color: #e8eefc; font: 12px/1.5 inherit; outline: none; }
      .fm-note textarea:focus { border-color: rgba(125,211,252,.5); }
      .fm-note-row { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
      .fm-note-row button { padding: 3px 12px; border-radius: 999px; border: 1px solid rgba(126,160,220,.28);
        background: rgba(125,211,252,.14); color: #e8eefc; font-size: 12px; cursor: pointer; }
      .fm-note-msg { font-size: 11px; color: #8091b5; }
      @media (max-width: 470px) {
        .fm-head { gap: 8px; padding: 9px 12px 6px; }
        .fm-title { font-size: 12px; letter-spacing: .08em; }
        .fm-search { width: 124px; }
        .fm-legend { display: none; }
        .fm-foot { gap: 10px; padding: 5px 12px 8px; }
      }
    `;

    function NoteBox(props) {
      const [v, setV] = react.useState("");
      const [msg, setMsg] = react.useState("");
      const save = async () => {
        const text = String(v || "").trim();
        if (!text) { setMsg("写点什么再记吧"); return; }
        setMsg("保存中…");
        try {
          const r = await fetch(API + "/note", { method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ uid: props.uid, text }) });
          const j = await r.json().catch(() => ({}));
          if (j && j.ok) { setMsg("记下了"); setV(""); } else setMsg("失败：" + (j.error || "未知"));
        } catch (e) { setMsg("失败：" + (e && e.message ? e.message : e)); }
      };
      return h("div", { className: "fm-note" },
        h("div", { className: "k" }, "给 TA 写一条备注"),
        h("textarea", { value: v, rows: 3, placeholder: "比如：喜欢猫，说话客气，别硬开玩笑",
          onChange: (e) => setV(e.target.value) }),
        h("div", { className: "fm-note-row" },
          h("button", { onClick: save }, "记下"),
          msg ? h("span", { className: "fm-note-msg" }, msg) : null));
    }

    function StarMapPanel() {
      const hostRef = react.useRef(null);
      const canvasRef = react.useRef(null);
      const engineRef = react.useRef(null);
      const [detail, setDetail] = react.useState(null);
      const [stats, setStats] = react.useState(null);
      const [empty, setEmpty] = react.useState(false);
      const [err, setErr] = react.useState("");
      const [query, setQuery] = react.useState("");

      react.useEffect(() => {
        const host = hostRef.current;
        const canvas = canvasRef.current;
        if (!host || !canvas) return;
        const ctx = canvas.getContext("2d");
        const E = {
          nodes: [], edges: [], byId: new Map(),
          view: { x: 0, y: 0, k: 1 }, hover: null, drag: null, selected: null, query: "",
          W: 0, H: 0, dpr: 1, dead: false, raf: 0, needs: true,
        };
        engineRef.current = E;

        const resize = () => {
          E.dpr = Math.min(2, window.devicePixelRatio || 1);
          E.W = host.clientWidth || 320; E.H = host.clientHeight || 320;
          canvas.width = Math.round(E.W * E.dpr); canvas.height = Math.round(E.H * E.dpr);
          ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
          E.needs = true;
        };

        const fit = () => {
          if (!E.nodes.length) return;
          let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
          for (const n of E.nodes) { a = Math.min(a, n.x); c = Math.max(c, n.x); b = Math.min(b, n.y); d = Math.max(d, n.y); }
          const pad = 60;
          const kx = (E.W - pad * 2) / Math.max(1, c - a);
          const ky = (E.H - pad * 2) / Math.max(1, d - b);
          const k = Math.max(0.2, Math.min(1.6, Math.min(kx, ky)));
          E.view = { k, x: E.W / 2 - ((a + c) / 2) * k, y: E.H / 2 - ((b + d) / 2) * k };
        };

        const simulate = (iters) => {
          const { nodes, edges, byId } = E;
          for (let it = 0; it < iters; it++) {
            const alpha = 1 - it / iters;
            for (let i = 0; i < nodes.length; i++) {
              const A = nodes[i];
              for (let j = i + 1; j < nodes.length; j++) {
                const B = nodes[j];
                let dx = B.x - A.x, dy = B.y - A.y;
                let d2 = dx * dx + dy * dy;
                if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
                if (d2 > 250000) continue;
                const dd = Math.sqrt(d2), rep = 3600 / d2, ux = dx / dd, uy = dy / dd;
                A.vx -= ux * rep; A.vy -= uy * rep; B.vx += ux * rep; B.vy += uy * rep;
              }
            }
            for (const e of edges) {
              const A = byId.get(e.source), B = byId.get(e.target);
              if (!A || !B) continue;
              const dx = B.x - A.x, dy = B.y - A.y, dd = Math.max(1, Math.hypot(dx, dy));
              const f = (dd - 108) * 0.014, ux = dx / dd, uy = dy / dd;
              A.vx += ux * f; A.vy += uy * f; B.vx -= ux * f; B.vy -= uy * f;
            }
            for (const n of nodes) {
              n.vx -= n.x * 0.0004 * alpha; n.vy -= n.y * 0.0004 * alpha;
              n.vx *= 0.88; n.vy *= 0.88;
              n.x += Math.max(-14, Math.min(14, n.vx)); n.y += Math.max(-14, Math.min(14, n.vy));
            }
          }
        };

        const toScreen = (n) => ({ x: n.x * E.view.k + E.view.x, y: n.y * E.view.k + E.view.y });

        const draw = () => {
          ctx.clearRect(0, 0, E.W, E.H);
          ctx.save();
          for (let i = 0; i < 90; i++) {
            const sx = ((i * 733) % 1000) / 1000 * E.W, sy = ((i * 977) % 1000) / 1000 * E.H;
            ctx.fillStyle = i % 7 === 0 ? "rgba(160,190,255,.32)" : "rgba(120,150,210,.14)";
            ctx.fillRect(sx, sy, 1.2, 1.2);
          }
          ctx.restore();
          if (E.empty) return;

          const k = E.view.k;
          for (const e of E.edges) {
            const A = E.byId.get(e.source), B = E.byId.get(e.target);
            if (!A || !B) continue;
            const p = toScreen(A), q = toScreen(B);
            const hot = E.selected && (e.source === E.selected.id || e.target === E.selected.id);
            ctx.strokeStyle = hot ? "rgba(125,211,252,.55)" : "rgba(120,155,220,.13)";
            ctx.lineWidth = hot ? 1.5 : 1;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }

          const q = E.query.trim().toLowerCase();
          for (const n of E.nodes) {
            const p = toScreen(n);
            if (p.x < -60 || p.x > E.W + 60 || p.y < -60 || p.y > E.H + 60) continue;
            const base = COLOR[n.kind] || "#a5b4fc";
            const r = Math.max(1.6, (n.kind === "person" ? 7 : n.kind === "topic" ? 4.2 : 5) * Math.min(2, k));
            const matched = q !== "" && String(n.label || "").toLowerCase().includes(q);
            const isSel = E.selected && E.selected.id === n.id;
            const glow = isSel ? 24 : matched ? 18 : (n.kind === "person" ? 15 : 8);
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r + glow);
            g.addColorStop(0, base); g.addColorStop(0.35, hexA(base, .5)); g.addColorStop(1, hexA(base, 0));
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(p.x, p.y, r + glow, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = base;
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
            if (n.kind === "person") { ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1; ctx.stroke(); }

            const show = n.kind === "person" || isSel || E.hover === n || matched
              || (n.kind === "topic" && k > 0.65) || (n.kind !== "topic" && k > 1.3);
            if (show) {
              const text = String(n.label || n.id).slice(0, n.kind === "person" ? 14 : 16);
              ctx.font = (n.kind === "person" ? "600 12px" : "10px") + ' "PingFang SC","Microsoft YaHei",sans-serif';
              ctx.textAlign = "center";
              ctx.fillStyle = isSel || matched ? "#f2f7ff" : "rgba(200,214,238,.82)";
              ctx.fillText(text, p.x, p.y + r + 13);
            }
          }
        };

        const loop = () => {
          if (E.dead) return;
          if (E.needs) { E.needs = false; draw(); }
          E.raf = requestAnimationFrame(loop);
        };

        const hit = (ev) => {
          const rect = canvas.getBoundingClientRect();
          const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
          let best = null, bestD = 18;
          for (const n of E.nodes) {
            const p = toScreen(n);
            const d = Math.hypot(p.x - mx, p.y - my);
            if (d < Math.max(10, n.kind === "person" ? 16 : 11) && d < bestD) { best = n; bestD = d; }
          }
          return best;
        };

        const onMove = (ev) => {
          if (E.drag) {
            const rect = canvas.getBoundingClientRect();
            E.drag.x = (ev.clientX - rect.left - E.view.x) / E.view.k;
            E.drag.y = (ev.clientY - rect.top - E.view.y) / E.view.k;
            E.needs = true; return;
          }
          const nh = hit(ev);
          if (nh !== E.hover) { E.hover = nh; E.needs = true; canvas.style.cursor = nh ? "pointer" : "grab"; }
        };
        const onDown = (ev) => { const nh = hit(ev); if (nh) { E.drag = nh; canvas.classList.add("dragging"); } };
        const onUp = () => { E.drag = null; canvas.classList.remove("dragging"); };
        const onClick = (ev) => {
          const nh = hit(ev);
          if (nh) { E.selected = nh; setDetail(nh); }
          else { E.selected = null; setDetail(null); }
          E.needs = true;
        };
        const onWheel = (ev) => {
          ev.preventDefault();
          const rect = canvas.getBoundingClientRect();
          const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
          const k2 = Math.max(0.2, Math.min(5, E.view.k * (ev.deltaY < 0 ? 1.12 : 0.89)));
          E.view.x = mx - (mx - E.view.x) * (k2 / E.view.k);
          E.view.y = my - (my - E.view.y) * (k2 / E.view.k);
          E.view.k = k2; E.needs = true;
        };

        canvas.addEventListener("mousemove", onMove);
        canvas.addEventListener("mousedown", onDown);
        window.addEventListener("mouseup", onUp);
        canvas.addEventListener("click", onClick);
        canvas.addEventListener("wheel", onWheel, { passive: false });
        const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { resize(); E.needs = true; }) : null;
        ro?.observe(host);

        resize();
        fetch(API + "/graph", { cache: "no-store" })
          .then((r) => r.json())
          .then((data) => {
            if (E.dead) return;
            const ns = (data.nodes || []).map((n, i) => ({
              ...n, x: Math.cos(i) * (90 + (i % 7) * 26), y: Math.sin(i) * (90 + (i % 7) * 26), vx: 0, vy: 0,
            }));
            E.nodes = ns;
            E.byId = new Map(ns.map((n) => [n.id, n]));
            E.edges = (data.edges || []).filter((e) => E.byId.has(e.source) && E.byId.has(e.target));
            E.empty = ns.length <= 1 && (data.stats?.memories ?? 0) === 0;
            simulate(420); fit();
            setStats(data.stats || null);
            setEmpty(E.empty);
            E.needs = true;
          })
          .catch((e) => setErr("星图没取到：" + (e?.message ?? e)));

        E.raf = requestAnimationFrame(loop);
        return () => {
          E.dead = true;
          cancelAnimationFrame(E.raf);
          canvas.removeEventListener("mousemove", onMove);
          canvas.removeEventListener("mousedown", onDown);
          window.removeEventListener("mouseup", onUp);
          canvas.removeEventListener("click", onClick);
          canvas.removeEventListener("wheel", onWheel);
          ro?.disconnect();
        };
      }, []);

      react.useEffect(() => {
        const E = engineRef.current;
        if (E) { E.query = query; E.needs = true; }
      }, [query]);

      const d = detail;
      return h("div", { className: "fm-root" },
        h("div", { className: "fm-head" },
          h("div", { className: "fm-title" }, "大肥鱼的", h("span", null, "记忆星图")),
          h("input", {
            className: "fm-search", placeholder: "找一条记忆…", value: query,
            onChange: (e) => setQuery(e.target.value),
          })
        ),
        h("div", { className: "fm-canvas-wrap", ref: hostRef },
          h("canvas", { className: "fm-canvas", ref: canvasRef }),
          empty ? h("div", { className: "fm-empty" },
            h("div", null, h("b", null, "星图还是空的。"), "鱼还没跟谁聊过，记忆库里一条都没有。", h("br"), "等她聊起来，这里会一颗一颗亮起来。")) : null,
          d ? h("div", { className: "fm-detail" },
            h("button", { className: "x", onClick: () => { setDetail(null); const E = engineRef.current; if (E) { E.selected = null; E.needs = true; } } }, "×"),
            h("div", { className: "k" }, d.kind === "person" ? "人物" : d.kind === "topic" ? "话题" : "记忆"),
            h("h3", null, d.label || d.id),
            h("div", { className: "tags" },
              (d.kind === "person" ? ["人", d.stage ? "关系：" + d.stage : ""]
                : d.kind === "topic" ? ["话题", d.text]
                : [KIND_CN[d.kind] || "记忆", d.importance ? "重要度 " + d.importance : "", d.channel || ""])
                .filter(Boolean).map((t, i) => h("span", { className: "tag", key: i }, t))
            ),
            d.kind !== "topic" && d.at ? h("div", { className: "k" }, new Date(d.at).toLocaleString("zh-CN", { hour12: false })) : null,
            d.text ? h("div", { className: "body" }, d.text) : null,
            d.kind === "person" && d.uid ? h(NoteBox, { uid: d.uid, key: d.uid }) : null
          ) : null
        ),
        err ? h("div", { className: "fm-err" }, err) : null,
        h("div", { className: "fm-foot" },
          h("span", null, h("b", null, stats?.memories ?? 0), "条记忆"),
          h("span", null, h("b", null, stats?.people ?? 0), "个人"),
          h("span", null, h("b", null, stats?.topics ?? 0), "个话题"),
          h("span", { className: "fm-legend" },
            ["person", "fact", "event", "feeling", "topic"].map((k2) =>
              h("span", { key: k2 }, h("i", { style: { background: COLOR[k2] } }),
                k2 === "person" ? "人" : k2 === "topic" ? "话题" : KIND_CN[k2]))
          )
        ),
        h("style", null, CSS)
      );
    }

    function Icon({ size = 16 } = {}) {
      return h("svg", {
        width: size, height: size, viewBox: "0 0 24 24", fill: "none",
        stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round",
        "aria-hidden": true,
      },
        h("circle", { cx: 12, cy: 12, r: 2.2 }),
        h("circle", { cx: 4.5, cy: 7, r: 1.4 }),
        h("circle", { cx: 19.5, cy: 7.5, r: 1.4 }),
        h("circle", { cx: 5.5, cy: 18, r: 1.3 }),
        h("circle", { cx: 18.5, cy: 17.5, r: 1.5 }),
        h("path", { d: "M10.3 11 6 7.8M13.8 11.2 18 8.3M10.6 13.3 6.8 17M13.6 13.4 17.3 16.8" })
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.slots.inject("main", function* () {
        yield ctx.slots.register({ name: "main", key: PLUGIN_ID }, StarMapPanel);
        yield ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
          name: "sidebar.panellist", id: PLUGIN_ID, order: 21, label: () => "大肥鱼的记忆星图",
        }, Icon));
        yield () => {
          const layout = typeof ctx.get === "function" ? ctx.get("layout") : null;
          if (layout?.panelInfo?.getSnapshot()?.activePanelId === PLUGIN_ID) layout.selectPanel(null);
        };
      }), PLUGIN_ID + ": panel");
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
