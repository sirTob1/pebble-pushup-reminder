(function() {
  'use strict';

  var utils = window.PushupsBackupUtils;
  var initialData = window.__PUSHUPS_DATA__ || {};
  var historyList = Array.isArray(initialData.history) ? initialData.history : [];
  var cachedWatchState = (initialData.watchState && typeof initialData.watchState === 'object')
    ? initialData.watchState
    : null;
  var currentSettings = utils.sanitizeSettings(initialData.settings || {});

  var I18N = {
    '0': {
      pageTitle: 'Pushups Einstellungen',
      save: 'Speichern',
      headingGeneral: 'Allgemeine Einstellungen',
      descLanguage: 'Sprache für Uhr und Einstellungen wählen.',
      labelDailyGoal: 'Minimalziel',
      descDailyGoal: 'Das absolute Mindestziel pro Tag (5–500).',
      labelStrictMode: 'Strikt-Modus',
      descStrictMode: 'Wenn aktiv, wird dein Tagesziel niemals automatisch reduziert.',
      headingReminders: 'Erinnerungen & Aktive Zeit',
      labelReminderInterval: 'Erinnerungsintervall',
      descReminderInterval: 'Wie oft möchtest du erinnert werden?',
      labelActiveStartHour: 'Startzeit',
      descActiveStartHour: 'Wann sollen die Erinnerungen beginnen?',
      labelActiveEndHour: 'Endzeit',
      descActiveEndHour: 'Wann sollen die Erinnerungen enden?',
      labelAutoDismiss: 'Auto-Schließen',
      descAutoDismiss: 'Nach wie viel Zeit schließt sich eine Erinnerung automatisch?',
      autoDismissDisabled: 'Aus (0 s)',
      labelReminderStyle: 'Erinnerungs-Stil',
      descReminderStyle: 'Klassisch oder kontextbezogene Motivations- / Passiv-Aggressive Sprüche.',
      styleClassic: 'Klassisch',
      styleMotivator: 'Motivator',
      stylePassiveAggressive: 'Passiv-Aggressiv',
      hourUnit: 'Std.',
      minUnit: 'Min.',
      headingDashboard: 'Verlauf & Statistik',
      emptyHistory: 'Noch keine Verlaufsdaten vorhanden.',
      timeframeAria: 'Zeitraum',
      timeframe7: 'Letzte 7 Tage',
      timeframe30: 'Letzte 30 Tage',
      timeframe365: 'Letztes Jahr',
      timeframeAll: 'Gesamt',
      viewAria: 'Ansicht',
      viewChart: 'Diagramm',
      viewTable: 'Tabelle',
      chartLabel: 'Liegestütze',
      chartTapHint: 'Tippe auf einen Balken für Details',
      tableDate: 'Datum',
      tableCount: 'Liegestütze',
      summaryTotal: 'Gesamt im Zeitraum: ',
      exportCsv: 'CSV exportieren',
      csvExportLabel: 'CSV-Export (Text unten kopieren)',
      copyCsv: 'CSV kopieren',
      csvCopied: 'CSV-Export in die Zwischenablage kopiert.',
      csvCopyFallback: 'Bitte den CSV-Text oben markieren und kopieren.',
      close: 'Schließen',
      headingBackup: 'Backup & Wiederherstellen (JSON)',
      backupDesc: 'Exportiere ein vollständiges JSON-Backup (Verlauf, Einstellungen & Uhrenstatus) oder stelle eine gespeicherte .json-Datei wieder her.',
      exportJson: 'Backup herunterladen (.json)',
      copyJson: 'JSON kopieren',
      jsonExportLabel: 'JSON-Backup (Text unten kopieren, falls Downloads blockiert sind):',
      jsonDownloadStarted: 'Download gestartet: {file}. Falls dein WebView Downloads blockiert, nutze "JSON kopieren".',
      jsonDownloadError: 'Download wird in diesem WebView nicht unterstützt. Bitte den JSON-Text unten kopieren.',
      jsonCopied: 'JSON-Backup in die Zwischenablage kopiert.',
      jsonCopyFallback: 'Bitte den JSON-Text unten markieren und kopieren.',
      selectBackupFile: 'JSON-Backup-Datei auswählen',
      readingFile: 'Lese {file}...',
      fileTooLarge: 'Fehler: Datei ist zu groß (max. 2 MB erlaubt).',
      fileReadError: 'Fehler beim Lesen der ausgewählten Datei.',
      invalidFilePrefix: 'Fehler: ',
      validBackup: 'Gültiges Backup: {file} ({details}).',
      sessionsCount: '{n} Eintrag/Einträge',
      settingsIncluded: 'Einstellungen enthalten',
      noSettings: 'keine Einstellungen',
      watchStateIncluded: 'Uhrenstatus enthalten',
      noWatchState: 'kein Uhrenstatus',
      labelRestoreMode: 'Wiederherstellungs-Modus',
      optionRestoreMerge: 'Zusammenführen (nur Verlauf, Einstellungen behalten)',
      optionRestoreReplace: 'Ersetzen (alle Daten & Einstellungen überschreiben)',
      applyRestore: 'Ausgewähltes Backup wiederherstellen',
      modalTitle: 'Alle Daten ersetzen?',
      modalDesc: 'Möchtest du den gesamten Trainingsverlauf, alle Einstellungen und den Uhrenstatus mit diesem Backup überschreiben? Dies kann nicht rückgängig gemacht werden.',
      modalCancel: 'Abbrechen',
      modalConfirm: 'Daten ersetzen'
    },
    '1': {
      pageTitle: 'Pushups Settings',
      save: 'Save',
      headingGeneral: 'General Settings',
      descLanguage: 'Choose the language for watch and settings.',
      labelDailyGoal: 'Minimum Goal',
      descDailyGoal: 'The absolute minimum pushup target per day (5–500).',
      labelStrictMode: 'Strict Mode',
      descStrictMode: 'If enabled, your daily goal will never decrease automatically.',
      headingReminders: 'Reminders & Active Hours',
      labelReminderInterval: 'Reminder Interval',
      descReminderInterval: 'How often you want to be reminded.',
      labelActiveStartHour: 'Active Start Hour',
      descActiveStartHour: 'When should the reminders start?',
      labelActiveEndHour: 'Active End Hour',
      descActiveEndHour: 'When should the reminders stop?',
      labelAutoDismiss: 'Auto-Dismiss Duration',
      descAutoDismiss: 'How long until the reminder closes automatically?',
      autoDismissDisabled: 'Disabled (0 s)',
      labelReminderStyle: 'Reminder Style',
      descReminderStyle: 'Choose Classic or enable context-aware Motivational / Passive-Aggressive quotes.',
      styleClassic: 'Classic',
      styleMotivator: 'Motivator',
      stylePassiveAggressive: 'Passive-Aggressive',
      hourUnit: 'h',
      minUnit: 'm',
      headingDashboard: 'History Dashboard',
      emptyHistory: 'No history available yet.',
      timeframeAria: 'Timeframe',
      timeframe7: 'Last 7 Days',
      timeframe30: 'Last 30 Days',
      timeframe365: 'Last Year',
      timeframeAll: 'All Time',
      viewAria: 'View',
      viewChart: 'Chart',
      viewTable: 'Table',
      chartLabel: 'Pushups',
      chartTapHint: 'Tap a bar for details',
      tableDate: 'Date',
      tableCount: 'Pushups',
      summaryTotal: 'Total Pushups in Period: ',
      exportCsv: 'Export CSV',
      csvExportLabel: 'CSV Export (copy text below)',
      copyCsv: 'Copy CSV',
      csvCopied: 'CSV export copied to clipboard.',
      csvCopyFallback: 'Please select and copy the CSV text above.',
      close: 'Close',
      headingBackup: 'Backup & Restore (JSON)',
      backupDesc: 'Export a complete JSON backup (history, settings & watch state) or restore from a saved .json file.',
      exportJson: 'Download Backup (.json)',
      copyJson: 'Copy JSON',
      jsonExportLabel: 'JSON Backup (copy text below if downloads are blocked):',
      jsonDownloadStarted: 'Download started: {file}. If your WebView blocks downloads, tap "Copy JSON".',
      jsonDownloadError: 'Download is not supported in this WebView. Please copy the JSON text below.',
      jsonCopied: 'JSON backup copied to clipboard.',
      jsonCopyFallback: 'Please select and copy the JSON text below.',
      selectBackupFile: 'Select JSON Backup File',
      readingFile: 'Reading {file}...',
      fileTooLarge: 'Error: File is too large (max. 2 MB allowed).',
      fileReadError: 'Error reading the selected file.',
      invalidFilePrefix: 'Error: ',
      validBackup: 'Valid backup: {file} ({details}).',
      sessionsCount: '{n} session(s)',
      settingsIncluded: 'settings included',
      noSettings: 'no settings',
      watchStateIncluded: 'watch state included',
      noWatchState: 'no watch state',
      labelRestoreMode: 'Restore Mode',
      optionRestoreMerge: 'Merge (History only, keep settings)',
      optionRestoreReplace: 'Replace (Overwrite all data & settings)',
      applyRestore: 'Restore Selected Backup',
      modalTitle: 'Replace All Data?',
      modalDesc: 'Replace all existing workout history, settings, and watch state with this backup? This cannot be undone.',
      modalCancel: 'Cancel',
      modalConfirm: 'Replace Data'
    }
  };

  function el(id) {
    return document.getElementById(id);
  }

  function setText(id, value) {
    var node = el(id);
    if (node) {
      node.textContent = value;
    }
  }

  function getLangKey() {
    var langSelect = el('setting-language');
    var raw = langSelect ? langSelect.value : String(currentSettings.LANGUAGE);
    return raw === '1' ? '1' : '0';
  }

  function t(key) {
    var dict = I18N[getLangKey()] || I18N['0'];
    return dict[key] !== undefined ? dict[key] : key;
  }

  function replaceToken(template, token, value) {
    return template.split('{' + token + '}').join(String(value));
  }

  function resolveReturnTo() {
    try {
      if (typeof URLSearchParams !== 'undefined') {
        var params = new URLSearchParams(window.location.search);
        var fromQuery = params.get('return_to');
        if (fromQuery) return fromQuery;
      } else {
        var query = window.location.search || '';
        var match = query.match(/[?&]return_to=([^&]+)/);
        if (match && match[1]) return decodeURIComponent(match[1]);
      }
    } catch (err) {}
    return window.__PUSHUPS_RETURN_TO__ || 'pebblejs://close#';
  }

  function isDarkMode() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (err) {
      return false;
    }
  }

  function safeStorageGet(key, fallback) {
    try {
      var val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {}
  }

  function setStatus(node, msg, type) {
    if (!node) return;
    node.textContent = msg;
    node.className = 'status-banner';
    if (type === 'success') {
      node.className += ' status-success';
    } else if (type === 'error') {
      node.className += ' status-error';
    } else {
      node.className += ' status-info';
    }
  }

  function hideEl(node) {
    if (node) node.classList.add('hidden');
  }

  function showEl(node) {
    if (node) node.classList.remove('hidden');
  }

  function copyTextToClipboard(text, statusNode, okMsg, fallbackMsg, textareaNode) {
    if (textareaNode) {
      textareaNode.focus();
      textareaNode.select();
      try { textareaNode.setSelectionRange(0, text.length); } catch (err) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() {
        setStatus(statusNode, okMsg, 'success');
      }, function() {
        setStatus(statusNode, fallbackMsg, 'info');
      });
    } else {
      setStatus(statusNode, fallbackMsg, 'info');
    }
  }

  // ---- Populate dynamic select options ----
  function populateIntervalOptions(selectedValue) {
    var select = el('setting-reminder-interval');
    if (!select) return;
    var val = selectedValue !== undefined ? String(selectedValue) : select.value;
    select.innerHTML = '';
    for (var m = 15; m <= 240; m += 15) {
      var label = m + ' min';
      if (m >= 60) {
        var h = Math.floor(m / 60);
        var rem = m % 60;
        label += rem === 0
          ? ' (' + h + ' ' + t('hourUnit') + ')'
          : ' (' + h + ' ' + t('hourUnit') + ' ' + rem + ' ' + t('minUnit') + ')';
      }
      var opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = label;
      select.appendChild(opt);
    }
    select.value = val;
  }

  function populateHourOptions(id, selectedValue) {
    var select = el(id);
    if (!select) return;
    var val = selectedValue !== undefined ? String(selectedValue) : select.value;
    select.innerHTML = '';
    for (var h = 0; h < 24; h++) {
      var opt = document.createElement('option');
      opt.value = String(h);
      opt.textContent = (h < 10 ? '0' : '') + h + ':00';
      select.appendChild(opt);
    }
    select.value = val;
  }

  function populateAutoDismissOptions(selectedValue) {
    var select = el('setting-auto-dismiss');
    if (!select) return;
    var val = selectedValue !== undefined ? String(selectedValue) : select.value;
    select.innerHTML = '';
    var offOpt = document.createElement('option');
    offOpt.value = '0';
    offOpt.textContent = t('autoDismissDisabled');
    select.appendChild(offOpt);
    for (var s = 5; s <= 120; s += 5) {
      var opt = document.createElement('option');
      opt.value = String(s);
      opt.textContent = s + ' s';
      select.appendChild(opt);
    }
    select.value = val;
  }

  function readLiveSettings() {
    var langEl = el('setting-language');
    var goalEl = el('setting-daily-goal');
    var strictEl = el('setting-strict-mode');
    var intervalEl = el('setting-reminder-interval');
    var startEl = el('setting-active-start-hour');
    var endEl = el('setting-active-end-hour');
    var dismissEl = el('setting-auto-dismiss');
    var styleEl = el('setting-reminder-style');

    return utils.sanitizeSettings({
      LANGUAGE: langEl ? langEl.value : currentSettings.LANGUAGE,
      DAILY_GOAL: goalEl ? goalEl.value : currentSettings.DAILY_GOAL,
      STRICT_MODE: strictEl ? !!strictEl.checked : currentSettings.STRICT_MODE,
      REMINDER_INTERVAL: intervalEl ? intervalEl.value : currentSettings.REMINDER_INTERVAL,
      ACTIVE_START_HOUR: startEl ? startEl.value : currentSettings.ACTIVE_START_HOUR,
      ACTIVE_END_HOUR: endEl ? endEl.value : currentSettings.ACTIVE_END_HOUR,
      AUTO_DISMISS_DURATION: dismissEl ? dismissEl.value : currentSettings.AUTO_DISMISS_DURATION,
      REMINDER_STYLE: styleEl ? styleEl.value : currentSettings.REMINDER_STYLE
    });
  }

  function applySettingsToForm(settings) {
    var langEl = el('setting-language');
    var goalEl = el('setting-daily-goal');
    var strictEl = el('setting-strict-mode');
    var styleEl = el('setting-reminder-style');

    if (langEl) langEl.value = String(settings.LANGUAGE);
    if (goalEl) goalEl.value = String(settings.DAILY_GOAL);
    if (strictEl) strictEl.checked = !!settings.STRICT_MODE;
    populateIntervalOptions(settings.REMINDER_INTERVAL);
    populateHourOptions('setting-active-start-hour', settings.ACTIVE_START_HOUR);
    populateHourOptions('setting-active-end-hour', settings.ACTIVE_END_HOUR);
    populateAutoDismissOptions(settings.AUTO_DISMISS_DURATION);
    if (styleEl) styleEl.value = String(settings.REMINDER_STYLE);
  }

  // ---- Backup & Restore state kept above applyLanguage ----
  var pendingBackup = null;
  var pendingBackupFileName = '';
  var pendingBackupMeta = null;

  function renderBackupValidStatus() {
    var fileStatusEl = el('backup-file-status');
    if (!pendingBackup || !pendingBackupMeta || !fileStatusEl) return;
    var details = [
      replaceToken(t('sessionsCount'), 'n', pendingBackupMeta.count),
      pendingBackupMeta.hasSettings ? t('settingsIncluded') : t('noSettings'),
      pendingBackupMeta.hasWatchState ? t('watchStateIncluded') : t('noWatchState')
    ];
    var msg = replaceToken(t('validBackup'), 'file', pendingBackupFileName);
    msg = replaceToken(msg, 'details', details.join(', '));
    setStatus(fileStatusEl, msg, 'success');
  }

  // ---- Dashboard state & rendering ----
  var selectedBarIndex = -1;
  var lastChartLayout = null;
  var lastTimeline = null;
  var activeTimeframe = safeStorageGet('dashboard_timeframe', '7');
  var activeViewMode = safeStorageGet('dashboard_view', 'chart');
  if (activeTimeframe !== '7' && activeTimeframe !== '30' && activeTimeframe !== '365' && activeTimeframe !== 'all') {
    activeTimeframe = '7';
  }
  if (activeViewMode !== 'chart' && activeViewMode !== 'table') {
    activeViewMode = 'chart';
  }

  var dailyTotals = {};
  var earliestEntryTime = null;
  for (var i = 0; i < historyList.length; i++) {
    var item = historyList[i];
    if (!item || typeof item.time !== 'number' || typeof item.count !== 'number') continue;
    var dObj = new Date(item.time * 1000);
    var key = dObj.getFullYear() + '-' + (dObj.getMonth() + 1) + '-' + dObj.getDate();
    dailyTotals[key] = (dailyTotals[key] || 0) + item.count;
    if (earliestEntryTime === null || item.time < earliestEntryTime) {
      earliestEntryTime = item.time;
    }
  }

  function buildTimelineData() {
    var dates = [];
    var today = new Date();
    today.setHours(0, 0, 0, 0);

    if (activeTimeframe !== 'all') {
      var limit = parseInt(activeTimeframe, 10);
      for (var d = limit - 1; d >= 0; d--) {
        var day = new Date(today.getTime() - d * 86400000);
        dates.push(day.getFullYear() + '-' + (day.getMonth() + 1) + '-' + day.getDate());
      }
    } else {
      var firstDate = today;
      if (earliestEntryTime !== null) {
        firstDate = new Date(earliestEntryTime * 1000);
        firstDate.setHours(0, 0, 0, 0);
      }
      var daysDiff = Math.floor((today.getTime() - firstDate.getTime()) / 86400000);
      if (daysDiff > 1825) daysDiff = 1825;
      if (daysDiff < 0) daysDiff = 0;
      for (var a = daysDiff; a >= 0; a--) {
        var aday = new Date(today.getTime() - a * 86400000);
        dates.push(aday.getFullYear() + '-' + (aday.getMonth() + 1) + '-' + aday.getDate());
      }
    }

    var labels = [];
    var values = [];
    var sum = 0;
    for (var j = 0; j < dates.length; j++) {
      var parts = dates[j].split('-');
      labels.push(parts[2] + '.' + parts[1] + '.');
      var val = dailyTotals[dates[j]] || 0;
      values.push(val);
      sum += val;
    }

    return { labels: labels, values: values, sum: sum };
  }

  function computeNiceYAxis(maxVal) {
    if (maxVal <= 0) {
      return { yMax: 4, step: 1 };
    }
    var targetTicks = 4;
    var rawStep = Math.max(1, Math.ceil(maxVal / targetTicks));
    var mag = Math.pow(10, Math.floor(Math.log(rawStep) / Math.LN10));
    var norm = rawStep / mag;
    var niceNorm;
    if (norm <= 1) niceNorm = 1;
    else if (norm <= 2) niceNorm = 2;
    else if (norm <= 2.5) niceNorm = 2.5;
    else if (norm <= 5) niceNorm = 5;
    else niceNorm = 10;
    var step = Math.max(1, Math.ceil(niceNorm * mag));
    var yMax = Math.ceil(maxVal / step) * step;
    if (yMax < step) yMax = step;
    return { yMax: yMax, step: step };
  }

  function fillTopRoundedRect(ctx, x, y, w, h, r) {
    if (w < 3 || h < 2 || r <= 0) {
      ctx.fillRect(x, y, w, h);
      return;
    }
    var radius = Math.min(r, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  }

  function updateChartSelectionReadout() {
    var readout = el('chart-selection');
    if (!readout) return;
    if (selectedBarIndex >= 0 && lastTimeline && selectedBarIndex < lastTimeline.labels.length) {
      readout.textContent =
        lastTimeline.labels[selectedBarIndex] + ' — ' +
        lastTimeline.values[selectedBarIndex] + ' ' + t('chartLabel');
      readout.className = 'chart-selection is-active';
    } else {
      readout.textContent = t('chartTapHint');
      readout.className = 'chart-selection';
    }
  }

  function renderChart(labels, values) {
    var canvas = el('pushups-chart');
    if (!canvas || !canvas.getContext) return;

    lastTimeline = { labels: labels, values: values };
    if (selectedBarIndex >= labels.length) {
      selectedBarIndex = -1;
    }

    var container = canvas.parentElement || canvas;
    var rect = container.getBoundingClientRect ? container.getBoundingClientRect() : null;
    var cssW = (rect && rect.width > 0) ? Math.floor(rect.width - 8) : 300;
    var cssH = (rect && rect.height > 0) ? Math.floor(rect.height - 12) : 180;
    if (cssW < 120) cssW = 300;
    if (cssH < 80) cssH = 180;

    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var dark = isDarkMode();
    var tickColor = dark ? '#a1a1aa' : '#6b7280';
    var gridColor = dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.07)';
    var axisColor = dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.14)';
    var barColor = '#FF5500';
    var barActiveColor = dark ? '#ff7a33' : '#d93d00';
    var slotHighlight = dark ? 'rgba(255, 85, 0, 0.18)' : 'rgba(255, 85, 0, 0.12)';

    var n = values.length;
    if (n === 0) {
      lastChartLayout = null;
      updateChartSelectionReadout();
      return;
    }

    var maxVal = 0;
    for (var m = 0; m < n; m++) {
      if (values[m] > maxVal) maxVal = values[m];
    }
    var yAxis = computeNiceYAxis(maxVal);
    var yMax = yAxis.yMax;
    var yStep = yAxis.step;

    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    var padLeft = Math.max(28, Math.ceil(ctx.measureText(String(yMax)).width) + 10);
    var padTop = 10;
    var padRight = 8;
    var padBottom = 22;
    var plotW = Math.max(10, cssW - padLeft - padRight);
    var plotH = Math.max(10, cssH - padTop - padBottom);
    var baseY = padTop + plotH;

    // Horizontal gridlines & Y-axis labels
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (var tick = 0; tick <= yMax; tick += yStep) {
      var gy = Math.round(baseY - (tick / yMax) * plotH) + 0.5;
      ctx.strokeStyle = tick === 0 ? axisColor : gridColor;
      ctx.beginPath();
      ctx.moveTo(padLeft, gy);
      ctx.lineTo(cssW - padRight, gy);
      ctx.stroke();

      ctx.fillStyle = tickColor;
      ctx.fillText(String(tick), padLeft - 6, gy);
    }

    // Bars & selected-slot highlight
    var slotW = plotW / n;
    var gap = n <= 14 ? Math.min(8, slotW * 0.28) : (n <= 45 ? Math.min(3, slotW * 0.22) : (slotW > 3 ? 1 : 0));
    var barW = Math.max(1, Math.min(28, slotW - gap));
    var cornerR = barW >= 6 ? 4 : (barW >= 3 ? 2 : 0);

    for (var i = 0; i < n; i++) {
      var slotX = padLeft + i * slotW;
      if (i === selectedBarIndex) {
        ctx.fillStyle = slotHighlight;
        ctx.fillRect(slotX, padTop, Math.max(1, slotW), plotH);
      }

      var val = values[i];
      if (val > 0) {
        var barH = Math.max(2, (val / yMax) * plotH);
        var bx = slotX + (slotW - barW) / 2;
        var by = baseY - barH;
        ctx.fillStyle = (i === selectedBarIndex) ? barActiveColor : barColor;
        fillTopRoundedRect(ctx, bx, by, barW, barH, cornerR);
      }
    }

    // X-axis labels with automatic skipping
    var minLabelSpacing = Math.max(38, ctx.measureText('31.12.').width + 10);
    var maxLabels = Math.max(2, Math.floor(plotW / minLabelSpacing));
    var labelStep = Math.max(1, Math.ceil(n / maxLabels));
    var lastDrawnCenter = -Infinity;

    ctx.fillStyle = tickColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (var idx = 0; idx < n; idx++) {
      var isStep = (idx % labelStep === 0);
      var isLast = (idx === n - 1);
      if (!isStep && !isLast) continue;

      var center = padLeft + idx * slotW + slotW / 2;
      if (isLast && !isStep && (center - lastDrawnCenter) < minLabelSpacing * 0.85) {
        continue;
      }

      var lbl = labels[idx];
      var halfW = ctx.measureText(lbl).width / 2;
      var drawX = Math.max(padLeft + halfW, Math.min(cssW - padRight - halfW, center));
      ctx.fillText(lbl, drawX, baseY + 6);
      lastDrawnCenter = center;
    }

    lastChartLayout = { padLeft: padLeft, plotW: plotW, count: n };
    updateChartSelectionReadout();
  }

  function renderDashboard() {
    var emptyEl = el('dashboard-empty');
    var bodyEl = el('dashboard-body');

    if (!historyList || historyList.length === 0) {
      showEl(emptyEl);
      hideEl(bodyEl);
      return;
    }

    hideEl(emptyEl);
    showEl(bodyEl);

    var tfSelect = el('timeframe-select');
    var vwSelect = el('view-select');
    if (tfSelect) tfSelect.value = activeTimeframe;
    if (vwSelect) vwSelect.value = activeViewMode;

    var timeline = buildTimelineData();
    var chartView = el('chart-view');
    var tableView = el('table-view');

    if (activeViewMode === 'chart') {
      showEl(chartView);
      hideEl(tableView);
      renderChart(timeline.labels, timeline.values);
    } else {
      hideEl(chartView);
      showEl(tableView);
      var tbody = el('history-table-body');
      if (tbody) {
        tbody.innerHTML = '';
        for (var k = timeline.labels.length - 1; k >= 0; k--) {
          var tr = document.createElement('tr');
          var tdDate = document.createElement('td');
          tdDate.textContent = timeline.labels[k];
          var tdVal = document.createElement('td');
          tdVal.className = 'col-num';
          tdVal.textContent = String(timeline.values[k]);
          tr.appendChild(tdDate);
          tr.appendChild(tdVal);
          tbody.appendChild(tr);
        }
      }
    }

    setText('dashboard-summary', t('summaryTotal') + timeline.sum);
  }

  function applyLanguage() {
    var langKey = getLangKey();
    document.documentElement.setAttribute('lang', langKey === '1' ? 'en' : 'de');
    document.title = t('pageTitle');

    setText('page-title', t('pageTitle'));
    setText('btn-save', t('save'));

    setText('heading-general', t('headingGeneral'));
    setText('label-language', 'Language / Sprache');
    setText('desc-language', t('descLanguage'));
    setText('label-daily-goal', t('labelDailyGoal'));
    setText('desc-daily-goal', t('descDailyGoal'));
    setText('label-strict-mode', t('labelStrictMode'));
    setText('desc-strict-mode', t('descStrictMode'));

    setText('heading-reminders', t('headingReminders'));
    setText('label-reminder-interval', t('labelReminderInterval'));
    setText('desc-reminder-interval', t('descReminderInterval'));
    setText('label-active-start-hour', t('labelActiveStartHour'));
    setText('desc-active-start-hour', t('descActiveStartHour'));
    setText('label-active-end-hour', t('labelActiveEndHour'));
    setText('desc-active-end-hour', t('descActiveEndHour'));
    setText('label-auto-dismiss', t('labelAutoDismiss'));
    setText('desc-auto-dismiss', t('descAutoDismiss'));
    setText('label-reminder-style', t('labelReminderStyle'));
    setText('desc-reminder-style', t('descReminderStyle'));

    populateIntervalOptions();
    populateAutoDismissOptions();

    var styleSelect = el('setting-reminder-style');
    if (styleSelect && styleSelect.options.length >= 3) {
      styleSelect.options[0].textContent = t('styleClassic');
      styleSelect.options[1].textContent = t('styleMotivator');
      styleSelect.options[2].textContent = t('stylePassiveAggressive');
    }

    setText('heading-dashboard', t('headingDashboard'));
    setText('dashboard-empty', t('emptyHistory'));

    var tfSelect = el('timeframe-select');
    if (tfSelect) {
      tfSelect.setAttribute('aria-label', t('timeframeAria'));
      if (tfSelect.options.length >= 4) {
        tfSelect.options[0].textContent = t('timeframe7');
        tfSelect.options[1].textContent = t('timeframe30');
        tfSelect.options[2].textContent = t('timeframe365');
        tfSelect.options[3].textContent = t('timeframeAll');
      }
    }

    var vwSelect = el('view-select');
    if (vwSelect) {
      vwSelect.setAttribute('aria-label', t('viewAria'));
      if (vwSelect.options.length >= 2) {
        vwSelect.options[0].textContent = t('viewChart');
        vwSelect.options[1].textContent = t('viewTable');
      }
    }

    setText('table-head-date', t('tableDate'));
    setText('table-head-count', t('tableCount'));
    setText('btn-export-csv', t('exportCsv'));
    setText('csv-export-label', t('csvExportLabel'));
    setText('btn-copy-csv', t('copyCsv'));
    setText('btn-close-csv-export', t('close'));

    setText('heading-backup', t('headingBackup'));
    setText('backup-desc', t('backupDesc'));
    setText('btn-export-json', t('exportJson'));
    setText('btn-copy-json', t('copyJson'));
    setText('json-export-label', t('jsonExportLabel'));
    setText('btn-close-json-export', t('close'));
    setText('btn-select-backup-file', t('selectBackupFile'));
    setText('label-restore-mode', t('labelRestoreMode'));
    setText('option-restore-merge', t('optionRestoreMerge'));
    setText('option-restore-replace', t('optionRestoreReplace'));
    setText('btn-apply-restore', t('applyRestore'));

    setText('modal-title', t('modalTitle'));
    setText('modal-desc', t('modalDesc'));
    setText('btn-modal-cancel', t('modalCancel'));
    setText('btn-modal-confirm', t('modalConfirm'));

    renderDashboard();
    renderBackupValidStatus();
  }

  // ---- Initialize Form Values & Language ----
  applySettingsToForm(currentSettings);
  applyLanguage();

  // ---- Event Listeners: Settings ----
  var languageEl = el('setting-language');
  if (languageEl) {
    languageEl.addEventListener('change', function() {
      applyLanguage();
    });
  }

  var dailyGoalEl = el('setting-daily-goal');
  if (dailyGoalEl) {
    var clampGoalInput = function() {
      var clamped = utils.clampInt(dailyGoalEl.value, 5, 500, 30);
      if (String(dailyGoalEl.value) !== String(clamped)) {
        dailyGoalEl.value = String(clamped);
      }
    };
    dailyGoalEl.addEventListener('change', clampGoalInput);
    dailyGoalEl.addEventListener('blur', clampGoalInput);
  }

  var startHourEl = el('setting-active-start-hour');
  var endHourEl = el('setting-active-end-hour');
  if (startHourEl && endHourEl) {
    startHourEl.addEventListener('change', function() {
      var sVal = parseInt(startHourEl.value, 10);
      var eVal = parseInt(endHourEl.value, 10);
      if (!isNaN(sVal) && !isNaN(eVal) && sVal >= eVal) {
        if (sVal < 23) {
          endHourEl.value = String(sVal + 1);
        } else {
          startHourEl.value = '22';
          endHourEl.value = '23';
        }
      }
    });
    endHourEl.addEventListener('change', function() {
      var sVal = parseInt(startHourEl.value, 10);
      var eVal = parseInt(endHourEl.value, 10);
      if (!isNaN(sVal) && !isNaN(eVal) && eVal <= sVal) {
        if (eVal > 0) {
          startHourEl.value = String(eVal - 1);
        } else {
          startHourEl.value = '0';
          endHourEl.value = '1';
        }
      }
    });
  }

  var saveBtn = el('btn-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', function() {
      var payload = readLiveSettings();
      var returnTo = resolveReturnTo();
      window.location.href = returnTo + encodeURIComponent(JSON.stringify(payload));
    });
  }

  // ---- Event Listeners: Offline Chart Interactions, Theme & Resize ----
  var chartCanvas = el('pushups-chart');
  if (chartCanvas) {
    chartCanvas.addEventListener('click', function(ev) {
      if (!lastChartLayout || !lastTimeline || lastChartLayout.count <= 0) return;
      var rect = chartCanvas.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var relX = x - lastChartLayout.padLeft;
      if (relX < 0 || relX > lastChartLayout.plotW) {
        if (selectedBarIndex !== -1) {
          selectedBarIndex = -1;
          renderChart(lastTimeline.labels, lastTimeline.values);
        }
        return;
      }
      var idx = Math.floor((relX / lastChartLayout.plotW) * lastChartLayout.count);
      if (idx < 0) idx = 0;
      if (idx >= lastChartLayout.count) idx = lastChartLayout.count - 1;
      selectedBarIndex = (selectedBarIndex === idx) ? -1 : idx;
      renderChart(lastTimeline.labels, lastTimeline.values);
    });
  }

  var resizeTimer = null;
  window.addEventListener('resize', function() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function() {
      resizeTimer = null;
      if (activeViewMode === 'chart') {
        renderDashboard();
      }
    }, 100);
  });

  try {
    if (window.matchMedia) {
      var colorSchemeMq = window.matchMedia('(prefers-color-scheme: dark)');
      var onSchemeChange = function() {
        if (activeViewMode === 'chart') {
          renderDashboard();
        }
      };
      if (typeof colorSchemeMq.addEventListener === 'function') {
        colorSchemeMq.addEventListener('change', onSchemeChange);
      } else if (typeof colorSchemeMq.addListener === 'function') {
        colorSchemeMq.addListener(onSchemeChange);
      }
    }
  } catch (err) {}

  // ---- Event Listeners: Dashboard Controls & CSV Export ----
  var timeframeSelect = el('timeframe-select');
  if (timeframeSelect) {
    timeframeSelect.addEventListener('change', function(ev) {
      activeTimeframe = ev.target.value;
      selectedBarIndex = -1;
      safeStorageSet('dashboard_timeframe', activeTimeframe);
      renderDashboard();
    });
  }

  var viewSelect = el('view-select');
  if (viewSelect) {
    viewSelect.addEventListener('change', function(ev) {
      activeViewMode = ev.target.value;
      safeStorageSet('dashboard_view', activeViewMode);
      renderDashboard();
    });
  }

  var exportCsvBtn = el('btn-export-csv');
  var csvBox = el('csv-export-box');
  var csvArea = el('csv-export-area');
  var csvStatus = el('csv-export-status');
  var copyCsvBtn = el('btn-copy-csv');
  var closeCsvBtn = el('btn-close-csv-export');
  var dashboardMainView = el('dashboard-main-view');

  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', function() {
      var rawCsv = 'Date,Timestamp,Pushups\n';
      for (var n = 0; n < historyList.length; n++) {
        var row = historyList[n];
        if (!row || typeof row.time !== 'number' || typeof row.count !== 'number') continue;
        rawCsv += new Date(row.time * 1000).toISOString() + ',' + row.time + ',' + row.count + '\n';
      }
      if (csvArea) csvArea.value = rawCsv;
      hideEl(csvStatus);
      hideEl(dashboardMainView);
      showEl(csvBox);
      if (csvArea) {
        csvArea.focus();
        csvArea.select();
        try { csvArea.setSelectionRange(0, rawCsv.length); } catch (err) {}
      }
    });
  }

  if (copyCsvBtn) {
    copyCsvBtn.addEventListener('click', function() {
      var text = csvArea ? csvArea.value : '';
      copyTextToClipboard(text, csvStatus, t('csvCopied'), t('csvCopyFallback'), csvArea);
    });
  }

  if (closeCsvBtn) {
    closeCsvBtn.addEventListener('click', function() {
      hideEl(csvBox);
      showEl(dashboardMainView);
      renderDashboard();
    });
  }

  // ---- Event Listeners: Backup & Restore (JSON) ----
  var exportJsonBtn = el('btn-export-json');
  var copyJsonBtn = el('btn-copy-json');
  var exportStatusEl = el('json-export-status');
  var exportBoxEl = el('json-export-box');
  var exportAreaEl = el('json-export-area');
  var closeExportBtn = el('btn-close-json-export');
  var selectFileBtn = el('btn-select-backup-file');
  var fileInputEl = el('backup-file-input');
  var fileStatusEl = el('backup-file-status');
  var restoreModeEl = el('restore-mode-select');
  var applyRestoreBtn = el('btn-apply-restore');

  function buildCurrentBackupJson() {
    var nowSec = Math.floor(Date.now() / 1000);
    var obj = utils.buildBackupObject(historyList, readLiveSettings(), cachedWatchState, nowSec);
    return JSON.stringify(obj, null, 2);
  }

  function showJsonCopyBox(jsonText) {
    if (exportBoxEl && exportAreaEl) {
      exportAreaEl.value = jsonText;
      showEl(exportBoxEl);
      exportAreaEl.focus();
      exportAreaEl.select();
      try { exportAreaEl.setSelectionRange(0, jsonText.length); } catch (err) {}
    }
  }

  function buildCompactRestoreBackup(normalized) {
    var compactHistory = [];
    for (var i = 0; i < normalized.history.length; i++) {
      var h = normalized.history[i];
      compactHistory.push([h.time, h.count]);
    }
    var out = {
      version: 1,
      exportedAt: normalized.exportedAt,
      history: compactHistory
    };
    if (normalized.settings !== null && normalized.settings !== undefined) {
      out.settings = normalized.settings;
    }
    if (normalized.watchState !== null && normalized.watchState !== undefined) {
      out.watchState = normalized.watchState;
    }
    return out;
  }

  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', function() {
      var jsonStr = buildCurrentBackupJson();
      var now = new Date();
      var pad = function(n) { return (n < 10 ? '0' : '') + n; };
      var filename = 'pushups-backup-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.json';
      try {
        var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function() {
          try { URL.revokeObjectURL(url); } catch (e2) {}
        }, 1000);
        setStatus(exportStatusEl, replaceToken(t('jsonDownloadStarted'), 'file', filename), 'info');
      } catch (err) {
        setStatus(exportStatusEl, t('jsonDownloadError'), 'error');
        showJsonCopyBox(jsonStr);
      }
    });
  }

  if (copyJsonBtn) {
    copyJsonBtn.addEventListener('click', function() {
      var jsonStr = buildCurrentBackupJson();
      showJsonCopyBox(jsonStr);
      copyTextToClipboard(jsonStr, exportStatusEl, t('jsonCopied'), t('jsonCopyFallback'), exportAreaEl);
    });
  }

  if (closeExportBtn) {
    closeExportBtn.addEventListener('click', function() {
      hideEl(exportBoxEl);
    });
  }

  if (selectFileBtn && fileInputEl) {
    selectFileBtn.addEventListener('click', function() {
      fileInputEl.value = '';
      fileInputEl.click();
    });

    fileInputEl.addEventListener('change', function(ev) {
      var file = ev.target.files && ev.target.files[0];
      pendingBackup = null;
      pendingBackupMeta = null;
      pendingBackupFileName = '';
      if (applyRestoreBtn) applyRestoreBtn.disabled = true;
      if (!file) return;

      if (file.size > 2 * 1024 * 1024) {
        setStatus(fileStatusEl, t('fileTooLarge'), 'error');
        fileInputEl.value = '';
        return;
      }

      setStatus(fileStatusEl, replaceToken(t('readingFile'), 'file', file.name), 'info');
      var reader = new FileReader();
      reader.onload = function(loadEvt) {
        var res = utils.validateAndNormalizeBackup(loadEvt.target.result);
        if (!res.ok) {
          pendingBackup = null;
          pendingBackupMeta = null;
          setStatus(fileStatusEl, t('invalidFilePrefix') + res.error, 'error');
          return;
        }
        pendingBackup = buildCompactRestoreBackup(res.backup);
        pendingBackupFileName = file.name;
        pendingBackupMeta = {
          count: res.backup.history.length,
          hasSettings: res.backup.settings !== null && res.backup.settings !== undefined,
          hasWatchState: res.backup.watchState !== null && res.backup.watchState !== undefined
        };
        renderBackupValidStatus();
        if (applyRestoreBtn) applyRestoreBtn.disabled = false;
      };
      reader.onerror = function() {
        pendingBackup = null;
        pendingBackupMeta = null;
        setStatus(fileStatusEl, t('fileReadError'), 'error');
      };
      reader.readAsText(file);
    });
  }

  // ---- Styled Confirmation Modal for Replace Restore ----
  var modalEl = el('confirm-modal');
  var modalCancelBtn = el('btn-modal-cancel');
  var modalConfirmBtn = el('btn-modal-confirm');

  function sendRestorePayload(mode) {
    if (!pendingBackup) return;
    var payload = {
      __BACKUP_RESTORE__: true,
      mode: mode,
      backup: pendingBackup
    };
    var returnTo = resolveReturnTo();
    window.location.href = returnTo + encodeURIComponent(JSON.stringify(payload));
  }

  function openConfirmModal() {
    if (!modalEl) return;
    showEl(modalEl);
    modalEl.setAttribute('aria-hidden', 'false');
    if (modalCancelBtn) modalCancelBtn.focus();
  }

  function closeConfirmModal() {
    if (!modalEl) return;
    hideEl(modalEl);
    modalEl.setAttribute('aria-hidden', 'true');
  }

  if (applyRestoreBtn) {
    applyRestoreBtn.addEventListener('click', function() {
      if (!pendingBackup) return;
      var mode = (restoreModeEl && restoreModeEl.value === 'replace') ? 'replace' : 'merge';
      if (mode === 'replace') {
        openConfirmModal();
        return;
      }
      sendRestorePayload('merge');
    });
  }

  if (modalCancelBtn) {
    modalCancelBtn.addEventListener('click', closeConfirmModal);
  }

  if (modalConfirmBtn) {
    modalConfirmBtn.addEventListener('click', function() {
      closeConfirmModal();
      sendRestorePayload('replace');
    });
  }

  if (modalEl) {
    modalEl.addEventListener('click', function(ev) {
      if (ev.target === modalEl) {
        closeConfirmModal();
      }
    });
  }

  document.addEventListener('keydown', function(ev) {
    if ((ev.key === 'Escape' || ev.keyCode === 27) && modalEl && !modalEl.classList.contains('hidden')) {
      closeConfirmModal();
    }
  });
})();
