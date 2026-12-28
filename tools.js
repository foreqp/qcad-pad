(function () {
  'use strict';

  var QCAD = (window.QCAD = window.QCAD || {});
  var G = QCAD.G;

  var TOOL_GROUPS = [
    { id: 'select', type: 'single', tool: 'select' },
    { id: 'draw', type: 'folder', ru: 'Черч.', en: 'Draw', tools: ['line', 'polyline', 'rect', 'circle', 'arc'] },
    { id: 'edit', type: 'folder', ru: 'Прав.', en: 'Edit', tools: ['trim', 'trimBoth', 'offset', 'extend', 'fillet', 'divide', 'join'] },
    { id: 'transform', type: 'folder', ru: 'Тран.', en: 'Xform', tools: ['move', 'rotate', 'mirror'] },
    { id: 'measure', type: 'folder', ru: 'Разм.', en: 'Dim', tools: ['dim', 'measure'] },
    { id: 'del', type: 'single', tool: 'del' }
  ];
  var lastToolInGroup = {
    draw: 'line',
    edit: 'trim',
    transform: 'move',
    measure: 'dim'
  };
  var openFolderId = null;

  // Active tool step state
  var stepPts = [];
  var pickedEnts = [];
  var draggingGrip = null;
  var marqueeStart = null;
  var liveOffsetEnt = null;
  var liveOffsetDragged = false;
  var liveTrimPreview = null;
  var numpadCallback = null;
  var npReplaceOnFirstKey = false;
  var lastDirAng = 0;

  function closeNumpad() {
    var np = document.getElementById('numpad');
    if (np) np.classList.add('hidden');
    numpadCallback = null;
    npReplaceOnFirstKey = false;
  }

  // Multi-touch state
  var pointers = new Map();
  var gestureActive = false;
  var gestureStartDist = 0;
  var gestureStartScale = 1;
  var gestureStartMid = null;
  var gestureStartView = null;
  var tapFingerCount = 0;
  var tapStartTime = 0;
  var tapMoved = false;
  var pendingTouchClick = null;
  var aimingPoint = false;
  var aimingRawW = null;
  var aimingLastPt = null;
  var aimingLastSnap = null;
  var AIM_TOOLS = { line: 1, polyline: 1, rect: 1, circle: 1, arc: 1, dim: 1, measure: 1, move: 1, rotate: 1, mirror: 1 };

  function pruneStalePointers() {
    var now = Date.now();
    pointers.forEach(function (val, key) {
      if (!val || now - (val.ts || 0) > 2500) pointers.delete(key);
    });
  }

  function forceResetPointers() {
    pointers.clear();
    gestureActive = false;
    gestureStartDist = 0;
    gestureStartScale = (QCAD.state.view && isFinite(QCAD.state.view.scale)) ? QCAD.state.view.scale : 0.25;
    gestureStartMid = null;
    gestureStartView = null;
    tapFingerCount = 0;
    tapStartTime = 0;
    tapMoved = false;
    pendingTouchClick = null;
    aimingPoint = false;
    aimingRawW = null;
    aimingLastPt = null;
    aimingLastSnap = null;
    draggingGrip = null;
    marqueeStart = null;
    liveOffsetDragged = false;
    liveTrimPreview = null;
    if (QCAD.overlayState) {
      QCAD.overlayState.aiming = false;
      QCAD.overlayState.marquee = null;
      QCAD.overlayState.trimCut = null;
      QCAD.overlayState.ghosts = [];
      QCAD.overlayState.polarLine = null;
    }
    if (QCAD.renderOverlay) QCAD.renderOverlay();
  }
  QCAD.resetInputState = forceResetPointers;

  function resetGestureAnchor() {
    var pts = Array.from(pointers.values());
    gestureStartScale = QCAD.state.view.scale;
    gestureStartView = QCAD.clone(QCAD.state.view);
    if (pts.length >= 2) {
      gestureStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      gestureStartMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    } else if (pts.length === 1) {
      gestureStartDist = 0;
      gestureStartMid = { x: pts[0].x, y: pts[0].y };
    }
  }

  function worldTol() {
    return (QCAD.state.settings.snapRad || 20) / QCAD.state.view.scale;
  }

  function applyPolar(rawW, refPt) {
    QCAD.overlayState.polarLine = null;
    if (!refPt) return rawW;
    var step = QCAD.state.settings.polarStep || 45;
    if (step <= 0) return rawW;
    var dx = rawW.x - refPt.x, dy = rawW.y - refPt.y;
    var d = Math.hypot(dx, dy);
    if (d < 1e-4) return rawW;
    var angDeg = Math.atan2(dy, dx) * 180 / Math.PI;
    var nearest = Math.round(angDeg / step) * step;
    if (Math.abs(angDeg - nearest) <= 6) {
      var rad = nearest * Math.PI / 180;
      var snapped = { x: refPt.x + d * Math.cos(rad), y: refPt.y + d * Math.sin(rad) };
      var far = { x: refPt.x + (d + 2000 / QCAD.state.view.scale) * Math.cos(rad), y: refPt.y + (d + 2000 / QCAD.state.view.scale) * Math.sin(rad) };
      QCAD.overlayState.polarLine = { a: refPt, b: far };
      return snapped;
    }
    return rawW;
  }

  function resolvePoint(rawW, refPt) {
    var tol = worldTol();
    var sn = G.findSnap(rawW, tol, refPt);
    QCAD.overlayState.snap = sn;
    if (sn) {
      QCAD.overlayState.polarLine = null;
      return { x: sn.x, y: sn.y };
    }
    return applyPolar(rawW, refPt);
  }

  function applyAxisLock(pt, base) {
    var lock = QCAD.state.opts.axisLock;
    if (lock === 'x') return { x: pt.x, y: base.y };
    if (lock === 'y') return { x: base.x, y: pt.y };
    return pt;
  }

  function clearOverlayDraft() {
    var ov = QCAD.overlayState;
    ov.draft = [];
    ov.ghosts = [];
    ov.trimCut = null;
    ov.polarLine = null;
    ov.badge = null;
    ov.marquee = null;
    ov.aiming = false;
  }

  function resetToolState() {
    stepPts = [];
    pickedEnts = [];
    draggingGrip = null;
    marqueeStart = null;
    liveOffsetEnt = null;
    liveOffsetDragged = false;
    liveTrimPreview = null;
    aimingPoint = false;
    aimingRawW = null;
    aimingLastPt = null;
    aimingLastSnap = null;
    closeNumpad();
    clearOverlayDraft();
    updatePrompt();
    QCAD.renderOverlay();
  }
  QCAD.onStateRestored = resetToolState;

  function findGroupForTool(id) {
    for (var i = 0; i < TOOL_GROUPS.length; i++) {
      var g = TOOL_GROUPS[i];
      if (g.type === 'folder' && g.tools.indexOf(id) !== -1) return g.id;
    }
    return null;
  }

  function closeToolFlyout() {
    openFolderId = null;
    var fl = document.getElementById('toolFlyout');
    if (fl) fl.classList.add('hidden');
    document.querySelectorAll('.folder-btn.open').forEach(function (el) {
      el.classList.remove('open');
    });
  }

  function setTool(id) {
    closeToolFlyout();
    var grp = findGroupForTool(id);
    if (grp) lastToolInGroup[grp] = id;
    if (id === 'del' && QCAD.state.selected.length) {
      deleteSelected();
      return;
    }
    if (id === 'join' && QCAD.state.selected.length >= 2) {
      joinEntities(QCAD.state.selected.slice());
      return;
    }
    QCAD.state.tool = id;
    resetToolState();
    QCAD.refreshUI();
  }

  function deleteSelected() {
    var sel = QCAD.state.selected;
    if (!sel.length) return;
    QCAD.state.entities = QCAD.state.entities.filter(function (e) {
      return sel.indexOf(e.id) === -1 || QCAD.isEntityLocked(e);
    });
    QCAD.state.selected = [];
    QCAD.pushUndo();
    QCAD.renderBase(); QCAD.renderOverlay(); QCAD.refreshUI();
  }

  function joinEntities(ids) {
    var lines = QCAD.state.entities.filter(function (e) { return ids.indexOf(e.id) !== -1 && e.type === 'line' && !QCAD.isEntityLocked(e); });
    if (lines.length < 2) { QCAD.toast('Select 2+ touching lines'); return; }
    var used = new Set();
    var added = [];
    var removedIds = new Set();

    for (var i = 0; i < lines.length; i++) {
      if (used.has(lines[i].id)) continue;
      used.add(lines[i].id);
      var chain = [{ x: lines[i].x1, y: lines[i].y1 }, { x: lines[i].x2, y: lines[i].y2 }];
      var groupIds = [lines[i].id];
      var extended = true;
      while (extended) {
        extended = false;
        for (var j = 0; j < lines.length; j++) {
          if (used.has(lines[j].id)) continue;
          var a = { x: lines[j].x1, y: lines[j].y1 }, b = { x: lines[j].x2, y: lines[j].y2 };
          var head = chain[0], tail = chain[chain.length - 1];
          if (G.dist(tail, a) < 1e-2) { chain.push(b); used.add(lines[j].id); groupIds.push(lines[j].id); extended = true; }
          else if (G.dist(tail, b) < 1e-2) { chain.push(a); used.add(lines[j].id); groupIds.push(lines[j].id); extended = true; }
          else if (G.dist(head, b) < 1e-2) { chain.unshift(a); used.add(lines[j].id); groupIds.push(lines[j].id); extended = true; }
          else if (G.dist(head, a) < 1e-2) { chain.unshift(b); used.add(lines[j].id); groupIds.push(lines[j].id); extended = true; }
        }
      }
      if (groupIds.length >= 2) {
        groupIds.forEach(function (gid) { removedIds.add(gid); });
        var closed = G.dist(chain[0], chain[chain.length - 1]) < 1e-2;
        if (closed) chain.pop();
        added.push({ id: QCAD.uid(), type: 'poly', layer: lines[i].layer, pts: chain, closed: closed });
      }
    }
    if (!added.length) { QCAD.toast('Lines do not touch'); return; }
    QCAD.state.entities = QCAD.state.entities.filter(function (e) { return !removedIds.has(e.id); }).concat(added);
    QCAD.state.selected = added.map(function (e) { return e.id; });
    QCAD.pushUndo();
    QCAD.renderBase(); QCAD.renderOverlay(); QCAD.refreshUI();
    QCAD.toast('Joined ' + removedIds.size + ' lines');
  }

  function updatePrompt() {
    var el = document.getElementById('statusPrompt');
    if (!el) return;
    var t = QCAD.state.tool;
    var key = t;
    if (t === 'line') key = stepPts.length ? 'line2' : 'line1';
    else if (t === 'polyline') key = stepPts.length ? 'poly2' : 'poly1';
    else if (t === 'rect') key = stepPts.length ? 'rect2' : 'rect1';
    else if (t === 'circle') key = stepPts.length ? 'circle2' : 'circle1';
    else if (t === 'arc') key = stepPts.length === 0 ? 'arc1' : (stepPts.length === 1 ? 'arc2' : 'arc3');
    else if (t === 'trimBoth') key = pickedEnts.length ? 'trimBoth2' : 'trimBoth1';
    else if (t === 'extend') key = pickedEnts.length ? 'extend2' : 'extend1';
    else if (t === 'fillet') key = pickedEnts.length ? 'fillet2' : 'fillet1';
    else if (t === 'move') key = stepPts.length ? 'move2' : 'move1';
    else if (t === 'rotate') key = stepPts.length ? 'rot2' : 'rot1';
    else if (t === 'mirror') key = stepPts.length ? 'mir2' : 'mir1';
    else if (t === 'dim') key = stepPts.length === 0 ? 'dim1' : (stepPts.length === 1 ? 'dim2' : 'dim3');
    else if (t === 'measure') key = stepPts.length ? 'ms2' : 'ms1';
    el.textContent = QCAD.t('prompts.' + key);
  }

  // --- POINTER HANDLERS ---
  function getCanvasPos(e) {
    var r = document.getElementById('overlayCanvas').getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function resolveAimPoint(rawW, refPt) {
    var pt = resolvePoint(rawW, refPt);
    var sn = QCAD.overlayState.snap;
    var now = Date.now();
    // Stabilize corner snaps (end/inter) against micro-slip when lifting Apple Pencil
    if (sn && (sn.type === 'end' || sn.type === 'inter')) {
      var sp = QCAD.w2s(rawW.x, rawW.y);
      aimingLastSnap = { x: sn.x, y: sn.y, type: sn.type, sx: sp.x, sy: sp.y, ts: now };
      aimingLastPt = { x: sn.x, y: sn.y };
      return aimingLastPt;
    }
    if (aimingLastSnap && now - aimingLastSnap.ts < 180) {
      var curS = QCAD.w2s(rawW.x, rawW.y);
      if (Math.hypot(curS.x - aimingLastSnap.sx, curS.y - aimingLastSnap.sy) <= 11) {
        QCAD.overlayState.snap = { x: aimingLastSnap.x, y: aimingLastSnap.y, type: aimingLastSnap.type };
        QCAD.overlayState.polarLine = null;
        aimingLastPt = { x: aimingLastSnap.x, y: aimingLastSnap.y };
        return aimingLastPt;
      }
    }
    aimingLastPt = { x: pt.x, y: pt.y };
    return aimingLastPt;
  }

  function onPointerDown(e) {
    if (e.button === 2) { resetToolState(); return; }
    if (openFolderId) {
      closeToolFlyout();
      return;
    }
    pruneStalePointers();

    var now = Date.now();
    var pType = e.pointerType || 'mouse';

    // Apple Pencil mode: ignore stray palm touches while pen is actively drawing,
    // and cleanly separate 1-finger touch pan from pen drafting.
    if (QCAD.state.settings.pencilOnly && pType === 'touch') {
      if (aimingPoint || draggingGrip) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: 'touch', ts: now });
      gestureActive = true;
      resetGestureAnchor();
      if (pointers.size === 1) {
        tapFingerCount = 1;
        tapStartTime = now;
        tapMoved = false;
      } else {
        tapFingerCount = Math.max(tapFingerCount, pointers.size);
      }
      return;
    }

    // If Apple Pencil touches down while a stale/active touch pan existed, hand off cleanly to pen
    if (pType === 'pen' && gestureActive && QCAD.state.settings.pencilOnly) {
      forceResetPointers();
    }

    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: pType, ts: now });

    if (pointers.size >= 2) {
      gestureActive = true;
      pendingTouchClick = null;
      aimingPoint = false;
      aimingRawW = null;
      aimingLastPt = null;
      aimingLastSnap = null;
      QCAD.overlayState.aiming = false;
      draggingGrip = null;
      marqueeStart = null;
      liveOffsetDragged = false;
      liveTrimPreview = null;
      QCAD.overlayState.marquee = null;
      QCAD.overlayState.trimCut = null;
      resetGestureAnchor();
      tapFingerCount = Math.max(tapFingerCount, pointers.size);
      if (!tapStartTime) tapStartTime = now;
      tapMoved = false;
      QCAD.renderOverlay();
      return;
    }

    tapFingerCount = 1;
    tapStartTime = now;
    tapMoved = false;

    var sPos = getCanvasPos(e);
    var rawW = QCAD.s2w(sPos.x, sPos.y);
    if (!isFinite(rawW.x) || !isFinite(rawW.y)) {
      if (QCAD.sanitizeView) QCAD.sanitizeView();
      return;
    }
    var tool = QCAD.state.tool;

    if (tool === 'trim') {
      var hitT = G.hitTest(rawW, worldTol());
      if (hitT) {
        liveTrimPreview = G.computeTrim(hitT, rawW, QCAD.state.entities);
        QCAD.overlayState.trimCut = liveTrimPreview ? liveTrimPreview.cutPreview : null;
        QCAD.renderOverlay();
      }
      return;
    }

    if (tool === 'offset') {
      if (!liveOffsetEnt) {
        var hitO = G.hitTest(rawW, worldTol());
        if (hitO) {
          liveOffsetEnt = hitO;
          liveOffsetDragged = false;
          QCAD.overlayState.hoverId = hitO.id;
          QCAD.renderOverlay();
        }
      } else {
        applyOffsetToSide(liveOffsetEnt, rawW);
        liveOffsetEnt = null;
        QCAD.overlayState.hoverId = null;
        clearOverlayDraft();
        QCAD.renderOverlay();
      }
      return;
    }

    if (tool === 'select') {
      var tol = worldTol();
      for (var i = 0; i < QCAD.state.selected.length; i++) {
        var se = QCAD.state.entities.find(function (x) { return x.id === QCAD.state.selected[i]; });
        if (!se || QCAD.isEntityLocked(se)) continue;
        var grips = G.entityGrips(se);
        for (var g = 0; g < grips.length; g++) {
          if (G.dist(rawW, grips[g]) < tol * 0.9) {
            draggingGrip = { ent: se, grip: grips[g] };
            return;
          }
        }
      }
      marqueeStart = rawW;
      return;
    }

    if ((pType === 'pen' || pType === 'touch') && AIM_TOOLS[tool]) {
      aimingPoint = true;
      aimingRawW = { x: rawW.x, y: rawW.y };
      aimingLastSnap = null;
      QCAD.overlayState.aiming = true;
      var refA = stepPts.length ? stepPts[stepPts.length - 1] : null;
      var ptA = resolveAimPoint(rawW, refA);
      QCAD.overlayState.cursorW = ptA;
      updateDraftPreview(ptA);
      QCAD.renderOverlay();
      return;
    }

    if (pType === 'touch') {
      pendingTouchClick = { x: rawW.x, y: rawW.y };
    } else {
      handleToolClick(rawW);
    }
  }

  function onPointerMove(e) {
    var now = Date.now();
    if (pointers.has(e.pointerId)) {
      var prev = pointers.get(e.pointerId);
      if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 8) tapMoved = true;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: prev.type, ts: now });
    }

    if (gestureActive) {
      if (!gestureStartView || !gestureStartMid) {
        resetGestureAnchor();
        return;
      }
      var pts = Array.from(pointers.values());
      if (pts.length === 1 && QCAD.state.settings.pencilOnly) {
        var dx1 = (pts[0].x - gestureStartMid.x) / Math.max(0.005, gestureStartView.scale);
        var dy1 = -(pts[0].y - gestureStartMid.y) / Math.max(0.005, gestureStartView.scale);
        var nx = gestureStartView.ox + dx1;
        var ny = gestureStartView.oy + dy1;
        if (isFinite(nx) && isFinite(ny)) {
          QCAD.state.view.ox = nx;
          QCAD.state.view.oy = ny;
          QCAD.renderBase(); QCAD.renderOverlay();
        }
      } else if (pts.length >= 2) {
        var curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        // Guard against divide-by-zero when transitioning from 1-finger pan to 2-finger pinch
        if (gestureStartDist <= 12 || curDist <= 4) {
          resetGestureAnchor();
          return;
        }
        var curMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        var ratio = curDist / gestureStartDist;
        var newScale = Math.max(0.005, Math.min(30, gestureStartScale * ratio));
        if (!isFinite(newScale)) { resetGestureAnchor(); return; }

        var r = document.getElementById('overlayCanvas').getBoundingClientRect();
        var mx0 = gestureStartMid.x - r.left - r.width / 2;
        var my0 = -(gestureStartMid.y - r.top - r.height / 2);
        var mx1 = curMid.x - r.left - r.width / 2;
        var my1 = -(curMid.y - r.top - r.height / 2);
        var worldAtMidX = mx0 / gestureStartScale - gestureStartView.ox;
        var worldAtMidY = my0 / gestureStartScale - gestureStartView.oy;
        var nOx = mx1 / newScale - worldAtMidX;
        var nOy = my1 / newScale - worldAtMidY;
        if (isFinite(nOx) && isFinite(nOy)) {
          QCAD.state.view.scale = newScale;
          QCAD.state.view.ox = nOx;
          QCAD.state.view.oy = nOy;
          QCAD.renderBase(); QCAD.renderOverlay();
        }
      }
      return;
    }

    var sPos = getCanvasPos(e);
    var rawW = QCAD.s2w(sPos.x, sPos.y);
    if (!isFinite(rawW.x) || !isFinite(rawW.y)) return;
    var tool = QCAD.state.tool;
    var refPt = stepPts.length ? stepPts[stepPts.length - 1] : null;
    var stCoords = document.getElementById('statusCoords');

    if (draggingGrip) {
      var gp = resolvePoint(rawW, draggingGrip.grip);
      moveEntityGrip(draggingGrip.ent, draggingGrip.grip, gp);
      QCAD.renderBase(); QCAD.renderOverlay();
      return;
    }

    if (marqueeStart && tool === 'select') {
      if (G.dist(marqueeStart, rawW) > worldTol() * 0.3) {
        QCAD.overlayState.marquee = { a: marqueeStart, b: rawW };
        QCAD.renderOverlay();
      }
      return;
    }

    if (tool === 'trim' && pointers.size === 1) {
      var hitT = G.hitTest(rawW, worldTol());
      liveTrimPreview = hitT ? G.computeTrim(hitT, rawW, QCAD.state.entities) : null;
      QCAD.overlayState.trimCut = liveTrimPreview ? liveTrimPreview.cutPreview : null;
      QCAD.renderOverlay();
      return;
    }

    if (tool === 'offset' && liveOffsetEnt && pointers.size === 1) {
      if (G.entityDist(liveOffsetEnt, rawW) > worldTol() * 0.4) {
        liveOffsetDragged = true;
      }
      var o = QCAD.state.opts;
      QCAD.overlayState.ghosts = G.computeOffset(liveOffsetEnt, rawW, o.offsetDist, o.offsetCopies, o.offsetBoth);
      QCAD.overlayState.cursorW = rawW;
      QCAD.overlayState.badge = o.offsetDist + ' mm';
      QCAD.renderOverlay();
      return;
    }

    if (aimingPoint) {
      aimingRawW = { x: rawW.x, y: rawW.y };
      var ptAim = resolveAimPoint(rawW, refPt);
      QCAD.overlayState.cursorW = ptAim;
      if (stCoords) {
        stCoords.textContent =
          'X: ' + ptAim.x.toFixed(1) + '  Y: ' + ptAim.y.toFixed(1) +
          '  (@' + (ptAim.x - QCAD.state.rz.x).toFixed(1) + ',' + (ptAim.y - QCAD.state.rz.y).toFixed(1) + ')';
      }
      updateDraftPreview(ptAim);
      QCAD.renderOverlay();
      return;
    }

    var pt = resolvePoint(rawW, refPt);
    QCAD.overlayState.cursorW = pt;
    if (stCoords) {
      stCoords.textContent =
        'X: ' + pt.x.toFixed(1) + '  Y: ' + pt.y.toFixed(1) +
        '  (@' + (pt.x - QCAD.state.rz.x).toFixed(1) + ',' + (pt.y - QCAD.state.rz.y).toFixed(1) + ')';
    }

    if (['select', 'trim', 'trimBoth', 'offset', 'extend', 'fillet', 'divide', 'del'].indexOf(tool) !== -1) {
      var hv = G.hitTest(rawW, worldTol());
      QCAD.overlayState.hoverId = hv ? hv.id : null;
    } else {
      QCAD.overlayState.hoverId = null;
    }

    updateDraftPreview(pt);
    QCAD.renderOverlay();
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);

    // On pointercancel (OS gesture / rotation), abort cleanly without placing stray points
    if (e.type === 'pointercancel') {
      if (pointers.size === 0) forceResetPointers();
      else if (gestureActive) resetGestureAnchor();
      return;
    }

    if (gestureActive) {
      if (pointers.size > 0) {
        resetGestureAnchor();
      } else {
        var dt = Date.now() - tapStartTime;
        if (!tapMoved && dt < 280) {
          if (tapFingerCount === 2) QCAD.undo();
          else if (tapFingerCount === 3) QCAD.redo();
        }
        gestureActive = false;
        gestureStartDist = 0;
        tapFingerCount = 0;
        tapStartTime = 0;
      }
      return;
    }

    if (aimingPoint) {
      var finalPt = aimingLastPt ? { x: aimingLastPt.x, y: aimingLastPt.y } : null;
      var commitRaw = aimingRawW || QCAD.s2w(getCanvasPos(e).x, getCanvasPos(e).y);
      aimingPoint = false;
      aimingRawW = null;
      aimingLastPt = null;
      aimingLastSnap = null;
      QCAD.overlayState.aiming = false;
      handleToolClick(commitRaw, finalPt);
      return;
    }

    if (pendingTouchClick) {
      var ptc = pendingTouchClick;
      pendingTouchClick = null;
      if (!tapMoved) handleToolClick(ptc);
      return;
    }

    var sPos = getCanvasPos(e);
    var rawW = QCAD.s2w(sPos.x, sPos.y);
    var tool = QCAD.state.tool;

    if (draggingGrip) {
      draggingGrip = null;
      QCAD.pushUndo();
      QCAD.refreshUI();
      return;
    }

    if (marqueeStart && tool === 'select') {
      var ovM = QCAD.overlayState.marquee;
      if (ovM) {
        selectByMarquee(ovM.a, ovM.b);
      } else {
        var hitS = G.hitTest(rawW, worldTol());
        if (hitS) {
          var idx = QCAD.state.selected.indexOf(hitS.id);
          if (idx === -1) QCAD.state.selected.push(hitS.id);
          else QCAD.state.selected.splice(idx, 1);
        } else {
          QCAD.state.selected = [];
        }
      }
      marqueeStart = null;
      QCAD.overlayState.marquee = null;
      QCAD.renderBase(); QCAD.renderOverlay(); QCAD.refreshUI();
      return;
    }

    if (tool === 'trim' && liveTrimPreview) {
      applyTrimResult(liveTrimPreview);
      liveTrimPreview = null;
      QCAD.overlayState.trimCut = null;
      QCAD.renderOverlay();
      return;
    }

    if (tool === 'offset' && liveOffsetEnt && liveOffsetDragged) {
      applyOffsetToSide(liveOffsetEnt, rawW);
      liveOffsetEnt = null;
      liveOffsetDragged = false;
      QCAD.overlayState.hoverId = null;
      clearOverlayDraft();
      QCAD.renderOverlay();
    }
  }

  function onWheel(e) {
    e.preventDefault();
    var sPos = getCanvasPos(e);
    var before = QCAD.s2w(sPos.x, sPos.y);
    var factor = e.deltaY < 0 ? 1.12 : 0.89;
    QCAD.state.view.scale = Math.max(0.005, Math.min(30, QCAD.state.view.scale * factor));
    var after = QCAD.s2w(sPos.x, sPos.y);
    QCAD.state.view.ox += (after.x - before.x);
    QCAD.state.view.oy += (after.y - before.y);
    QCAD.renderBase(); QCAD.renderOverlay();
  }

  function applyTrimResult(res) {
    if (!res || !res.removeEntity) return;
    QCAD.state.entities = QCAD.state.entities.filter(function (x) { return x.id !== res.removeEntity.id; }).concat(res.addEntities);
    QCAD.pushUndo();
    QCAD.renderBase(); QCAD.renderOverlay();
  }

  function applyOffsetToSide(ent, sidePt) {
    var o = QCAD.state.opts;
    var created = G.computeOffset(ent, sidePt, o.offsetDist, o.offsetCopies, o.offsetBoth);
    if (!created.length) return;
    QCAD.state.entities = QCAD.state.entities.concat(created);
    QCAD.pushUndo();
    QCAD.renderBase(); QCAD.renderOverlay();
  }

  function selectByMarquee(a, b) {
    var crossing = b.x < a.x;
    var minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    var minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    var out = [];
    var ents = QCAD.state.entities;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!QCAD.isEntityVisible(e)) continue;
      var bb = G.entityBBox(e);
      if (crossing) {
        if (bb.maxX >= minX && bb.minX <= maxX && bb.maxY >= minY && bb.minY <= maxY) out.push(e.id);
      } else {
        if (bb.minX >= minX && bb.maxX <= maxX && bb.minY >= minY && bb.maxY <= maxY) out.push(e.id);
      }
    }
    QCAD.state.selected = out;
  }

  function moveEntityGrip(ent, grip, pt) {
    if (ent.type === 'line') {
      if (grip.key === 'p1') { ent.x1 = pt.x; ent.y1 = pt.y; }
      else if (grip.key === 'p2') { ent.x2 = pt.x; ent.y2 = pt.y; }
      else if (grip.key === 'mid') {
        var dx = pt.x - (ent.x1 + ent.x2) / 2, dy = pt.y - (ent.y1 + ent.y2) / 2;
        ent.x1 += dx; ent.y1 += dy; ent.x2 += dx; ent.y2 += dy;
      }
    } else if (ent.type === 'poly') {
      ent.pts[grip.idx] = { x: pt.x, y: pt.y };
    } else if (ent.type === 'circle') {
      if (grip.key === 'c') { ent.cx = pt.x; ent.cy = pt.y; }
      else ent.r = Math.max(1, G.dist({ x: ent.cx, y: ent.cy }, pt));
    } else if (ent.type === 'arc') {
      if (grip.key === 'c') { ent.cx = pt.x; ent.cy = pt.y; }
      else if (grip.key === 'a1') ent.start = G.normAng(Math.atan2(pt.y - ent.cy, pt.x - ent.cx));
      else if (grip.key === 'a2') ent.end = G.normAng(Math.atan2(pt.y - ent.cy, pt.x - ent.cx));
    } else if (ent.type === 'dim') {
      if (grip.key === 'p1') { ent.x1 = pt.x; ent.y1 = pt.y; }
      else if (grip.key === 'p2') { ent.x2 = pt.x; ent.y2 = pt.y; }
      else if (grip.key === 'mid') {
        ent.pos = { x: pt.x, y: pt.y };
        var ddx = ent.x2 - ent.x1, ddy = ent.y2 - ent.y1, dl = Math.hypot(ddx, ddy) || 1;
        ent.offset = ((pt.x - ent.x1) * (-ddy / dl) + (pt.y - ent.y1) * (ddx / dl));
      }
    }
    grip.x = pt.x; grip.y = pt.y;
  }

  function updateDraftPreview(pt) {
    var tool = QCAD.state.tool;
    var ov = QCAD.overlayState;
    ov.draft = [];
    ov.ghosts = [];
    ov.badge = null;
    if (!stepPts.length) return;

    var p0 = stepPts[0];
    if (tool === 'line') {
      var lDist = G.dist(p0, pt);
      if (lDist > 1e-3) lastDirAng = Math.atan2(pt.y - p0.y, pt.x - p0.x);
      ov.draft.push({ type: 'line', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y });
      ov.badge = lDist.toFixed(1) + ' mm  ' + (Math.atan2(pt.y - p0.y, pt.x - p0.x) * 180 / Math.PI).toFixed(1) + '°';
    } else if (tool === 'polyline') {
      var last = stepPts[stepPts.length - 1];
      var plDist = G.dist(last, pt);
      if (plDist > 1e-3) lastDirAng = Math.atan2(pt.y - last.y, pt.x - last.x);
      ov.draft.push({ type: 'poly', pts: stepPts.concat([pt]), closed: false });
      ov.badge = plDist.toFixed(1) + ' mm';
    } else if (tool === 'rect') {
      ov.draft.push({ type: 'poly', closed: true, pts: [p0, { x: pt.x, y: p0.y }, pt, { x: p0.x, y: pt.y }] });
      ov.badge = Math.abs(pt.x - p0.x).toFixed(1) + ' × ' + Math.abs(pt.y - p0.y).toFixed(1);
    } else if (tool === 'circle') {
      var r = G.dist(p0, pt);
      ov.draft.push({ type: 'circle', cx: p0.x, cy: p0.y, r: r });
      ov.badge = 'R ' + r.toFixed(1) + ' mm';
    } else if (tool === 'arc') {
      if (stepPts.length === 1) {
        ov.draft.push({ type: 'circle', cx: p0.x, cy: p0.y, r: G.dist(p0, pt) });
      } else {
        var rA = G.dist(p0, stepPts[1]);
        var sA = G.normAng(Math.atan2(stepPts[1].y - p0.y, stepPts[1].x - p0.x));
        var eA = G.normAng(Math.atan2(pt.y - p0.y, pt.x - p0.x));
        ov.draft.push({ type: 'arc', cx: p0.x, cy: p0.y, r: rA, start: sA, end: eA });
      }
    } else if (tool === 'move') {
      var tPt = applyAxisLock(pt, p0);
      var dx = tPt.x - p0.x, dy = tPt.y - p0.y;
      if (Math.hypot(dx, dy) > 1e-3) lastDirAng = Math.atan2(dy, dx);
      var selEnts = QCAD.state.entities.filter(function (e) { return QCAD.state.selected.indexOf(e.id) !== -1; });
      ov.ghosts = selEnts.map(function (e) { return G.translateEntity(e, dx, dy); });
      ov.badge = 'dX ' + dx.toFixed(1) + '  dY ' + dy.toFixed(1);
    } else if (tool === 'rotate') {
      var ang = Math.atan2(pt.y - p0.y, pt.x - p0.x);
      var rEnts = QCAD.state.entities.filter(function (e) { return QCAD.state.selected.indexOf(e.id) !== -1; });
      ov.ghosts = rEnts.map(function (e) { return G.rotateEntity(e, p0, ang); });
      ov.badge = (ang * 180 / Math.PI).toFixed(1) + '°';
    } else if (tool === 'mirror') {
      ov.draft.push({ type: 'line', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y });
      var mEnts = QCAD.state.entities.filter(function (e) { return QCAD.state.selected.indexOf(e.id) !== -1; });
      ov.ghosts = mEnts.map(function (e) { return G.mirrorEntity(e, p0, pt); });
    } else if (tool === 'dim') {
      var dMode = QCAD.state.opts.dimMode || 'aligned';
      if (stepPts.length === 1) {
        ov.draft.push({ type: 'line', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y });
        var dVal = dMode === 'horiz' ? Math.abs(pt.x - p0.x) : (dMode === 'vert' ? Math.abs(pt.y - p0.y) : G.dist(p0, pt));
        ov.badge = dVal.toFixed(1) + ' mm';
      } else {
        var p1 = stepPts[1];
        var ddx = p1.x - p0.x, ddy = p1.y - p0.y, dl = Math.hypot(ddx, ddy) || 1;
        var off = ((pt.x - p0.x) * (-ddy / dl) + (pt.y - p0.y) * (ddx / dl));
        ov.draft.push({ type: 'dim', mode: dMode, x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y, pos: { x: pt.x, y: pt.y }, offset: off });
      }
    } else if (tool === 'measure') {
      ov.draft.push({ type: 'line', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y });
      ov.badge = G.dist(p0, pt).toFixed(2) + ' mm';
    }
  }

  function handleToolClick(rawW, preResolvedPt) {
    var tool = QCAD.state.tool;
    var refPt = stepPts.length ? stepPts[stepPts.length - 1] : null;
    var pt = preResolvedPt ? { x: preResolvedPt.x, y: preResolvedPt.y } : resolvePoint(rawW, refPt);
    if (!isFinite(pt.x) || !isFinite(pt.y)) return;
    var layer = QCAD.state.activeLayer;

    if (tool === 'line') {
      if (!stepPts.length) { stepPts.push(pt); QCAD.state.rz = pt; }
      else {
        var a = stepPts[0];
        if (G.dist(a, pt) > 1e-4) {
          lastDirAng = Math.atan2(pt.y - a.y, pt.x - a.x);
          QCAD.state.entities.push({ id: QCAD.uid(), type: 'line', layer: layer, x1: a.x, y1: a.y, x2: pt.x, y2: pt.y });
          QCAD.state.rz = pt;
          QCAD.pushUndo();
          stepPts = [pt]; // Continuous line chain like QCAD
          QCAD.renderBase();
        }
      }
    } else if (tool === 'polyline') {
      stepPts.push(pt);
      QCAD.state.rz = pt;
      QCAD.refreshUI();
    } else if (tool === 'rect') {
      if (!stepPts.length) { stepPts.push(pt); QCAD.state.rz = pt; }
      else {
        var r0 = stepPts[0];
        QCAD.state.entities.push({
          id: QCAD.uid(), type: 'poly', layer: layer, closed: true,
          pts: [r0, { x: pt.x, y: r0.y }, pt, { x: r0.x, y: pt.y }]
        });
        QCAD.state.rz = pt;
        stepPts = [];
        QCAD.pushUndo();
        clearOverlayDraft();
        QCAD.renderBase();
      }
    } else if (tool === 'circle') {
      if (!stepPts.length) { stepPts.push(pt); QCAD.state.rz = pt; }
      else {
        var rad = G.dist(stepPts[0], pt);
        if (rad > 1e-3) {
          QCAD.state.entities.push({ id: QCAD.uid(), type: 'circle', layer: layer, cx: stepPts[0].x, cy: stepPts[0].y, r: rad });
          QCAD.pushUndo();
          stepPts = [];
          clearOverlayDraft();
          QCAD.renderBase();
        }
      }
    } else if (tool === 'arc') {
      stepPts.push(pt);
      if (stepPts.length === 3) {
        var ac = stepPts[0], rA = G.dist(ac, stepPts[1]);
        if (rA > 1e-3) {
          var sA = G.normAng(Math.atan2(stepPts[1].y - ac.y, stepPts[1].x - ac.x));
          var eA = G.normAng(Math.atan2(stepPts[2].y - ac.y, stepPts[2].x - ac.x));
          QCAD.state.entities.push({ id: QCAD.uid(), type: 'arc', layer: layer, cx: ac.x, cy: ac.y, r: rA, start: sA, end: eA });
          QCAD.pushUndo();
        }
        stepPts = []; clearOverlayDraft(); QCAD.renderBase();
      }
    } else if (tool === 'trimBoth' || tool === 'fillet') {
      var h = G.hitTest(rawW, worldTol());
      if (!h || h.type !== 'line') { QCAD.toast('Pick a line'); return; }
      pickedEnts.push(h);
      if (pickedEnts.length === 2) {
        var rF = tool === 'trimBoth' ? 0 : QCAD.state.opts.filletRadius;
        var res = G.computeFillet(pickedEnts[0], pickedEnts[1], rF);
        if (res) {
          QCAD.state.entities = QCAD.state.entities.map(function (e) {
            if (e.id === res.newL1.id) return res.newL1;
            if (e.id === res.newL2.id) return res.newL2;
            return e;
          });
          if (res.arc) QCAD.state.entities.push(res.arc);
          QCAD.pushUndo();
          QCAD.renderBase();
        } else {
          QCAD.toast('Cannot compute corner/fillet');
        }
        pickedEnts = [];
      }
    } else if (tool === 'extend') {
      var he = G.hitTest(rawW, worldTol());
      if (!he) return;
      if (!pickedEnts.length) { pickedEnts.push(he); QCAD.toast('Boundary picked'); }
      else if (he.type === 'line') {
        var bnd = pickedEnts[0];
        var ips = [];
        if (bnd.type === 'line') {
          var ip = G.lineLineIntersect({ x: he.x1, y: he.y1 }, { x: he.x2, y: he.y2 }, { x: bnd.x1, y: bnd.y1 }, { x: bnd.x2, y: bnd.y2 }, false, true);
          if (ip) ips.push(ip);
        } else if (bnd.type === 'circle' || bnd.type === 'arc') {
          ips = G.lineCircleIntersect({ x: he.x1, y: he.y1 }, { x: he.x2, y: he.y2 }, bnd.cx, bnd.cy, bnd.r, false);
        }
        if (ips.length) {
          var nearP1 = G.dist(rawW, { x: he.x1, y: he.y1 }) < G.dist(rawW, { x: he.x2, y: he.y2 });
          var endPt = nearP1 ? { x: he.x1, y: he.y1 } : { x: he.x2, y: he.y2 };
          ips.sort(function (a, b) { return G.dist(endPt, a) - G.dist(endPt, b); });
          if (nearP1) { he.x1 = ips[0].x; he.y1 = ips[0].y; }
          else { he.x2 = ips[0].x; he.y2 = ips[0].y; }
          QCAD.pushUndo(); QCAD.renderBase();
        }
      }
    } else if (tool === 'divide') {
      var hd = G.hitTest(rawW, worldTol());
      if (!hd || QCAD.isEntityLocked(hd)) return;
      if (hd.type === 'line') {
        var pr = G.projectPtToSeg(pt, { x: hd.x1, y: hd.y1 }, { x: hd.x2, y: hd.y2 });
        if (pr.t > 0.01 && pr.t < 0.99) {
          var lA = { id: QCAD.uid(), type: 'line', layer: hd.layer, x1: hd.x1, y1: hd.y1, x2: pr.x, y2: pr.y };
          var lB = { id: QCAD.uid(), type: 'line', layer: hd.layer, x1: pr.x, y1: pr.y, x2: hd.x2, y2: hd.y2 };
          QCAD.state.entities = QCAD.state.entities.filter(function (x) { return x.id !== hd.id; }).concat([lA, lB]);
          QCAD.pushUndo(); QCAD.renderBase();
        }
      }
    } else if (tool === 'join') {
      var hj = G.hitTest(rawW, worldTol());
      if (hj && hj.type === 'line') {
        if (QCAD.state.selected.indexOf(hj.id) === -1) QCAD.state.selected.push(hj.id);
        QCAD.renderBase();
        if (QCAD.state.selected.length >= 2) joinEntities(QCAD.state.selected.slice());
      }
    } else if (tool === 'move') {
      if (!QCAD.state.selected.length) { QCAD.toast('Select objects first (V)'); return; }
      if (!stepPts.length) { stepPts.push(pt); }
      else {
        var tPt = applyAxisLock(pt, stepPts[0]);
        var dx = tPt.x - stepPts[0].x, dy = tPt.y - stepPts[0].y;
        applyTransform(function (e) { return G.translateEntity(e, dx, dy); });
        if (!QCAD.state.opts.copyMode) stepPts = [];
        clearOverlayDraft(); QCAD.renderBase();
      }
    } else if (tool === 'rotate') {
      if (!QCAD.state.selected.length) { QCAD.toast('Select objects first (V)'); return; }
      if (!stepPts.length) { stepPts.push(pt); QCAD.refreshUI(); }
      else {
        var ang = Math.atan2(pt.y - stepPts[0].y, pt.x - stepPts[0].x);
        applyTransform(function (e) { return G.rotateEntity(e, stepPts[0], ang); });
        stepPts = []; clearOverlayDraft(); QCAD.renderBase();
      }
    } else if (tool === 'mirror') {
      if (!QCAD.state.selected.length) { QCAD.toast('Select objects first (V)'); return; }
      if (!stepPts.length) { stepPts.push(pt); QCAD.refreshUI(); }
      else {
        applyTransform(function (e) { return G.mirrorEntity(e, stepPts[0], pt); });
        stepPts = []; clearOverlayDraft(); QCAD.renderBase();
      }
    } else if (tool === 'dim') {
      stepPts.push(pt);
      if (stepPts.length === 3) {
        var d0 = stepPts[0], d1 = stepPts[1];
        var dMode = QCAD.state.opts.dimMode || 'aligned';
        var ddx = d1.x - d0.x, ddy = d1.y - d0.y, dl = Math.hypot(ddx, ddy) || 1;
        var off = ((pt.x - d0.x) * (-ddy / dl) + (pt.y - d0.y) * (ddx / dl));
        QCAD.state.entities.push({ id: QCAD.uid(), type: 'dim', layer: 'dims', mode: dMode, x1: d0.x, y1: d0.y, x2: d1.x, y2: d1.y, pos: { x: pt.x, y: pt.y }, offset: off });
        QCAD.pushUndo();
        stepPts = []; clearOverlayDraft(); QCAD.renderBase();
      }
    } else if (tool === 'measure') {
      if (!stepPts.length) stepPts.push(pt);
      else {
        var d = G.dist(stepPts[0], pt);
        var aDeg = Math.atan2(pt.y - stepPts[0].y, pt.x - stepPts[0].x) * 180 / Math.PI;
        QCAD.toast('D = ' + d.toFixed(2) + ' mm | ∠ ' + aDeg.toFixed(1) + '°');
        stepPts = []; clearOverlayDraft();
      }
    } else if (tool === 'del') {
      var hdel = G.hitTest(rawW, worldTol());
      if (hdel && !QCAD.isEntityLocked(hdel)) {
        QCAD.state.entities = QCAD.state.entities.filter(function (x) { return x.id !== hdel.id; });
        QCAD.pushUndo(); QCAD.renderBase();
      }
    }

    updatePrompt();
    QCAD.renderOverlay();
  }

  function applyTransform(fn) {
    var sel = QCAD.state.selected;
    var copy = QCAD.state.opts.copyMode;
    if (copy) {
      var clones = [];
      QCAD.state.entities.forEach(function (e) {
        if (sel.indexOf(e.id) !== -1) {
          var ne = fn(e);
          ne.id = QCAD.uid();
          clones.push(ne);
        }
      });
      QCAD.state.entities = QCAD.state.entities.concat(clones);
    } else {
      QCAD.state.entities = QCAD.state.entities.map(function (e) {
        if (sel.indexOf(e.id) !== -1 && !QCAD.isEntityLocked(e)) return fn(e);
        return e;
      });
    }
    QCAD.pushUndo();
  }

  function finishPolyline(closed) {
    if (stepPts.length >= 2) {
      QCAD.state.entities.push({ id: QCAD.uid(), type: 'poly', layer: QCAD.state.activeLayer, pts: stepPts.slice(), closed: !!closed });
      QCAD.pushUndo();
      QCAD.renderBase();
    }
    resetToolState();
    QCAD.refreshUI();
  }

  // --- NUMPAD INPUT ---
  function parseNum(s) {
    return parseFloat(String(s || '').trim().replace(',', '.'));
  }

  function openNumpad(title, initial, cb) {
    numpadCallback = cb;
    var hasInit = initial != null && String(initial) !== '';
    npReplaceOnFirstKey = hasInit;
    document.getElementById('npTitle').textContent = title;
    document.getElementById('npInput').value = hasInit ? String(initial) : '';
    document.getElementById('numpad').classList.remove('hidden');
  }

  function getActiveDirAng(base) {
    var cur = QCAD.overlayState.cursorW;
    if (cur && G.dist(base, cur) > 1e-3) {
      var a = Math.atan2(cur.y - base.y, cur.x - base.x);
      if (isFinite(a)) return a;
    }
    return isFinite(lastDirAng) ? lastDirAng : 0;
  }

  function applyNumpadValue(val) {
    var isRu = QCAD.state.lang === 'ru';
    val = String(val || '').replace(/\s+/g, '');
    if (!val) return;
    if (numpadCallback) {
      var fn = numpadCallback;
      numpadCallback = null;
      npReplaceOnFirstKey = false;
      fn(val);
      return;
    }
    npReplaceOnFirstKey = false;

    var tool = QCAD.state.tool;
    var base = stepPts.length ? stepPts[stepPts.length - 1] : QCAD.state.rz;

    // 1) Relative or absolute coordinates: @dx,dy or x,y (bypass snap!)
    if (val.indexOf(',') !== -1) {
      var rel = val[0] === '@';
      var parts = (rel ? val.slice(1) : val).split(',');
      if (parts.length === 2 && parts[0] !== '' && parts[1] !== '') {
        var vx = parseFloat(parts[0]), vy = parseFloat(parts[1]);
        if (isFinite(vx) && isFinite(vy)) {
          var targetCoord = rel ? { x: base.x + vx, y: base.y + vy } : { x: vx, y: vy };
          // For rect step 2 with @w,h use first corner
          if (tool === 'rect' && stepPts.length === 1 && rel) {
            targetCoord = { x: stepPts[0].x + vx, y: stepPts[0].y + vy };
          }
          handleToolClick(targetCoord, targetCoord);
          QCAD.toast((rel ? '@' : '') + vx + ',' + vy);
          return;
        }
      }
      QCAD.toast(isRu ? 'Формат координат: @dx,dy или x,y' : 'Coord format: @dx,dy or x,y');
      return;
    }

    // 2) Polar input: len<angle or <angle
    if (val.indexOf('<') !== -1) {
      var pParts = val.split('<');
      var degVal = parseNum(pParts[1]);
      if (!isFinite(degVal)) {
        QCAD.toast(isRu ? 'Неверный угол' : 'Invalid angle');
        return;
      }
      var radVal = degVal * Math.PI / 180;
      lastDirAng = radVal;
      if (pParts[0] === '' || pParts[0] === '@') {
        QCAD.toast((isRu ? 'Угол задан: ' : 'Angle set: ') + degVal + '°');
        return;
      }
      var pLen = parseNum(pParts[0]);
      if (isFinite(pLen) && pLen !== 0) {
        if ((tool === 'line' || tool === 'polyline') && stepPts.length >= 1) {
          var tp = { x: base.x + pLen * Math.cos(radVal), y: base.y + pLen * Math.sin(radVal) };
          handleToolClick(tp, tp);
          QCAD.toast(pLen + ' mm < ' + degVal + '°');
        } else if (tool === 'move' && stepPts.length === 1) {
          var tm = { x: stepPts[0].x + pLen * Math.cos(radVal), y: stepPts[0].y + pLen * Math.sin(radVal) };
          handleToolClick(tm, tm);
        } else if (tool === 'rotate' && stepPts.length === 1) {
          applyTransform(function (e) { return G.rotateEntity(e, stepPts[0], radVal); });
          stepPts = []; clearOverlayDraft(); QCAD.renderBase(); QCAD.refreshUI();
        } else {
          QCAD.toast(isRu ? 'Сначала укажите 1-ю точку' : 'Pick 1st point first');
        }
        return;
      }
      return;
    }

    // 3) Single numeric value (accepts dot or comma)
    var num = parseNum(val);
    if (!isFinite(num)) {
      QCAD.toast(isRu ? 'Неверное число' : 'Invalid number');
      return;
    }
    if (tool === 'circle') {
      if (stepPts.length === 1 && num > 0) {
        var cp = { x: stepPts[0].x + num, y: stepPts[0].y };
        handleToolClick(cp, cp);
        QCAD.toast('R = ' + num + ' mm');
      } else {
        QCAD.toast(isRu ? 'Сначала укажите центр круга' : 'Pick circle center first');
      }
    } else if (tool === 'line' || tool === 'polyline') {
      if (stepPts.length >= 1) {
        var ang = getActiveDirAng(base);
        var lp = { x: base.x + num * Math.cos(ang), y: base.y + num * Math.sin(ang) };
        handleToolClick(lp, lp);
        QCAD.toast(num + ' mm');
      } else {
        QCAD.toast(isRu ? 'Сначала укажите 1-ю точку' : 'Pick 1st point first');
      }
    } else if (tool === 'move') {
      if (stepPts.length === 1) {
        var mAng = QCAD.state.opts.axisLock === 'x' ? 0 : (QCAD.state.opts.axisLock === 'y' ? Math.PI / 2 : getActiveDirAng(stepPts[0]));
        var mp = { x: stepPts[0].x + num * Math.cos(mAng), y: stepPts[0].y + num * Math.sin(mAng) };
        handleToolClick(mp, mp);
        QCAD.toast(num + ' mm');
      } else {
        QCAD.toast(isRu ? 'Укажите базовую точку MV' : 'Pick Move base point first');
      }
    } else if (tool === 'rotate') {
      if (stepPts.length === 1) {
        applyTransform(function (e) { return G.rotateEntity(e, stepPts[0], num * Math.PI / 180); });
        stepPts = []; clearOverlayDraft(); QCAD.renderBase(); QCAD.refreshUI();
        QCAD.toast(num + '°');
      } else {
        QCAD.toast(isRu ? 'Укажите центр поворота RO' : 'Pick Rotate center first');
      }
    } else if (tool === 'rect') {
      QCAD.toast(isRu ? 'Для RE введите @шир,выс' : 'For RE enter @w,h');
    } else if (tool === 'dim' && stepPts.length === 2) {
      var d0 = stepPts[0], d1 = stepPts[1];
      var ddx = d1.x - d0.x, ddy = d1.y - d0.y, dl = Math.hypot(ddx, ddy) || 1;
      var nx = -ddy / dl, ny = ddx / dl;
      var dmMode = QCAD.state.opts.dimMode || 'aligned';
      var offPt;
      if (dmMode === 'horiz') offPt = { x: (d0.x + d1.x) / 2, y: Math.max(d0.y, d1.y) + num };
      else if (dmMode === 'vert') offPt = { x: Math.max(d0.x, d1.x) + num, y: (d0.y + d1.y) / 2 };
      else offPt = { x: d0.x + nx * num, y: d0.y + ny * num };
      handleToolClick(offPt, offPt);
      QCAD.toast(num + ' mm');
    } else if (tool === 'offset') {
      if (num > 0) {
        QCAD.state.opts.offsetDist = Math.abs(num);
        QCAD.scheduleSave();
        QCAD.refreshUI();
        QCAD.toast((isRu ? 'Офсет: ' : 'Offset: ') + Math.abs(num) + ' mm');
      }
    } else if (tool === 'fillet') {
      QCAD.state.opts.filletRadius = Math.max(0, num);
      QCAD.scheduleSave();
      QCAD.refreshUI();
      QCAD.toast('R = ' + Math.max(0, num) + ' mm');
    } else {
      QCAD.toast(isRu ? 'Выберите инструмент с вводом числа' : 'Select a numeric tool first');
    }
  }

  // --- UI RENDERING ---
  function ensureFlyoutEl() {
    var fl = document.getElementById('toolFlyout');
    if (!fl) {
      fl = document.createElement('div');
      fl.id = 'toolFlyout';
      fl.className = 'tool-flyout hidden';
      ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (evtName) {
        fl.addEventListener(evtName, function (ev) { ev.stopPropagation(); });
      });
      var vp = document.getElementById('viewport');
      if (vp) vp.appendChild(fl);
    }
    return fl;
  }

  function renderFlyout(group, anchorBtn) {
    var fl = ensureFlyoutEl();
    var lang = QCAD.state.lang === 'ru' ? 'ru' : 'en';
    fl.innerHTML = '<div class="tf-head">' + group[lang] + '</div><div class="tf-grid"></div>';
    var grid = fl.querySelector('.tf-grid');
    group.tools.forEach(function (tid) {
      var pair = QCAD.t('tools.' + tid);
      var b = document.createElement('button');
      b.className = 'tf-btn' + (QCAD.state.tool === tid ? ' active' : '');
      b.innerHTML = '<span class="t-code">' + pair[0] + '</span><span class="t-sub">' + pair[1] + '</span>';
      b.onclick = function (ev) {
        ev.stopPropagation();
        setTool(tid);
      };
      grid.appendChild(b);
    });
    var vp = document.getElementById('viewport');
    var vpRect = vp ? vp.getBoundingClientRect() : { top: 0, height: 600 };
    var bRect = anchorBtn ? anchorBtn.getBoundingClientRect() : { top: vpRect.top + 8 };
    var topPos = Math.max(8, bRect.top - vpRect.top - 4);
    fl.style.top = Math.min(topPos, Math.max(8, vpRect.height - 230)) + 'px';
    fl.classList.remove('hidden');
  }

  function renderToolGrid() {
    var grid = document.getElementById('toolGrid');
    grid.innerHTML = '';
    grid.className = 'tool-rail';
    var lang = QCAD.state.lang === 'ru' ? 'ru' : 'en';
    var activeTool = QCAD.state.tool;
    var activeGrp = findGroupForTool(activeTool);

    TOOL_GROUPS.forEach(function (g) {
      var btn = document.createElement('button');
      if (g.type === 'single') {
        var pair = QCAD.t('tools.' + g.tool);
        btn.className = 'tool-btn rail-btn' + (activeTool === g.tool ? ' active' : '');
        btn.innerHTML = '<span class="t-code">' + pair[0] + '</span><span class="t-sub">' + pair[1] + '</span>';
        btn.onclick = function (ev) {
          ev.stopPropagation();
          setTool(g.tool);
        };
      } else {
        var showToolId = (activeGrp === g.id) ? activeTool : (lastToolInGroup[g.id] || g.tools[0]);
        var tPair = QCAD.t('tools.' + showToolId);
        var isActive = (activeGrp === g.id);
        var isOpen = (openFolderId === g.id);
        btn.className = 'tool-btn rail-btn folder-btn' + (isActive ? ' active' : '') + (isOpen ? ' open' : '');
        btn.innerHTML =
          '<span class="t-code">' + tPair[0] + '</span>' +
          '<span class="t-sub">' + g[lang] + '</span>' +
          '<span class="f-arrow">▸</span>';
        btn.onclick = function (ev) {
          ev.stopPropagation();
          if (openFolderId === g.id) {
            closeToolFlyout();
          } else {
            openFolderId = g.id;
            renderToolGrid();
            renderFlyout(g, btn);
          }
        };
      }
      grid.appendChild(btn);
    });
  }

  function renderOptionsBar() {
    var box = document.getElementById('optContent');
    box.innerHTML = '';
    var tool = QCAD.state.tool;
    var o = QCAD.state.opts;

    function addLbl(txt) {
      var s = document.createElement('span'); s.className = 'opt-lbl'; s.textContent = txt; box.appendChild(s);
    }
    function addVal(txt, onClick) {
      var b = document.createElement('button'); b.className = 'opt-val'; b.textContent = txt; b.onclick = onClick; box.appendChild(b);
    }
    function addChip(txt, active, onClick) {
      var b = document.createElement('button');
      b.className = 'opt-chip' + (active ? ' active' : '');
      b.textContent = txt; b.onclick = onClick; box.appendChild(b);
    }

    if (tool === 'offset') {
      addLbl(QCAD.t('opts.dist') + ':');
      addVal(o.offsetDist + ' mm', function () {
        openNumpad(QCAD.t('opts.dist'), o.offsetDist, function (v) {
          var n = parseNum(v); if (n > 0) { o.offsetDist = n; QCAD.scheduleSave(); QCAD.refreshUI(); }
        });
      });
      addLbl(QCAD.t('opts.copies') + ':');
      [1, 2, 3, 5].forEach(function (c) {
        addChip(String(c), o.offsetCopies === c, function () { o.offsetCopies = c; QCAD.refreshUI(); });
      });
      addChip(QCAD.t('opts.bothSides'), o.offsetBoth, function () { o.offsetBoth = !o.offsetBoth; QCAD.refreshUI(); });
    } else if (tool === 'fillet') {
      addLbl(QCAD.t('opts.radius') + ':');
      addVal(o.filletRadius + ' mm', function () {
        openNumpad(QCAD.t('opts.radius'), o.filletRadius, function (v) {
          var n = parseNum(v); if (n >= 0) { o.filletRadius = n; QCAD.scheduleSave(); QCAD.refreshUI(); }
        });
      });
    } else if (tool === 'dim') {
      var isRu = QCAD.state.lang === 'ru';
      var curMode = o.dimMode || 'aligned';
      var modes = [
        ['aligned', isRu ? 'Выровн. (DA)' : 'Aligned (DA)'],
        ['horiz', isRu ? 'Гориз. (DH)' : 'Horiz (DH)'],
        ['vert', isRu ? 'Верт. (DV)' : 'Vert (DV)']
      ];
      modes.forEach(function (m) {
        addChip(m[1], curMode === m[0], function () { o.dimMode = m[0]; QCAD.refreshUI(); });
      });
    } else if (tool === 'polyline' && stepPts.length >= 2) {
      addChip(QCAD.t('opts.close'), false, function () { finishPolyline(true); });
      addChip('OK', false, function () { finishPolyline(false); });
    } else if (tool === 'move') {
      addChip(QCAD.t('opts.copy'), o.copyMode, function () { o.copyMode = !o.copyMode; QCAD.refreshUI(); });
      ['free', 'x', 'y'].forEach(function (ax) {
        var lbl = ax === 'free' ? QCAD.t('opts.axisFree') : ax.toUpperCase();
        addChip(lbl, o.axisLock === ax, function () { o.axisLock = ax; QCAD.refreshUI(); });
      });
    } else if (tool === 'rotate') {
      addChip(QCAD.t('opts.copy'), o.copyMode, function () { o.copyMode = !o.copyMode; QCAD.refreshUI(); });
      if (stepPts.length === 1) {
        [90, -90, 180, 45].forEach(function (deg) {
          addChip(deg + '°', false, function () {
            applyTransform(function (e) { return G.rotateEntity(e, stepPts[0], deg * Math.PI / 180); });
            stepPts = []; clearOverlayDraft(); QCAD.renderBase(); QCAD.refreshUI();
          });
        });
      }
    } else if (tool === 'mirror') {
      addChip(QCAD.t('opts.copy'), o.copyMode, function () { o.copyMode = !o.copyMode; QCAD.refreshUI(); });
      if (stepPts.length === 1) {
        addChip(QCAD.t('opts.horz'), false, function () {
          applyTransform(function (e) { return G.mirrorEntity(e, stepPts[0], { x: stepPts[0].x + 100, y: stepPts[0].y }); });
          stepPts = []; clearOverlayDraft(); QCAD.renderBase(); QCAD.refreshUI();
        });
        addChip(QCAD.t('opts.vert'), false, function () {
          applyTransform(function (e) { return G.mirrorEntity(e, stepPts[0], { x: stepPts[0].x, y: stepPts[0].y + 100 }); });
          stepPts = []; clearOverlayDraft(); QCAD.renderBase(); QCAD.refreshUI();
        });
      }
    } else if (tool === 'select' && QCAD.state.selected.length === 1) {
      var ent = QCAD.state.entities.find(function (e) { return e.id === QCAD.state.selected[0]; });
      if (ent && ent.type === 'line') {
        var entIdL = ent.id;
        var len = G.dist({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 });
        var ang = Math.atan2(ent.y2 - ent.y1, ent.x2 - ent.x1) * 180 / Math.PI;
        addLbl(QCAD.t('opts.len') + ':');
        addVal(len.toFixed(1), function () {
          openNumpad(QCAD.t('opts.len'), len.toFixed(1), function (v) {
            var live = QCAD.state.entities.find(function (x) { return x.id === entIdL; });
            if (!live || live.type !== 'line' || QCAD.isEntityLocked(live)) {
              QCAD.toast(QCAD.state.lang === 'ru' ? 'Линия недоступна' : 'Line unavailable');
              return;
            }
            var nl = parseNum(v);
            if (!(nl > 0)) return;
            var rad = Math.atan2(live.y2 - live.y1, live.x2 - live.x1);
            if (o.editAnchor === 'start') {
              live.x2 = live.x1 + nl * Math.cos(rad); live.y2 = live.y1 + nl * Math.sin(rad);
            } else if (o.editAnchor === 'end') {
              live.x1 = live.x2 - nl * Math.cos(rad); live.y1 = live.y2 - nl * Math.sin(rad);
            } else {
              var mx = (live.x1 + live.x2) / 2, my = (live.y1 + live.y2) / 2;
              live.x1 = mx - (nl / 2) * Math.cos(rad); live.y1 = my - (nl / 2) * Math.sin(rad);
              live.x2 = mx + (nl / 2) * Math.cos(rad); live.y2 = my + (nl / 2) * Math.sin(rad);
            }
            QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI();
          });
        });
        addLbl(QCAD.t('opts.ang') + ':');
        addVal(ang.toFixed(1) + '°', function () {
          openNumpad(QCAD.t('opts.ang'), ang.toFixed(1), function (v) {
            var live = QCAD.state.entities.find(function (x) { return x.id === entIdL; });
            if (!live || live.type !== 'line' || QCAD.isEntityLocked(live)) {
              QCAD.toast(QCAD.state.lang === 'ru' ? 'Линия недоступна' : 'Line unavailable');
              return;
            }
            var na = parseNum(v);
            if (!isFinite(na)) return;
            var curLen = G.dist({ x: live.x1, y: live.y1 }, { x: live.x2, y: live.y2 });
            var rad = na * Math.PI / 180;
            live.x2 = live.x1 + curLen * Math.cos(rad); live.y2 = live.y1 + curLen * Math.sin(rad);
            QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI();
          });
        });
        ['start', 'mid', 'end'].forEach(function (ak) {
          var key = ak === 'start' ? 'anchorStart' : (ak === 'mid' ? 'anchorMid' : 'anchorEnd');
          addChip(QCAD.t('opts.' + key), o.editAnchor === ak, function () { o.editAnchor = ak; QCAD.refreshUI(); });
        });
      } else if (ent && ent.type === 'circle') {
        var entIdC = ent.id;
        addLbl('R:');
        addVal(ent.r.toFixed(1), function () {
          openNumpad('R', ent.r.toFixed(1), function (v) {
            var liveC = QCAD.state.entities.find(function (x) { return x.id === entIdC; });
            if (!liveC || liveC.type !== 'circle' || QCAD.isEntityLocked(liveC)) {
              QCAD.toast(QCAD.state.lang === 'ru' ? 'Круг недоступен' : 'Circle unavailable');
              return;
            }
            var nr = parseNum(v); if (nr > 0) { liveC.r = nr; QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI(); }
          });
        });
        addLbl(QCAD.t('opts.diam') + ': ' + (ent.r * 2).toFixed(1));
      } else if (ent && ent.type === 'poly') {
        var la = G.polyLengthArea(ent);
        addLbl(QCAD.t('opts.len') + ': ' + la.len.toFixed(1) + ' mm');
        if (ent.closed) addLbl(QCAD.t('opts.area') + ': ' + (la.area / 1e6).toFixed(2) + ' m²');
        addChip(QCAD.t('opts.close'), ent.closed, function () {
          ent.closed = !ent.closed; QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI();
        });
        addChip(QCAD.t('opts.explode'), false, function () {
          var segs = G.polySegments(ent);
          var lines = segs.map(function (s) { return { id: QCAD.uid(), type: 'line', layer: ent.layer, x1: s.a.x, y1: s.a.y, x2: s.b.x, y2: s.b.y }; });
          QCAD.state.entities = QCAD.state.entities.filter(function (x) { return x.id !== ent.id; }).concat(lines);
          QCAD.state.selected = []; QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI();
        });
      } else if (ent && ent.type === 'dim') {
        var dgSel = G.dimGeometry(ent);
        var isRuD = QCAD.state.lang === 'ru';
        addLbl((isRuD ? 'Размер: ' : 'Dim: ') + dgSel.len.toFixed(1) + ' mm');
        [['aligned', 'DA'], ['horiz', 'DH'], ['vert', 'DV']].forEach(function (dm) {
          addChip(dm[1], (ent.mode || 'aligned') === dm[0], function () {
            ent.mode = dm[0];
            QCAD.pushUndo(); QCAD.renderBase(); QCAD.refreshUI();
          });
        });
      }
      addChip(QCAD.state.lang === 'ru' ? 'Удалить' : 'Delete', false, function () { deleteSelected(); });
      addChip(QCAD.t('opts.clearSel'), false, function () { QCAD.state.selected = []; QCAD.renderBase(); QCAD.refreshUI(); });
    } else if (tool === 'select' && QCAD.state.selected.length > 1) {
      addLbl((QCAD.state.lang === 'ru' ? 'Выбрано: ' : 'Selected: ') + QCAD.state.selected.length);
      addChip(QCAD.state.lang === 'ru' ? 'Удалить' : 'Delete', false, function () { deleteSelected(); });
      addChip(QCAD.t('opts.clearSel'), false, function () { QCAD.state.selected = []; QCAD.renderBase(); QCAD.refreshUI(); });
    } else {
      addLbl(QCAD.t('tools.' + tool)[1] + ' | ' + QCAD.t('layers') + ': ' + QCAD.getLayer(QCAD.state.activeLayer).name);
    }
  }

  function renderLayersPanel() {
    var box = document.getElementById('layersList');
    box.innerHTML = '';
    QCAD.state.layers.forEach(function (l) {
      var row = document.createElement('div');
      row.className = 'layer-row' + (QCAD.state.activeLayer === l.id ? ' active' : '');
      row.innerHTML =
        '<span class="layer-dot" style="background:' + l.color + '"></span>' +
        '<span class="layer-name">' + l.name + (l.dashed ? ' (---)' : '') + '</span>' +
        '<button class="layer-act" data-act="vis">' + (l.visible ? '👁' : '🚫') + '</button>' +
        '<button class="layer-act" data-act="lock">' + (l.locked ? '🔒' : '🔓') + '</button>';
      row.onclick = function (ev) {
        var act = ev.target.getAttribute('data-act');
        if (act === 'vis') { l.visible = !l.visible; QCAD.renderBase(); QCAD.scheduleSave(); renderLayersPanel(); return; }
        if (act === 'lock') { l.locked = !l.locked; QCAD.scheduleSave(); renderLayersPanel(); return; }
        QCAD.state.activeLayer = l.id;
        QCAD.refreshUI();
      };
      box.appendChild(row);
    });
  }

  function renderSnapsPanel() {
    var box = document.getElementById('snapsList');
    box.innerHTML = '';
    Object.keys(QCAD.state.snaps).forEach(function (k) {
      var row = document.createElement('label');
      row.className = 'snap-row';
      row.innerHTML = '<span>' + QCAD.t('snapsMap.' + k) + '</span><input type="checkbox" ' + (QCAD.state.snaps[k] ? 'checked' : '') + '>';
      row.querySelector('input').onchange = function (ev) {
        QCAD.state.snaps[k] = ev.target.checked;
        QCAD.scheduleSave();
      };
      box.appendChild(row);
    });
  }

  function renderSettingsPanel() {
    var box = document.getElementById('settingsBody');
    var s = QCAD.state.settings;
    box.innerHTML =
      '<div class="set-row"><span>' + QCAD.t('sets.polarStep') + '</span>' +
      '<select id="setPolar"><option value="90">90°</option><option value="45">45°</option><option value="30">30°</option><option value="15">15°</option><option value="0">Off</option></select></div>' +
      '<div class="set-row"><span>' + QCAD.t('sets.snapRad') + '</span>' +
      '<select id="setSnapR"><option value="14">14px</option><option value="20">20px</option><option value="28">28px</option></select></div>' +
      '<div class="set-row"><span>' + QCAD.t('sets.gridStep') + '</span>' +
      '<select id="setGrid"><option value="10">10</option><option value="50">50</option><option value="100">100</option><option value="500">500</option></select></div>' +
      '<label class="set-row"><span>' + QCAD.t('sets.pencilOnly') + '</span><input id="setPencil" type="checkbox"></label>' +
      '<div class="set-row"><span>' + QCAD.t('sets.theme') + '</span>' +
      '<select id="setTheme"><option value="dark">' + QCAD.t('sets.dark') + '</option><option value="light">' + QCAD.t('sets.light') + '</option></select></div>' +
      '<button id="btnSmoke" class="tb-btn accent" style="width:100%;margin-top:4px">' + QCAD.t('sets.smokeTest') + '</button>';

    document.getElementById('setPolar').value = String(s.polarStep);
    document.getElementById('setSnapR').value = String(s.snapRad);
    document.getElementById('setGrid').value = String(s.gridStep);
    document.getElementById('setPencil').checked = !!s.pencilOnly;
    document.getElementById('setTheme').value = s.theme;

    document.getElementById('setPolar').onchange = function (e) { s.polarStep = parseInt(e.target.value, 10); QCAD.scheduleSave(); };
    document.getElementById('setSnapR').onchange = function (e) { s.snapRad = parseInt(e.target.value, 10); QCAD.scheduleSave(); };
    document.getElementById('setGrid').onchange = function (e) { s.gridStep = parseInt(e.target.value, 10); QCAD.renderBase(); QCAD.scheduleSave(); };
    document.getElementById('setPencil').onchange = function (e) { s.pencilOnly = e.target.checked; QCAD.scheduleSave(); };
    document.getElementById('setTheme').onchange = function (e) { s.theme = e.target.value; QCAD.applyTheme(); QCAD.scheduleSave(); };
    document.getElementById('btnSmoke').onclick = function () { QCAD.toast(G.runSmokeTest()); };
  }

  QCAD.refreshUI = function () {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = QCAD.t(el.getAttribute('data-i18n'));
    });
    document.getElementById('btnLang').textContent = QCAD.state.lang.toUpperCase();
    renderToolGrid();
    renderOptionsBar();
    renderLayersPanel();
    renderSnapsPanel();
    renderSettingsPanel();
    updatePrompt();
  };

  function togglePanel(id) {
    ['panelLayers', 'panelSnaps', 'panelSettings'].forEach(function (pid) {
      var el = document.getElementById(pid);
      if (pid === id) el.classList.toggle('hidden');
      else el.classList.add('hidden');
    });
  }

  // --- BOOTSTRAP ---
  document.addEventListener('DOMContentLoaded', function () {
    QCAD.loadFromStorage();
    QCAD.applyTheme();
    QCAD.initRenderer();
    QCAD.pushUndo();
    QCAD.refreshUI();

    var oc = document.getElementById('overlayCanvas');
    oc.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    oc.addEventListener('lostpointercapture', forceResetPointers);
    window.addEventListener('blur', forceResetPointers);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) forceResetPointers();
    });
    oc.addEventListener('wheel', onWheel, { passive: false });
    oc.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.getElementById('btnUndo').onclick = QCAD.undo;
    document.getElementById('btnRedo').onclick = QCAD.redo;
    document.getElementById('btnZoomFit').onclick = QCAD.zoomFit;
    document.getElementById('btnLayers').onclick = function () { togglePanel('panelLayers'); };
    document.getElementById('btnSnaps').onclick = function () { togglePanel('panelSnaps'); };
    document.getElementById('btnSettings').onclick = function () { togglePanel('panelSettings'); };
    document.getElementById('btnSaveQpad').onclick = QCAD.exportQpadFile;
    document.getElementById('btnLoadQpad').onclick = function () { document.getElementById('fileQpadInput').click(); };
    document.getElementById('btnExportDxf').onclick = QCAD.DXF.download;
    document.getElementById('btnImportDxf').onclick = function () { document.getElementById('fileDxfInput').click(); };

    document.getElementById('btnNew').onclick = function () {
      QCAD.confirmModal(QCAD.t('confirmNew'), function () {
        QCAD.state.entities = [];
        QCAD.state.selected = [];
        QCAD.state.layers = QCAD.defaultLayers();
        QCAD.state.activeLayer = '0';
        QCAD.state.rz = { x: 0, y: 0 };
        resetToolState();
        QCAD.pushUndo();
        QCAD.saveToStorage();
        QCAD.zoomFit();
        QCAD.refreshUI();
      });
    };

    document.getElementById('btnLang').onclick = function () {
      QCAD.state.lang = QCAD.state.lang === 'ru' ? 'en' : 'ru';
      QCAD.scheduleSave();
      QCAD.refreshUI();
    };

    document.getElementById('btnEsc').onclick = function () {
      if (QCAD.state.tool === 'polyline' && stepPts.length >= 2) finishPolyline(false);
      else resetToolState();
    };
    document.getElementById('btnNum').onclick = function () {
      var np = document.getElementById('numpad');
      var wasOpen = !np.classList.contains('hidden');
      if (wasOpen && !numpadCallback) {
        closeNumpad();
      } else {
        numpadCallback = null;
        npReplaceOnFirstKey = false;
        document.getElementById('npTitle').textContent = 'mm / @dx,dy / <deg';
        document.getElementById('npInput').value = '';
        np.classList.remove('hidden');
      }
    };
    document.getElementById('btnRZ').onclick = function () {
      if (QCAD.overlayState.cursorW) {
        QCAD.state.rz = QCAD.clone(QCAD.overlayState.cursorW);
        QCAD.renderBase();
        QCAD.toast('RZ set');
      }
    };

    document.getElementById('btnAddLayer').onclick = function () {
      var palette = ['#ec4899', '#a855f7', '#14b8a6', '#eab308', '#fb7185'];
      var idx = QCAD.state.layers.length;
      var id = 'layer_' + (idx + 1);
      QCAD.state.layers.push({ id: id, name: 'Layer ' + (idx + 1), color: palette[idx % palette.length], dashed: false, visible: true, locked: false });
      QCAD.state.activeLayer = id;
      QCAD.scheduleSave();
      QCAD.refreshUI();
    };

    document.querySelectorAll('.fp-close[data-close]').forEach(function (b) {
      b.onclick = function () { document.getElementById(b.getAttribute('data-close')).classList.add('hidden'); };
    });

    // Stop floating panels & numpad from leaking pointer events to canvas/window listeners
    ['numpad', 'panelLayers', 'panelSnaps', 'panelSettings', 'quickLeft'].forEach(function (pid) {
      var pel = document.getElementById(pid);
      if (!pel) return;
      ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (evtName) {
        pel.addEventListener(evtName, function (ev) { ev.stopPropagation(); });
      });
    });

    // Numpad buttons (touch-action: manipulation + first-key replace)
    document.getElementById('npClose').onclick = closeNumpad;
    document.querySelectorAll('#numpad .np-grid button').forEach(function (b) {
      b.style.touchAction = 'manipulation';
      b.onclick = function () {
        var k = b.getAttribute('data-k');
        var inp = document.getElementById('npInput');
        if (k === 'CLR') {
          inp.value = '';
          npReplaceOnFirstKey = false;
        } else if (k === 'BS') {
          inp.value = inp.value.slice(0, -1);
          npReplaceOnFirstKey = false;
        } else if (k === 'OK') {
          var v = inp.value;
          document.getElementById('numpad').classList.add('hidden');
          applyNumpadValue(v);
        } else {
          if (npReplaceOnFirstKey) {
            inp.value = '';
            npReplaceOnFirstKey = false;
          }
          inp.value += k;
        }
      };
    });

    // File inputs
    document.getElementById('fileQpadInput').onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { QCAD.importQpadText(fr.result); };
      fr.readAsText(f);
      e.target.value = '';
    };

    document.getElementById('fileDxfInput').onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        var ents = QCAD.DXF.parseText(fr.result);
        if (ents.length) {
          QCAD.state.entities = QCAD.state.entities.concat(ents);
          QCAD.pushUndo();
          QCAD.zoomFit();
          QCAD.toast('Imported ' + ents.length + ' DXF entities');
        } else {
          QCAD.toast('No supported DXF entities found');
        }
      };
      fr.readAsText(f);
      e.target.value = '';
    };

    // Keyboard shortcuts (if external keyboard connected)
    window.addEventListener('keydown', function (e) {
      var np = document.getElementById('numpad');
      var npOpen = np && !np.classList.contains('hidden');
      if (e.key === 'Escape') {
        if (npOpen) closeNumpad();
        else if (QCAD.state.tool === 'polyline' && stepPts.length >= 2) finishPolyline(false);
        else resetToolState();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) QCAD.redo(); else QCAD.undo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!npOpen && QCAD.state.selected.length) deleteSelected();
      }
    });
  });
})();
