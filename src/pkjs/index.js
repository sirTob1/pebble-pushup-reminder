var configPage = require('./config-page.generated');
var backupUtils = require('./backup-utils');

var clampInt = backupUtils.clampInt;
var snapToStep = backupUtils.snapToStep;

function migrateSavedClaySettings() {
  var raw = localStorage.getItem("clay-settings");
  if (!raw) return;

  try {
    var saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;

    if (saved.DAILY_GOAL !== undefined) {
      saved.DAILY_GOAL = String(clampInt(saved.DAILY_GOAL, 5, 500, 30));
    }
    if (saved.REMINDER_INTERVAL !== undefined) {
      saved.REMINDER_INTERVAL = String(snapToStep(saved.REMINDER_INTERVAL, 15, 15, 240, 60));
    }
    if (saved.ACTIVE_START_HOUR !== undefined) {
      saved.ACTIVE_START_HOUR = String(clampInt(saved.ACTIVE_START_HOUR, 0, 23, 8));
    }
    if (saved.ACTIVE_END_HOUR !== undefined) {
      saved.ACTIVE_END_HOUR = String(clampInt(saved.ACTIVE_END_HOUR, 0, 23, 20));
    }
    if (saved.AUTO_DISMISS_DURATION !== undefined) {
      saved.AUTO_DISMISS_DURATION = String(snapToStep(saved.AUTO_DISMISS_DURATION, 5, 0, 120, 20));
    }
    if (saved.LANGUAGE !== undefined && typeof saved.LANGUAGE === 'number') {
      saved.LANGUAGE = String(clampInt(saved.LANGUAGE, 0, 1, 0));
    }
    if (saved.REMINDER_STYLE !== undefined && typeof saved.REMINDER_STYLE === 'number') {
      saved.REMINDER_STYLE = String(clampInt(saved.REMINDER_STYLE, 0, 2, 0));
    }

    localStorage.setItem("clay-settings", JSON.stringify(saved));
  } catch (err) {}
}

