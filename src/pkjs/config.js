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
        "type": "slider",
        "messageKey": "DAILY_GOAL",
        "defaultValue": 30,
        "label": "Minimum Goal / Minimalziel",
        "description": "The absolute minimum pushup target per day.",
        "min": 5,
        "max": 500,
        "step": 5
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
        "type": "slider",
        "messageKey": "REMINDER_INTERVAL",
        "defaultValue": 60,
        "label": "Reminder Interval (Minutes)",
        "description": "How often you want to be reminded.",
        "min": 15,
        "max": 240,
        "step": 15
      },
      {
        "type": "slider",
        "messageKey": "ACTIVE_START_HOUR",
        "defaultValue": 8,
        "label": "Active Start Hour",
        "description": "When should the reminders start? (0-23)",
        "min": 0,
        "max": 23,
        "step": 1
      },
      {
        "type": "slider",
        "messageKey": "ACTIVE_END_HOUR",
        "defaultValue": 20,
        "label": "Active End Hour",
        "description": "When should the reminders stop? (0-23)",
        "min": 0,
        "max": 23,
        "step": 1
      },
      {
        "type": "slider",
        "messageKey": "AUTO_DISMISS_DURATION",
        "defaultValue": 20,
        "label": "Auto-Dismiss Duration (Seconds)",
        "description": "How long until the reminder closes automatically? (0 = Disabled)",
        "min": 0,
        "max": 120,
        "step": 5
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
