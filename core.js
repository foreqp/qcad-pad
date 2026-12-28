(function () {
  'use strict';

  var QCAD = (window.QCAD = window.QCAD || {});

  QCAD.STORAGE_KEY = 'qcad_pad_v7_state';

  QCAD.I18N = {
    ru: {
      layers: 'Слои', snaps: 'Привязки', settings: 'Настройки',
      saveQpad: '.qpad ↓', loadQpad: '.qpad ↑', exportDxf: 'DXF ↓', importDxf: 'DXF ↑',
      newDoc: 'Новый', ready: 'Готов', confirmNew: 'Очистить чертёж и начать новый проект?',
      cancel: 'Отмена', ok: 'OK',
      tools: {
        select: ['V', 'Выбор'], line: ['LI', 'Линия'], polyline: ['PL', 'Полил.'],
        rect: ['RE', 'Прям.'], circle: ['CI', 'Круг'], arc: ['AR', 'Дуга'],
        trim: ['D2', 'Трим'], trimBoth: ['TM', 'Стык'], offset: ['OF', 'Офсет'],
        extend: ['EX', 'Удлин.'], fillet: ['RN', 'Скругл.'], divide: ['DI', 'Раздел.'],
        join: ['JN', 'Склеить'], move: ['MV', 'Перенос'], rotate: ['RO', 'Поворот'],
        mirror: ['MI', 'Зеркало'], dim: ['DM', 'Размер'], measure: ['MS', 'Рулетка'],
        del: ['DE', 'Удалить']
      },
      snapsMap: {
        end: 'Конец', mid: 'Середина', center: 'Центр', quad: 'Квадрант',
        inter: 'Пересеч.', perp: 'Перпенд.', near: 'Ближ.', grid: 'Сетка'
      },
      opts: {
        dist: 'Дист.', copies: 'Копии', bothSides: 'Обе стор.', radius: 'Радиус',
        copy: 'Копия', axisFree: 'Своб.', close: 'Замкнуть', explode: 'Разбить',
        len: 'Длина', ang: 'Угол', diam: 'Диам.', area: 'Площадь',
        anchorStart: 'Нач', anchorMid: 'Сер', anchorEnd: 'Кон',
        horz: 'Гориз (X)', vert: 'Верт (Y)', clearSel: 'Снять'
      },
      sets: {
        polarStep: 'Полярный шаг', snapRad: 'Радиус привязки', gridStep: 'Шаг сетки (мм)',
        pencilOnly: 'Режим Apple Pencil', theme: 'Тема', dark: 'Dark CAD', light: 'Light Blueprint',
        smokeTest: 'Запустить самопроверку ядра'
      },
      prompts: {
        select: 'Тап по объекту или протяните рамку (синяя/зелёная)',
        line1: 'Линия: укажите начальную точку',
        line2: 'Линия: конечная точка (или 123 для длины / @dx,dy)',
        poly1: 'Полилиния: первая точка',
        poly2: 'Полилиния: следующая точка (Esc — завершить)',
        rect1: 'Прямоугольник: первый угол',
        rect2: 'Прямоугольник: второй угол (или 123: @шир,выс)',
        circle1: 'Круг: укажите центр',
        circle2: 'Круг: точка на окружности (или 123 для радиуса)',
        arc1: 'Дуга: укажите центр',
        arc2: 'Дуга: начальная точка дуги',
        arc3: 'Дуга: конечная точка дуги (против часовой)',
        trim: 'Трим (D2): коснитесь сегмента (потяните для предпросмотра)',
        trimBoth1: 'Стык (TM): выберите первую линию',
        trimBoth2: 'Стык (TM): выберите вторую линию',
        offset: 'Офсет (OF): коснитесь объекта и потяните в сторону (или 2 тапа)',
        extend1: 'Удлинить (EX): выберите границу',
        extend2: 'Удлинить (EX): коснитесь конца линии для удлинения',
        fillet1: 'Скругление (RN): первая линия',
        fillet2: 'Скругление (RN): вторая линия',
        divide: 'Разделить (DI): коснитесь объекта в точке разреза',
        join: 'Склеить (JN): тапайте по соприкасающимся линиям или выделите заранее',
        move1: 'Перенос (MV): укажите базовую точку',
        move2: 'Перенос (MV): укажите целевую точку',
        rot1: 'Поворот (RO): укажите центр поворота',
        rot2: 'Поворот (RO): укажите направление или нажмите быстрый угол',
        mir1: 'Зеркало (MI): первая точка оси симметрии',
        mir2: 'Зеркало (MI): вторая точка оси симметрии',
        dim1: 'Размер (DM): первая точка измерения',
        dim2: 'Размер (DM): вторая точка измерения',
        dim3: 'Размер (DM): укажите вынос размерной линии',
        ms1: 'Рулетка (MS): первая точка',
        ms2: 'Рулетка (MS): вторая точка',
        del: 'Удалить (DE): коснитесь объекта'
      }
    },
    en: {
      layers: 'Layers', snaps: 'Snaps', settings: 'Settings',
      saveQpad: '.qpad ↓', loadQpad: '.qpad ↑', exportDxf: 'DXF ↓', importDxf: 'DXF ↑',
      newDoc: 'New', ready: 'Ready', confirmNew: 'Clear drawing and start a new project?',
      cancel: 'Cancel', ok: 'OK',
      tools: {
        select: ['V', 'Select'], line: ['LI', 'Line'], polyline: ['PL', 'Poly'],
        rect: ['RE', 'Rect'], circle: ['CI', 'Circle'], arc: ['AR', 'Arc'],
        trim: ['D2', 'Trim'], trimBoth: ['TM', 'Corner'], offset: ['OF', 'Offset'],
        extend: ['EX', 'Extend'], fillet: ['RN', 'Fillet'], divide: ['DI', 'Divide'],
        join: ['JN', 'Join'], move: ['MV', 'Move'], rotate: ['RO', 'Rotate'],
        mirror: ['MI', 'Mirror'], dim: ['DM', 'Dim'], measure: ['MS', 'Measure'],
        del: ['DE', 'Delete']
      },
      snapsMap: {
        end: 'End', mid: 'Mid', center: 'Center', quad: 'Quad',
        inter: 'Inter', perp: 'Perp', near: 'Near', grid: 'Grid'
      },
      opts: {
        dist: 'Dist', copies: 'Copies', bothSides: 'Both sides', radius: 'Radius',
        copy: 'Copy', axisFree: 'Free', close: 'Close', explode: 'Explode',
        len: 'Len', ang: 'Ang', diam: 'Diam', area: 'Area',
        anchorStart: 'Start', anchorMid: 'Mid', anchorEnd: 'End',
        horz: 'Horiz (X)', vert: 'Vert (Y)', clearSel: 'Clear'
      },
      sets: {
        polarStep: 'Polar step', snapRad: 'Snap radius', gridStep: 'Grid step (mm)',
        pencilOnly: 'Apple Pencil mode', theme: 'Theme', dark: 'Dark CAD', light: 'Light Blueprint',
        smokeTest: 'Run Core Smoke Test'
      },
      prompts: {
        select: 'Tap object or drag marquee (blue/green)',
        line1: 'Line: pick start point',
        line2: 'Line: pick end point (or 123 for length / @dx,dy)',
        poly1: 'Polyline: pick first point',
        poly2: 'Polyline: next point (Esc to finish)',
        rect1: 'Rectangle: first corner',
        rect2: 'Rectangle: opposite corner (or 123: @w,h)',
        circle1: 'Circle: pick center',
        circle2: 'Circle: point on circle (or 123 for radius)',
        arc1: 'Arc: pick center',
        arc2: 'Arc: start point of arc',
        arc3: 'Arc: end point of arc (CCW)',
        trim: 'Trim (D2): touch segment (drag to preview cut)',
        trimBoth1: 'Corner (TM): pick first line',
        trimBoth2: 'Corner (TM): pick second line',
        offset: 'Offset (OF): drag to side for live preview (or 2 taps)',
        extend1: 'Extend (EX): pick boundary entity',
        extend2: 'Extend (EX): tap line end to extend',
        fillet1: 'Fillet (RN): first line',
        fillet2: 'Fillet (RN): second line',
        divide: 'Divide (DI): tap entity at split point',
        join: 'Join (JN): tap touching lines or pre-select',
        move1: 'Move (MV): pick base point',
        move2: 'Move (MV): pick target point',
        rot1: 'Rotate (RO): pick center point',
        rot2: 'Rotate (RO): pick angle or tap quick angle',
        mir1: 'Mirror (MI): first point of axis',
        mir2: 'Mirror (MI): second point of axis',
        dim1: 'Dimension (DM): first point',
        dim2: 'Dimension (DM): second point',
        dim3: 'Dimension (DM): pick offset position',
        ms1: 'Measure (MS): first point',
        ms2: 'Measure (MS): second point',
        del: 'Delete (DE): tap entity to remove'
      }
    }
  };

  QCAD.defaultLayers = function () {
    return [
      { id: '0', name: '0 / Walls', color: '#f8fafc', dashed: false, visible: true, locked: false },
      { id: 'dims', name: 'Dimensions', color: '#38bdf8', dashed: false, visible: true, locked: false },
      { id: 'axes', name: 'Axes / Hidden', color: '#f59e0b', dashed: true, visible: true, locked: false },
      { id: 'openings', name: 'Openings', color: '#4ade80', dashed: false, visible: true, locked: false }
    ];
  };

  QCAD.state = {
    lang: 'ru',
    tool: 'line',
    entities: [],
    selected: [],
    layers: QCAD.defaultLayers(),
    activeLayer: '0',
    rz: { x: 0, y: 0 },
    view: { ox: 0, oy: 0, scale: 0.25 }, // 1 world mm = 0.25 CSS px initially
    snaps: {
      end: true, mid: true, center: true, quad: true,
      inter: true, perp: true, near: false, grid: true
    },
    settings: {
      polarStep: 45,
      snapRad: 20,
      gridStep: 100,
      pencilOnly: false,
      theme: 'dark'
    },
    opts: {
      offsetDist: 100,
      offsetCopies: 1,
      offsetBoth: false,
      filletRadius: 50,
      copyMode: false,
      axisLock: 'free', // free | x | y
      editAnchor: 'start' // start | mid | end
    },
    undoStack: [],
    redoStack: [],
    nextId: 1
  };

  QCAD.t = function (path) {
    var dict = QCAD.I18N[QCAD.state.lang] || QCAD.I18N.ru;
    var parts = path.split('.');
    var cur = dict;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return path;
      cur = cur[parts[i]];
    }
    return cur == null ? path : cur;
  };

  QCAD.uid = function () {
    return 'e' + (QCAD.state.nextId++);
  };

  QCAD.clone = function (obj) {
    return JSON.parse(JSON.stringify(obj));
  };

  QCAD.getLayer = function (id) {
    var ls = QCAD.state.layers;
    for (var i = 0; i < ls.length; i++) if (ls[i].id === id) return ls[i];
    return ls[0];
  };

  QCAD.isEntityVisible = function (ent) {
    var l = QCAD.getLayer(ent.layer);
    return l ? l.visible : true;
  };

  QCAD.isEntityLocked = function (ent) {
    var l = QCAD.getLayer(ent.layer);
    return l ? l.locked : false;
  };

  function computeNextId(entities, currentNext) {
    var maxId = (typeof currentNext === 'number' && isFinite(currentNext) && currentNext >= 1) ? Math.floor(currentNext) : 1;
    if (Array.isArray(entities)) {
      for (var i = 0; i < entities.length; i++) {
        var n = parseInt(String((entities[i] && entities[i].id) || '').replace(/\D/g, ''), 10);
        if (isFinite(n) && n >= maxId) maxId = n + 1;
      }
    }
    return maxId;
  }

  function trimUndoStack() {
    var st = QCAD.state.undoStack;
    if (!st.length) return;
    var latestLen = st[st.length - 1].length;
    var maxSteps = latestLen > 250000 ? 12 : 40;
    while (st.length > maxSteps) st.shift();
    var total = 0;
    for (var i = st.length - 1; i >= 0; i--) {
      total += st[i].length;
      if (total > 6000000 && i > 0) {
        st.splice(0, i);
        break;
      }
    }
  }

  QCAD.pushUndo = function () {
    var snap = JSON.stringify({
      entities: QCAD.state.entities,
      layers: QCAD.state.layers,
      activeLayer: QCAD.state.activeLayer,
      nextId: QCAD.state.nextId
    });
    var st = QCAD.state.undoStack;
    if (st.length && st[st.length - 1] === snap) return;
    st.push(snap);
    trimUndoStack();
    QCAD.state.redoStack = [];
    QCAD.scheduleSave();
  };

  function applySnapshot(snapData) {
    QCAD.state.entities = Array.isArray(snapData.entities) ? snapData.entities : [];
    QCAD.state.layers = (Array.isArray(snapData.layers) && snapData.layers.length) ? snapData.layers : QCAD.defaultLayers();
    QCAD.state.activeLayer = snapData.activeLayer || QCAD.state.layers[0].id;
    QCAD.state.nextId = computeNextId(QCAD.state.entities, snapData.nextId || QCAD.state.nextId);
    QCAD.state.selected = [];
    if (QCAD.onStateRestored) QCAD.onStateRestored();
    QCAD.saveToStorage();
    if (QCAD.renderBase) QCAD.renderBase();
    if (QCAD.renderOverlay) QCAD.renderOverlay();
    if (QCAD.refreshUI) QCAD.refreshUI();
  }

  QCAD.undo = function () {
    var st = QCAD.state.undoStack;
    if (st.length <= 1) { QCAD.toast(QCAD.state.lang === 'ru' ? 'Нечего отменять' : 'Nothing to undo'); return; }
    var cur = st.pop();
    QCAD.state.redoStack.push(cur);
    if (QCAD.state.redoStack.length > 20) QCAD.state.redoStack.shift();
    applySnapshot(JSON.parse(st[st.length - 1]));
  };

  QCAD.redo = function () {
    var rs = QCAD.state.redoStack;
    if (!rs.length) { QCAD.toast(QCAD.state.lang === 'ru' ? 'Нечего возвращать' : 'Nothing to redo'); return; }
    var next = rs.pop();
    QCAD.state.undoStack.push(next);
    trimUndoStack();
    applySnapshot(JSON.parse(next));
  };

  var saveTimer = null;
  var lastQuotaWarnTs = 0;

  QCAD.scheduleSave = function () {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(QCAD.saveToStorage, 600);
  };

  QCAD.saveToStorage = function () {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      var payload = {
        v: 7,
        lang: QCAD.state.lang,
        entities: QCAD.state.entities,
        layers: QCAD.state.layers,
        activeLayer: QCAD.state.activeLayer,
        rz: QCAD.state.rz,
        view: QCAD.state.view,
        snaps: QCAD.state.snaps,
        settings: QCAD.state.settings,
        opts: QCAD.state.opts,
        nextId: QCAD.state.nextId
      };
      localStorage.setItem(QCAD.STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      var now = Date.now();
      if (now - lastQuotaWarnTs > 30000) {
        lastQuotaWarnTs = now;
        QCAD.toast(QCAD.state.lang === 'ru'
          ? 'Автосохранение не удалось (лимит памяти) — сохраните .qpad ↓'
          : 'Autosave failed (storage full) — export .qpad ↓');
      }
    }
  };

  // Flush unsaved edits immediately when hiding, rotating, or closing the PWA
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) QCAD.saveToStorage();
  });
  window.addEventListener('pagehide', function () { QCAD.saveToStorage(); });
  window.addEventListener('beforeunload', function () { QCAD.saveToStorage(); });

  QCAD.loadFromStorage = function () {
    try {
      var raw = localStorage.getItem(QCAD.STORAGE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || d.v !== 7) return;
      if (d.lang) QCAD.state.lang = d.lang;
      if (Array.isArray(d.entities)) QCAD.state.entities = d.entities;
      if (Array.isArray(d.layers) && d.layers.length) QCAD.state.layers = d.layers;
      if (d.activeLayer) QCAD.state.activeLayer = d.activeLayer;
      if (d.rz && isFinite(d.rz.x) && isFinite(d.rz.y)) QCAD.state.rz = d.rz;
      if (d.view && isFinite(d.view.scale) && isFinite(d.view.ox) && isFinite(d.view.oy)) {
        QCAD.state.view = d.view;
      }
      if (d.snaps) Object.assign(QCAD.state.snaps, d.snaps);
      if (d.settings) Object.assign(QCAD.state.settings, d.settings);
      if (d.opts) Object.assign(QCAD.state.opts, d.opts);
      QCAD.state.nextId = computeNextId(QCAD.state.entities, d.nextId);
    } catch (e) {
      QCAD.toast(QCAD.state.lang === 'ru' ? 'Ошибка чтения автосохранения' : 'Failed to load autosave');
    }
  };

  QCAD.exportQpadFile = function () {
    QCAD.saveToStorage();
    var payload = {
      format: 'QCAD_PAD_PROJECT',
      version: 7,
      savedAt: new Date().toISOString(),
      entities: QCAD.state.entities,
      layers: QCAD.state.layers,
      activeLayer: QCAD.state.activeLayer,
      rz: QCAD.state.rz,
      view: QCAD.state.view,
      snaps: QCAD.state.snaps,
      opts: QCAD.state.opts,
      settings: QCAD.state.settings
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    var stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = 'drawing-' + stamp + '.qpad';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(a.href);
    }, 2000);
    QCAD.toast(QCAD.state.lang === 'ru' ? 'Проект .qpad сохранён' : 'Project .qpad saved');
  };

  QCAD.importQpadText = function (text) {
    try {
      var d = JSON.parse(text);
      if (!d || !Array.isArray(d.entities)) throw new Error('Invalid .qpad file');
      QCAD.state.entities = d.entities;
      if (Array.isArray(d.layers) && d.layers.length) QCAD.state.layers = d.layers;
      if (d.activeLayer) QCAD.state.activeLayer = d.activeLayer;
      if (d.rz && isFinite(d.rz.x) && isFinite(d.rz.y)) QCAD.state.rz = d.rz;
      if (d.view && isFinite(d.view.scale) && isFinite(d.view.ox) && isFinite(d.view.oy)) {
        QCAD.state.view = d.view;
      }
      if (d.snaps) Object.assign(QCAD.state.snaps, d.snaps);
      if (d.opts) Object.assign(QCAD.state.opts, d.opts);
      if (QCAD.sanitizeView) QCAD.sanitizeView();
      QCAD.state.nextId = computeNextId(d.entities, 1);
      QCAD.state.selected = [];
      if (QCAD.onStateRestored) QCAD.onStateRestored();
      QCAD.pushUndo();
      QCAD.saveToStorage();
      if (QCAD.renderBase) QCAD.renderBase();
      if (QCAD.renderOverlay) QCAD.renderOverlay();
      if (QCAD.refreshUI) QCAD.refreshUI();
      QCAD.toast(QCAD.state.lang === 'ru' ? 'Проект .qpad загружен' : 'Project .qpad loaded');
    } catch (e) {
      QCAD.toast('Error: ' + e.message);
    }
  };

  var toastTimer = null;
  QCAD.toast = function (msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2200);
  };

  QCAD.confirmModal = function (msg, onOk) {
    var ov = document.getElementById('modalOverlay');
    var m = document.getElementById('modalMsg');
    var bOk = document.getElementById('modalOk');
    var bCan = document.getElementById('modalCancel');
    m.textContent = msg;
    bCan.textContent = QCAD.t('cancel');
    bOk.textContent = QCAD.t('ok');
    ov.classList.remove('hidden');
    bCan.onclick = function () { ov.classList.add('hidden'); };
    bOk.onclick = function () { ov.classList.add('hidden'); onOk(); };
  };

  QCAD.applyTheme = function () {
    document.body.classList.toggle('theme-light', QCAD.state.settings.theme === 'light');
    document.body.classList.toggle('theme-dark', QCAD.state.settings.theme !== 'light');
    if (QCAD.renderBase) QCAD.renderBase();
    if (QCAD.renderOverlay) QCAD.renderOverlay();
  };
})();