function loadStoredHistory() {
  try {
    var parsed = JSON.parse(localStorage.getItem("pushup_history") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function loadCachedWatchState() {
  try {
    var raw = localStorage.getItem("watch_state");
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch (err) {
    return null;
  }
}

function saveClaySettingsFromSanitized(sanitized) {
  var stored = {
    LANGUAGE: String(sanitized.LANGUAGE),
    REMINDER_STYLE: String(sanitized.REMINDER_STYLE),
    DAILY_GOAL: String(sanitized.DAILY_GOAL),
    REMINDER_INTERVAL: String(sanitized.REMINDER_INTERVAL),
    ACTIVE_START_HOUR: String(sanitized.ACTIVE_START_HOUR),
    ACTIVE_END_HOUR: String(sanitized.ACTIVE_END_HOUR),
    AUTO_DISMISS_DURATION: String(sanitized.AUTO_DISMISS_DURATION),
    STRICT_MODE: !!sanitized.STRICT_MODE
  };
  localStorage.setItem("clay-settings", JSON.stringify(stored));
  return stored;
}

function buildWatchSettingsMessage(sanitized) {
  return {
    LANGUAGE: sanitized.LANGUAGE,
    DAILY_GOAL: sanitized.DAILY_GOAL,
    REMINDER_INTERVAL: sanitized.REMINDER_INTERVAL,
    ACTIVE_START_HOUR: sanitized.ACTIVE_START_HOUR,
    ACTIVE_END_HOUR: sanitized.ACTIVE_END_HOUR,
    AUTO_DISMISS_DURATION: sanitized.AUTO_DISMISS_DURATION,
    STRICT_MODE: sanitized.STRICT_MODE ? 1 : 0,
    REMINDER_STYLE: sanitized.REMINDER_STYLE
  };
}

function sendPendingRestoreToWatch(onDone) {
  var raw = localStorage.getItem("pending_watch_restore");
  if (!raw) {
    if (onDone) onDone(true);
    return;
  }

  var pending;
  try {
    pending = JSON.parse(raw);
  } catch (err) {
    localStorage.removeItem("pending_watch_restore");
    if (onDone) onDone(true);
    return;
  }

  if (!pending || !Array.isArray(pending.restoreBytes)) {
    localStorage.removeItem("pending_watch_restore");
    if (onDone) onDone(true);
    return;
  }

  function sendStateBlob() {
    var statePayload = prepareMessage({ RESTORE_WATCH_STATE: pending.restoreBytes });
    Pebble.sendAppMessage(statePayload, function() {
      localStorage.removeItem("pending_watch_restore");
      console.log("Pushups JS: Pending watch restore applied (" + pending.mode + ").");
      if (onDone) onDone(true);
    }, function(err) {
      console.log("Pushups JS: Failed to apply pending watch restore: " + JSON.stringify(err));
      if (onDone) onDone(false);
    });
  }

  if (pending.mode === 'replace' && pending.settingsMsg) {
    var settingsPayload = prepareMessage(pending.settingsMsg);
    Pebble.sendAppMessage(settingsPayload, function() {
      sendStateBlob();
    }, function(err) {
      console.log("Pushups JS: Failed to send restored settings: " + JSON.stringify(err));
      if (onDone) onDone(false);
    });
  } else {
    sendStateBlob();
  }
}

// Open the self-contained offline settings page with injected state
Pebble.addEventListener('showConfiguration', function() {
  migrateSavedClaySettings();
  var historyArr = loadStoredHistory();
  var savedSettingsRaw = {};
  try {
    savedSettingsRaw = JSON.parse(localStorage.getItem("clay-settings") || "{}");
  } catch (err) {}
  var effectiveSettings = backupUtils.sanitizeSettings(savedSettingsRaw);
  var cachedWatchState = loadCachedWatchState();
  var url = configPage.generateConfigUrl({
    settings: effectiveSettings,
    history: historyArr,
    watchState: cachedWatchState
  });
  Pebble.openURL(url);
});

function handleBackupRestorePayload(payload) {
  var mode = payload.mode === 'replace' ? 'replace' : 'merge';
  var validated = backupUtils.validateAndNormalizeBackup(payload.backup);
  if (!validated.ok) {
    console.log("Pushups JS: Rejected invalid backup restore: " + validated.error);
    return;
  }

  var backup = validated.backup;
  var nowSec = Math.floor(Date.now() / 1000);
  var todayYday = backupUtils.getTmYday(nowSec);

  if (mode === 'merge') {
    var existing = loadStoredHistory();
    var mergeResult = backupUtils.mergeHistories(existing, backup.history);
    localStorage.setItem("pushup_history", JSON.stringify(mergeResult.merged));
    console.log("Pushups JS: Merged backup (+" + mergeResult.addedCount + " new, " + mergeResult.duplicateCount + " duplicates).");

    var mergedTodayTotal = backupUtils.getTodayTotalFromHistory(mergeResult.merged, nowSec);
    var mergeBytes = backupUtils.encodeRestoreWatchState(0, mergedTodayTotal, todayYday, null, 30);
    localStorage.setItem("pending_watch_restore", JSON.stringify({
      mode: 'merge',
      restoreBytes: mergeBytes
    }));
    sendPendingRestoreToWatch();
    return;
  }

  // Replace mode: overwrite history, settings, and watch state
  localStorage.setItem("pushup_history", JSON.stringify(backup.history));

  var currentRawSettings = {};
  try {
    currentRawSettings = JSON.parse(localStorage.getItem("clay-settings") || "{}");
  } catch (err) {}
  var effectiveSettings = backup.settings
    ? backupUtils.sanitizeSettings(backup.settings)
    : backupUtils.sanitizeSettings(currentRawSettings);
  saveClaySettingsFromSanitized(effectiveSettings);

  var ws = backup.watchState
    ? backupUtils.sanitizeWatchState(backup.watchState, effectiveSettings.DAILY_GOAL)
    : backupUtils.buildWatchStateFromHistory(backup.history, effectiveSettings, nowSec);

  var historyTodayTotal = backupUtils.getTodayTotalFromHistory(backup.history, nowSec);
  var restoredTodayCount = (ws.lastDateYday === todayYday)
    ? Math.max(ws.dailyCount, historyTodayTotal)
    : historyTodayTotal;
  ws.dailyCount = restoredTodayCount;
  ws.lastDateYday = todayYday;
  localStorage.setItem("watch_state", JSON.stringify(ws));

  var replaceBytes = backupUtils.encodeRestoreWatchState(
    1,
    restoredTodayCount,
    todayYday,
    ws,
    effectiveSettings.DAILY_GOAL
  );
  localStorage.setItem("pending_watch_restore", JSON.stringify({
    mode: 'replace',
    settingsMsg: backup.settings ? buildWatchSettingsMessage(effectiveSettings) : null,
    restoreBytes: replaceBytes
  }));
  console.log("Pushups JS: Prepared Replace backup restore (" + backup.history.length + " sessions).");
  sendPendingRestoreToWatch();
}

Pebble.addEventListener('webviewclosed', function(e) {
  if (!e || !e.response || e.response === 'CANCELLED' || e.response === 'null' || e.response === '{}') {
    return;
  }

  var parsedResponse;
  try {
    var decoded = e.response.charAt(0) === '{' ? e.response : decodeURIComponent(e.response);
    parsedResponse = JSON.parse(decoded);
  } catch (err) {
    try {
      parsedResponse = JSON.parse(e.response);
    } catch (err2) {
      console.log("Pushups JS: Failed to parse webview response: " + err2);
      return;
    }
  }

  if (!parsedResponse || typeof parsedResponse !== 'object') {
    return;
  }

  // Intercept full JSON backup restore payload
  if (parsedResponse.__BACKUP_RESTORE__ === true) {
    handleBackupRestorePayload(parsedResponse);
    return;
  }

  var sanitized = backupUtils.sanitizeSettings(parsedResponse);

  // Persist sanitized values under the existing key for backwards compatibility
  saveClaySettingsFromSanitized(sanitized);

  // Send integer settings to watch using the Gadgetbridge compatibility wrapper
  var prepared = prepareMessage(buildWatchSettingsMessage(sanitized));
  Pebble.sendAppMessage(prepared, function() {
    console.log("Pushups JS: Settings sent to watch successfully.");
  }, function(err) {
    console.log("Pushups JS: Failed to send settings: " + JSON.stringify(err));
  });
});

// Hardcoded key mapping for Gadgetbridge compatibility
var myMessageKeys = {
  "LANGUAGE": 10000,
  "DAILY_GOAL": 10001,
  "REMINDER_INTERVAL": 10002,
  "ACTIVE_START_HOUR": 10003,
  "ACTIVE_END_HOUR": 10004,
  "LOG_PUSHUPS": 10005,
  "LOG_TIMESTAMP": 10006,
  "AUTO_DISMISS_DURATION": 10007,
  "STRICT_MODE": 10008,
  "REQUEST_SYNC": 10009,
  "SYNC_OFFLINE_DATA": 10010,
  "REMINDER_STYLE": 10011,
  "WATCH_STATE_SYNC": 10012,
  "RESTORE_WATCH_STATE": 10013
};

// Helper to duplicate payload keys (both string and integer) for Gadgetbridge and other runtimes
function prepareMessage(msg) {
  var prepared = {};
  for (var key in msg) {
    if (msg.hasOwnProperty(key)) {
      prepared[key] = msg[key];
      var intKey = myMessageKeys[key];
      if (intKey !== undefined) {
        prepared[intKey] = msg[key];
      }
      if (typeof messageKeys !== 'undefined' && messageKeys[key] !== undefined) {
        prepared[messageKeys[key]] = msg[key];
      }
    }
  }
  return prepared;
}

// Ready event
Pebble.addEventListener("ready", function(e) {
  console.log("Pushups JS: Ready!");
  sendPendingRestoreToWatch(function(ok) {
    if (!ok) {
      console.log("Pushups JS: Skipping REQUEST_SYNC while pending restore remains queued.");
      return;
    }
    var syncPayload = {"REQUEST_SYNC": 1};
    try {
      var savedSettings = JSON.parse(localStorage.getItem("clay-settings") || "{}");
      if (typeof savedSettings.STRICT_MODE === "boolean") {
        syncPayload.STRICT_MODE = savedSettings.STRICT_MODE ? 1 : 0;
      }
    } catch (err) {}
    var msg = prepareMessage(syncPayload);
    Pebble.sendAppMessage(msg, function() {
      console.log("Pushups JS: Requested offline sync.");
    });
  });
});

// AppMessage listener (receive data from watch)
Pebble.addEventListener("appmessage", function(e) {
  var dict = e.payload;
  console.log("Pushups JS: Received AppMessage: " + JSON.stringify(dict));

  var logPushups = dict.LOG_PUSHUPS !== undefined ? dict.LOG_PUSHUPS : dict["10005"];
  var logTimestamp = dict.LOG_TIMESTAMP !== undefined ? dict.LOG_TIMESTAMP : dict["10006"];
  var syncData = dict.SYNC_OFFLINE_DATA !== undefined ? dict.SYNC_OFFLINE_DATA : dict["10010"];
  var watchStateSync = dict.WATCH_STATE_SYNC !== undefined ? dict.WATCH_STATE_SYNC : dict["10012"];

  if (watchStateSync !== undefined) {
    var decodedState = backupUtils.decodeWatchStateSync(watchStateSync);
    if (decodedState) {
      localStorage.setItem("watch_state", JSON.stringify(decodedState.watchState));
      console.log("Pushups JS: Cached watch state snapshot (" + decodedState.watchState.history14.length + " days).");
    }
  }

  if (logPushups !== undefined && logTimestamp !== undefined) {
    var history = [];
    try {
      history = JSON.parse(localStorage.getItem("pushup_history") || "[]");
    } catch (err) {}
    
    history.push({
      count: logPushups,
      time: logTimestamp
    });
    
    localStorage.setItem("pushup_history", JSON.stringify(history));
    console.log("Pushups JS: Saved pushup session to history.");
  }

  if (syncData !== undefined) {
    var num_records = syncData[0];
    var hist = [];
    try {
      hist = JSON.parse(localStorage.getItem("pushup_history") || "[]");
    } catch (err) {}

    function getYearDay(timestamp) {
      var d = new Date(timestamp * 1000);
      var start = new Date(d.getFullYear(), 0, 0);
      var diff = (d - start) + ((start.getTimezoneOffset() - d.getTimezoneOffset()) * 60 * 1000);
      var oneDay = 1000 * 60 * 60 * 24;
      return Math.floor(diff / oneDay);
    }
    
    var dailyTotals = {};
    for (var i = 0; i < hist.length; i++) {
      var yday = getYearDay(hist[i].time);
      if (!dailyTotals[yday]) dailyTotals[yday] = 0;
      dailyTotals[yday] += hist[i].count;
    }

    var currentYDay = getYearDay(Math.floor(Date.now() / 1000));
    var currentYear = new Date().getFullYear();
    var added = false;

    for (var r = 0; r < num_records; r++) {
      var offset = 1 + r * 4;
      var achieved = syncData[offset] | (syncData[offset + 1] << 8);
      var r_yday = syncData[offset + 2] | (syncData[offset + 3] << 8);
      
      var existing = dailyTotals[r_yday] || 0;
      if (achieved > existing) {
        var missing = achieved - existing;
        var r_year = (r_yday > currentYDay + 10) ? currentYear - 1 : currentYear;
        var dummyDate = new Date(r_year, 0, r_yday);
        dummyDate.setHours(12, 0, 0, 0);
        
        hist.push({
          count: missing,
          time: Math.floor(dummyDate.getTime() / 1000)
        });
        added = true;
        console.log("Pushups JS: Synced " + missing + " missing pushups for yday " + r_yday);
      }
    }

    if (added) {
      localStorage.setItem("pushup_history", JSON.stringify(hist));
    }
  }
});
