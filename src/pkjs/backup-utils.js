// Shared pure-ES5 backup, restore, and watch-state serialization helpers
// Compatible with both PebbleKit JS (enableMultiJS) and Node.js unit tests.

function clampInt(val, min, max, fallback) {
  var num = typeof val === 'number' ? Math.round(val) : parseInt(val, 10);
  if (isNaN(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function snapToStep(val, step, min, max, fallback) {
  var num = clampInt(val, min, max, fallback);
  var snapped = Math.round((num - min) / step) * step + min;
  if (snapped < min) return min;
  if (snapped > max) return max;
  return snapped;
}

function toBool(val) {
  return (val === true || val === 1 || val === '1' || val === 'true');
}

function sanitizeSettings(raw) {
  var src = (raw && typeof raw === 'object') ? raw : {};
  var result = {
    LANGUAGE: clampInt(src.LANGUAGE, 0, 1, 0),
    DAILY_GOAL: clampInt(src.DAILY_GOAL, 5, 500, 30),
    STRICT_MODE: toBool(src.STRICT_MODE),
    REMINDER_INTERVAL: snapToStep(src.REMINDER_INTERVAL, 15, 15, 240, 60),
    ACTIVE_START_HOUR: clampInt(src.ACTIVE_START_HOUR, 0, 23, 8),
    ACTIVE_END_HOUR: clampInt(src.ACTIVE_END_HOUR, 0, 23, 20),
    AUTO_DISMISS_DURATION: snapToStep(src.AUTO_DISMISS_DURATION, 5, 0, 120, 20),
    REMINDER_STYLE: clampInt(src.REMINDER_STYLE, 0, 2, 0)
  };

  if (result.ACTIVE_START_HOUR >= result.ACTIVE_END_HOUR) {
    if (result.ACTIVE_START_HOUR < 23) {
      result.ACTIVE_END_HOUR = result.ACTIVE_START_HOUR + 1;
    } else {
      result.ACTIVE_START_HOUR = 22;
      result.ACTIVE_END_HOUR = 23;
    }
  }

  return result;
}

// 0-based day of year matching C struct tm.tm_yday (Jan 1 = 0, Dec 31 = 364/365)
function getTmYday(timestampSec) {
  var d = new Date(timestampSec * 1000);
  var startUtc = Date.UTC(d.getFullYear(), 0, 1);
  var currentUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((currentUtc - startUtc) / 86400000);
}

function getLocalDateKey(timestampSec) {
  var d = new Date(timestampSec * 1000);
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

function getTodayTotalFromHistory(history, nowSec) {
  if (!Array.isArray(history)) return 0;
  var todayKey = getLocalDateKey(nowSec);
  var total = 0;
  for (var i = 0; i < history.length; i++) {
    var entry = history[i];
    if (entry && typeof entry.time === 'number' && typeof entry.count === 'number') {
      if (getLocalDateKey(entry.time) === todayKey) {
        total += entry.count;
      }
    }
  }
  return clampInt(total, 0, 10000, 0);
}

function readUint16LE(bytes, offset) {
  return (bytes[offset] & 0xFF) | ((bytes[offset + 1] & 0xFF) << 8);
}

function readInt16LE(bytes, offset) {
  var u = readUint16LE(bytes, offset);
  return (u & 0x8000) ? (u - 0x10000) : u;
}

function writeUint16LE(arr, val) {
  var v = val & 0xFFFF;
  arr.push(v & 0xFF);
  arr.push((v >> 8) & 0xFF);
}

function decodeWatchStateSync(bytes) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < 20) {
    return null;
  }
  if ((bytes[0] & 0xFF) !== 1) {
    return null;
  }

  var settings = sanitizeSettings({
    LANGUAGE: bytes[1] & 0xFF,
    DAILY_GOAL: readUint16LE(bytes, 2),
    REMINDER_INTERVAL: readUint16LE(bytes, 4),
    ACTIVE_START_HOUR: bytes[6] & 0xFF,
    ACTIVE_END_HOUR: bytes[7] & 0xFF,
    AUTO_DISMISS_DURATION: bytes[8] & 0xFF,
    STRICT_MODE: (bytes[9] & 0xFF) === 1,
    REMINDER_STYLE: bytes[10] & 0xFF
  });

  var dailyCount = clampInt(readUint16LE(bytes, 11), 0, 10000, 0);
  var lastDateYday = clampInt(readInt16LE(bytes, 13), -1, 365, -1);
  var dayType = clampInt(bytes[17] & 0xFF, 0, 3, 0);
  var rawEffGoal = readUint16LE(bytes, 15);
  var effectiveGoal = (dayType === 3) ? 0 : clampInt(rawEffGoal, settings.DAILY_GOAL, 2000, settings.DAILY_GOAL);
  var consecTrainDays = clampInt(bytes[18] & 0xFF, 0, 100, 0);
  var histCount = clampInt(bytes[19] & 0xFF, 0, 14, 0);

  var history14 = [];
  var off = 20;
  for (var i = 0; i < histCount; i++) {
    if (off + 7 > bytes.length) {
      break;
    }
    var target = clampInt(readUint16LE(bytes, off), 0, 2000, 0);
    var achieved = clampInt(readUint16LE(bytes, off + 2), 0, 10000, 0);
    var recType = clampInt(bytes[off + 4] & 0xFF, 0, 3, 0);
    var recYday = clampInt(readUint16LE(bytes, off + 5), 0, 365, 0);
    history14.push([target, achieved, recType, recYday]);
    off += 7;
  }

  return {
    settings: settings,
    watchState: {
      dailyCount: dailyCount,
      lastDateYday: lastDateYday,
      effectiveGoal: effectiveGoal,
      dayType: dayType,
      consecTrainDays: consecTrainDays,
      history14: history14
    }
  };
}

function sanitizeWatchState(raw, dailyGoalFallback) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  var baseGoal = clampInt(dailyGoalFallback, 5, 500, 30);
  var dayType = clampInt(raw.dayType, 0, 3, 0);
  var effectiveGoal = (dayType === 3)
    ? 0
    : clampInt(raw.effectiveGoal, baseGoal, 2000, baseGoal);
  var history14 = [];

  if (Array.isArray(raw.history14)) {
    var startIdx = raw.history14.length > 14 ? raw.history14.length - 14 : 0;
    for (var i = startIdx; i < raw.history14.length; i++) {
      var rec = raw.history14[i];
      var target, achieved, recType, recYday;
      if (Array.isArray(rec) && rec.length >= 4) {
        target = rec[0];
        achieved = rec[1];
        recType = rec[2];
        recYday = rec[3];
      } else if (rec && typeof rec === 'object') {
        target = rec.target;
        achieved = rec.achieved;
        recType = rec.dayType;
        recYday = rec.yday;
      } else {
        continue;
      }
      history14.push([
        clampInt(target, 0, 2000, 0),
        clampInt(achieved, 0, 10000, 0),
        clampInt(recType, 0, 3, 0),
        clampInt(recYday, 0, 365, 0)
      ]);
    }
  }

  return {
    dailyCount: clampInt(raw.dailyCount, 0, 10000, 0),
    lastDateYday: clampInt(raw.lastDateYday, -1, 365, -1),
    effectiveGoal: effectiveGoal,
    dayType: dayType,
    consecTrainDays: clampInt(raw.consecTrainDays, 0, 100, 0),
    history14: history14
  };
}

function encodeRestoreWatchState(mode, dailyCount, yday, watchState, dailyGoalFallback) {
  var isReplace = (mode === 1 || mode === 'replace');
  var out = [];
  out.push(1); // version
  out.push(isReplace ? 1 : 0);
  writeUint16LE(out, clampInt(dailyCount, 0, 10000, 0));
  writeUint16LE(out, clampInt(yday, -1, 365, 0));

  if (!isReplace) {
    return out; // 6 bytes for merge mode
  }

  var baseGoal = clampInt(dailyGoalFallback, 5, 500, 30);
  var ws = sanitizeWatchState(watchState, baseGoal) || {
    dailyCount: clampInt(dailyCount, 0, 10000, 0),
    lastDateYday: clampInt(yday, -1, 365, 0),
    effectiveGoal: baseGoal,
    dayType: 0,
    consecTrainDays: 0,
    history14: []
  };

  writeUint16LE(out, ws.effectiveGoal);
  out.push(ws.dayType & 0xFF);
  out.push(ws.consecTrainDays & 0xFF);
  var histN = ws.history14.length > 14 ? 14 : ws.history14.length;
  out.push(histN & 0xFF);

  for (var i = 0; i < histN; i++) {
    var r = ws.history14[i];
    writeUint16LE(out, clampInt(r[0], 0, 2000, 0));
    writeUint16LE(out, clampInt(r[1], 0, 10000, 0));
    out.push(clampInt(r[2], 0, 3, 0) & 0xFF);
    writeUint16LE(out, clampInt(r[3], 0, 365, 0));
  }

  return out;
}

function isStrictInteger(val) {
  return typeof val === 'number' && isFinite(val) && Math.floor(val) === val;
}

function validateAndNormalizeBackup(rawInput) {
  var obj = rawInput;
  if (typeof rawInput === 'string') {
    var trimmed = rawInput.trim();
    if (!trimmed || trimmed.charAt(0) !== '{') {
      return { ok: false, error: 'Invalid file format: expected a JSON backup object starting with "{".' };
    }
    try {
      obj = JSON.parse(trimmed);
    } catch (err) {
      return { ok: false, error: 'Malformed JSON: ' + err.message };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'Invalid backup: root value must be a JSON object.' };
  }

  if (obj.version !== 1) {
    return { ok: false, error: 'Unsupported backup version (expected version 1).' };
  }

  if (!Array.isArray(obj.history)) {
    return { ok: false, error: 'Invalid backup: missing "history" array.' };
  }

  var normalizedHistory = [];
  for (var i = 0; i < obj.history.length; i++) {
    var item = obj.history[i];
    var time, count;
    if (Array.isArray(item) && item.length === 2) {
      time = item[0];
      count = item[1];
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      time = item.time;
      count = item.count;
    } else {
      return { ok: false, error: 'Invalid history entry at index ' + i + '.' };
    }

    if (!isStrictInteger(time) || time <= 0 || !isStrictInteger(count) || count <= 0 || count > 10000) {
      return { ok: false, error: 'Invalid timestamp or pushup count at history index ' + i + '.' };
    }

    normalizedHistory.push({ time: time, count: count });
  }

  normalizedHistory.sort(function(a, b) {
    return a.time - b.time;
  });

  var settings = null;
  if (obj.settings !== undefined && obj.settings !== null) {
    if (typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
      return { ok: false, error: 'Invalid backup: "settings" must be an object.' };
    }
    settings = sanitizeSettings(obj.settings);
  }

  var watchState = null;
  if (obj.watchState !== undefined && obj.watchState !== null) {
    if (typeof obj.watchState !== 'object' || Array.isArray(obj.watchState)) {
      return { ok: false, error: 'Invalid backup: "watchState" must be an object.' };
    }
    watchState = sanitizeWatchState(obj.watchState, settings ? settings.DAILY_GOAL : 30);
  }

  var exportedAt = isStrictInteger(obj.exportedAt) && obj.exportedAt > 0
    ? obj.exportedAt
    : Math.floor(Date.now() / 1000);

  return {
    ok: true,
    backup: {
      version: 1,
      exportedAt: exportedAt,
      settings: settings,
      watchState: watchState,
      history: normalizedHistory
    }
  };
}

function buildBackupObject(history, settings, watchState, nowSec) {
  var compactHistory = [];
  if (Array.isArray(history)) {
    for (var i = 0; i < history.length; i++) {
      var entry = history[i];
      if (entry && isStrictInteger(entry.time) && entry.time > 0 && isStrictInteger(entry.count) && entry.count > 0) {
        compactHistory.push([entry.time, entry.count]);
      }
    }
  }
  compactHistory.sort(function(a, b) {
    return a[0] - b[0];
  });

  var sanitizedSettings = sanitizeSettings(settings);
  var out = {
    version: 1,
    exportedAt: isStrictInteger(nowSec) ? nowSec : Math.floor(Date.now() / 1000),
    settings: sanitizedSettings
  };

  var sanitizedWs = sanitizeWatchState(watchState, sanitizedSettings.DAILY_GOAL);
  if (sanitizedWs) {
    out.watchState = sanitizedWs;
  }

  out.history = compactHistory;
  return out;
}

function mergeHistories(existingHistory, importedHistory) {
  var seen = {};
  var merged = [];
  var addedCount = 0;
  var duplicateCount = 0;

  var existing = Array.isArray(existingHistory) ? existingHistory : [];
  for (var i = 0; i < existing.length; i++) {
    var ex = existing[i];
    if (ex && isStrictInteger(ex.time) && ex.time > 0 && isStrictInteger(ex.count) && ex.count > 0) {
      var exKey = ex.time + ':' + ex.count;
      if (!seen[exKey]) {
        seen[exKey] = true;
        merged.push({ time: ex.time, count: ex.count });
      }
    }
  }

  var imported = Array.isArray(importedHistory) ? importedHistory : [];
  for (var j = 0; j < imported.length; j++) {
    var im = imported[j];
    if (im && isStrictInteger(im.time) && im.time > 0 && isStrictInteger(im.count) && im.count > 0) {
      var imKey = im.time + ':' + im.count;
      if (seen[imKey]) {
        duplicateCount++;
      } else {
        seen[imKey] = true;
        merged.push({ time: im.time, count: im.count });
        addedCount++;
      }
    }
  }

  merged.sort(function(a, b) {
    return a.time - b.time;
  });

  return {
    merged: merged,
    addedCount: addedCount,
    duplicateCount: duplicateCount
  };
}

function buildWatchStateFromHistory(history, settings, nowSec) {
  var sanitized = sanitizeSettings(settings);
  var today = new Date(nowSec * 1000);
  today.setHours(0, 0, 0, 0);
  var todayKey = getLocalDateKey(nowSec);
  var todayYday = getTmYday(nowSec);
  var dailyTotals = {};
  var todayTotal = 0;

  if (Array.isArray(history)) {
    for (var i = 0; i < history.length; i++) {
      var entry = history[i];
      if (!entry || typeof entry.time !== 'number' || typeof entry.count !== 'number') continue;
      var k = getLocalDateKey(entry.time);
      if (k === todayKey) {
        todayTotal += entry.count;
      } else {
        dailyTotals[k] = (dailyTotals[k] || 0) + entry.count;
      }
    }
  }

  var history14 = [];
  for (var d = 14; d >= 1; d--) {
    var dayDate = new Date(today.getTime() - d * 86400000);
    var daySec = Math.floor(dayDate.getTime() / 1000);
    var dayKey = getLocalDateKey(daySec);
    if (dailyTotals[dayKey] !== undefined) {
      history14.push([
        sanitized.DAILY_GOAL,
        clampInt(dailyTotals[dayKey], 0, 10000, 0),
        0, // DAY_TYPE_TRAINING_NORMAL
        getTmYday(daySec)
      ]);
    }
  }

  return {
    dailyCount: clampInt(todayTotal, 0, 10000, 0),
    lastDateYday: todayYday,
    effectiveGoal: sanitized.DAILY_GOAL,
    dayType: 0,
    consecTrainDays: 0,
    history14: history14
  };
}

module.exports = {
  clampInt: clampInt,
  snapToStep: snapToStep,
  sanitizeSettings: sanitizeSettings,
  getTmYday: getTmYday,
  getLocalDateKey: getLocalDateKey,
  getTodayTotalFromHistory: getTodayTotalFromHistory,
  decodeWatchStateSync: decodeWatchStateSync,
  sanitizeWatchState: sanitizeWatchState,
  encodeRestoreWatchState: encodeRestoreWatchState,
  validateAndNormalizeBackup: validateAndNormalizeBackup,
  buildBackupObject: buildBackupObject,
  mergeHistories: mergeHistories,
  buildWatchStateFromHistory: buildWatchStateFromHistory
};
