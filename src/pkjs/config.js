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
    "type": "submit",
    "defaultValue": "Save Settings"
  }
];
