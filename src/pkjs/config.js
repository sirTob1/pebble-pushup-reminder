function buildIntervalOptions() {
  var options = [];
  for (var m = 15; m <= 240; m += 15) {
    var label = m + ' min';
    if (m >= 60) {
      var h = Math.floor(m / 60);
      var rem = m % 60;
      label += rem === 0 ? ' (' + h + ' h)' : ' (' + h + ' h ' + rem + ' m)';
    }
    options.push({
      "label": label,
      "value": String(m)
    });
  }
  return options;
}

function buildHourOptions() {
  var options = [];
  for (var h = 0; h < 24; h++) {
    var padded = (h < 10 ? '0' : '') + h + ':00';
    options.push({
      "label": padded,
      "value": String(h)
    });
  }
  return options;
}

function buildAutoDismissOptions() {
  var options = [
    {
      "label": "Disabled / Aus (0 s)",
      "value": "0"
    }
  ];
  for (var s = 5; s <= 120; s += 5) {
    options.push({
      "label": s + ' s',
      "value": String(s)
    });
  }
  return options;
}

module.exports = [
  {
    "type": "heading",
    "defaultValue": "Pushups Configuration"
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "General Settings"
      },
      {
        "type": "select",
        "messageKey": "LANGUAGE",
        "defaultValue": "0",
        "label": "Language / Sprache",
        "options": [
          {
            "label": "Deutsch",
            "value": "0"
          },
          {
            "label": "English",
            "value": "1"
          }
        ]
      },
      {
        "type": "input",
        "messageKey": "DAILY_GOAL",
        "defaultValue": "30",
        "label": "Minimum Goal / Minimalziel",
        "description": "The absolute minimum pushup target per day (5-500).",
        "attributes": {
          "type": "number",
          "min": 5,
          "max": 500,
          "step": 1,
          "inputmode": "numeric",
          "placeholder": "30"
        }
      },
      {
        "type": "toggle",
        "messageKey": "STRICT_MODE",
        "defaultValue": false,
        "label": "Strict Mode (Prevent Goal Reduction)",
        "description": "If enabled, your daily goal will never decrease automatically."
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Reminders & Active Hours"
      },
      {
        "type": "select",
        "messageKey": "REMINDER_INTERVAL",
        "defaultValue": "60",
        "label": "Reminder Interval",
        "description": "How often you want to be reminded.",
        "options": buildIntervalOptions()
      },
      {
        "type": "select",
        "messageKey": "ACTIVE_START_HOUR",
        "defaultValue": "8",
        "label": "Active Start Hour",
        "description": "When should the reminders start?",
        "options": buildHourOptions()
      },
      {
        "type": "select",
        "messageKey": "ACTIVE_END_HOUR",
        "defaultValue": "20",
        "label": "Active End Hour",
        "description": "When should the reminders stop?",
        "options": buildHourOptions()
      },
      {
        "type": "select",
        "messageKey": "AUTO_DISMISS_DURATION",
        "defaultValue": "20",
        "label": "Auto-Dismiss Duration",
        "description": "How long until the reminder closes automatically?",
        "options": buildAutoDismissOptions()
      },
      {
        "type": "select",
        "messageKey": "REMINDER_STYLE",
        "defaultValue": "0",
        "label": "Reminder Style / Erinnerungs-Stil",
        "description": "Choose Classic or enable context-aware Motivational / Passive-Aggressive quotes.",
        "options": [
          {
            "label": "Classic / Klassisch",
            "value": "0"
          },
          {
            "label": "Motivator",
            "value": "1"
          },
          {
            "label": "Passive-Aggressive / Passiv-Aggressiv",
            "value": "2"
          }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "History Dashboard"
      },
      {
        "type": "text",
        "defaultValue": "<div id='dashboard-chart' style='margin:10px 0;'>No history available yet.</div><button class='btn' id='btn-export-csv' style='width:100%;'>Export CSV</button>"
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Backup & Restore (JSON)"
      },
      {
        "type": "text",
        "defaultValue": "<div id='backup-restore-panel' style='font-size:13px;'>" +
          "<p style='margin:0 0 8px 0; color:#555;'>Export a complete JSON backup (history, settings &amp; watch state) or restore from a saved <code>.json</code> file.</p>" +
          "<div style='display:flex; gap:8px; margin-bottom:8px;'>" +
            "<button type='button' class='btn' id='btn-export-json' style='flex:1; padding:8px 10px; font-size:13px;'>Download Backup (.json)</button>" +
            "<button type='button' class='btn' id='btn-copy-json' style='flex:0 0 auto; padding:8px 12px; font-size:13px; background:#666; color:#fff;'>Copy JSON</button>" +
          "</div>" +
          "<div id='json-export-status' style='display:none; font-size:12px; margin:6px 0; padding:6px 8px; border-radius:4px;'></div>" +
          "<div id='json-export-box' style='display:none; margin:8px 0 12px 0;'>" +
            "<p style='font-size:12px; font-weight:bold; margin:0 0 4px 0;'>JSON Backup (copy text below if downloads are blocked):</p>" +
            "<textarea id='json-export-area' readonly style='width:100%; height:130px; font-family:monospace; font-size:11px; padding:6px; box-sizing:border-box; border:1px solid #ccc; border-radius:4px;'></textarea>" +
            "<div style='display:flex; justify-content:flex-end; margin-top:6px;'>" +
              "<button type='button' class='btn' id='btn-close-json-export' style='padding:4px 12px; font-size:12px; background:#aaa; color:#fff; border:none; border-radius:4px;'>Close</button>" +
            "</div>" +
          "</div>" +
          "<hr style='border:none; border-top:1px solid #ddd; margin:12px 0;'>" +
          "<input type='file' id='backup-file-input' accept='.json,application/json,text/plain' style='display:none;'>" +
          "<button type='button' class='btn' id='btn-select-backup-file' style='width:100%; padding:8px 10px; font-size:13px; background:#4a5568; color:#fff; margin-bottom:8px;'>Select JSON Backup File</button>" +
          "<div id='backup-file-status' style='display:none; font-size:12px; margin:6px 0; padding:8px; border-radius:4px;'></div>" +
          "<label for='restore-mode-select' style='display:block; font-size:12px; font-weight:bold; margin:8px 0 4px 0;'>Restore Mode</label>" +
          "<select id='restore-mode-select' style='width:100%; padding:7px; font-size:13px; border:1px solid #ccc; border-radius:4px; background:#fff; color:#222; box-sizing:border-box; margin-bottom:10px;'>" +
            "<option value='merge' selected>Merge (History only, keep settings)</option>" +
            "<option value='replace'>Replace (Overwrite all data &amp; settings)</option>" +
          "</select>" +
          "<button type='button' class='btn' id='btn-apply-restore' disabled style='width:100%; padding:8px 10px; font-size:13px; opacity:0.5;'>Restore Selected Backup</button>" +
        "</div>"
      }
    ]
  },
  {
    "type": "submit",
    "defaultValue": "Save Settings"
  }
];
