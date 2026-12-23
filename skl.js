/* SK Logistics — shared behaviour: theme, menu, reveal, tracking, route map, WhatsApp quote */
(function () {
  "use strict";

  // Same Google Apps Script web app as before (one Sheet, one script).
  var APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzfB7BPCWzAJBpRWtIktsqB2gGAJk_RRQVgugkubhhtvKI6W-Dgm-s7ntZiYZ7XqUxa/exec";
  var WA_NUMBER = "918919855159";

  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- theme ---------- */
  var themeBtn = $("[data-theme-toggle]");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var root = document.documentElement;
      var cur = root.getAttribute("data-theme");
      if (!cur) cur = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      var next = cur === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("skl-theme", next); } catch (e) {}
    });
  }

  /* ---------- mobile menu ---------- */
  var menuBtn = $("[data-menu-btn]"), nav = $(".nav");
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    $all("a", nav).forEach(function (a) {
      a.addEventListener("click", function () { nav.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); });
    });
  }

  /* ---------- year + reveal ---------- */
  $all("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var revealEls = $all(".reveal");
  if (reduce || !("IntersectionObserver" in window)) {
    revealEls.forEach(function (el) { el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
    // Safety net: nothing stays hidden if the observer never fires.
    setTimeout(function () { revealEls.forEach(function (el) { el.classList.add("in"); }); }, 2500);
  }

  /* ---------- tracking ---------- */
  function jsonp(params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cb = "sklcb_" + Math.random().toString(36).slice(2);
      var s = document.createElement("script");
      var timer = setTimeout(function () { cleanup(); reject(new Error("timeout")); }, timeoutMs || 15000);
      function cleanup() { clearTimeout(timer); delete window[cb]; if (s.parentNode) s.parentNode.removeChild(s); }
      window[cb] = function (d) { cleanup(); resolve(d); };
      s.onerror = function () { cleanup(); reject(new Error("network")); };
      params.callback = cb;
      s.src = APPS_SCRIPT_URL + "?" + new URLSearchParams(params).toString();
      document.body.appendChild(s);
    });
  }

  function stageOf(status) {
    var s = String(status || "").toLowerCase();
    if (/rto|return|hold|delay|undeliver|exception|fail/.test(s)) return { n: 2, bad: true };
    if (s.indexOf("out for") > -1) return { n: 3 };
    if (/deliver/.test(s)) return { n: 4 };
    if (/transit|depart|arriv|custom|clear|scan|dispatch|sent|process|import|export|facility|received|picked|pick/.test(s)) return { n: 2 };
    return { n: 1 };
  }
  function pillClass(st) {
    if (st.bad) return "s-bad";
    return ["", "s-booked", "s-transit", "s-out", "s-done"][st.n];
  }
  function fmtTs(v) {
    if (!v) return "";
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
  }

  function renderResult(ref, data) {
    var s = data.shipment || {};
    var cps = (data.checkpoints || []).slice();
    var latest = cps.length ? cps[cps.length - 1] : null;
    var status = latest ? latest["Status"] : (s["Current Status"] || "Booked");
    var st = stageOf(status);
    var labels = ["Booked", "In transit", "Out for delivery", "Delivered"];
    var stepper = labels.map(function (l, i) {
      var cls = i + 1 < st.n ? "done" : (i + 1 === st.n ? (st.n === 4 ? "done now" : "now") : "");
      return '<div class="st ' + cls + '">' + l + "</div>";
    }).join("");

    var url = s["Carrier Tracking URL"], cName = s["Carrier Name"], cNo = s["Carrier Tracking Number"];
    var link = url ? '<a class="carrier-link" href="' + esc(url) + '" target="_blank" rel="noopener">Track directly with ' +
      esc(cName || "the carrier") + (cNo ? " · " + esc(cNo) : "") + " →</a>" : "";

    var tl = cps.length ? cps.slice().reverse().map(function (cp, i) {
      var meta = esc(cp["Location"] || "") + (cp["Note"] ? (cp["Location"] ? " — " : "") + esc(cp["Note"]) : "");
      return '<div class="tl' + (i === 0 ? " first" : "") + '"><div class="s">' + esc(cp["Status"]) + "</div>" +
        (meta ? '<div class="m">' + meta + "</div>" : "") + '<div class="t">' + esc(fmtTs(cp["Timestamp"])) + "</div></div>";
    }).join("") : '<div class="tl first"><div class="s">Booked</div><div class="m">Awaiting first scan</div></div>';

    function m(k, v) { return '<div><div class="k">' + k + '</div><div class="v">' + esc(v || "—") + "</div></div>"; }

    return '<div class="result-card"><div class="res-top">' +
      '<div class="res-head"><div class="res-ref"><div class="k">Reference</div><div class="v">' + esc(ref) + "</div></div>" +
      '<div class="pills"><span class="pill ' + pillClass(st) + '">' + esc(status) + "</span>" +
      (data.live ? '<span class="live"><i></i>Live from carrier</span>' : "") + "</div></div>" +
      '<div class="stepper" aria-label="Shipment progress">' + stepper + "</div>" +
      '<div class="meta">' + m("Receiver", s["Receiver Name"]) + m("Service", s["Service"]) + m("From", s["Origin"]) +
      m("To", s["Destination"]) + m("Expected delivery", s["Expected Delivery"]) + "</div>" + link + "</div>" +
      '<div class="timeline"><h4>Tracking history</h4>' + tl + "</div></div>";
  }

  function msg(title, body, extra) {
    return '<div class="msg"><h3>' + title + "</h3><p>" + body + "</p>" + (extra || "") + "</div>";
  }

  function track(ref, out, btn) {
    ref = String(ref || "").trim().toUpperCase();
    if (!ref) return Promise.resolve();
    out.hidden = false;
    out.innerHTML = '<div class="loading">Checking the network…</div>';
    if (btn) btn.disabled = true;
    return jsonp({ ref: ref }).then(function (data) {
      if (data && data.found) out.innerHTML = renderResult(ref, data);
      else out.innerHTML = msg("No shipment found",
        "We couldn't find a booking under <strong>" + esc(ref) + "</strong>. Check the number on your receipt, or call us and we will look it up.",
        '<a class="btn btn-red" href="tel:+918919855159">Call 89198 55159</a>');
    }).catch(function () {
      out.innerHTML = msg("Couldn't reach tracking", "Something went wrong fetching your shipment status. Please try again in a moment.",
        '<a class="btn btn-red" href="tel:+918919855159">Call 89198 55159</a>');
    }).then(function () { if (btn) btn.disabled = false; });
  }

  // Inline tracker: <form data-tracker> with an input[name=ref] and a sibling [data-tracker-out]
  $all("form[data-tracker]").forEach(function (form) {
    var input = $("input", form), btn = $("button", form);
    var out = $(form.getAttribute("data-tracker"));
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      track(input.value, out, btn).then(function () { if (out) out.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" }); });
    });
    var q = new URLSearchParams(location.search).get("ref");
    if (q && out) { input.value = q; track(q, out, btn); }
  });

  // Plain redirect form (home page hero): sends the number to the tracking page.
  $all("form[data-track-redirect]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("input", form).value.trim();
      if (!v) { $("input", form).focus(); return; }
      location.href = form.getAttribute("data-track-redirect") + "?ref=" + encodeURIComponent(v);
    });
  });

  /* ---------- WhatsApp quote ---------- */
  $all("form[data-quote]").forEach(function (form) {
    var dest = $("[name=dest]", form), wt = $("[name=weight]", form), nm = $("[name=name]", form);
    var send = $("[data-quote-send]", form), prev = $("[data-quote-preview]", form);
    function text() {
      var kind = ($("input[name=kind]:checked", form) || {}).value || "Parcel";
      var t = "Hello SK Logistics, I'd like today's rate for a " + kind.toLowerCase() + " shipment";
      if (dest.value.trim()) t += " to " + dest.value.trim();
      if (wt.value) t += ", approx. " + wt.value + " kg";
      t += ".";
      if (nm.value.trim()) t += " Name: " + nm.value.trim() + ".";
      return t;
    }
    function update() {
      var t = text();
      prev.textContent = t;
      send.href = "https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent(t);
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    send.addEventListener("click", function (e) {
      if (!dest.value.trim()) { e.preventDefault(); dest.focus(); dest.setAttribute("aria-invalid", "true"); }
    });
    update();
  });

  /* ---------- route map (canvas) ---------- */
  function routeMap(canvas) {
    var ctx = canvas.getContext("2d");
    var origin = { n: "Hyderabad", lat: 17.4, lon: 78.5 };
    var dests = [
      { n: "London", lat: 51.5, lon: -0.1, lx: 0, ly: -12 },
      { n: "New York", lat: 40.7, lon: -74, lx: 0, ly: -12 },
      { n: "Dubai", lat: 25.2, lon: 55.3, lx: -6, ly: -12, align: "right" },
      { n: "Singapore", lat: 1.35, lon: 103.8, lx: 0, ly: 18 },
      { n: "Sydney", lat: -33.9, lon: 151.2, lx: 0, ly: 18, align: "right" },
      { n: "Johannesburg", lat: -26.2, lon: 28, lx: 0, ly: 18 }
    ];
    var W = 0, H = 0, dpr = 1, running = false, raf = 0, t0 = performance.now();

    function proj(p) {
      var pad = 46;
      return {
        x: pad + ((p.lon + 135) / 300) * (W - pad * 2),
        y: pad + ((62 - p.lat) / 107) * (H - pad * 2)
      };
    }
    function resize() {
      var r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(200, r.width); H = Math.max(160, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    }
    function arcPoint(a, b, t) {
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      var d = Math.hypot(b.x - a.x, b.y - a.y);
      var cx = mx, cy = my - d * 0.32;
      var u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y, cx: cx, cy: cy };
    }
    function draw(now) {
      ctx.clearRect(0, 0, W, H);
      // dotted graticule
      ctx.fillStyle = "rgba(169,183,217,.16)";
      for (var gx = 22; gx < W; gx += 26) for (var gy = 22; gy < H; gy += 26) ctx.fillRect(gx, gy, 1.5, 1.5);

      var o = proj(origin);
      var time = reduce ? 0.55 : (now - t0) / 1000;

      dests.forEach(function (d, i) {
        var p = proj(d);
        // route line
        var mid = arcPoint(o, p, 0.5);
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.quadraticCurveTo(mid.cx, mid.cy, p.x, p.y);
        ctx.strokeStyle = "rgba(169,183,217,.38)"; ctx.lineWidth = 1.2; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);

        // moving parcel with a short trail
        var speed = 0.11 + (i % 3) * 0.02;
        var base = (time * speed + i * 0.23) % 1;
        for (var k = 10; k >= 0; k--) {
          var tt = base - k * 0.012; if (tt < 0) continue;
          var q = arcPoint(o, p, tt);
          ctx.beginPath(); ctx.arc(q.x, q.y, k === 0 ? 3.6 : 2.6 * (1 - k / 12), 0, 7);
          ctx.fillStyle = k === 0 ? "#FF6A70" : "rgba(255,106,112," + (0.5 * (1 - k / 11)) + ")"; ctx.fill();
        }
        // destination node + label
        ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, 7); ctx.fillStyle = "#F2F5FF"; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 7); ctx.strokeStyle = "rgba(242,245,255,.28)"; ctx.lineWidth = 1; ctx.stroke();
        ctx.font = "500 11px 'JetBrains Mono',ui-monospace,monospace"; ctx.fillStyle = "#C9D4F0";
        ctx.textAlign = d.align || "center";
        ctx.fillText(d.n.toUpperCase(), p.x + (d.lx || 0), p.y + (d.ly || 0));
      });

      // origin: pulsing ring + label
      var pulse = reduce ? 0.4 : ((time * 0.7) % 1);
      ctx.beginPath(); ctx.arc(o.x, o.y, 8 + pulse * 22, 0, 7);
      ctx.strokeStyle = "rgba(255,90,96," + (0.55 * (1 - pulse)) + ")"; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(o.x, o.y, 7, 0, 7); ctx.fillStyle = "#FF4B52"; ctx.fill();
      ctx.beginPath(); ctx.arc(o.x, o.y, 2.6, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      ctx.textAlign = "left"; ctx.font = "600 12px 'JetBrains Mono',ui-monospace,monospace"; ctx.fillStyle = "#fff";
      ctx.fillText("HYDERABAD", o.x + 13, o.y + 4);
    }
    function loop(now) { if (!running) return; draw(now); raf = requestAnimationFrame(loop); }
    function start() { if (running || reduce) return; running = true; raf = requestAnimationFrame(loop); }
    function stop() { running = false; cancelAnimationFrame(raf); }

    resize();
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas); else window.addEventListener("resize", resize);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { es[0].isIntersecting ? start() : stop(); }, { threshold: 0.05 }).observe(canvas);
    } else start();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { draw(performance.now()); });
  }
  $all("canvas[data-route-map]").forEach(routeMap);

  window.SKL = { track: track };
})();
