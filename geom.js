(function () {
  'use strict';

  var QCAD = (window.QCAD = window.QCAD || {});
  var G = (QCAD.G = {});
  var EPS = 1e-6;
  var TAU = Math.PI * 2;

  G.EPS = EPS;
  G.TAU = TAU;

  G.dist = function (a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  };

  G.normAng = function (a) {
    a = a % TAU;
    return a < 0 ? a + TAU : a;
  };

  G.angBetween = function (a, start, end) {
    a = G.normAng(a);
    start = G.normAng(start);
    end = G.normAng(end);
    var span = G.normAng(end - start);
    if (span < EPS) span = TAU;
    var rel = G.normAng(a - start);
    return rel <= span + 1e-5;
  };

  G.arcSpan = function (start, end) {
    var s = G.normAng(end - start);
    return s < EPS ? TAU : s;
  };

  G.ptOnArc = function (cx, cy, r, ang) {
    return { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
  };

  G.projectPtToSeg = function (p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var l2 = dx * dx + dy * dy;
    if (l2 < EPS * EPS) return { x: a.x, y: a.y, t: 0, dist: G.dist(p, a) };
    var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    var tc = Math.max(0, Math.min(1, t));
    var q = { x: a.x + tc * dx, y: a.y + tc * dy };
    return { x: q.x, y: q.y, t: t, tc: tc, dist: G.dist(p, q) };
  };

  G.lineLineIntersect = function (a1, a2, b1, b2, segA, segB) {
    var dax = a2.x - a1.x, day = a2.y - a1.y;
    var dbx = b2.x - b1.x, dby = b2.y - b1.y;
    var den = dax * dby - day * dbx;
    if (Math.abs(den) < 1e-9) return null;
    var t = ((b1.x - a1.x) * dby - (b1.y - a1.y) * dbx) / den;
    var u = ((b1.x - a1.x) * day - (b1.y - a1.y) * dax) / den;
    if (segA && (t < -1e-5 || t > 1 + 1e-5)) return null;
    if (segB && (u < -1e-5 || u > 1 + 1e-5)) return null;
    return { x: a1.x + t * dax, y: a1.y + t * day, t: t, u: u };
  };

  G.lineCircleIntersect = function (a, b, cx, cy, r, segOnly) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var fx = a.x - cx, fy = a.y - cy;
    var A = dx * dx + dy * dy;
    if (A < EPS * EPS) return [];
    var B = 2 * (fx * dx + fy * dy);
    var C = fx * fx + fy * fy - r * r;
    var disc = B * B - 4 * A * C;
    if (disc < -1e-5) return [];
    if (disc < 0) disc = 0;
    var sq = Math.sqrt(disc);
    var ts = disc < 1e-8 ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
    var out = [];
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i];
      if (segOnly && (t < -1e-5 || t > 1 + 1e-5)) continue;
      out.push({ x: a.x + t * dx, y: a.y + t * dy, t: t });
    }
    return out;
  };

  G.circleCircleIntersect = function (c1, r1, c2, r2) {
    var dx = c2.x - c1.x, dy = c2.y - c1.y;
    var d = Math.hypot(dx, dy);
    if (d < EPS || d > r1 + r2 + 1e-5 || d < Math.abs(r1 - r2) - 1e-5) return [];
    var a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    var h2 = r1 * r1 - a * a;
    if (h2 < 0) h2 = 0;
    var h = Math.sqrt(h2);
    var xm = c1.x + (a * dx) / d;
    var ym = c1.y + (a * dy) / d;
    if (h < 1e-6) return [{ x: xm, y: ym }];
    var rx = (-dy * h) / d, ry = (dx * h) / d;
    return [{ x: xm + rx, y: ym + ry }, { x: xm - rx, y: ym - ry }];
  };

  G.polySegments = function (ent) {
    var segs = [];
    if (ent.type === 'line') {
      segs.push({ a: { x: ent.x1, y: ent.y1 }, b: { x: ent.x2, y: ent.y2 }, idx: 0 });
    } else if (ent.type === 'poly' && ent.pts && ent.pts.length >= 2) {
      var n = ent.pts.length;
      for (var i = 0; i < n - 1; i++) segs.push({ a: ent.pts[i], b: ent.pts[i + 1], idx: i });
      if (ent.closed && n > 2) segs.push({ a: ent.pts[n - 1], b: ent.pts[0], idx: n - 1 });
    }
    return segs;
  };

  G.intersectEntities = function (e1, e2) {
    var pts = [];
    var s1 = G.polySegments(e1), s2 = G.polySegments(e2);

    if (s1.length && s2.length) {
      for (var i = 0; i < s1.length; i++) {
        for (var j = 0; j < s2.length; j++) {
          var p = G.lineLineIntersect(s1[i].a, s1[i].b, s2[j].a, s2[j].b, true, true);
          if (p) pts.push(p);
        }
      }
      return pts;
    }

    if (s1.length && (e2.type === 'circle' || e2.type === 'arc')) {
      for (var i2 = 0; i2 < s1.length; i2++) {
        var r = G.lineCircleIntersect(s1[i2].a, s1[i2].b, e2.cx, e2.cy, e2.r, true);
        for (var k = 0; k < r.length; k++) {
          if (e2.type === 'circle' || G.angBetween(Math.atan2(r[k].y - e2.cy, r[k].x - e2.cx), e2.start, e2.end)) {
            pts.push(r[k]);
          }
        }
      }
      return pts;
    }

    if (s2.length && (e1.type === 'circle' || e1.type === 'arc')) {
      return G.intersectEntities(e2, e1);
    }

    if ((e1.type === 'circle' || e1.type === 'arc') && (e2.type === 'circle' || e2.type === 'arc')) {
      var cc = G.circleCircleIntersect({ x: e1.cx, y: e1.cy }, e1.r, { x: e2.cx, y: e2.cy }, e2.r);
      for (var c = 0; c < cc.length; c++) {
        var a1 = Math.atan2(cc[c].y - e1.cy, cc[c].x - e1.cx);
        var a2 = Math.atan2(cc[c].y - e2.cy, cc[c].x - e2.cx);
        var ok1 = e1.type === 'circle' || G.angBetween(a1, e1.start, e1.end);
        var ok2 = e2.type === 'circle' || G.angBetween(a2, e2.start, e2.end);
        if (ok1 && ok2) pts.push(cc[c]);
      }
      return pts;
    }
    return pts;
  };

  G.entityDist = function (ent, p) {
    if (ent.type === 'line') {
      return G.projectPtToSeg(p, { x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }).dist;
    }
    if (ent.type === 'poly') {
      var segs = G.polySegments(ent), best = Infinity;
      for (var i = 0; i < segs.length; i++) {
        var d = G.projectPtToSeg(p, segs[i].a, segs[i].b).dist;
        if (d < best) best = d;
      }
      return best;
    }
    if (ent.type === 'circle') {
      return Math.abs(Math.hypot(p.x - ent.cx, p.y - ent.cy) - ent.r);
    }
    if (ent.type === 'arc') {
      var ang = Math.atan2(p.y - ent.cy, p.x - ent.cx);
      if (G.angBetween(ang, ent.start, ent.end)) {
        return Math.abs(Math.hypot(p.x - ent.cx, p.y - ent.cy) - ent.r);
      }
      var p1 = G.ptOnArc(ent.cx, ent.cy, ent.r, ent.start);
      var p2 = G.ptOnArc(ent.cx, ent.cy, ent.r, ent.end);
      return Math.min(G.dist(p, p1), G.dist(p, p2));
    }
    if (ent.type === 'dim') {
      var dg = G.dimGeometry(ent);
      var p1 = { x: ent.x1, y: ent.y1 }, p2 = { x: ent.x2, y: ent.y2 };
      var dLine = G.projectPtToSeg(p, dg.d1, dg.d2).dist;
      var dExt1 = G.projectPtToSeg(p, p1, dg.d1).dist;
      var dExt2 = G.projectPtToSeg(p, p2, dg.d2).dist;
      var dLbl = G.dist(p, dg.mid);
      return Math.min(dLine, dExt1, dExt2, dLbl);
    }
    return Infinity;
  };

  G.dimGeometry = function (ent) {
    var mode = ent.mode || 'aligned';
    var pos = ent.pos || null;
    if (mode === 'horiz') {
      var dimY = pos ? pos.y : (Math.max(ent.y1, ent.y2) + (ent.offset || 0));
      var hd1 = { x: ent.x1, y: dimY }, hd2 = { x: ent.x2, y: dimY };
      return {
        d1: hd1, d2: hd2,
        mid: { x: (hd1.x + hd2.x) / 2, y: dimY },
        len: Math.abs(ent.x2 - ent.x1),
        ang: 0, nx: 0, ny: 1, mode: 'horiz'
      };
    }
    if (mode === 'vert') {
      var dimX = pos ? pos.x : (Math.max(ent.x1, ent.x2) + (ent.offset || 0));
      var vd1 = { x: dimX, y: ent.y1 }, vd2 = { x: dimX, y: ent.y2 };
      return {
        d1: vd1, d2: vd2,
        mid: { x: dimX, y: (vd1.y + vd2.y) / 2 },
        len: Math.abs(ent.y2 - ent.y1),
        ang: Math.PI / 2, nx: 1, ny: 0, mode: 'vert'
      };
    }
    var dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
    var len = Math.hypot(dx, dy);
    var safeLen = len || 1;
    var nx = -dy / safeLen, ny = dx / safeLen;
    var off = pos ? ((pos.x - ent.x1) * nx + (pos.y - ent.y1) * ny) : (ent.offset || 0);
    var d1 = { x: ent.x1 + nx * off, y: ent.y1 + ny * off };
    var d2 = { x: ent.x2 + nx * off, y: ent.y2 + ny * off };
    var mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
    return { d1: d1, d2: d2, mid: mid, len: len, ang: Math.atan2(dy, dx), nx: nx, ny: ny, mode: 'aligned' };
  };

  G.entityBBox = function (ent) {
    if (ent.type === 'line') {
      return { minX: Math.min(ent.x1, ent.x2), minY: Math.min(ent.y1, ent.y2), maxX: Math.max(ent.x1, ent.x2), maxY: Math.max(ent.y1, ent.y2) };
    }
    if (ent.type === 'poly' && ent.pts.length) {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (var i = 0; i < ent.pts.length; i++) {
        var pt = ent.pts[i];
        if (pt.x < minX) minX = pt.x; if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x; if (pt.y > maxY) maxY = pt.y;
      }
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
    }
    if (ent.type === 'circle' || ent.type === 'arc') {
      return { minX: ent.cx - ent.r, minY: ent.cy - ent.r, maxX: ent.cx + ent.r, maxY: ent.cy + ent.r };
    }
    if (ent.type === 'dim') {
      var dg = G.dimGeometry(ent);
      return {
        minX: Math.min(ent.x1, ent.x2, dg.d1.x, dg.d2.x),
        minY: Math.min(ent.y1, ent.y2, dg.d1.y, dg.d2.y),
        maxX: Math.max(ent.x1, ent.x2, dg.d1.x, dg.d2.x),
        maxY: Math.max(ent.y1, ent.y2, dg.d1.y, dg.d2.y)
      };
    }
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  };

  G.hitTest = function (p, tolWorld) {
    var best = null, bestD = tolWorld;
    var ents = QCAD.state.entities;
    for (var i = ents.length - 1; i >= 0; i--) {
      var e = ents[i];
      if (!QCAD.isEntityVisible(e)) continue;
      var d = G.entityDist(e, p);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  };

  G.entityGrips = function (ent) {
    if (ent.type === 'line') {
      return [
        { key: 'p1', x: ent.x1, y: ent.y1 },
        { key: 'p2', x: ent.x2, y: ent.y2 },
        { key: 'mid', x: (ent.x1 + ent.x2) / 2, y: (ent.y1 + ent.y2) / 2 }
      ];
    }
    if (ent.type === 'poly') {
      return ent.pts.map(function (pt, idx) { return { key: 'v' + idx, idx: idx, x: pt.x, y: pt.y }; });
    }
    if (ent.type === 'circle') {
      return [
        { key: 'c', x: ent.cx, y: ent.cy },
        { key: 'r0', x: ent.cx + ent.r, y: ent.cy }
      ];
    }
    if (ent.type === 'arc') {
      var p1 = G.ptOnArc(ent.cx, ent.cy, ent.r, ent.start);
      var p2 = G.ptOnArc(ent.cx, ent.cy, ent.r, ent.end);
      return [
        { key: 'c', x: ent.cx, y: ent.cy },
        { key: 'a1', x: p1.x, y: p1.y },
        { key: 'a2', x: p2.x, y: p2.y }
      ];
    }
    if (ent.type === 'dim') {
      var dg = G.dimGeometry(ent);
      return [
        { key: 'p1', x: ent.x1, y: ent.y1 },
        { key: 'p2', x: ent.x2, y: ent.y2 },
        { key: 'mid', x: dg.mid.x, y: dg.mid.y }
      ];
    }
    return [];
  };

  G.polyLengthArea = function (ent) {
    var segs = G.polySegments(ent);
    var len = 0;
    for (var i = 0; i < segs.length; i++) len += G.dist(segs[i].a, segs[i].b);
    var area = 0;
    if (ent.closed && ent.pts.length >= 3) {
      for (var j = 0; j < ent.pts.length; j++) {
        var a = ent.pts[j], b = ent.pts[(j + 1) % ent.pts.length];
        area += (a.x * b.y - b.x * a.y);
      }
      area = Math.abs(area) / 2;
    }
    return { len: len, area: area };
  };

  // --- SNAP ENGINE (8 PRIORITIES) ---
  G.findSnap = function (rawW, tolW, refPt) {
    var snaps = QCAD.state.snaps;
    var ents = QCAD.state.entities;
    var best = null;
    var bestPrio = 999;
    var bestDist = tolW;

    function consider(pt, type, prio) {
      var d = G.dist(rawW, pt);
      if (d > tolW) return;
      if (prio < bestPrio || (prio === bestPrio && d < bestDist)) {
        best = { x: pt.x, y: pt.y, type: type };
        bestPrio = prio;
        bestDist = d;
      }
    }

    // Collect nearby entities first for speed
    var nearEnts = [];
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!QCAD.isEntityVisible(e)) continue;
      var bb = G.entityBBox(e);
      if (rawW.x < bb.minX - tolW * 2 || rawW.x > bb.maxX + tolW * 2 ||
          rawW.y < bb.minY - tolW * 2 || rawW.y > bb.maxY + tolW * 2) continue;
      nearEnts.push(e);

      if (e.type === 'line') {
        if (snaps.end) { consider({ x: e.x1, y: e.y1 }, 'end', 1); consider({ x: e.x2, y: e.y2 }, 'end', 1); }
        if (snaps.mid) consider({ x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 }, 'mid', 3);
        if (snaps.perp && refPt) {
          var pr = G.projectPtToSeg(refPt, { x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
          if (pr.t >= 0 && pr.t <= 1) consider({ x: pr.x, y: pr.y }, 'perp', 5);
        }
        if (snaps.near) {
          var pn = G.projectPtToSeg(rawW, { x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
          consider({ x: pn.x, y: pn.y }, 'near', 6);
        }
      } else if (e.type === 'poly') {
        var segs = G.polySegments(e);
        for (var s = 0; s < segs.length; s++) {
          var sg = segs[s];
          if (snaps.end) { consider(sg.a, 'end', 1); consider(sg.b, 'end', 1); }
          if (snaps.mid) consider({ x: (sg.a.x + sg.b.x) / 2, y: (sg.a.y + sg.b.y) / 2 }, 'mid', 3);
          if (snaps.perp && refPt) {
            var ppr = G.projectPtToSeg(refPt, sg.a, sg.b);
            if (ppr.t >= 0 && ppr.t <= 1) consider({ x: ppr.x, y: ppr.y }, 'perp', 5);
          }
          if (snaps.near) {
            var ppn = G.projectPtToSeg(rawW, sg.a, sg.b);
            consider({ x: ppn.x, y: ppn.y }, 'near', 6);
          }
        }
      } else if (e.type === 'circle' || e.type === 'arc') {
        if (snaps.center) consider({ x: e.cx, y: e.cy }, 'center', 4);
        if (e.type === 'arc' && snaps.end) {
          consider(G.ptOnArc(e.cx, e.cy, e.r, e.start), 'end', 1);
          consider(G.ptOnArc(e.cx, e.cy, e.r, e.end), 'end', 1);
        }
        if (snaps.quad) {
          var qs = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2];
          for (var q = 0; q < 4; q++) {
            if (e.type === 'circle' || G.angBetween(qs[q], e.start, e.end)) {
              consider(G.ptOnArc(e.cx, e.cy, e.r, qs[q]), 'quad', 4);
            }
          }
        }
        if (snaps.near) {
          var a = Math.atan2(rawW.y - e.cy, rawW.x - e.cx);
          if (e.type === 'circle' || G.angBetween(a, e.start, e.end)) {
            consider(G.ptOnArc(e.cx, e.cy, e.r, a), 'near', 6);
          }
        }
      }
    }

    // Intersections among closest nearby entities (capped to 16 for 120fps on large DXFs)
    if (snaps.inter && nearEnts.length >= 2) {
      var closeEnts = [];
      for (var ci = 0; ci < nearEnts.length; ci++) {
        var cd = G.entityDist(nearEnts[ci], rawW);
        if (cd <= tolW * 1.6) closeEnts.push({ e: nearEnts[ci], d: cd });
      }
      if (closeEnts.length > 16) {
        closeEnts.sort(function (a, b) { return a.d - b.d; });
        closeEnts.length = 16;
      }
      for (var aIdx = 0; aIdx < closeEnts.length; aIdx++) {
        for (var bIdx = aIdx + 1; bIdx < closeEnts.length; bIdx++) {
          var ips = G.intersectEntities(closeEnts[aIdx].e, closeEnts[bIdx].e);
          for (var ip = 0; ip < ips.length; ip++) consider(ips[ip], 'inter', 2);
        }
      }
    }

    // Grid snap
    if (!best && snaps.grid) {
      var gs = QCAD.state.settings.gridStep || 100;
      var gx = Math.round(rawW.x / gs) * gs;
      var gy = Math.round(rawW.y / gs) * gs;
      if (Math.hypot(rawW.x - gx, rawW.y - gy) <= tolW * 0.7) {
        best = { x: gx, y: gy, type: 'grid' };
      }
    }

    return best;
  };

  // --- ANALYTICAL TRIM (D2): PREVIEW & APPLY ---
  G.computeTrim = function (target, clickPt, allEntities) {
    if (!target || QCAD.isEntityLocked(target)) return null;
    var others = allEntities.filter(function (e) { return e.id !== target.id && QCAD.isEntityVisible(e); });

    if (target.type === 'line') {
      var a = { x: target.x1, y: target.y1 }, b = { x: target.x2, y: target.y2 };
      var ts = [0, 1];
      for (var i = 0; i < others.length; i++) {
        var ips = G.intersectEntities(target, others[i]);
        for (var k = 0; k < ips.length; k++) {
          var pr = G.projectPtToSeg(ips[k], a, b);
          if (pr.t > 1e-4 && pr.t < 1 - 1e-4) ts.push(pr.t);
        }
      }
      ts.sort(function (x, y) { return x - y; });
      var uniq = [ts[0]];
      for (var u = 1; u < ts.length; u++) if (ts[u] - uniq[uniq.length - 1] > 1e-4) uniq.push(ts[u]);
      if (uniq.length <= 2) {
        return { removeEntity: target, cutPreview: QCAD.clone(target), addEntities: [] };
      }
      var ct = G.projectPtToSeg(clickPt, a, b).tc;
      var segIdx = 0;
      for (var s = 0; s < uniq.length - 1; s++) {
        if (ct >= uniq[s] - 1e-5 && ct <= uniq[s + 1] + 1e-5) { segIdx = s; break; }
      }
      function ptAt(t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
      var c1 = ptAt(uniq[segIdx]), c2 = ptAt(uniq[segIdx + 1]);
      var added = [];
      if (segIdx > 0) {
        var pEnd = ptAt(uniq[segIdx]);
        added.push({ id: QCAD.uid(), type: 'line', layer: target.layer, x1: a.x, y1: a.y, x2: pEnd.x, y2: pEnd.y });
      }
      if (segIdx < uniq.length - 2) {
        var pStart = ptAt(uniq[segIdx + 1]);
        added.push({ id: QCAD.uid(), type: 'line', layer: target.layer, x1: pStart.x, y1: pStart.y, x2: b.x, y2: b.y });
      }
      return {
        removeEntity: target,
        cutPreview: { type: 'line', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y },
        addEntities: added
      };
    }

    if (target.type === 'poly') {
      // Explode clicked segment, trim that segment, keep rest
      var segs = G.polySegments(target);
      var bestIdx = 0, bestD = Infinity;
      for (var p = 0; p < segs.length; p++) {
        var d = G.projectPtToSeg(clickPt, segs[p].a, segs[p].b).dist;
        if (d < bestD) { bestD = d; bestIdx = p; }
      }
      var segEnt = { id: target.id, type: 'line', layer: target.layer, x1: segs[bestIdx].a.x, y1: segs[bestIdx].a.y, x2: segs[bestIdx].b.x, y2: segs[bestIdx].b.y };
      var sub = G.computeTrim(segEnt, clickPt, others);
      var keep = [];
      for (var q = 0; q < segs.length; q++) {
        if (q === bestIdx) continue;
        keep.push({ id: QCAD.uid(), type: 'line', layer: target.layer, x1: segs[q].a.x, y1: segs[q].a.y, x2: segs[q].b.x, y2: segs[q].b.y });
      }
      return {
        removeEntity: target,
        cutPreview: sub.cutPreview,
        addEntities: keep.concat(sub.addEntities)
      };
    }

    if (target.type === 'circle') {
      var angs = [];
      for (var ci = 0; ci < others.length; ci++) {
        var cips = G.intersectEntities(target, others[ci]);
        for (var ck = 0; ck < cips.length; ck++) {
          angs.push(G.normAng(Math.atan2(cips[ck].y - target.cy, cips[ck].x - target.cx)));
        }
      }
      angs.sort(function (x, y) { return x - y; });
      var uAngs = [];
      for (var ca = 0; ca < angs.length; ca++) {
        if (!uAngs.length || angs[ca] - uAngs[uAngs.length - 1] > 1e-4) uAngs.push(angs[ca]);
      }
      if (uAngs.length < 2) {
        return { removeEntity: target, cutPreview: QCAD.clone(target), addEntities: [] };
      }
      var clickA = G.normAng(Math.atan2(clickPt.y - target.cy, clickPt.x - target.cx));
      var found = uAngs.length - 1;
      for (var m = 0; m < uAngs.length - 1; m++) {
        if (clickA >= uAngs[m] && clickA <= uAngs[m + 1]) { found = m; break; }
      }
      var aStart = uAngs[found];
      var aEnd = uAngs[(found + 1) % uAngs.length];
      return {
        removeEntity: target,
        cutPreview: { type: 'arc', cx: target.cx, cy: target.cy, r: target.r, start: aStart, end: aEnd },
        addEntities: [{ id: QCAD.uid(), type: 'arc', layer: target.layer, cx: target.cx, cy: target.cy, r: target.r, start: aEnd, end: aStart }]
      };
    }

    if (target.type === 'arc') {
      var span = G.arcSpan(target.start, target.end);
      var rels = [0, span];
      for (var ai = 0; ai < others.length; ai++) {
        var aips = G.intersectEntities(target, others[ai]);
        for (var ak = 0; ak < aips.length; ak++) {
          var rAng = G.normAng(Math.atan2(aips[ak].y - target.cy, aips[ak].x - target.cx) - target.start);
          if (rAng > 1e-4 && rAng < span - 1e-4) rels.push(rAng);
        }
      }
      rels.sort(function (x, y) { return x - y; });
      var uRels = [rels[0]];
      for (var ar = 1; ar < rels.length; ar++) if (rels[ar] - uRels[uRels.length - 1] > 1e-4) uRels.push(rels[ar]);
      if (uRels.length <= 2) {
        return { removeEntity: target, cutPreview: QCAD.clone(target), addEntities: [] };
      }
      var clickRel = G.normAng(Math.atan2(clickPt.y - target.cy, clickPt.x - target.cx) - target.start);
      var idxA = 0;
      for (var am = 0; am < uRels.length - 1; am++) {
        if (clickRel >= uRels[am] && clickRel <= uRels[am + 1]) { idxA = am; break; }
      }
      var cutS = G.normAng(target.start + uRels[idxA]);
      var cutE = G.normAng(target.start + uRels[idxA + 1]);
      var addArcs = [];
      if (idxA > 0) {
        addArcs.push({ id: QCAD.uid(), type: 'arc', layer: target.layer, cx: target.cx, cy: target.cy, r: target.r, start: target.start, end: cutS });
      }
      if (idxA < uRels.length - 2) {
        addArcs.push({ id: QCAD.uid(), type: 'arc', layer: target.layer, cx: target.cx, cy: target.cy, r: target.r, start: cutE, end: target.end });
      }
      return {
        removeEntity: target,
        cutPreview: { type: 'arc', cx: target.cx, cy: target.cy, r: target.r, start: cutS, end: cutE },
        addEntities: addArcs
      };
    }

    return null;
  };

  // --- OFFSET WITH MITER-JOIN CORNERS ---
  G.computeOffset = function (ent, sidePt, dist, copies, bothSides) {
    if (!ent || dist <= 0) return [];
    copies = Math.max(1, Math.min(20, copies || 1));
    var out = [];

    function singleOffset(sign, d) {
      if (ent.type === 'line') {
        var dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1;
        var len = Math.hypot(dx, dy);
        if (len < EPS) return null;
        var nx = (-dy / len) * sign * d, ny = (dx / len) * sign * d;
        return { id: QCAD.uid(), type: 'line', layer: ent.layer, x1: ent.x1 + nx, y1: ent.y1 + ny, x2: ent.x2 + nx, y2: ent.y2 + ny };
      }
      if (ent.type === 'circle') {
        var nr = ent.r + sign * d;
        if (nr <= 1e-3) return null;
        return { id: QCAD.uid(), type: 'circle', layer: ent.layer, cx: ent.cx, cy: ent.cy, r: nr };
      }
      if (ent.type === 'arc') {
        var nar = ent.r + sign * d;
        if (nar <= 1e-3) return null;
        return { id: QCAD.uid(), type: 'arc', layer: ent.layer, cx: ent.cx, cy: ent.cy, r: nar, start: ent.start, end: ent.end };
      }
      if (ent.type === 'poly') {
        var segs = G.polySegments(ent);
        if (!segs.length) return null;
        var shifted = [];
        for (var i = 0; i < segs.length; i++) {
          var s = segs[i];
          var sdx = s.b.x - s.a.x, sdy = s.b.y - s.a.y;
          var sl = Math.hypot(sdx, sdy) || 1;
          var snx = (-sdy / sl) * sign * d, sny = (sdx / sl) * sign * d;
          shifted.push({ a: { x: s.a.x + snx, y: s.a.y + sny }, b: { x: s.b.x + snx, y: s.b.y + sny } });
        }
        var pts = [];
        if (ent.closed) {
          for (var j = 0; j < shifted.length; j++) {
            var prev = shifted[(j - 1 + shifted.length) % shifted.length];
            var cur = shifted[j];
            var ip = G.lineLineIntersect(prev.a, prev.b, cur.a, cur.b, false, false);
            pts.push(ip ? { x: ip.x, y: ip.y } : cur.a);
          }
          return { id: QCAD.uid(), type: 'poly', layer: ent.layer, pts: pts, closed: true };
        } else {
          pts.push(shifted[0].a);
          for (var k = 0; k < shifted.length - 1; k++) {
            var ip2 = G.lineLineIntersect(shifted[k].a, shifted[k].b, shifted[k + 1].a, shifted[k + 1].b, false, false);
            pts.push(ip2 ? { x: ip2.x, y: ip2.y } : shifted[k].b);
          }
          pts.push(shifted[shifted.length - 1].b);
          return { id: QCAD.uid(), type: 'poly', layer: ent.layer, pts: pts, closed: false };
        }
      }
      return null;
    }

    // Determine side sign
    var sign = 1;
    if (ent.type === 'line') {
      var cross = (ent.x2 - ent.x1) * (sidePt.y - ent.y1) - (ent.y2 - ent.y1) * (sidePt.x - ent.x1);
      sign = cross >= 0 ? 1 : -1;
    } else if (ent.type === 'circle' || ent.type === 'arc') {
      sign = Math.hypot(sidePt.x - ent.cx, sidePt.y - ent.cy) >= ent.r ? 1 : -1;
    } else if (ent.type === 'poly') {
      var segs = G.polySegments(ent), bestS = segs[0], bestD = Infinity;
      for (var p = 0; p < segs.length; p++) {
        var pr = G.projectPtToSeg(sidePt, segs[p].a, segs[p].b);
        if (pr.dist < bestD) { bestD = pr.dist; bestS = segs[p]; }
      }
      var pc = (bestS.b.x - bestS.a.x) * (sidePt.y - bestS.a.y) - (bestS.b.y - bestS.a.y) * (sidePt.x - bestS.a.x);
      sign = pc >= 0 ? 1 : -1;
    }

    for (var c = 1; c <= copies; c++) {
      var r1 = singleOffset(sign, dist * c);
      if (r1) out.push(r1);
      if (bothSides) {
        var r2 = singleOffset(-sign, dist * c);
        if (r2) out.push(r2);
      }
    }
    return out;
  };

  // --- FILLET (RN) ---
  G.computeFillet = function (l1, l2, radius) {
    if (!l1 || !l2 || l1.type !== 'line' || l2.type !== 'line') return null;
    var ip = G.lineLineIntersect({ x: l1.x1, y: l1.y1 }, { x: l1.x2, y: l1.y2 }, { x: l2.x1, y: l2.y1 }, { x: l2.x2, y: l2.y2 }, false, false);
    if (!ip) return null;
    var far1 = G.dist(ip, { x: l1.x1, y: l1.y1 }) > G.dist(ip, { x: l1.x2, y: l1.y2 }) ? { x: l1.x1, y: l1.y1 } : { x: l1.x2, y: l1.y2 };
    var far2 = G.dist(ip, { x: l2.x1, y: l2.y1 }) > G.dist(ip, { x: l2.x2, y: l2.y2 }) ? { x: l2.x1, y: l2.y1 } : { x: l2.x2, y: l2.y2 };
    var v1x = far1.x - ip.x, v1y = far1.y - ip.y, len1 = Math.hypot(v1x, v1y);
    var v2x = far2.x - ip.x, v2y = far2.y - ip.y, len2 = Math.hypot(v2x, v2y);
    if (len1 < EPS || len2 < EPS) return null;
    v1x /= len1; v1y /= len1; v2x /= len2; v2y /= len2;

    if (radius <= 0.1) {
      return {
        newL1: { id: l1.id, type: 'line', layer: l1.layer, x1: far1.x, y1: far1.y, x2: ip.x, y2: ip.y },
        newL2: { id: l2.id, type: 'line', layer: l2.layer, x1: far2.x, y1: far2.y, x2: ip.x, y2: ip.y },
        arc: null
      };
    }

    var dot = Math.max(-1, Math.min(1, v1x * v2x + v1y * v2y));
    var ang = Math.acos(dot);
    if (ang < 1e-3 || Math.PI - ang < 1e-3) return null;
    var tanDist = radius / Math.tan(ang / 2);
    if (tanDist > len1 || tanDist > len2) return null;

    var t1 = { x: ip.x + v1x * tanDist, y: ip.y + v1y * tanDist };
    var t2 = { x: ip.x + v2x * tanDist, y: ip.y + v2y * tanDist };
    var bx = v1x + v2x, by = v1y + v2y, bl = Math.hypot(bx, by);
    bx /= bl; by /= bl;
    var cDist = radius / Math.sin(ang / 2);
    var center = { x: ip.x + bx * cDist, y: ip.y + by * cDist };
    var a1 = G.normAng(Math.atan2(t1.y - center.y, t1.x - center.x));
    var a2 = G.normAng(Math.atan2(t2.y - center.y, t2.x - center.x));
    var span = G.arcSpan(a1, a2);
    var start = span <= Math.PI ? a1 : a2;
    var end = span <= Math.PI ? a2 : a1;

    return {
      newL1: { id: l1.id, type: 'line', layer: l1.layer, x1: far1.x, y1: far1.y, x2: t1.x, y2: t1.y },
      newL2: { id: l2.id, type: 'line', layer: l2.layer, x1: far2.x, y1: far2.y, x2: t2.x, y2: t2.y },
      arc: { id: QCAD.uid(), type: 'arc', layer: l1.layer, cx: center.x, cy: center.y, r: radius, start: start, end: end }
    };
  };

  // --- TRANSFORMATIONS ---
  G.translateEntity = function (ent, dx, dy) {
    var e = QCAD.clone(ent);
    if (e.type === 'line' || e.type === 'dim') {
      e.x1 += dx; e.y1 += dy; e.x2 += dx; e.y2 += dy;
      if (e.pos) { e.pos.x += dx; e.pos.y += dy; }
    }
    else if (e.type === 'circle' || e.type === 'arc') { e.cx += dx; e.cy += dy; }
    else if (e.type === 'poly') { e.pts.forEach(function (p) { p.x += dx; p.y += dy; }); }
    return e;
  };

  G.rotatePt = function (p, c, rad) {
    var cos = Math.cos(rad), sin = Math.sin(rad);
    var dx = p.x - c.x, dy = p.y - c.y;
    return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
  };

  G.rotateEntity = function (ent, c, rad) {
    var e = QCAD.clone(ent);
    if (e.type === 'line' || e.type === 'dim') {
      var p1 = G.rotatePt({ x: e.x1, y: e.y1 }, c, rad);
      var p2 = G.rotatePt({ x: e.x2, y: e.y2 }, c, rad);
      e.x1 = p1.x; e.y1 = p1.y; e.x2 = p2.x; e.y2 = p2.y;
      if (e.pos) e.pos = G.rotatePt(e.pos, c, rad);
    } else if (e.type === 'circle') {
      var pc = G.rotatePt({ x: e.cx, y: e.cy }, c, rad);
      e.cx = pc.x; e.cy = pc.y;
    } else if (e.type === 'arc') {
      var pa = G.rotatePt({ x: e.cx, y: e.cy }, c, rad);
      e.cx = pa.x; e.cy = pa.y;
      e.start = G.normAng(e.start + rad);
      e.end = G.normAng(e.end + rad);
    } else if (e.type === 'poly') {
      e.pts = e.pts.map(function (p) { return G.rotatePt(p, c, rad); });
    }
    return e;
  };

  G.mirrorPt = function (p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var l2 = dx * dx + dy * dy;
    if (l2 < EPS) return { x: p.x, y: p.y };
    var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    var projX = a.x + t * dx, projY = a.y + t * dy;
    return { x: 2 * projX - p.x, y: 2 * projY - p.y };
  };

  G.mirrorEntity = function (ent, a, b) {
    var e = QCAD.clone(ent);
    if (e.type === 'line' || e.type === 'dim') {
      var p1 = G.mirrorPt({ x: e.x1, y: e.y1 }, a, b);
      var p2 = G.mirrorPt({ x: e.x2, y: e.y2 }, a, b);
      e.x1 = p1.x; e.y1 = p1.y; e.x2 = p2.x; e.y2 = p2.y;
      if (e.pos) e.pos = G.mirrorPt(e.pos, a, b);
    } else if (e.type === 'circle') {
      var pc = G.mirrorPt({ x: e.cx, y: e.cy }, a, b);
      e.cx = pc.x; e.cy = pc.y;
    } else if (e.type === 'arc') {
      var pa = G.mirrorPt({ x: e.cx, y: e.cy }, a, b);
      var ps = G.mirrorPt(G.ptOnArc(e.cx, e.cy, e.r, e.start), a, b);
      var pe = G.mirrorPt(G.ptOnArc(e.cx, e.cy, e.r, e.end), a, b);
      e.cx = pa.x; e.cy = pa.y;
      e.start = G.normAng(Math.atan2(pe.y - pa.y, pe.x - pa.x));
      e.end = G.normAng(Math.atan2(ps.y - pa.y, ps.x - pa.x));
    } else if (e.type === 'poly') {
      e.pts = e.pts.map(function (p) { return G.mirrorPt(p, a, b); });
    }
    return e;
  };

  // --- BUILT-IN SMOKE TEST ---
  G.runSmokeTest = function () {
    var results = [];
    function check(name, cond) { results.push((cond ? 'OK ' : 'FAIL ') + name); }
    var l1 = { id: 't1', type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 };
    var l2 = { id: 't2', type: 'line', layer: '0', x1: 50, y1: -50, x2: 50, y2: 50 };
    var ips = G.intersectEntities(l1, l2);
    check('Line-Line', ips.length === 1 && Math.abs(ips[0].x - 50) < 1e-4);

    var c1 = { id: 'c1', type: 'circle', layer: '0', cx: 0, cy: 0, r: 50 };
    var c2 = { id: 'c2', type: 'circle', layer: '0', cx: 50, cy: 0, r: 50 };
    var cips = G.intersectEntities(c1, c2);
    check('Circle-Circle', cips.length === 2);

    var tr = G.computeTrim(c1, { x: 50, y: 0 }, [c1, c2]);
    check('Trim Circle', tr && tr.addEntities.length === 1 && tr.addEntities[0].type === 'arc');

    var rect = { id: 'r1', type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
    var offs = G.computeOffset(rect, { x: 120, y: 50 }, 20, 1, false);
    check('Offset Miter', offs.length === 1 && offs[0].pts.length === 4);

    if (QCAD.DXF) {
      var dxfText = QCAD.DXF.exportText([l1, c1, tr.addEntities[0]], QCAD.defaultLayers());
      var parsed = QCAD.DXF.parseText(dxfText);
      check('DXF R12 Roundtrip', parsed.length === 3);
    }
    return results.join(' | ');
  };
})();
