/* sbdental-seo-dashboard — runtime dashboard (vanilla, tanpa framework).
 * Data diambil dari <script id="sb-data" type="application/json">.
 * Chart: Chart.js (vendored di /vendor/chart.umd.js).
 */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function readData() {
    var el = document.getElementById("sb-data");
    if (!el) return {};
    try {
      return JSON.parse(el.textContent);
    } catch (e) {
      return {};
    }
  }

  var DATA = readData();

  /* ---------------------------------------------------------------- utils */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function fmtInt(v) {
    if (v === null || v === undefined || isNaN(v)) return "-";
    return Number(v).toLocaleString("id-ID");
  }
  function fmtPct(v, d) {
    if (v === null || v === undefined || isNaN(v)) return "-";
    return (Number(v) * 100).toFixed(d === undefined ? 2 : d) + "%";
  }
  function fmtNum(v, d) {
    if (v === null || v === undefined || isNaN(v)) return "-";
    return Number(v).toFixed(d === undefined ? 1 : d);
  }

  /* ------------------------------------------------------- count-up angka */
  function countUp(el) {
    var target = parseFloat(el.getAttribute("data-countup"));
    if (!isFinite(target)) return;
    var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
    var suffix = el.getAttribute("data-suffix") || "";
    var prefix = el.getAttribute("data-prefix") || "";
    if (reduceMotion) {
      el.textContent = prefix + fmtInt(target) + suffix;
      return;
    }
    var dur = 900;
    var start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min((ts - start) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      var val = target * eased;
      el.textContent =
        prefix +
        (decimals ? Number(val).toFixed(decimals) : fmtInt(Math.round(val))) +
        suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* --------------------------------------------- sparkline SVG (smooth) */
  function smoothPath(pts, w, h, pad) {
    if (pts.length < 2) return "";
    function px(i) { return pad + (i * (w - pad * 2)) / (pts.length - 1); }
    function py(v) {
      var min = Math.min.apply(null, pts);
      var max = Math.max.apply(null, pts);
      var range = max - min || 1;
      return pad + (h - pad * 2) - ((v - min) / range) * (h - pad * 2);
    }
    var p = pts.map(function (v, i) { return [px(i), py(v)]; });
    var d = "M" + p[0][0].toFixed(1) + "," + p[0][1].toFixed(1);
    for (var i = 0; i < p.length - 1; i++) {
      var p0 = p[i - 1] || p[i];
      var p1 = p[i];
      var p2 = p[i + 1];
      var p3 = p[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6;
      var c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6;
      var c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += " C" + c1x.toFixed(1) + "," + c1y.toFixed(1) + " " + c2x.toFixed(1) + "," + c2y.toFixed(1) + " " + p2[0].toFixed(1) + "," + p2[1].toFixed(1);
    }
    return d;
  }

  function renderSpark(el) {
    var raw = el.getAttribute("data-spark");
    if (!raw) return;
    var pts;
    try { pts = JSON.parse(raw); } catch (e) { return; }
    if (!pts || pts.length < 2) {
      el.innerHTML = '<div class="empty" style="padding:8px 0;font-size:11.5px">Belum ada data</div>';
      return;
    }
    var w = 300, h = 34, pad = 3;
    var color = el.getAttribute("data-color") || "#4f46e5";
    var line = smoothPath(pts, w, h, pad);
    var area = line + " L" + (w - pad) + "," + h + " L" + pad + "," + h + " Z";
    var uid = "sg" + Math.random().toString(36).slice(2, 8);
    el.innerHTML =
      '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.28"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/>' +
      "</linearGradient></defs>" +
      '<path d="' + area + '" fill="url(#' + uid + ')"/>' +
      '<path class="spark-line" d="' + line + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</svg>";
    if (!reduceMotion) {
      var path = el.querySelector(".spark-line");
      var len = path.getTotalLength ? path.getTotalLength() : 0;
      if (len) {
        path.style.strokeDasharray = len;
        path.style.strokeDashoffset = len;
        path.style.transition = "stroke-dashoffset 1100ms cubic-bezier(0.16,1,0.3,1)";
        requestAnimationFrame(function () { path.style.strokeDashoffset = "0"; });
      }
    }
  }

  /* --------------------------------------------------------------- charts */
  var chartTheme = {
    primary: "#0d9488",
    accent: "#06b6d4",
    brand: "#f59e0b",
    success: "#059669",
    warning: "#d97706",
    danger: "#e11d48",
    violet: "#8b5cf6",
    ink: "#5f7172",
    grid: "rgba(221,227,228,0.7)",
    font: '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif',
  };

  function initCharts() {
    if (typeof window.Chart === "undefined") return;
    var C = window.Chart;
    C.defaults.font.family = chartTheme.font;
    C.defaults.font.size = 11;
    C.defaults.color = chartTheme.ink;
    C.defaults.plugins.legend.display = false;
    C.defaults.plugins.tooltip.backgroundColor = "rgba(15,23,42,0.94)";
    C.defaults.plugins.tooltip.padding = 10;
    C.defaults.plugins.tooltip.cornerRadius = 10;
    C.defaults.plugins.tooltip.titleFont = { weight: "700", size: 11.5 };
    C.defaults.plugins.tooltip.bodyFont = { size: 11.5 };
    C.defaults.plugins.tooltip.displayColors = false;
    C.defaults.maintainAspectRatio = false;

    var hist = DATA.history || [];
    var labels = hist.map(function (h) {
      var d = h.date.split("-");
      return d[2] + "/" + d[1];
    });

    /* Tren klik + impression */
    var cvTraffic = document.getElementById("chart-traffic");
    if (cvTraffic && hist.length > 1) {
      new C(cvTraffic, {
        type: "line",
        data: {
          labels: labels,
          datasets: [
            {
              label: "Klik",
              data: hist.map(function (h) { return h.clicks || 0; }),
              borderColor: chartTheme.primary,
              backgroundColor: "rgba(13,148,136,0.12)",
              borderWidth: 2.5,
              fill: true,
              tension: 0.38,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointHoverBackgroundColor: chartTheme.primary,
              yAxisID: "y",
            },
            {
              label: "Tayangan",
              data: hist.map(function (h) { return h.impressions || 0; }),
              borderColor: chartTheme.accent,
              backgroundColor: "rgba(6,182,212,0.08)",
              borderWidth: 2,
              borderDash: [5, 4],
              fill: false,
              tension: 0.38,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointHoverBackgroundColor: chartTheme.accent,
              yAxisID: "y1",
            },
          ],
        },
        options: {
          interaction: { mode: "index", intersect: false },
          plugins: {
            tooltip: {
              callbacks: {
                afterBody: function (items) {
                  var i = items[0].dataIndex;
                  var h = hist[i] || {};
                  return "Rasio klik " + fmtPct(h.ctr) + " · Posisi " + fmtNum(h.position);
                },
              },
            },
          },
          scales: {
            x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 16 } },
            y: {
              position: "left",
              beginAtZero: true,
              grid: { color: chartTheme.grid },
              ticks: { precision: 0, maxTicksLimit: 5 },
            },
            y1: {
              position: "right",
              beginAtZero: true,
              grid: { drawOnChartArea: false },
              ticks: { precision: 0, maxTicksLimit: 5 },
            },
          },
        },
      });
    }

    /* Posisi rata-rata (kecil = lebih baik) */
    var cvPos = document.getElementById("chart-position");
    if (cvPos && hist.length > 1) {
      new C(cvPos, {
        type: "line",
        data: {
          labels: labels,
          datasets: [
            {
              label: "Posisi",
              data: hist.map(function (h) { return h.position || null; }),
              borderColor: chartTheme.brand,
              backgroundColor: "rgba(246,169,59,0.12)",
              borderWidth: 2.5,
              fill: true,
              tension: 0.38,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointHoverBackgroundColor: chartTheme.brand,
            },
          ],
        },
        options: {
          plugins: {
            tooltip: {
              callbacks: {
                label: function (c) { return "Posisi " + fmtNum(c.parsed.y); },
              },
            },
          },
          scales: {
            x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 16 } },
            y: { reverse: true, grid: { color: chartTheme.grid }, ticks: { maxTicksLimit: 5 } },
          },
        },
      });
    }

    /* Top query */
    var cvQuery = document.getElementById("chart-queries");
    var topQueries = (DATA.gsc && DATA.gsc.topQueries) || [];
    if (cvQuery && topQueries.length) {
      var q = topQueries.slice(0, 8);
      new C(cvQuery, {
        type: "bar",
        data: {
          labels: q.map(function (r) {
            return r.query.length > 22 ? r.query.slice(0, 22) + "…" : r.query;
          }),
          datasets: [
            {
              label: "Tayangan",
              data: q.map(function (r) { return r.impressions || 0; }),
              backgroundColor: "rgba(13,148,136,0.78)",
              hoverBackgroundColor: chartTheme.primary,
              borderRadius: 8,
              borderSkipped: false,
              barPercentage: 0.72,
            },
          ],
        },
        options: {
          indexAxis: "y",
          plugins: {
            tooltip: {
              callbacks: {
                title: function (items) { return q[items[0].dataIndex].query; },
                label: function (c) {
                  var r = q[c.dataIndex];
                  return fmtInt(r.impressions) + " tayangan · " + fmtInt(r.clicks) + " klik · posisi " + fmtNum(r.position);
                },
              },
            },
          },
          scales: {
            x: { beginAtZero: true, grid: { color: chartTheme.grid }, ticks: { precision: 0, maxTicksLimit: 5 } },
            y: { grid: { display: false }, ticks: { font: { size: 10.5 } } },
          },
        },
      });
    }

    /* Distribusi status check */
    var cvCheck = document.getElementById("chart-checks");
    var checks = DATA.checks || {};
    var labelsCheck = ["OK", "Perlu perhatian", "Gagal", "Belum diisi"];
    var vals = [0, 0, 0, 0];
    Object.keys(checks).forEach(function (k) {
      var s = checks[k].status;
      if (s === "ok") vals[0]++;
      else if (s === "warn") vals[1]++;
      else if (s === "fail") vals[2]++;
      else vals[3]++;
    });
    if (cvCheck) {
      new C(cvCheck, {
        type: "doughnut",
        data: {
          labels: labelsCheck,
          datasets: [
            {
              data: vals,
              backgroundColor: [
                "rgba(5,150,105,0.88)",
                "rgba(217,119,6,0.88)",
                "rgba(225,29,72,0.88)",
                "rgba(138,154,155,0.7)",
              ],
              borderWidth: 0,
              hoverOffset: 8,
            },
          ],
        },
        options: {
          cutout: "68%",
          plugins: {
            legend: {
              display: true,
              position: "bottom",
              labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 7, padding: 12, font: { size: 11 } },
            },
            tooltip: { displayColors: false },
          },
        },
      });
    }

    /* Donut pipeline konten (Ringkasan) */
    var cvPipe = document.getElementById("chart-pipeline");
    var pipe = DATA.pipeline || {};
    if (cvPipe) {
      var pOrder = ["pending", "outline", "draft", "approved", "published", "dropped"];
      var pLabels = ["Belum dimulai", "Menyusun kerangka", "Artikel dibuat", "Siap terbit", "Terbit", "Dibuang"];
      var pColors = ["#c2cccd", "#fbbf24", "#06b6d4", "#2dd4bf", "#059669", "#e11d48"];
      var pVals = pOrder.map(function (s) { return pipe[s] || 0; });
      new C(cvPipe, {
        type: "doughnut",
        data: {
          labels: pLabels,
          datasets: [{ data: pVals, backgroundColor: pColors, borderWidth: 2, borderColor: "rgba(255,255,255,0.9)", hoverOffset: 7 }],
        },
        options: {
          cutout: "72%",
          plugins: {
            legend: { display: false },
            tooltip: {
              displayColors: true,
              callbacks: {
                label: function (c) {
                  var total = pVals.reduce(function (a, b) { return a + b; }, 0) || 1;
                  return " " + fmtInt(c.parsed) + " kata kunci · " + Math.round((c.parsed / total) * 100) + "%";
                },
              },
            },
          },
        },
      });
    }
  }

  /* ----------------------------------------------------------- navigasi */
  // Multi-page: nav sudah <a href> asli di server. Tidak perlu scroll-spy.
  // Dipertahankan hanya untuk menghapus perilaku lama bila ada sisa data-scroll.
  function initNav() {
    $$("[data-scroll]").forEach(function (l) {
      l.removeAttribute("data-scroll");
    });
  }

  /* ------------------------------------------------------ sidebar drawer */
  function initSidebar() {
    var btn = $("[data-menu]");
    var side = $(".sidebar");
    var scrim = $("[data-menu-scrim]");
    if (!btn || !side || !scrim) return;

    function setOpen(open) {
      side.classList.toggle("is-open", open);
      scrim.classList.toggle("is-on", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.style.overflow = open ? "hidden" : "";
    }

    btn.addEventListener("click", function () {
      setOpen(!side.classList.contains("is-open"));
    });
    scrim.addEventListener("click", function () {
      setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
    // pilih menu → tutup drawer
    $$(".sidebar a[href]").forEach(function (a) {
      a.addEventListener("click", function () {
        setOpen(false);
      });
    });
    // kembali ke desktop → lepas kunci scroll
    var mq = window.matchMedia("(min-width: 1024px)");
    var onChange = function () {
      if (mq.matches) setOpen(false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  /* ------------------------------------------------------- toast dari URL */
  function initToast() {
    var body = document.body;
    var msg = (body && body.getAttribute("data-toast")) || "";
    if (msg) {
      toast(msg);
      // bersihkan ?msg= agar refresh tidak mengulang toast
      if (window.history && window.history.replaceState) {
        var u = new URL(window.location.href);
        u.searchParams.delete("msg");
        window.history.replaceState(null, "", u.pathname + u.search);
      }
      body.setAttribute("data-toast", "");
    }
  }

  /* ---------------------------------------------------- filter tabel keywords */
  function initFilter() {
    var input = $("[data-filter]");
    if (!input) return;
    var rows = $$("tr[data-row]");
    var kwState = { layanan: "", area: "" };
    function runFilter() {
      var q = input.value.toLowerCase().trim();
      var shown = 0;
      rows.forEach(function (r) {
        var hay = (r.getAttribute("data-kw") || "") + " " + (r.getAttribute("data-status") || "");
        var hit =
          (!q || hay.indexOf(q) !== -1) &&
          (!kwState.layanan || r.getAttribute("data-layanan") === kwState.layanan) &&
          (!kwState.area || r.getAttribute("data-area") === kwState.area);
        r.style.display = hit ? "" : "none";
        if (hit) shown++;
      });
      $$("[data-grp]").forEach(function (g) {
        var vis = 0;
        g.querySelectorAll("tr[data-row]").forEach(function (r) {
          if (r.style.display !== "none") vis++;
        });
        g.style.display = vis ? "" : "none";
      });
      var foot = $(".table-foot");
      if (foot) {
        foot.setAttribute("data-shown", String(shown));
        foot.setAttribute("data-total", String(rows.length));
      }
    }
    input.addEventListener("input", runFilter);
    document.addEventListener("kwfilter", function (e) {
      Object.assign(kwState, e.detail || {});
      runFilter();
    });
    /* Shortcut "/": fokus ke pencarian */
    document.addEventListener("keydown", function (e) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      input.focus();
    });
  }

  /* -------------------------------------------------------- preview scroll */
  function initPreview() {
    var p = $(".preview");
    if (!p) return;
    var links = $$('a[href^="#"]', p);
    links.forEach(function (a) {
      a.addEventListener("click", function (e) {
        var id = a.getAttribute("href").slice(1);
        var t = document.getElementById(id);
        if (t) {
          e.preventDefault();
          t.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
      });
    });
  }

  /* --------------------------------------------------------------- toast */
  function toast(msg) {
    var host = $(".toast-host");
    if (!host) return;
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(function () {
      el.classList.add("out");
      setTimeout(function () { el.remove(); }, 240);
    }, 2200);
  }

  function initCopy() {
    $$("[data-copy]").forEach(function (el) {
      el.addEventListener("click", function () {
        var val = el.getAttribute("data-copy");
        if (navigator.clipboard) {
          navigator.clipboard.writeText(val).then(
            function () { toast("Disalin: " + val); },
            function () { toast("Gagal menyalin"); }
          );
        } else {
          toast("Disalin: " + val);
        }
      });
    });
  }

  /* ------------------------------------------------------------- refresh */
  function initRefresh() {
    var btn = $("[data-refresh]");
    if (!btn) return;
    btn.addEventListener("click", function () {
      btn.classList.add("spin");
      fetch("/api/state", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function () {
          window.location.reload();
        })
        .catch(function () {
          btn.classList.remove("spin");
          toast("Gagal memuat ulang");
        });
    });
  }

  /* --------------------------------------------------------------- init */
  function boot() {
    $$("[data-countup]").forEach(countUp);
    $$("[data-spark]").forEach(renderSpark);
    initCharts();
    initNav();
    initCopy();
    initRefresh();
    initFilter();
    initPreview();
    initToast();
    initSidebar();
    initTheme();
    initTables();
    initLive();
    initClock();
    initCountdown();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  /* ============================================================ dark mode */
  /* Class .dark di <html>; preferensi disimpan di localStorage "sbd-theme".
     Prefix script di <head> sudah membaca preferensi sebelum render (anti flash). */
  function initTheme() {
    var btn = document.querySelector("[data-theme-toggle]");
    if (!btn) return;
    var lbl = btn.querySelector("[data-theme-label]");
    var ico = btn.querySelector("[data-theme-ico]");
    function paint() {
      var dark = document.documentElement.classList.contains("dark");
      if (lbl) lbl.textContent = dark ? "Terang" : "Gelap";
      if (ico) ico.innerHTML = dark ? sunIcon() : moonIcon();
    }
    function sunIcon() {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
    }
    function moonIcon() {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    paint();
    btn.addEventListener("click", function () {
      var dark = !document.documentElement.classList.contains("dark");
      document.documentElement.classList.toggle("dark", dark);
      try { localStorage.setItem("sbd-theme", dark ? "dark" : "light"); } catch (e) {}
      paint();
    });
  }

  /* ==================================================== SVG sparkline/chart */
  /* Port algoritme Chart.svelte (@wa/ui): kurva Catmull-Rom → cubic bezier,
     gradient fill, glow, tanpa library chart. */
  function catmullRomPath(pts) {
    if (pts.length < 2) return "";
    var d = "M" + pts[0][0].toFixed(1) + "," + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6;
      var c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6;
      var c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += " C" + c1x.toFixed(1) + "," + c1y.toFixed(1) + " " + c2x.toFixed(1) + "," + c2y.toFixed(1) + " " + p2[0].toFixed(1) + "," + p2[1].toFixed(1);
    }
    return d;
  }

  /* =================================================== tabel: sort & filter */
  function initTables() {
    /* Auto-aktifkan sort untuk semua tabel data (kecuali kolom aksi kosong). */
    $$("table.data, .table-wrap table").forEach(function (tbl) {
      if (!tbl.hasAttribute("data-sortable")) tbl.setAttribute("data-sortable", "");
      var headRow = tbl.tHead && tbl.tHead.rows[0];
      if (headRow) {
        Array.prototype.forEach.call(headRow.cells, function (th) {
          var txt = (th.textContent || "").trim();
          if (txt && !th.hasAttribute("data-sort") && !th.querySelector("form,button,input")) {
            th.setAttribute("data-sort", "");
          }
        });
      }
    });
    $$("table[data-sortable]").forEach(function (tbl) {
      var tbody = tbl.tBodies[0];
      if (!tbody) return;
      $$("th[data-sort]", tbl).forEach(function (th) {
        var idx = Array.prototype.indexOf.call(th.parentNode.cells, th);
        th.classList.add("table-sortable");
        th.addEventListener("click", function () {
          var dir = th.classList.contains("sort-desc") ? "asc" : "desc";
          $$("th", tbl).forEach(function (x) { x.classList.remove("sort-asc", "sort-desc"); });
          th.classList.add(dir === "asc" ? "sort-asc" : "sort-desc");
          var rows = Array.prototype.slice.call(tbody.rows);
          rows.sort(function (a, b) {
            if (!a.cells[idx] || !b.cells[idx]) return 0;
            var av = a.cells[idx].getAttribute("data-sort-value");
            var bv = b.cells[idx].getAttribute("data-sort-value");
            if (av === null) av = a.cells[idx].textContent.trim();
            if (bv === null) bv = b.cells[idx].textContent.trim();
            var an = parseFloat(av.replace(/[^0-9.\-]/g, ""));
            var bn = parseFloat(bv.replace(/[^0-9.\-]/g, ""));
            if (!isNaN(an) && !isNaN(bn)) return dir === "asc" ? an - bn : bn - an;
            return dir === "asc" ? av.localeCompare(bv, "id") : bv.localeCompare(av, "id");
          });
          rows.forEach(function (r) { tbody.appendChild(r); });
        });
      });
    });
  }

  /* ============================================ jam WIB live + countdown */
  function initClock() {
    var els = $$("[data-clock]");
    if (!els.length) return;
    function paint() {
      var txt;
      try {
        txt = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
      } catch (e) {
        var d = new Date();
        txt = [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return String(n).padStart(2, "0"); }).join(":");
      }
      els.forEach(function (el) { el.textContent = txt; });
    }
    paint();
    setInterval(paint, 1000);
  }

  function initCountdown() {
    var nextIso = document.body.getAttribute("data-next");
    var pills = $$("[data-countdown]");
    var hero = $("[data-hero-count]");
    if (!nextIso) {
      pills.forEach(function (p) { var b = p.querySelector("b"); if (b) b.textContent = "di luar jam terbit"; });
      return;
    }
    var target = new Date(nextIso).getTime();
    function paint() {
      var diff = target - Date.now();
      if (diff <= 0) {
        pills.forEach(function (p) { var b = p.querySelector("b"); if (b) b.textContent = "sedang terbit…"; });
        return;
      }
      var h = Math.floor(diff / 3600000);
      var m = Math.floor((diff % 3600000) / 60000);
      var s = Math.floor((diff % 60000) / 1000);
      var label = h > 0 ? h + "j " + m + "m" : m > 0 ? m + "m " + s + "d" : s + "d";
      pills.forEach(function (p) { var b = p.querySelector("b"); if (b) b.textContent = "lagi " + label; });
      if (hero && h <= 0) {
        /* dalam jam terakhir: tampilkan hitung mundur detik di hero */
        hero.textContent = (m > 0 ? m + "m " : "") + s + "d lagi";
      }
    }
    paint();
    setInterval(paint, 1000);
  }

  /* ============================================ live dot: waktu relatif */
  function initLive() {
    function paint() {
      $$("[data-live-dot]").forEach(function (el) {
        var last = el.getAttribute("data-last");
        var sub = el.querySelector(".sub");
        if (last && sub) {
          var s = Math.floor((Date.now() - new Date(last).getTime()) / 1000);
          var txt = s < 60 ? s + " dtk lalu" : s < 3600 ? Math.floor(s / 60) + " mnt lalu" : Math.floor(s / 3600) + " jam lalu";
          sub.textContent = "· " + txt;
        }
      });
    }
    paint();
    setInterval(paint, 30000);
  }

  })();
