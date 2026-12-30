var Clay = require('pebble-clay');
var clayConfig = require('./config');
var customClay = require('./custom-clay');
var clay = new Clay(clayConfig, customClay, { autoHandleEvents: false });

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

// We must manually handle events to support the Gadgetbridge workarounds
// but Clay still handles the UI generation.
Pebble.addEventListener('showConfiguration', function(e) {
  migrateSavedClaySettings();
  var historyStr = localStorage.getItem("pushup_history") || "[]";
  clay.meta.userData = { historyStr: historyStr };
  Pebble.openURL(clay.generateUrl());
});

function unwrapClayValue(entry) {
  if (entry && typeof entry === 'object' && entry.value !== undefined) {
    return entry.value;
  }
  return entry;
}

Pebble.addEventListener('webviewclosed', function(e) {
  if (e && !e.response) {
    return;
  }

  // Pass convert=false so Clay returns named keys (e.g. "DAILY_GOAL") instead of
  // numeric messageKey strings ("10001"), ensuring every field is properly parsed as an integer.
  var dict = clay.getSettings(e.response, false);

  // Extract and validate settings before sending via the Gadgetbridge wrapper
  var msg = {};
  for (var key in dict) {
    if (dict.hasOwnProperty(key)) {
      var rawVal = unwrapClayValue(dict[key]);
      if (key === 'LANGUAGE') {
        msg[key] = clampInt(rawVal, 0, 1, 0);
      } else if (key === 'REMINDER_STYLE') {
        msg[key] = clampInt(rawVal, 0, 2, 0);
      } else if (key === 'DAILY_GOAL') {
        msg[key] = clampInt(rawVal, 5, 500, 30);
      } else if (key === 'REMINDER_INTERVAL') {
        msg[key] = snapToStep(rawVal, 15, 15, 240, 60);
      } else if (key === 'ACTIVE_START_HOUR') {
        msg[key] = clampInt(rawVal, 0, 23, 8);
      } else if (key === 'ACTIVE_END_HOUR') {
        msg[key] = clampInt(rawVal, 0, 23, 20);
      } else if (key === 'AUTO_DISMISS_DURATION') {
        msg[key] = snapToStep(rawVal, 5, 0, 120, 20);
      } else if (key === 'STRICT_MODE') {
        msg[key] = (rawVal === true || rawVal === 1 || rawVal === '1' || rawVal === 'true') ? 1 : 0;
      } else {
        msg[key] = rawVal;
      }
    }
  }

  // Enforce ACTIVE_START_HOUR < ACTIVE_END_HOUR
  if (msg.ACTIVE_START_HOUR !== undefined && msg.ACTIVE_END_HOUR !== undefined) {
    if (msg.ACTIVE_START_HOUR >= msg.ACTIVE_END_HOUR) {
      if (msg.ACTIVE_START_HOUR < 23) {
        msg.ACTIVE_END_HOUR = msg.ACTIVE_START_HOUR + 1;
      } else {
        msg.ACTIVE_START_HOUR = 22;
        msg.ACTIVE_END_HOUR = 23;
      }
    }
  }

  // Persist sanitized values for select/input controls and STRICT_MODE toggle on next open
  try {
    var stored = JSON.parse(localStorage.getItem("clay-settings") || "{}");
    var stringKeys = [
      'LANGUAGE',
      'REMINDER_STYLE',
      'DAILY_GOAL',
      'REMINDER_INTERVAL',
      'ACTIVE_START_HOUR',
      'ACTIVE_END_HOUR',
      'AUTO_DISMISS_DURATION'
    ];
    for (var s = 0; s < stringKeys.length; s++) {
      var sk = stringKeys[s];
      if (msg[sk] !== undefined) {
        stored[sk] = String(msg[sk]);
      }
    }
    if (msg.STRICT_MODE !== undefined) {
      stored.STRICT_MODE = (msg.STRICT_MODE === 1);
    }
    localStorage.setItem("clay-settings", JSON.stringify(stored));
  } catch (err) {}

  // Send settings to watch using the Gadgetbridge compatibility wrapper
  var prepared = prepareMessage(msg);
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
  "REMINDER_STYLE": 10011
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

// AppMessage listener (receive data from watch)
Pebble.addEventListener("appmessage", function(e) {
  var dict = e.payload;
  console.log("Pushups JS: Received AppMessage: " + JSON.stringify(dict));

  var logPushups = dict.LOG_PUSHUPS !== undefined ? dict.LOG_PUSHUPS : dict["10005"];
  var logTimestamp = dict.LOG_TIMESTAMP !== undefined ? dict.LOG_TIMESTAMP : dict["10006"];
  var syncData = dict.SYNC_OFFLINE_DATA !== undefined ? dict.SYNC_OFFLINE_DATA : dict["10010"];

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
