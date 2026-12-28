(function () {
  'use strict';

  var QCAD = (window.QCAD = window.QCAD || {});
  var G = QCAD.G;
  var DXF = (QCAD.DXF = {});

  function aciFromHex(hex) {
    hex = (hex || '').toLowerCase();
    if (hex.indexOf('ef44') >= 0 || hex.indexOf('f871') >= 0) return 1;
    if (hex.indexOf('f59e') >= 0 || hex.indexOf('fbbf') >= 0) return 2;
    if (hex.indexOf('4ade') >= 0 || hex.indexOf('22c5') >= 0) return 3;
    if (hex.indexOf('38bd') >= 0 || hex.indexOf('22d3') >= 0) return 4;
    return 7;
  }

  function safeLayerName(id) {
    var l = QCAD.getLayer(id);
    var n = (l ? l.id : '0').replace(/[^A-Za-z0-9_-]/g, '_');
    return n || '0';
  }

  DXF.exportText = function (entities, layers) {
    var out = [];
    function pair(code, val) { out.push(String(code), String(val)); }

    pair(0, 'SECTION'); pair(2, 'HEADER');
    pair(9, '$INSUNITS'); pair(70, 4); // mm
    pair(0, 'ENDSEC');

    // TABLES -> LAYER
    pair(0, 'SECTION'); pair(2, 'TABLES');
    pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, layers.length);
    for (var li = 0; li < layers.length; li++) {
      var l = layers[li];
      pair(0, 'LAYER');
      pair(2, (l.id || '0').replace(/[^A-Za-z0-9_-]/g, '_'));
      pair(70, 0);
      pair(62, aciFromHex(l.color));
      pair(6, l.dashed ? 'DASHED' : 'CONTINUOUS');
    }
    pair(0, 'ENDTAB');
    pair(0, 'ENDSEC');

    // ENTITIES
    pair(0, 'SECTION'); pair(2, 'ENTITIES');
    for (var i = 0; i < entities.length; i++) {
      var e = entities[i];
      var lname = safeLayerName(e.layer);
      if (e.type === 'line') {
        pair(0, 'LINE'); pair(8, lname);
        pair(10, e.x1.toFixed(4)); pair(20, e.y1.toFixed(4)); pair(30, 0);
        pair(11, e.x2.toFixed(4)); pair(21, e.y2.toFixed(4)); pair(31, 0);
      } else if (e.type === 'circle') {
        pair(0, 'CIRCLE'); pair(8, lname);
        pair(10, e.cx.toFixed(4)); pair(20, e.cy.toFixed(4)); pair(30, 0);
        pair(40, e.r.toFixed(4));
      } else if (e.type === 'arc') {
        pair(0, 'ARC'); pair(8, lname);
        pair(10, e.cx.toFixed(4)); pair(20, e.cy.toFixed(4)); pair(30, 0);
        pair(40, e.r.toFixed(4));
        pair(50, (G.normAng(e.start) * 180 / Math.PI).toFixed(4));
        pair(51, (G.normAng(e.end) * 180 / Math.PI).toFixed(4));
      } else if (e.type === 'poly' && e.pts && e.pts.length >= 2) {
        pair(0, 'POLYLINE'); pair(8, lname); pair(66, 1); pair(70, e.closed ? 1 : 0);
        for (var p = 0; p < e.pts.length; p++) {
          pair(0, 'VERTEX'); pair(8, lname);
          pair(10, e.pts[p].x.toFixed(4)); pair(20, e.pts[p].y.toFixed(4)); pair(30, 0);
        }
        pair(0, 'SEQEND');
      } else if (e.type === 'dim') {
        var dg = G.dimGeometry(e);
        pair(0, 'LINE'); pair(8, lname);
        pair(10, dg.d1.x.toFixed(4)); pair(20, dg.d1.y.toFixed(4)); pair(30, 0);
        pair(11, dg.d2.x.toFixed(4)); pair(21, dg.d2.y.toFixed(4)); pair(31, 0);
      }
    }
    pair(0, 'ENDSEC');
    pair(0, 'EOF');
    return out.join('\n') + '\n';
  };

  DXF.download = function () {
    var txt = DXF.exportText(QCAD.state.entities, QCAD.state.layers);
    var blob = new Blob([txt], { type: 'application/dxf' });
    var a = document.createElement('a');
    var stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = 'qcad-pad-' + stamp + '.dxf';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    QCAD.toast('DXF R12 exported');
  };

  DXF.parseText = function (text) {
    var lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var ents = [];
    var inEntities = false;
    var cur = null;
    var poly = null;

    function flush() {
      if (!cur) return;
      if (cur.type === 'LINE' && isFinite(cur.x1) && isFinite(cur.x2)) {
        ents.push({ id: QCAD.uid(), type: 'line', layer: cur.layer || '0', x1: cur.x1, y1: cur.y1, x2: cur.x2, y2: cur.y2 });
      } else if (cur.type === 'CIRCLE' && isFinite(cur.cx) && cur.r > 0) {
        ents.push({ id: QCAD.uid(), type: 'circle', layer: cur.layer || '0', cx: cur.cx, cy: cur.cy, r: cur.r });
      } else if (cur.type === 'ARC' && isFinite(cur.cx) && cur.r > 0) {
        ents.push({
          id: QCAD.uid(), type: 'arc', layer: cur.layer || '0',
          cx: cur.cx, cy: cur.cy, r: cur.r,
          start: G.normAng((cur.a1 || 0) * Math.PI / 180),
          end: G.normAng((cur.a2 || 0) * Math.PI / 180)
        });
      } else if (cur.type === 'LWPOLYLINE' && cur.pts && cur.pts.length >= 2) {
        ents.push({ id: QCAD.uid(), type: 'poly', layer: cur.layer || '0', pts: cur.pts, closed: !!(cur.flags & 1) });
      }
      cur = null;
    }

    for (var i = 0; i < lines.length - 1; i += 2) {
      var code = parseInt(lines[i].trim(), 10);
      var val = (lines[i + 1] || '').trim();
      if (code === 2 && val === 'ENTITIES') { inEntities = true; continue; }
      if (code === 0 && val === 'ENDSEC' && inEntities) { flush(); inEntities = false; continue; }
      if (!inEntities) continue;

      if (code === 0) {
        if (val === 'VERTEX' && poly) {
          poly.pts.push({ x: 0, y: 0 });
          cur = { type: 'VERTEX', target: poly.pts[poly.pts.length - 1] };
        } else if (val === 'SEQEND' && poly) {
          if (poly.pts.length >= 2) ents.push(poly);
          poly = null; cur = null;
        } else {
          flush();
          if (val === 'POLYLINE') {
            poly = { id: QCAD.uid(), type: 'poly', layer: '0', pts: [], closed: false };
            cur = { type: 'POLYLINE' };
          } else {
            cur = { type: val, layer: '0', pts: [], flags: 0 };
          }
        }
        continue;
      }

      if (!cur) continue;
      var num = parseFloat(val);
      if (cur.type === 'VERTEX') {
        if (code === 10) cur.target.x = num;
        else if (code === 20) cur.target.y = num;
      } else if (cur.type === 'POLYLINE' && poly) {
        if (code === 8) poly.layer = val;
        else if (code === 70) poly.closed = !!(parseInt(val, 10) & 1);
      } else if (cur.type === 'LWPOLYLINE') {
        if (code === 8) cur.layer = val;
        else if (code === 70) cur.flags = parseInt(val, 10);
        else if (code === 10) cur.pts.push({ x: num, y: 0 });
        else if (code === 20 && cur.pts.length) cur.pts[cur.pts.length - 1].y = num;
      } else {
        if (code === 8) cur.layer = val;
        else if (code === 10) { cur.x1 = num; cur.cx = num; }
        else if (code === 20) { cur.y1 = num; cur.cy = num; }
        else if (code === 11) cur.x2 = num;
        else if (code === 21) cur.y2 = num;
        else if (code === 40) cur.r = num;
        else if (code === 50) cur.a1 = num;
        else if (code === 51) cur.a2 = num;
      }
    }
    flush();
    return ents;
  };
})();
