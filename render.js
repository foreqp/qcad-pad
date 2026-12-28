(function () {
  'use strict';

  var QCAD = (window.QCAD = window.QCAD || {});
  var G = QCAD.G;

  var baseCanvas, overlayCanvas, bCtx, oCtx;
  var dpr = window.devicePixelRatio || 1;
  var vpW = 1, vpH = 1;

  QCAD.overlayState = {
    cursorW: null,
    snap: null,
    polarLine: null,
    draft: [],
    ghosts: [],
    trimCut: null,
    hoverId: null,
    marquee: null,
    badge: null,
    aiming: false
  };

  QCAD.w2s = function (wx, wy) {
    var v = QCAD.state.view;
    return {
      x: vpW / 2 + (wx + v.ox) * v.scale,
      y: vpH / 2 - (wy + v.oy) * v.scale
    };
  };

  QCAD.s2w = function (sx, sy) {
    var v = QCAD.state.view;
    return {
      x: (sx - vpW / 2) / v.scale - v.ox,
      y: -(sy - vpH / 2) / v.scale - v.oy
    };
  };

  var resizeTimers = [];
  var lastResizeW = 0, lastResizeH = 0;

  QCAD.sanitizeView = function () {
    var v = QCAD.state.view;
    if (!v || typeof v !== 'object') {
      QCAD.state.view = { ox: 0, oy: 0, scale: 0.25 };
      return;
    }
    if (!isFinite(v.scale) || v.scale < 0.005 || v.scale > 30) {
      v.scale = isFinite(v.scale) ? Math.max(0.005, Math.min(30, v.scale)) : 0.25;
    }
    if (!isFinite(v.ox) || Math.abs(v.ox) > 1e8) v.ox = 0;
    if (!isFinite(v.oy) || Math.abs(v.oy) > 1e8) v.oy = 0;
  };

  function scheduleResizeSync() {
    resizeTimers.forEach(function (id) { clearTimeout(id); });
    resizeTimers = [];
    QCAD.resizeCanvases();
    // Re-sync after iPadOS finishes animated rotation & 100dvh reflow
    resizeTimers.push(setTimeout(function () { QCAD.resizeCanvases(); }, 120));
    resizeTimers.push(setTimeout(function () { QCAD.resizeCanvases(); }, 350));
    resizeTimers.push(setTimeout(function () { QCAD.resizeCanvases(); }, 650));
  }

  QCAD.initRenderer = function () {
    baseCanvas = document.getElementById('baseCanvas');
    overlayCanvas = document.getElementById('overlayCanvas');
    bCtx = baseCanvas.getContext('2d');
    oCtx = overlayCanvas.getContext('2d');
    QCAD.sanitizeView();
    QCAD.resizeCanvases();
    window.addEventListener('resize', scheduleResizeSync);
    window.addEventListener('orientationchange', function () {
      if (QCAD.resetInputState) QCAD.resetInputState();
      scheduleResizeSync();
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', scheduleResizeSync);
    }
    if (window.ResizeObserver) {
      var vpEl = document.getElementById('viewport');
      if (vpEl) {
        var ro = new ResizeObserver(function () { QCAD.resizeCanvases(); });
        ro.observe(vpEl);
      }
    }
  };

  QCAD.resizeCanvases = function () {
    var vp = document.getElementById('viewport');
    if (!vp || !baseCanvas || !overlayCanvas) return;
    QCAD.sanitizeView();
    var r = vp.getBoundingClientRect();
    // Ignore transient collapsed layout mid-animation
    if (r.width < 20 || r.height < 20) return;
    var nextW = Math.round(r.width);
    var nextH = Math.round(r.height);
    var nextDpr = Math.min(3, window.devicePixelRatio || 1);
    var changed = (nextW !== lastResizeW || nextH !== lastResizeH || nextDpr !== dpr);
    if (!changed) return;

    var sizeChanged = (lastResizeW > 0 && (Math.abs(nextW - lastResizeW) > 10 || Math.abs(nextH - lastResizeH) > 10));
    lastResizeW = nextW;
    lastResizeH = nextH;
    vpW = nextW;
    vpH = nextH;
    dpr = nextDpr;
    [baseCanvas, overlayCanvas].forEach(function (c) {
      c.width = Math.round(vpW * dpr);
      c.height = Math.round(vpH * dpr);
    });
    if (sizeChanged && QCAD.resetInputState) {
      QCAD.resetInputState();
    }
    // Draw synchronously on resize to prevent blank flashes or jerks during rotation
    drawBaseNow();
    drawOverlayNow();
  };

  function drawEntity(ctx, ent, colorOverride, width, dashed) {
    var layer = QCAD.getLayer(ent.layer);
    var col = colorOverride || (layer ? layer.color : '#f8fafc');
    if (!colorOverride && QCAD.state.settings.theme === 'light' && col.toLowerCase() === '#f8fafc') {
      col = '#0f172a';
    }
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = width || 1.25;
    ctx.setLineDash(dashed || (layer && layer.dashed) ? [6, 4] : []);

    if (ent.type === 'line') {
      var a = QCAD.w2s(ent.x1, ent.y1), b = QCAD.w2s(ent.x2, ent.y2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    } else if (ent.type === 'poly' && ent.pts && ent.pts.length >= 2) {
      ctx.beginPath();
      var p0 = QCAD.w2s(ent.pts[0].x, ent.pts[0].y);
      ctx.moveTo(p0.x, p0.y);
      for (var i = 1; i < ent.pts.length; i++) {
        var pi = QCAD.w2s(ent.pts[i].x, ent.pts[i].y);
        ctx.lineTo(pi.x, pi.y);
      }
      if (ent.closed) ctx.closePath();
      ctx.stroke();
    } else if (ent.type === 'circle') {
      var c = QCAD.w2s(ent.cx, ent.cy);
      var r = ent.r * QCAD.state.view.scale;
      if (r > 0.2) {
        ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (ent.type === 'arc') {
      var ac = QCAD.w2s(ent.cx, ent.cy);
      var ar = ent.r * QCAD.state.view.scale;
      if (ar > 0.2) {
        // World is +Y up (CCW); canvas is +Y down so negate angles and draw anticlockwise=true
        ctx.beginPath();
        ctx.arc(ac.x, ac.y, ar, -ent.start, -ent.end, true);
        ctx.stroke();
      }
    } else if (ent.type === 'dim') {
      var dg = G.dimGeometry(ent);
      var p1 = QCAD.w2s(ent.x1, ent.y1), p2 = QCAD.w2s(ent.x2, ent.y2);
      var d1 = QCAD.w2s(dg.d1.x, dg.d1.y), d2 = QCAD.w2s(dg.d2.x, dg.d2.y);
      ctx.save();
      // Extension lines with 3px gap from object and 6px overshoot past dim line
      function drawExt(ps, ds) {
        var ex = ds.x - ps.x, ey = ds.y - ps.y, el = Math.hypot(ex, ey);
        if (el < 2) return;
        var ux = ex / el, uy = ey / el;
        var gap = Math.min(4, el * 0.25);
        ctx.beginPath();
        ctx.moveTo(ps.x + ux * gap, ps.y + uy * gap);
        ctx.lineTo(ds.x + ux * 6, ds.y + uy * 6);
        ctx.stroke();
      }
      ctx.lineWidth = Math.max(1, (width || 1.25) * 0.85);
      ctx.globalAlpha = 0.65;
      drawExt(p1, d1);
      drawExt(p2, d2);

      // Main dimension line
      ctx.globalAlpha = 1;
      ctx.lineWidth = width || 1.25;
      ctx.beginPath();
      ctx.moveTo(d1.x, d1.y); ctx.lineTo(d2.x, d2.y);
      ctx.stroke();

      // QCAD architectural 45-deg ticks at d1 and d2
      var ddx = d2.x - d1.x, ddy = d2.y - d1.y;
      var sAng = Math.atan2(ddy, ddx);
      var tAng = sAng - Math.PI / 4;
      var tx = Math.cos(tAng) * 5, ty = Math.sin(tAng) * 5;
      ctx.lineWidth = Math.max(1.6, (width || 1.25) * 1.2);
      ctx.beginPath();
      ctx.moveTo(d1.x - tx, d1.y - ty); ctx.lineTo(d1.x + tx, d1.y + ty);
      ctx.moveTo(d2.x - tx, d2.y - ty); ctx.lineTo(d2.x + tx, d2.y + ty);
      ctx.stroke();

      // Readable rotated dimension label with pill background
      var mid = QCAD.w2s(dg.mid.x, dg.mid.y);
      var txt = (Math.round(dg.len * 10) / 10).toString();
      var lblAng = sAng;
      if (lblAng > Math.PI / 2) lblAng -= Math.PI;
      if (lblAng < -Math.PI / 2) lblAng += Math.PI;
      ctx.translate(mid.x, mid.y);
      ctx.rotate(lblAng);
      ctx.font = '600 12px ui-monospace, Menlo, monospace';
      var tw = ctx.measureText(txt).width + 10;
      var isLight = QCAD.state.settings.theme === 'light';
      ctx.fillStyle = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(15,23,42,0.88)';
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -20, tw, 16, 4);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, -12);
      ctx.restore();
    }
    ctx.setLineDash([]);
  }

  function drawGrid(ctx) {
    var gs = QCAD.state.settings.gridStep || 100;
    var scale = QCAD.state.view.scale;
    var stepPx = gs * scale;
    while (stepPx < 18) { gs *= 5; stepPx = gs * scale; }
    while (stepPx > 140) { gs /= 2; stepPx = gs * scale; }

    var tl = QCAD.s2w(0, 0), br = QCAD.s2w(vpW, vpH);
    var minX = Math.floor(tl.x / gs) * gs, maxX = Math.ceil(br.x / gs) * gs;
    var minY = Math.floor(br.y / gs) * gs, maxY = Math.ceil(tl.y / gs) * gs;

    var isLight = QCAD.state.settings.theme === 'light';
    ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = minX; x <= maxX; x += gs) {
      var sx = Math.round(QCAD.w2s(x, 0).x) + 0.5;
      ctx.moveTo(sx, 0); ctx.lineTo(sx, vpH);
    }
    for (var y = minY; y <= maxY; y += gs) {
      var sy = Math.round(QCAD.w2s(0, y).y) + 0.5;
      ctx.moveTo(0, sy); ctx.lineTo(vpW, sy);
    }
    ctx.stroke();

    // Origin axes
    var o = QCAD.w2s(0, 0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(239,68,68,0.35)';
    ctx.beginPath(); ctx.moveTo(0, o.y); ctx.lineTo(vpW, o.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(34,197,94,0.35)';
    ctx.beginPath(); ctx.moveTo(o.x, 0); ctx.lineTo(o.x, vpH); ctx.stroke();
  }

  var baseRafPending = false;
  QCAD.renderBase = function () {
    if (baseRafPending) return;
    baseRafPending = true;
    requestAnimationFrame(drawBaseNow);
  };

  function drawBaseNow() {
    baseRafPending = false;
    if (!bCtx) return;
    bCtx.save();
    bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bCtx.clearRect(0, 0, vpW, vpH);

    drawGrid(bCtx);

    // Viewport bounds for fast culling on large DXF plans
    var vTL = QCAD.s2w(0, 0), vBR = QCAD.s2w(vpW, vpH);
    var pad = 20 / Math.max(0.0001, QCAD.state.view.scale);
    var vMinX = vTL.x - pad, vMaxX = vBR.x + pad;
    var vMinY = vBR.y - pad, vMaxY = vTL.y + pad;

    var ents = QCAD.state.entities;
    var sel = QCAD.state.selected;
    var selSet = sel.length ? new Set(sel) : null;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!QCAD.isEntityVisible(e)) continue;
      var bb = G.entityBBox(e);
      if (bb.maxX < vMinX || bb.minX > vMaxX || bb.maxY < vMinY || bb.minY > vMaxY) continue;
      var isSel = selSet ? selSet.has(e.id) : false;
      drawEntity(bCtx, e, isSel ? '#38bdf8' : null, isSel ? 2.2 : 1.25, false);
    }

    // Blue Grips for selected entities (up to 8 entities to stay crisp)
    if (sel.length > 0 && sel.length <= 8) {
      bCtx.fillStyle = '#38bdf8';
      bCtx.strokeStyle = '#ffffff';
      bCtx.lineWidth = 1.2;
      for (var s = 0; s < sel.length; s++) {
        var se = ents.find(function (x) { return x.id === sel[s]; });
        if (!se) continue;
        var grips = G.entityGrips(se);
        for (var g = 0; g < grips.length; g++) {
          var gp = QCAD.w2s(grips[g].x, grips[g].y);
          bCtx.fillRect(gp.x - 4, gp.y - 4, 8, 8);
          bCtx.strokeRect(gp.x - 4, gp.y - 4, 8, 8);
        }
      }
    }

    // Relative Zero (RZ) red marker
    var rz = QCAD.w2s(QCAD.state.rz.x, QCAD.state.rz.y);
    bCtx.strokeStyle = '#ef4444';
    bCtx.lineWidth = 1.5;
    bCtx.beginPath();
    bCtx.arc(rz.x, rz.y, 5, 0, Math.PI * 2);
    bCtx.moveTo(rz.x - 9, rz.y); bCtx.lineTo(rz.x + 9, rz.y);
    bCtx.moveTo(rz.x, rz.y - 9); bCtx.lineTo(rz.x, rz.y + 9);
    bCtx.stroke();

    bCtx.restore();
  }

  var rafPending = false;
  QCAD.renderOverlay = function () {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(drawOverlayNow);
  };

  function drawOverlayNow() {
    rafPending = false;
    if (!oCtx) return;
    oCtx.save();
    oCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    oCtx.clearRect(0, 0, vpW, vpH);

    var ov = QCAD.overlayState;

    // Hover pre-highlight
    if (ov.hoverId) {
      var he = QCAD.state.entities.find(function (x) { return x.id === ov.hoverId; });
      if (he) drawEntity(oCtx, he, '#fbbf24', 2.4, false);
    }

    // Polar tracking dashed guide
    if (ov.polarLine) {
      var p1 = QCAD.w2s(ov.polarLine.a.x, ov.polarLine.a.y);
      var p2 = QCAD.w2s(ov.polarLine.b.x, ov.polarLine.b.y);
      oCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      oCtx.lineWidth = 1;
      oCtx.setLineDash([5, 5]);
      oCtx.beginPath(); oCtx.moveTo(p1.x, p1.y); oCtx.lineTo(p2.x, p2.y); oCtx.stroke();
      oCtx.setLineDash([]);
    }

    // Draft rubber-band geometry
    for (var i = 0; i < ov.draft.length; i++) {
      drawEntity(oCtx, ov.draft[i], '#38bdf8', 1.6, true);
    }

    // Ghosts (Offset / Move / Rotate / Mirror / Fillet preview)
    for (var g = 0; g < ov.ghosts.length; g++) {
      drawEntity(oCtx, ov.ghosts[g], '#22d3ee', 1.8, true);
    }

    // Trim red cut preview
    if (ov.trimCut) {
      drawEntity(oCtx, ov.trimCut, '#ef4444', 3.0, true);
    }

    // Marquee selection box
    if (ov.marquee) {
      var m1 = QCAD.w2s(ov.marquee.a.x, ov.marquee.a.y);
      var m2 = QCAD.w2s(ov.marquee.b.x, ov.marquee.b.y);
      var crossing = m2.x < m1.x;
      oCtx.fillStyle = crossing ? 'rgba(34, 197, 94, 0.14)' : 'rgba(56, 189, 248, 0.14)';
      oCtx.strokeStyle = crossing ? '#22c55e' : '#38bdf8';
      oCtx.lineWidth = 1.2;
      oCtx.setLineDash(crossing ? [5, 4] : []);
      var rx = Math.min(m1.x, m2.x), ry = Math.min(m1.y, m2.y);
      var rw = Math.abs(m2.x - m1.x), rh = Math.abs(m2.y - m1.y);
      oCtx.fillRect(rx, ry, rw, rh);
      oCtx.strokeRect(rx, ry, rw, rh);
      oCtx.setLineDash([]);
    }

    // Subtle aiming reticle while holding Apple Pencil / touch before release
    if (ov.aiming && ov.cursorW) {
      var ap = QCAD.w2s(ov.cursorW.x, ov.cursorW.y);
      oCtx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      oCtx.lineWidth = 1;
      oCtx.beginPath();
      oCtx.moveTo(ap.x - 16, ap.y); oCtx.lineTo(ap.x + 16, ap.y);
      oCtx.moveTo(ap.x, ap.y - 16); oCtx.lineTo(ap.x, ap.y + 16);
      oCtx.stroke();
      oCtx.beginPath();
      oCtx.arc(ap.x, ap.y, 8, 0, Math.PI * 2);
      oCtx.stroke();
    }

    // Snap marker + offset floating label
    if (ov.snap) {
      var sp = QCAD.w2s(ov.snap.x, ov.snap.y);
      var colors = { end: '#22c55e', mid: '#38bdf8', center: '#f59e0b', quad: '#a855f7', inter: '#ef4444', perp: '#14b8a6', near: '#94a3b8', grid: '#64748b' };
      var sc = colors[ov.snap.type] || '#22c55e';
      oCtx.strokeStyle = sc;
      oCtx.lineWidth = 2;
      var sz = ov.aiming ? 7 : 5;
      if (ov.snap.type === 'center' || ov.snap.type === 'quad') {
        oCtx.beginPath(); oCtx.arc(sp.x, sp.y, sz + 1, 0, Math.PI * 2); oCtx.stroke();
      } else if (ov.snap.type === 'inter') {
        oCtx.beginPath();
        oCtx.moveTo(sp.x - sz, sp.y - sz); oCtx.lineTo(sp.x + sz, sp.y + sz);
        oCtx.moveTo(sp.x + sz, sp.y - sz); oCtx.lineTo(sp.x - sz, sp.y + sz);
        oCtx.stroke();
      } else {
        oCtx.strokeRect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
      }

      // Label offset up-right so Apple Pencil tip doesn't cover it
      var lbl = QCAD.t('snapsMap.' + ov.snap.type);
      oCtx.font = '600 11px -apple-system, sans-serif';
      var tw = oCtx.measureText(lbl).width + 10;
      var lx = sp.x + 12, ly = sp.y - 26;
      oCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      oCtx.strokeStyle = sc;
      oCtx.lineWidth = 1;
      oCtx.beginPath();
      oCtx.roundRect(lx, ly, tw, 18, 4);
      oCtx.fill(); oCtx.stroke();
      oCtx.fillStyle = '#f8fafc';
      oCtx.textAlign = 'left';
      oCtx.textBaseline = 'middle';
      oCtx.fillText(lbl, lx + 5, ly + 9);
    }

    // Live dimension/distance badge near cursor
    if (ov.badge && ov.cursorW) {
      var cp = QCAD.w2s(ov.cursorW.x, ov.cursorW.y);
      oCtx.font = '600 11px ui-monospace, Menlo, monospace';
      var bw = oCtx.measureText(ov.badge).width + 12;
      var bx = cp.x + 14, by = cp.y + 12;
      oCtx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      oCtx.strokeStyle = '#38bdf8';
      oCtx.lineWidth = 1;
      oCtx.beginPath();
      oCtx.roundRect(bx, by, bw, 20, 5);
      oCtx.fill(); oCtx.stroke();
      oCtx.fillStyle = '#38bdf8';
      oCtx.textAlign = 'left';
      oCtx.textBaseline = 'middle';
      oCtx.fillText(ov.badge, bx + 6, by + 10);
    }

    oCtx.restore();
  }

  QCAD.zoomFit = function () {
    var ents = QCAD.state.entities.filter(QCAD.isEntityVisible);
    if (!ents.length) {
      QCAD.state.view = { ox: 0, oy: 0, scale: 0.25 };
      QCAD.renderBase(); QCAD.renderOverlay();
      return;
    }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < ents.length; i++) {
      var bb = G.entityBBox(ents[i]);
      if (bb.minX < minX) minX = bb.minX; if (bb.minY < minY) minY = bb.minY;
      if (bb.maxX > maxX) maxX = bb.maxX; if (bb.maxY > maxY) maxY = bb.maxY;
    }
    var w = Math.max(10, maxX - minX), h = Math.max(10, maxY - minY);
    var scale = Math.min((vpW * 0.8) / w, (vpH * 0.8) / h);
    scale = Math.max(0.005, Math.min(20, scale));
    QCAD.state.view = { ox: -(minX + maxX) / 2, oy: -(minY + maxY) / 2, scale: scale };
    QCAD.renderBase(); QCAD.renderOverlay();
  };
})();
