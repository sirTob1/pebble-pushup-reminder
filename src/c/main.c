#include <pebble.h>
#include <stdlib.h>
#include "quotes.h"

// Platform-safe colors (high-contrast monochrome on PBL_BW / flint)
#define COLOR_HEADER_PRIMARY  PBL_IF_COLOR_ELSE(GColorCobaltBlue, GColorBlack)
#define COLOR_HEADER_REMINDER PBL_IF_COLOR_ELSE(GColorRed, GColorBlack)
#define COLOR_HEADER_SUCCESS  PBL_IF_COLOR_ELSE(GColorIslamicGreen, GColorBlack)
#define COLOR_TEXT_MUTED      PBL_IF_COLOR_ELSE(GColorDarkGray, GColorBlack)

// ============================================================================
// Constants & Persist Keys
// ============================================================================
#define PERSIST_KEY_DAILY_GOAL        1
#define PERSIST_KEY_REMINDER_INTERVAL 2
#define PERSIST_KEY_ACTIVE_START_HOUR 3
#define PERSIST_KEY_ACTIVE_END_HOUR   4
#define PERSIST_KEY_LANGUAGE          5
#define PERSIST_KEY_DAILY_COUNT       6
#define PERSIST_KEY_LAST_DATE_YDAY    7
#define PERSIST_KEY_WAKEUP_ID         8
#define PERSIST_KEY_HISTORY           9   // blob: DayRecord[14]
#define PERSIST_KEY_EFFECTIVE_GOAL    10
#define PERSIST_KEY_DAY_TYPE          11
#define PERSIST_KEY_CONSEC_TRAIN_DAYS 12
#define PERSIST_KEY_AUTO_DISMISS_DURATION 13
#define PERSIST_KEY_STRICT_MODE       14
#define PERSIST_KEY_SNOOZE_UNTIL      15
#define PERSIST_KEY_REMINDER_STYLE    16
#define PERSIST_KEY_DAILY_IGNORES     17
#define PERSIST_KEY_QUOTE_STATE       18

// Default values
#define DEFAULT_DAILY_GOAL        30
#define DEFAULT_REMINDER_INTERVAL 60
#define DEFAULT_ACTIVE_START_HOUR 8
#define DEFAULT_ACTIVE_END_HOUR   20
#define DEFAULT_AUTO_DISMISS_DURATION 20

// Wakeup cookie
#define WAKEUP_COOKIE_REMINDER 0

// Adaptive goals constants
#define HISTORY_SIZE            14

#define MAX_CONSECUTIVE_TRAIN   3
#define OVERLOAD_INCREASE_PCT   8   // 8% increase on goal met
#define DELOAD_DECREASE_PCT     10  // 10% decrease on < 80% achieved
#define DELOAD_THRESHOLD_PCT    80  // below this % triggers deload
#define FATIGUE_EXCESS_PCT      150 // >150% of goal triggers rest day

// ============================================================================
// Adaptive Goals: Day Types & History
// ============================================================================
typedef enum {
  DAY_TYPE_TRAINING_NORMAL  = 0,
  DAY_TYPE_TRAINING_OVERLOAD = 1,
  DAY_TYPE_TRAINING_DELOAD   = 2,
  DAY_TYPE_REST              = 3
} DayType;

typedef struct __attribute__((packed)) {
  uint16_t target;     // goal for that day
  uint16_t achieved;   // actual push-ups done
  uint8_t  day_type;   // DayType enum
  uint16_t yday;       // tm_yday (0-365)
} DayRecord;

static DayRecord s_history[HISTORY_SIZE];
static uint8_t   s_history_count = 0;  // number of valid entries (0..14)

// ============================================================================
// Language Support
// ============================================================================
typedef enum {
  LANG_DE = 0,
  LANG_EN = 1
} AppLanguage;

static AppLanguage s_language = LANG_DE;

static const char* translate(const char* de, const char* en) {
  return (s_language == LANG_EN) ? en : de;
}

// ============================================================================
// Settings State
// ============================================================================
static uint16_t s_daily_goal        = DEFAULT_DAILY_GOAL;
static uint16_t s_reminder_interval = DEFAULT_REMINDER_INTERVAL;
static uint8_t  s_active_start_hour = DEFAULT_ACTIVE_START_HOUR;
static uint8_t  s_active_end_hour   = DEFAULT_ACTIVE_END_HOUR;
static int      s_auto_dismiss_duration = DEFAULT_AUTO_DISMISS_DURATION;
static bool     s_strict_mode       = false;
static AppTimer *s_auto_dismiss_timer = NULL;
static time_t   s_snooze_until      = 0;
static ReminderStyle s_reminder_style = REMINDER_STYLE_CLASSIC;
static uint8_t  s_daily_ignores     = 0;
static char     s_current_reminder_quote[QUOTE_MAX_LEN] = "";
static char     s_current_feedback_quote[QUOTE_MAX_LEN] = "";
static bool     s_feedback_goal_met = false;
static bool     s_feedback_close_app_after = false;
static AppTimer *s_feedback_timer   = NULL;

// Daily tracking state
static uint16_t s_daily_count = 0;
static int      s_last_date_yday = -1;
static WakeupId s_wakeup_id = -1;
static bool     s_launched_by_wakeup = false;

// Adaptive goals state
static uint16_t s_effective_daily_goal = DEFAULT_DAILY_GOAL;
static DayType  s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
static uint8_t  s_consecutive_train_days = 0;

// ============================================================================
// UI Windows & Layers
// ============================================================================
static Window    *s_main_menu_window     = NULL;
static MenuLayer *s_main_menu_layer      = NULL;

static Window    *s_settings_menu_window = NULL;
static MenuLayer *s_settings_menu_layer  = NULL;

static Window *s_picker_window = NULL;
static Layer  *s_picker_layer  = NULL;

static Window *s_reminder_window = NULL;
static Layer  *s_reminder_layer  = NULL;
static TextLayer *s_reminder_quote_layer = NULL;

static Window *s_feedback_window = NULL;
static Layer  *s_feedback_layer  = NULL;
static TextLayer *s_feedback_text_layer = NULL;



static Window *s_quicklog_window = NULL;
static Layer  *s_quicklog_layer  = NULL;

static Window    *s_history_window = NULL;
static MenuLayer *s_history_menu_layer = NULL;

// ============================================================================
// Number Picker State
// ============================================================================
typedef enum {
  PICKER_DAILY_GOAL = 0,
  PICKER_REMINDER_INTERVAL,
  PICKER_START_HOUR,
  PICKER_END_HOUR
} PickerType;

static PickerType s_picker_type;
static int s_picker_value;
static int s_picker_min;
static int s_picker_max;
static int s_picker_step;

// ============================================================================
// Forward Declarations
// ============================================================================
static void settings_menu_window_load(Window *window);
static void settings_menu_window_unload(Window *window);
static void picker_window_load(Window *window);
static void picker_window_unload(Window *window);
static void reminder_window_load(Window *window);
static void reminder_window_unload(Window *window);
static void schedule_next_wakeup(void);
static void check_and_reset_daily_count(void);
static void run_adaptive_algorithm(void);

static void open_quicklog(bool from_reminder);
static void open_history(void);
static void open_feedback_window(void);
static void update_app_glance(void);


// ============================================================================
// Persistent Storage: Load & Save
// ============================================================================
static void load_settings(void) {
  if (persist_exists(PERSIST_KEY_DAILY_GOAL)) {
    s_daily_goal = (uint16_t)persist_read_int(PERSIST_KEY_DAILY_GOAL);
  }
  if (persist_exists(PERSIST_KEY_REMINDER_INTERVAL)) {
    s_reminder_interval = (uint16_t)persist_read_int(PERSIST_KEY_REMINDER_INTERVAL);
  }
  if (persist_exists(PERSIST_KEY_ACTIVE_START_HOUR)) {
    s_active_start_hour = (uint8_t)persist_read_int(PERSIST_KEY_ACTIVE_START_HOUR);
  }
  if (persist_exists(PERSIST_KEY_ACTIVE_END_HOUR)) {
    s_active_end_hour = (uint8_t)persist_read_int(PERSIST_KEY_ACTIVE_END_HOUR);
  }
  if (persist_exists(PERSIST_KEY_AUTO_DISMISS_DURATION)) {
    s_auto_dismiss_duration = persist_read_int(PERSIST_KEY_AUTO_DISMISS_DURATION);
  }
  if (persist_exists(PERSIST_KEY_LANGUAGE)) {
    s_language = (AppLanguage)persist_read_int(PERSIST_KEY_LANGUAGE);
  }
  if (persist_exists(PERSIST_KEY_DAILY_COUNT)) {
    s_daily_count = (uint16_t)persist_read_int(PERSIST_KEY_DAILY_COUNT);
  }
  if (persist_exists(PERSIST_KEY_LAST_DATE_YDAY)) {
    s_last_date_yday = persist_read_int(PERSIST_KEY_LAST_DATE_YDAY);
  }
  if (persist_exists(PERSIST_KEY_WAKEUP_ID)) {
    s_wakeup_id = (WakeupId)persist_read_int(PERSIST_KEY_WAKEUP_ID);
  }
  if (persist_exists(PERSIST_KEY_EFFECTIVE_GOAL)) {
    s_effective_daily_goal = (uint16_t)persist_read_int(PERSIST_KEY_EFFECTIVE_GOAL);
  } else {
    s_effective_daily_goal = s_daily_goal; // Initialize from user baseline
  }
  if (persist_exists(PERSIST_KEY_DAY_TYPE)) {
    s_today_day_type = (DayType)persist_read_int(PERSIST_KEY_DAY_TYPE);
  }
  if (persist_exists(PERSIST_KEY_CONSEC_TRAIN_DAYS)) {
    s_consecutive_train_days = (uint8_t)persist_read_int(PERSIST_KEY_CONSEC_TRAIN_DAYS);
  }
  if (persist_exists(PERSIST_KEY_STRICT_MODE)) {
    s_strict_mode = persist_read_bool(PERSIST_KEY_STRICT_MODE);
  }
  if (persist_exists(PERSIST_KEY_SNOOZE_UNTIL)) {
    s_snooze_until = (time_t)persist_read_int(PERSIST_KEY_SNOOZE_UNTIL);
  }
  if (persist_exists(PERSIST_KEY_REMINDER_STYLE)) {
    int style_val = persist_read_int(PERSIST_KEY_REMINDER_STYLE);
    if (style_val < REMINDER_STYLE_CLASSIC || style_val > REMINDER_STYLE_PASSIVE_AGGRESSIVE) {
      style_val = REMINDER_STYLE_CLASSIC;
    }
    s_reminder_style = (ReminderStyle)style_val;
  }
  if (persist_exists(PERSIST_KEY_DAILY_IGNORES)) {
    int ignores_val = persist_read_int(PERSIST_KEY_DAILY_IGNORES);
    if (ignores_val < 0) ignores_val = 0;
    if (ignores_val > 255) ignores_val = 255;
    s_daily_ignores = (uint8_t)ignores_val;
  }
  quotes_init(PERSIST_KEY_QUOTE_STATE);

  // Self-heal any previously corrupted out-of-range persisted values (e.g. ASCII-parsed strings like 12339)
  if (s_language != LANG_DE && s_language != LANG_EN) {
    s_language = LANG_DE;
    persist_write_int(PERSIST_KEY_LANGUAGE, s_language);
  }
  if (s_daily_goal < 5 || s_daily_goal > 500) {
    s_daily_goal = DEFAULT_DAILY_GOAL;
    persist_write_int(PERSIST_KEY_DAILY_GOAL, s_daily_goal);
  }
  if (s_today_day_type != DAY_TYPE_REST &&
      (s_effective_daily_goal < s_daily_goal || s_effective_daily_goal > 2000)) {
    s_effective_daily_goal = s_daily_goal;
    persist_write_int(PERSIST_KEY_EFFECTIVE_GOAL, s_effective_daily_goal);
  }
  if (s_reminder_interval < 15 || s_reminder_interval > 240) {
    s_reminder_interval = DEFAULT_REMINDER_INTERVAL;
    persist_write_int(PERSIST_KEY_REMINDER_INTERVAL, s_reminder_interval);
  }
  if (s_active_start_hour > 23) {
    s_active_start_hour = DEFAULT_ACTIVE_START_HOUR;
    persist_write_int(PERSIST_KEY_ACTIVE_START_HOUR, s_active_start_hour);
  }
  if (s_active_end_hour > 23) {
    s_active_end_hour = DEFAULT_ACTIVE_END_HOUR;
    persist_write_int(PERSIST_KEY_ACTIVE_END_HOUR, s_active_end_hour);
  }
  if (s_active_start_hour >= s_active_end_hour) {
    s_active_start_hour = DEFAULT_ACTIVE_START_HOUR;
    s_active_end_hour = DEFAULT_ACTIVE_END_HOUR;
    persist_write_int(PERSIST_KEY_ACTIVE_START_HOUR, s_active_start_hour);
    persist_write_int(PERSIST_KEY_ACTIVE_END_HOUR, s_active_end_hour);
  }
  if (s_auto_dismiss_duration < 0 || s_auto_dismiss_duration > 120) {
    s_auto_dismiss_duration = DEFAULT_AUTO_DISMISS_DURATION;
    persist_write_int(PERSIST_KEY_AUTO_DISMISS_DURATION, s_auto_dismiss_duration);
  }
  // Load history blob
  if (persist_exists(PERSIST_KEY_HISTORY)) {
    int bytes_read = persist_read_data(PERSIST_KEY_HISTORY, s_history, sizeof(s_history));
    s_history_count = bytes_read / sizeof(DayRecord);
    if (s_history_count > HISTORY_SIZE) s_history_count = HISTORY_SIZE;
  } else {
    s_history_count = 0;
    memset(s_history, 0, sizeof(s_history));
  }
}

static void save_settings(void) {
  persist_write_int(PERSIST_KEY_DAILY_GOAL, s_daily_goal);
  persist_write_int(PERSIST_KEY_REMINDER_INTERVAL, s_reminder_interval);
  persist_write_int(PERSIST_KEY_ACTIVE_START_HOUR, s_active_start_hour);
  persist_write_int(PERSIST_KEY_ACTIVE_END_HOUR, s_active_end_hour);
  persist_write_int(PERSIST_KEY_LANGUAGE, s_language);
  persist_write_int(PERSIST_KEY_DAILY_COUNT, s_daily_count);
  persist_write_int(PERSIST_KEY_LAST_DATE_YDAY, s_last_date_yday);
  persist_write_int(PERSIST_KEY_WAKEUP_ID, s_wakeup_id);
  persist_write_int(PERSIST_KEY_EFFECTIVE_GOAL, s_effective_daily_goal);
  persist_write_int(PERSIST_KEY_DAY_TYPE, s_today_day_type);
  persist_write_int(PERSIST_KEY_CONSEC_TRAIN_DAYS, s_consecutive_train_days);
  persist_write_bool(PERSIST_KEY_STRICT_MODE, s_strict_mode);
  if (s_snooze_until > 0) {
    persist_write_int(PERSIST_KEY_SNOOZE_UNTIL, (int)s_snooze_until);
  } else {
    persist_delete(PERSIST_KEY_SNOOZE_UNTIL);
  }
  persist_write_int(PERSIST_KEY_REMINDER_STYLE, s_reminder_style);
  persist_write_int(PERSIST_KEY_DAILY_IGNORES, s_daily_ignores);
  quotes_save(PERSIST_KEY_QUOTE_STATE);
  // Save history blob
  persist_write_data(PERSIST_KEY_HISTORY, s_history, s_history_count * sizeof(DayRecord));
}

// ============================================================================
// Daily Count Management & Adaptive Algorithm
// ============================================================================
static void archive_day_to_history(uint16_t target, uint16_t achieved, DayType type, uint16_t yday) {
  // Shift history if full (FIFO: oldest entry at index 0)
  if (s_history_count >= HISTORY_SIZE) {
    memmove(&s_history[0], &s_history[1], (HISTORY_SIZE - 1) * sizeof(DayRecord));
    s_history_count = HISTORY_SIZE - 1;
  }
  // Append new record
  DayRecord *rec = &s_history[s_history_count];
  rec->target = target;
  rec->achieved = achieved;
  rec->day_type = (uint8_t)type;
  rec->yday = yday;
  s_history_count++;
}

static void run_adaptive_algorithm(void) {
  // Determine today's goal and day type based on yesterday's performance.
  // Called when a new day is detected.

  // If no history yet, use user-set baseline
  if (s_history_count == 0) {
    s_effective_daily_goal = s_daily_goal;
    s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
    s_consecutive_train_days = 0;
    return;
  }

  // Get yesterday's record (most recent in history)
  DayRecord *yesterday = &s_history[s_history_count - 1];

  // --- Rule B: Immediate rest day if yesterday had >150% of goal ---
  if (!s_strict_mode && yesterday->day_type != DAY_TYPE_REST && yesterday->target > 0) {
    uint32_t fatigue_threshold = (uint32_t)yesterday->target * FATIGUE_EXCESS_PCT / 100;
    if (yesterday->achieved > fatigue_threshold) {
      s_today_day_type = DAY_TYPE_REST;
      s_effective_daily_goal = 0;
      s_consecutive_train_days = 0;
      APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: REST DAY (fatigue - yesterday %d/%d)",
              yesterday->achieved, yesterday->target);
      return;
    }
  }

  // --- Rule A: Rest day after MAX_CONSECUTIVE_TRAIN consecutive training days ---
  if (!s_strict_mode && s_consecutive_train_days >= MAX_CONSECUTIVE_TRAIN) {
    s_today_day_type = DAY_TYPE_REST;
    s_effective_daily_goal = 0;
    s_consecutive_train_days = 0;
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: REST DAY (scheduled recovery after %d days)",
            MAX_CONSECUTIVE_TRAIN);
    return;
  }

  // --- Training Day: Calculate new goal ---
  // If yesterday was a rest day, carry forward the last training target
  uint16_t base_goal = s_effective_daily_goal;
  if (yesterday->day_type == DAY_TYPE_REST) {
    // Find last training day's target from history
    for (int i = s_history_count - 1; i >= 0; i--) {
      if (s_history[i].day_type != DAY_TYPE_REST && s_history[i].target > 0) {
        base_goal = s_history[i].target;
        break;
      }
    }
    
    if (yesterday->achieved > 0 && base_goal > 0) {
      uint32_t pct = (uint32_t)yesterday->achieved * 100 / base_goal;
      
      // Fatigue check for rest day
      if (!s_strict_mode && pct > FATIGUE_EXCESS_PCT) {
        s_today_day_type = DAY_TYPE_REST;
        s_effective_daily_goal = 0;
        s_consecutive_train_days = 0;
        APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: REST DAY (fatigue from rest day - %d/%d)",
                yesterday->achieved, base_goal);
        return;
      }
      
      if (pct >= 100) {
        // Goal met or exceeded on rest day: Progressive Overload
        uint16_t increase = (base_goal * OVERLOAD_INCREASE_PCT) / 100;
        if (increase < 1) increase = 1;
        s_effective_daily_goal = base_goal + increase;
        s_today_day_type = DAY_TYPE_TRAINING_OVERLOAD;
        s_consecutive_train_days++;
        APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: OVERLOAD (from rest day) %d -> %d (%d%% achieved)",
                base_goal, s_effective_daily_goal, (int)pct);
        return;
      } else {
        // Did some pushups, but < 100%. No deload penalty on rest days!
        s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
        s_effective_daily_goal = base_goal;
        s_consecutive_train_days++;
        APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: TRAINING NORMAL (post-rest, partial %d%%), goal=%d",
                (int)pct, s_effective_daily_goal);
        return;
      }
    }

    // 0 achieved on rest day (or no valid base goal found)
    s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
    s_effective_daily_goal = base_goal;
    s_consecutive_train_days++;
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: TRAINING NORMAL (post-rest), goal=%d",
            s_effective_daily_goal);
    return;
  }

  // Yesterday was a training day - evaluate performance
  if (yesterday->target > 0) {
    uint32_t pct = (uint32_t)yesterday->achieved * 100 / yesterday->target;

    if (pct >= 100) {
      // Goal met or exceeded: Progressive Overload
      uint16_t increase = (base_goal * OVERLOAD_INCREASE_PCT) / 100;
      if (increase < 1) increase = 1;
      s_effective_daily_goal = base_goal + increase;
      s_today_day_type = DAY_TYPE_TRAINING_OVERLOAD;
      APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: OVERLOAD %d -> %d (%d%% achieved)",
              base_goal, s_effective_daily_goal, (int)pct);
    } else if (pct < DELOAD_THRESHOLD_PCT) {
      // Below 80%: Deload (unless strict mode is enabled)
      if (s_strict_mode) {
        s_effective_daily_goal = base_goal;
        s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
        APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: STRICT MODE DELOAD PREVENTED (keep %d, %d%% achieved)",
                s_effective_daily_goal, (int)pct);
      } else {
        uint16_t decrease = (base_goal * DELOAD_DECREASE_PCT) / 100;
        if (decrease < 1) decrease = 1;
        s_effective_daily_goal = base_goal > decrease ? base_goal - decrease : s_daily_goal;
        if (s_effective_daily_goal < s_daily_goal) s_effective_daily_goal = s_daily_goal;
        s_today_day_type = DAY_TYPE_TRAINING_DELOAD;
        APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: DELOAD %d -> %d (%d%% achieved)",
                base_goal, s_effective_daily_goal, (int)pct);
      }
    } else {
      // Between 80-99%: Keep same goal
      s_effective_daily_goal = base_goal;
      s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
      APP_LOG(APP_LOG_LEVEL_INFO, "Pushups Adaptive: NORMAL (keep %d, %d%% achieved)",
              s_effective_daily_goal, (int)pct);
    }
  } else {
    s_effective_daily_goal = s_daily_goal;
    s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
  }

  // Enforce minimum
  if (s_effective_daily_goal < s_daily_goal) {
    s_effective_daily_goal = s_daily_goal;
  }

  s_consecutive_train_days++;
}

static void check_and_reset_daily_count(void) {
  time_t now = time(NULL);
  struct tm *t = localtime(&now);
  int today_yday = t->tm_yday;

  if (s_last_date_yday != today_yday) {
    // Archive yesterday's data to history (if there was a previous day)
    if (s_last_date_yday >= 0) {
      archive_day_to_history(
        s_effective_daily_goal,
        s_daily_count,
        s_today_day_type,
        (uint16_t)s_last_date_yday
      );
    }

    // Reset daily count and run adaptive algorithm
    s_daily_count = 0;
    s_daily_ignores = 0;
    s_last_date_yday = today_yday;
    run_adaptive_algorithm();
    save_settings();
    update_app_glance();
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: New day. Effective goal=%d, type=%d, streak=%d",
            s_effective_daily_goal, s_today_day_type, s_consecutive_train_days);
  }
}

// ============================================================================
// Streak & History Utilities
// ============================================================================
static uint16_t calculate_streak(void) {
  uint16_t streak = 0;
  // Iterate backwards from the most recent day (index: s_history_count - 1)
  for (int i = s_history_count - 1; i >= 0; i--) {
    // If achieved meets target (note: Rest Days have target 0, so 0 >= 0 is true)
    if (s_history[i].achieved >= s_history[i].target) {
      streak++;
    } else {
      break; // Streak broken
    }
  }
  
  // Add today if already achieved
  if (s_daily_count >= s_effective_daily_goal) {
    streak++;
  }
  return streak;
}

// ============================================================================
// App Glance Integration
// ============================================================================
#if !PBL_PLATFORM_APLITE
static void glance_reload_callback(AppGlanceReloadSession *session, size_t limit, void *context) {
  if (limit < 1) return;

  static char glance_text[48];
  
  if (s_today_day_type == DAY_TYPE_REST) {
    snprintf(glance_text, sizeof(glance_text), "%s", translate("Ruhetag", "Rest Day"));
  } else {
    snprintf(glance_text, sizeof(glance_text), "%d/%d Push-ups", s_daily_count, s_effective_daily_goal);
  }

  AppGlanceSlice slice = {
    .expiration_time = APP_GLANCE_SLICE_NO_EXPIRATION,
    .layout = {
      .icon = APP_GLANCE_SLICE_DEFAULT_ICON,
      .subtitle_template_string = glance_text,
    }
  };

  AppGlanceResult result = app_glance_add_slice(session, slice);
  if (result != APP_GLANCE_RESULT_SUCCESS) {
    APP_LOG(APP_LOG_LEVEL_ERROR, "Glance Error: %d", result);
  }
}
#endif

static void update_app_glance(void) {
#if !PBL_PLATFORM_APLITE
  app_glance_reload(glance_reload_callback, NULL);
#endif
}

// ============================================================================
// Sync to Phone
// ============================================================================
static void send_pushup_log(uint16_t count) {
  DictionaryIterator *iter;
  if (app_message_outbox_begin(&iter) == APP_MSG_OK) {
    dict_write_int(iter, MESSAGE_KEY_LOG_PUSHUPS, &count, sizeof(uint16_t), true);
    uint32_t timestamp = time(NULL);
    dict_write_int(iter, MESSAGE_KEY_LOG_TIMESTAMP, &timestamp, sizeof(uint32_t), true);
    app_message_outbox_send();
  }
}

static void send_offline_sync_data(void) {
  check_and_reset_daily_count();

  DictionaryIterator *iter;
  if (app_message_outbox_begin(&iter) == APP_MSG_OK) {
    uint8_t count = s_history_count + 1;
    uint8_t data[61];
    data[0] = count;
    
    int offset = 1;
    for (int i = 0; i < s_history_count; i++) {
      data[offset++] = s_history[i].achieved & 0xFF;
      data[offset++] = (s_history[i].achieved >> 8) & 0xFF;
      data[offset++] = s_history[i].yday & 0xFF;
      data[offset++] = (s_history[i].yday >> 8) & 0xFF;
    }
    // Add today
    data[offset++] = s_daily_count & 0xFF;
    data[offset++] = (s_daily_count >> 8) & 0xFF;
    data[offset++] = s_last_date_yday & 0xFF;
    data[offset++] = (s_last_date_yday >> 8) & 0xFF;

    dict_write_data(iter, MESSAGE_KEY_SYNC_OFFLINE_DATA, data, offset);

    // Compact watch state snapshot for full JSON backups (max 20 + 14*7 = 118 bytes)
    uint8_t hist_n = (s_history_count > HISTORY_SIZE) ? HISTORY_SIZE : s_history_count;
    uint8_t state_buf[20 + HISTORY_SIZE * 7];
    uint8_t clamped_dismiss = (uint8_t)(s_auto_dismiss_duration < 0 ? 0 :
                                        (s_auto_dismiss_duration > 120 ? 120 : s_auto_dismiss_duration));
    uint16_t yday_bits = (uint16_t)(int16_t)s_last_date_yday;
    int s_off = 0;
    state_buf[s_off++] = 1; // schema version
    state_buf[s_off++] = (uint8_t)s_language;
    state_buf[s_off++] = s_daily_goal & 0xFF;
    state_buf[s_off++] = (s_daily_goal >> 8) & 0xFF;
    state_buf[s_off++] = s_reminder_interval & 0xFF;
    state_buf[s_off++] = (s_reminder_interval >> 8) & 0xFF;
    state_buf[s_off++] = s_active_start_hour;
    state_buf[s_off++] = s_active_end_hour;
    state_buf[s_off++] = clamped_dismiss;
    state_buf[s_off++] = s_strict_mode ? 1 : 0;
    state_buf[s_off++] = (uint8_t)s_reminder_style;
    state_buf[s_off++] = s_daily_count & 0xFF;
    state_buf[s_off++] = (s_daily_count >> 8) & 0xFF;
    state_buf[s_off++] = yday_bits & 0xFF;
    state_buf[s_off++] = (yday_bits >> 8) & 0xFF;
    state_buf[s_off++] = s_effective_daily_goal & 0xFF;
    state_buf[s_off++] = (s_effective_daily_goal >> 8) & 0xFF;
    state_buf[s_off++] = (uint8_t)s_today_day_type;
    state_buf[s_off++] = s_consecutive_train_days;
    state_buf[s_off++] = hist_n;
    for (int i = 0; i < hist_n; i++) {
      state_buf[s_off++] = s_history[i].target & 0xFF;
      state_buf[s_off++] = (s_history[i].target >> 8) & 0xFF;
      state_buf[s_off++] = s_history[i].achieved & 0xFF;
      state_buf[s_off++] = (s_history[i].achieved >> 8) & 0xFF;
      state_buf[s_off++] = s_history[i].day_type;
      state_buf[s_off++] = s_history[i].yday & 0xFF;
      state_buf[s_off++] = (s_history[i].yday >> 8) & 0xFF;
    }

    dict_write_data(iter, MESSAGE_KEY_WATCH_STATE_SYNC, state_buf, s_off);
    app_message_outbox_send();
  }
}

// ============================================================================
// Wakeup Scheduling
// ============================================================================
static void schedule_next_wakeup(void) {
  // Cancel any existing wakeup
  if (s_wakeup_id >= 0) {
    wakeup_cancel(s_wakeup_id);
    s_wakeup_id = -1;
  }

  // Check day state and decide if we need to schedule for tomorrow
  check_and_reset_daily_count();
  
  bool schedule_for_tomorrow = false;
  if (s_today_day_type == DAY_TYPE_REST) {
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Rest day, scheduling wakeup for tomorrow.");
    schedule_for_tomorrow = true;
  } else if (s_daily_count >= s_effective_daily_goal) {
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Daily goal met (%d/%d), scheduling wakeup for tomorrow.",
            s_daily_count, s_effective_daily_goal);
    schedule_for_tomorrow = true;
  }

  time_t now = time(NULL);
  time_t wakeup_time;

  if (s_snooze_until > now) {
    wakeup_time = s_snooze_until;
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Snooze active, scheduling wakeup at snooze time.");
  } else {
    if (s_snooze_until != 0) {
      s_snooze_until = 0;
      persist_delete(PERSIST_KEY_SNOOZE_UNTIL);
    }

    struct tm *t = localtime(&now);
    int current_hour = t->tm_hour;

    if (schedule_for_tomorrow) {
      struct tm tomorrow = *t;
      tomorrow.tm_mday += 1;
      tomorrow.tm_hour = s_active_start_hour;
      tomorrow.tm_min = 0;
      tomorrow.tm_sec = 0;
      wakeup_time = mktime(&tomorrow);
    } else {
      // Calculate next wakeup time
      wakeup_time = now + (s_reminder_interval * 60);
      struct tm *wt = localtime(&wakeup_time);
      int wakeup_hour = wt->tm_hour;

      // If the wakeup would be outside the active window, schedule for the start of the next active window
      if (wakeup_hour < s_active_start_hour || wakeup_hour >= s_active_end_hour) {
        // If we're before the start hour today, schedule for today's start
        if (current_hour < s_active_start_hour) {
          struct tm tomorrow = *t;
          tomorrow.tm_hour = s_active_start_hour;
          tomorrow.tm_min = 0;
          tomorrow.tm_sec = 0;
          wakeup_time = mktime(&tomorrow);
        } else {
          // Schedule for tomorrow's start hour
          struct tm tomorrow = *t;
          tomorrow.tm_mday += 1;
          tomorrow.tm_hour = s_active_start_hour;
          tomorrow.tm_min = 0;
          tomorrow.tm_sec = 0;
          wakeup_time = mktime(&tomorrow);
        }
      }
    }
  }

  // Also check: if current time is outside window and wakeup is in future window, that's fine
  // But if current time IS in window and wakeup calc is still in window, use it directly

  s_wakeup_id = wakeup_schedule(wakeup_time, WAKEUP_COOKIE_REMINDER, true);

  if (s_wakeup_id >= 0) {
    struct tm *st = localtime(&wakeup_time);
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Wakeup scheduled at %02d:%02d (id=%d)",
            st->tm_hour, st->tm_min, (int)s_wakeup_id);
  } else {
    APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Failed to schedule wakeup: %d", (int)s_wakeup_id);
  }

  save_settings();
}

// ============================================================================
// Quote Text Layout Helper
// ============================================================================
static TextLayer* create_centered_quote_layer(Layer *parent,
                                              const char *text,
                                              int top_y,
                                              int bottom_y) {
  GRect bounds = layer_get_bounds(parent);
  int h_inset = PBL_IF_ROUND_ELSE(bounds.size.w >= 240 ? 22 : 16, 8);
  int avail_w = bounds.size.w - 2 * h_inset;
  int avail_h = bottom_y - top_y;
  if (avail_h < 24) avail_h = 24;

  const char *font_key = (bounds.size.h >= 200) ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD;
  GFont font = fonts_get_system_font(font_key);

  GSize content = graphics_text_layout_get_content_size(
      text, font, GRect(0, 0, avail_w, avail_h),
      GTextOverflowModeWordWrap, GTextAlignmentCenter);

  int text_h = content.h + 6;
  if (text_h > avail_h) text_h = avail_h;
  int text_y = top_y + (avail_h - text_h) / 2;

  TextLayer *tl = text_layer_create(GRect(h_inset, text_y, avail_w, text_h));
  text_layer_set_background_color(tl, GColorClear);
  text_layer_set_text_color(tl, GColorBlack);
  text_layer_set_font(tl, font);
  text_layer_set_text_alignment(tl, GTextAlignmentCenter);
  text_layer_set_overflow_mode(tl, GTextOverflowModeWordWrap);
  text_layer_set_text(tl, text);
#ifdef PBL_ROUND
  text_layer_enable_screen_text_flow_and_paging(tl, (bounds.size.w >= 240) ? 10 : 8);
#endif
  layer_add_child(parent, text_layer_get_layer(tl));
  return tl;
}

static void get_quote_layout_metrics(GRect bounds, int *header_h, int *footer_y) {
#ifdef PBL_ROUND
  if (bounds.size.h >= 240) {
    *header_h = 56;
    *footer_y = bounds.size.h - 46;
  } else {
    *header_h = 44;
    *footer_y = bounds.size.h - 32;
  }
#else
  *header_h = (bounds.size.h >= 200) ? 40 : 32;
  *footer_y = bounds.size.h - 20;
#endif
}

// ============================================================================
// Reminder Window (shown when wakeup fires)
// ============================================================================
static void reminder_layer_update_proc(Layer *layer, GContext *ctx) {
  GRect bounds = layer_get_bounds(layer);

  // Background
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);

  if (s_reminder_style == REMINDER_STYLE_CLASSIC || s_current_reminder_quote[0] == '\0') {
    // Classic layout
    static char progress_buf[32];
    snprintf(progress_buf, sizeof(progress_buf), "%d / %d", s_daily_count, s_effective_daily_goal);

#ifdef PBL_ROUND
    bool large = (bounds.size.h >= 240);
    int header_h = large ? 58 : 44;
    graphics_context_set_fill_color(ctx, COLOR_HEADER_REMINDER);
    graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);

    graphics_context_set_text_color(ctx, GColorWhite);
    graphics_draw_text(ctx, translate("PUSHUP ZEIT!", "PUSHUP TIME!"),
                       fonts_get_system_font(large ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD),
                       large ? GRect(36, 24, bounds.size.w - 72, 28)
                             : GRect(22, 16, bounds.size.w - 44, 24),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);

    graphics_context_set_text_color(ctx, GColorBlack);
    graphics_draw_text(ctx, progress_buf,
                       fonts_get_system_font(FONT_KEY_BITHAM_42_BOLD),
                       GRect(16, bounds.size.h / 2 - (large ? 34 : 28), bounds.size.w - 32, 50),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

    graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
    graphics_draw_text(ctx, translate("Pushups heute", "Push-ups today"),
                       fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                       GRect(20, bounds.size.h / 2 + (large ? 18 : 14), bounds.size.w - 40, 24),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

    graphics_draw_text(ctx, "SEL: Log | UP: Snooze",
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       large ? GRect(42, bounds.size.h - 46, bounds.size.w - 84, 20)
                             : GRect(24, bounds.size.h - 32, bounds.size.w - 48, 18),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#else
    int header_h = 36;
    graphics_context_set_fill_color(ctx, COLOR_HEADER_REMINDER);
    graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);

    graphics_context_set_text_color(ctx, GColorWhite);
    graphics_draw_text(ctx, translate("PUSHUP ZEIT!", "PUSHUP TIME!"),
                       fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD),
                       GRect(4, 4, bounds.size.w - 8, header_h - 4),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);

    // Progress display
    graphics_context_set_text_color(ctx, GColorBlack);
    graphics_draw_text(ctx, progress_buf,
                       fonts_get_system_font(FONT_KEY_BITHAM_42_BOLD),
                       GRect(10, header_h + 15, bounds.size.w - 20, 50),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

    // Label
    graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
    graphics_draw_text(ctx, translate("Pushups heute", "Push-ups today"),
                       fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                       GRect(10, header_h + 65, bounds.size.w - 20, 24),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

    // Dismiss hint
    graphics_draw_text(ctx, translate("Sel: Log / Up: Snooze / Zurück: Weg",
                                       "Sel: Log / Up: Snooze / Back: Dismiss"),
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       GRect(4, bounds.size.h - 20, bounds.size.w - 8, 16),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
#endif
    return;
  }

  // Quote-focused layout (Option A)
  int header_h = 0;
  int footer_y = 0;
  get_quote_layout_metrics(bounds, &header_h, &footer_y);

  graphics_context_set_fill_color(ctx, COLOR_HEADER_REMINDER);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);

  static char header_buf[32];
  snprintf(header_buf, sizeof(header_buf), "PUSHUPS %d/%d", s_daily_count, s_effective_daily_goal);

  graphics_context_set_text_color(ctx, GColorWhite);
#ifdef PBL_ROUND
  if (bounds.size.h >= 240) {
    graphics_draw_text(ctx, header_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD),
                       GRect(36, 24, bounds.size.w - 72, 28),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  } else {
    graphics_draw_text(ctx, header_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                       GRect(20, 16, bounds.size.w - 40, 24),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  }
#else
  const char *hdr_font = (bounds.size.w >= 180) ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD;
  int hdr_text_h = (bounds.size.w >= 180) ? 28 : 22;
  int hdr_text_y = (header_h - hdr_text_h) / 2 - 2;
  if (hdr_text_y < 0) hdr_text_y = 0;
  graphics_draw_text(ctx, header_buf,
                     fonts_get_system_font(hdr_font),
                     GRect(4, hdr_text_y, bounds.size.w - 8, hdr_text_h),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif

  // Compact footer hint
  graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
#ifdef PBL_ROUND
  if (bounds.size.h >= 240) {
    graphics_draw_text(ctx, "SEL: Log | UP: Snooze",
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       GRect(42, footer_y, bounds.size.w - 84, 20),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  } else {
    graphics_draw_text(ctx, "SEL: Log | UP: Snooze",
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       GRect(24, footer_y, bounds.size.w - 48, 18),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  }
#else
  graphics_draw_text(ctx, "SEL: Log | UP: Snooze",
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     GRect(4, footer_y, bounds.size.w - 8, 18),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif
}

static void reminder_dismiss(ClickRecognizerRef recognizer, void *context);

static void auto_dismiss_timer_callback(void *data) {
  s_auto_dismiss_timer = NULL;
  reminder_dismiss(NULL, NULL);
}

static void reminder_dismiss(ClickRecognizerRef recognizer, void *context) {
  // Clear auto-dismiss timer if it exists
  if (s_auto_dismiss_timer) {
    app_timer_cancel(s_auto_dismiss_timer);
    s_auto_dismiss_timer = NULL;
  }

  // Track ignored/dismissed reminder for daily escalation
  if (s_daily_ignores < 255) {
    s_daily_ignores++;
    persist_write_int(PERSIST_KEY_DAILY_IGNORES, s_daily_ignores);
  }

  // Pop reminder window
  window_stack_pop(true);

  // Schedule next wakeup
  schedule_next_wakeup();

  // If launched by wakeup and no other window behind, close the app
  if (s_launched_by_wakeup) {
    window_stack_pop_all(true);
  }
}

static void reminder_select_handler(ClickRecognizerRef recognizer, void *context) {
  // Clear auto-dismiss timer if it exists
  if (s_auto_dismiss_timer) {
    app_timer_cancel(s_auto_dismiss_timer);
    s_auto_dismiss_timer = NULL;
  }
  
  // Open quicklog
  open_quicklog(true);
}

static void open_snooze_menu(void);

static void reminder_up_handler(ClickRecognizerRef recognizer, void *context) {
  // Clear auto-dismiss timer if it exists
  if (s_auto_dismiss_timer) {
    app_timer_cancel(s_auto_dismiss_timer);
    s_auto_dismiss_timer = NULL;
  }
  
  open_snooze_menu();
}

static void reminder_click_config_provider(void *context) {
  window_single_click_subscribe(BUTTON_ID_UP, reminder_up_handler);
  window_single_click_subscribe(BUTTON_ID_DOWN, reminder_dismiss);
  window_single_click_subscribe(BUTTON_ID_SELECT, reminder_select_handler);
  window_single_click_subscribe(BUTTON_ID_BACK, reminder_dismiss);
}

static void reminder_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_reminder_layer = layer_create(bounds);
  layer_set_update_proc(s_reminder_layer, reminder_layer_update_proc);
  layer_add_child(window_layer, s_reminder_layer);

  if (s_reminder_style != REMINDER_STYLE_CLASSIC && s_current_reminder_quote[0] != '\0') {
    int header_h = 0;
    int footer_y = 0;
    get_quote_layout_metrics(bounds, &header_h, &footer_y);
    s_reminder_quote_layer = create_centered_quote_layer(
        window_layer, s_current_reminder_quote, header_h + 6, footer_y - 6);
  }

  window_set_click_config_provider(window, reminder_click_config_provider);
}

static void reminder_window_unload(Window *window) {
  if (s_reminder_quote_layer) {
    text_layer_destroy(s_reminder_quote_layer);
    s_reminder_quote_layer = NULL;
  }
  layer_destroy(s_reminder_layer);
  s_reminder_layer = NULL;
}

static void show_reminder(void) {
  // Vibrate (respect Quiet Time)
  if (!quiet_time_is_active()) {
    // Distinct double-pulse pattern for push-up reminders
    static const uint32_t segments[] = { 200, 100, 200, 100, 400 };
    VibePattern pat = { .durations = segments, .num_segments = 5 };
    vibes_enqueue_custom_pattern(pat);
  }

  // Select context-aware quote when a quote style is active
  if (s_reminder_style != REMINDER_STYLE_CLASSIC) {
    time_t now = time(NULL);
    struct tm *t = localtime(&now);
    int current_hour = t ? t->tm_hour : 12;
    uint16_t streak = calculate_streak();
    if (quotes_get_reminder(s_reminder_style,
                            s_language == LANG_EN,
                            s_daily_count,
                            s_effective_daily_goal,
                            streak,
                            s_daily_ignores,
                            s_active_end_hour,
                            current_hour,
                            s_current_reminder_quote,
                            sizeof(s_current_reminder_quote))) {
      quotes_save(PERSIST_KEY_QUOTE_STATE);
    } else {
      s_current_reminder_quote[0] = '\0';
    }
  } else {
    s_current_reminder_quote[0] = '\0';
  }

  // Show reminder window
  if (!s_reminder_window) {
    s_reminder_window = window_create();
    window_set_window_handlers(s_reminder_window, (WindowHandlers) {
      .load = reminder_window_load,
      .unload = reminder_window_unload
    });
  }

  if (window_stack_contains_window(s_reminder_window)) {
    if (s_reminder_quote_layer) {
      text_layer_destroy(s_reminder_quote_layer);
      s_reminder_quote_layer = NULL;
    }
    Layer *window_layer = window_get_root_layer(s_reminder_window);
    if (s_reminder_style != REMINDER_STYLE_CLASSIC && s_current_reminder_quote[0] != '\0') {
      GRect bounds = layer_get_bounds(window_layer);
      int header_h = 0;
      int footer_y = 0;
      get_quote_layout_metrics(bounds, &header_h, &footer_y);
      s_reminder_quote_layer = create_centered_quote_layer(
          window_layer, s_current_reminder_quote, header_h + 6, footer_y - 6);
    }
    if (s_reminder_layer) {
      layer_mark_dirty(s_reminder_layer);
    }
  } else {
    window_stack_push(s_reminder_window, true);
  }

  if (s_auto_dismiss_duration > 0) {
    if (s_auto_dismiss_timer) {
      app_timer_cancel(s_auto_dismiss_timer);
    }
    s_auto_dismiss_timer = app_timer_register(s_auto_dismiss_duration * 1000, auto_dismiss_timer_callback, NULL);
  }
}

// ============================================================================
// Quick-Log Feedback Window (shown briefly when a quote style is active)
// ============================================================================
static void feedback_layer_update_proc(Layer *layer, GContext *ctx) {
  GRect bounds = layer_get_bounds(layer);

  // Background
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);

  int header_h = 0;
  int footer_y = 0;
  get_quote_layout_metrics(bounds, &header_h, &footer_y);

  GColor hdr_color = s_feedback_goal_met ? COLOR_HEADER_SUCCESS : COLOR_HEADER_PRIMARY;
  graphics_context_set_fill_color(ctx, hdr_color);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);

  static char fb_hdr_buf[32];
  static char fb_ftr_buf[32];
  if (s_feedback_goal_met) {
    snprintf(fb_hdr_buf, sizeof(fb_hdr_buf), "%s", translate("ZIEL ERREICHT!", "GOAL REACHED!"));
    snprintf(fb_ftr_buf, sizeof(fb_ftr_buf), "%d / %d", s_daily_count, s_effective_daily_goal);
  } else {
    snprintf(fb_hdr_buf, sizeof(fb_hdr_buf), "%d / %d", s_daily_count, s_effective_daily_goal);
    snprintf(fb_ftr_buf, sizeof(fb_ftr_buf), "%s", translate("Gespeichert!", "Saved!"));
  }

  graphics_context_set_text_color(ctx, GColorWhite);
#ifdef PBL_ROUND
  if (bounds.size.h >= 240) {
    graphics_draw_text(ctx, fb_hdr_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD),
                       GRect(36, 24, bounds.size.w - 72, 28),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  } else {
    graphics_draw_text(ctx, fb_hdr_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                       GRect(20, 16, bounds.size.w - 40, 24),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  }
#else
  const char *hdr_font = (bounds.size.w >= 180) ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD;
  int hdr_text_h = (bounds.size.w >= 180) ? 28 : 22;
  int hdr_text_y = (header_h - hdr_text_h) / 2 - 2;
  if (hdr_text_y < 0) hdr_text_y = 0;
  graphics_draw_text(ctx, fb_hdr_buf,
                     fonts_get_system_font(hdr_font),
                     GRect(4, hdr_text_y, bounds.size.w - 8, hdr_text_h),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif

  graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
#ifdef PBL_ROUND
  if (bounds.size.h >= 240) {
    graphics_draw_text(ctx, fb_ftr_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       GRect(42, footer_y, bounds.size.w - 84, 20),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  } else {
    graphics_draw_text(ctx, fb_ftr_buf,
                       fonts_get_system_font(FONT_KEY_GOTHIC_14),
                       GRect(24, footer_y, bounds.size.w - 48, 18),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  }
#else
  graphics_draw_text(ctx, fb_ftr_buf,
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     GRect(4, footer_y, bounds.size.w - 8, 18),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif
}

static void feedback_close(void) {
  if (s_feedback_timer) {
    app_timer_cancel(s_feedback_timer);
    s_feedback_timer = NULL;
  }

  bool close_all = s_feedback_close_app_after;
  s_feedback_close_app_after = false;

  if (close_all) {
    window_stack_pop_all(true);
  } else {
    window_stack_pop(true);
  }
}

static void feedback_timer_callback(void *data) {
  s_feedback_timer = NULL;
  feedback_close();
}

static void feedback_dismiss_handler(ClickRecognizerRef recognizer, void *context) {
  feedback_close();
}

static void feedback_click_config_provider(void *context) {
  window_single_click_subscribe(BUTTON_ID_UP, feedback_dismiss_handler);
  window_single_click_subscribe(BUTTON_ID_DOWN, feedback_dismiss_handler);
  window_single_click_subscribe(BUTTON_ID_SELECT, feedback_dismiss_handler);
  window_single_click_subscribe(BUTTON_ID_BACK, feedback_dismiss_handler);
}

static void feedback_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_feedback_layer = layer_create(bounds);
  layer_set_update_proc(s_feedback_layer, feedback_layer_update_proc);
  layer_add_child(window_layer, s_feedback_layer);

  int header_h = 0;
  int footer_y = 0;
  get_quote_layout_metrics(bounds, &header_h, &footer_y);
  s_feedback_text_layer = create_centered_quote_layer(
      window_layer, s_current_feedback_quote, header_h + 6, footer_y - 6);

  window_set_click_config_provider(window, feedback_click_config_provider);

  if (s_feedback_timer) {
    app_timer_cancel(s_feedback_timer);
  }
  s_feedback_timer = app_timer_register(3000, feedback_timer_callback, NULL);
}

static void feedback_window_unload(Window *window) {
  if (s_feedback_timer) {
    app_timer_cancel(s_feedback_timer);
    s_feedback_timer = NULL;
  }
  if (s_feedback_text_layer) {
    text_layer_destroy(s_feedback_text_layer);
    s_feedback_text_layer = NULL;
  }
  layer_destroy(s_feedback_layer);
  s_feedback_layer = NULL;
}

static void open_feedback_window(void) {
  if (!s_feedback_window) {
    s_feedback_window = window_create();
    window_set_window_handlers(s_feedback_window, (WindowHandlers) {
      .load = feedback_window_load,
      .unload = feedback_window_unload
    });
  }
  window_stack_push(s_feedback_window, true);
}

// Wakeup handler (called if app is already running when wakeup fires)
static void wakeup_handler(WakeupId id, int32_t reason) {
  if (reason == WAKEUP_COOKIE_REMINDER) {
    check_and_reset_daily_count();
    // Don't remind on rest days or when goal is met
    if (s_today_day_type == DAY_TYPE_REST) {
      schedule_next_wakeup();
      return;
    }
    if (s_daily_count < s_effective_daily_goal) {
      show_reminder();
    } else {
      // Goal met, don't remind
      schedule_next_wakeup();
    }
  }
}


// ============================================================================
// Number Picker Window
// ============================================================================
static void picker_layer_update_proc(Layer *layer, GContext *ctx) {
  GRect bounds = layer_get_bounds(layer);

  // Background
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);

  // Title
  const char *title = "";
  switch (s_picker_type) {
    case PICKER_DAILY_GOAL:
      title = translate("TAGESZIEL", "DAILY GOAL");
      break;
    case PICKER_REMINDER_INTERVAL:
      title = translate("INTERVALL (MIN)", "INTERVAL (MIN)");
      break;
    case PICKER_START_HOUR:
      title = translate("STARTZEIT", "START TIME");
      break;
    case PICKER_END_HOUR:
      title = translate("ENDZEIT", "END TIME");
      break;
  }

  // Header bar
#ifdef PBL_ROUND
  bool large = (bounds.size.h >= 240);
  int header_h = large ? 56 : 44;
  graphics_context_set_fill_color(ctx, COLOR_HEADER_PRIMARY);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorWhite);
  graphics_draw_text(ctx, title,
                     fonts_get_system_font(large ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD),
                     large ? GRect(36, 24, bounds.size.w - 72, 28)
                           : GRect(22, 16, bounds.size.w - 44, 24),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#else
  int header_h = 30;
  graphics_context_set_fill_color(ctx, COLOR_HEADER_PRIMARY);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorWhite);
  graphics_draw_text(ctx, title,
                     fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                     GRect(4, 4, bounds.size.w - 8, header_h - 4),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif

  // Value display
  static char val_buf[16];
  if (s_picker_type == PICKER_START_HOUR || s_picker_type == PICKER_END_HOUR) {
    snprintf(val_buf, sizeof(val_buf), "%02d:00", s_picker_value);
  } else if (s_picker_type == PICKER_REMINDER_INTERVAL) {
    snprintf(val_buf, sizeof(val_buf), "%d min", s_picker_value);
  } else {
    snprintf(val_buf, sizeof(val_buf), "%d", s_picker_value);
  }

  graphics_context_set_text_color(ctx, GColorBlack);
  graphics_draw_text(ctx, val_buf,
                     fonts_get_system_font(FONT_KEY_BITHAM_42_BOLD),
#ifdef PBL_ROUND
                     GRect(16, bounds.size.h / 2 - 26, bounds.size.w - 32, 50),
#else
                     GRect(10, bounds.size.h / 2 - 30, bounds.size.w - 20, 50),
#endif
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

  // UP/DOWN arrows
#ifdef PBL_ROUND
  int arrow_y_up = header_h + (large ? 14 : 8);
  int arrow_y_dn = bounds.size.h - (large ? 68 : 48);
#else
  int arrow_y_up = header_h + 8;
  int arrow_y_dn = bounds.size.h - 22;
#endif
  graphics_context_set_fill_color(ctx, COLOR_TEXT_MUTED);

  // Up arrow (triangle)
  GPoint up_pts[3] = {
    {bounds.size.w / 2, arrow_y_up},
    {bounds.size.w / 2 - 8, arrow_y_up + 10},
    {bounds.size.w / 2 + 8, arrow_y_up + 10}
  };
  GPathInfo up_info = { .num_points = 3, .points = up_pts };
  GPath *up_path = gpath_create(&up_info);
  gpath_draw_filled(ctx, up_path);
  gpath_destroy(up_path);

  // Down arrow (triangle)
  GPoint dn_pts[3] = {
    {bounds.size.w / 2, arrow_y_dn + 10},
    {bounds.size.w / 2 - 8, arrow_y_dn},
    {bounds.size.w / 2 + 8, arrow_y_dn}
  };
  GPathInfo dn_info = { .num_points = 3, .points = dn_pts };
  GPath *dn_path = gpath_create(&dn_info);
  gpath_draw_filled(ctx, dn_path);
  gpath_destroy(dn_path);

  // Hint footer
  graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
#ifdef PBL_ROUND
  graphics_draw_text(ctx, translate("SEL: OK | BACK: Abbruch",
                                     "SEL: Save | BACK: Cancel"),
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     large ? GRect(42, bounds.size.h - 46, bounds.size.w - 84, 20)
                           : GRect(24, bounds.size.h - 30, bounds.size.w - 48, 18),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#else
  graphics_draw_text(ctx, translate("SEL: Speichern | BACK: Abbruch",
                                     "SEL: Save | BACK: Cancel"),
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     GRect(4, bounds.size.h - 16, bounds.size.w - 8, 16),
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
#endif
}

static void picker_up_handler(ClickRecognizerRef recognizer, void *context) {
  if (s_picker_value + s_picker_step <= s_picker_max) {
    s_picker_value += s_picker_step;
  }
  layer_mark_dirty(s_picker_layer);
}

static void picker_down_handler(ClickRecognizerRef recognizer, void *context) {
  if (s_picker_value - s_picker_step >= s_picker_min) {
    s_picker_value -= s_picker_step;
  }
  layer_mark_dirty(s_picker_layer);
}

static Window *s_confirm_window = NULL;
static TextLayer *s_confirm_text_layer = NULL;
static uint16_t s_pending_daily_goal = 0;

static void confirm_save_and_pop(void) {
  save_settings();
  vibes_short_pulse();
  if (s_settings_menu_layer) {
    menu_layer_reload_data(s_settings_menu_layer);
  }
  window_stack_pop(true); // pop confirm
  window_stack_pop(true); // pop picker
}

static void confirm_up_handler(ClickRecognizerRef recognizer, void *context) {
  s_daily_goal = s_pending_daily_goal;
  s_effective_daily_goal = s_daily_goal;
  s_today_day_type = DAY_TYPE_TRAINING_NORMAL;
  s_consecutive_train_days = 0;
  confirm_save_and_pop();
}

static void confirm_down_handler(ClickRecognizerRef recognizer, void *context) {
  s_daily_goal = s_pending_daily_goal;
  confirm_save_and_pop();
}

static void confirm_click_config_provider(void *context) {
  window_single_click_subscribe(BUTTON_ID_UP, confirm_up_handler);
  window_single_click_subscribe(BUTTON_ID_DOWN, confirm_down_handler);
}

static void confirm_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);
  
#ifdef PBL_ROUND
  s_confirm_text_layer = text_layer_create(GRect(16, bounds.size.h / 2 - 50, bounds.size.w - 32, 110));
  text_layer_enable_screen_text_flow_and_paging(s_confirm_text_layer, (bounds.size.w >= 240) ? 10 : 8);
#else
  s_confirm_text_layer = text_layer_create(GRect(0, bounds.size.h / 2 - 40, bounds.size.w, 100));
#endif
  text_layer_set_text_alignment(s_confirm_text_layer, GTextAlignmentCenter);
  text_layer_set_font(s_confirm_text_layer, fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD));
  
  static char s_confirm_buf[128];
  snprintf(s_confirm_buf, sizeof(s_confirm_buf), 
           translate("Ziel ist %d.\nAuf %d\nzuruecksetzen?\nUP: Ja DOWN: Nein", 
                     "Goal is %d.\nReset to %d?\nUP: Yes DOWN: No"), 
           s_effective_daily_goal, s_pending_daily_goal);
  text_layer_set_text(s_confirm_text_layer, s_confirm_buf);
  
  layer_add_child(window_layer, text_layer_get_layer(s_confirm_text_layer));
}

static void confirm_window_unload(Window *window) {
  text_layer_destroy(s_confirm_text_layer);
}

static void open_confirm_dialog(void) {
  if (!s_confirm_window) {
    s_confirm_window = window_create();
    window_set_click_config_provider(s_confirm_window, confirm_click_config_provider);
    window_set_window_handlers(s_confirm_window, (WindowHandlers) {
      .load = confirm_window_load,
      .unload = confirm_window_unload,
    });
  }
  window_stack_push(s_confirm_window, true);
}

static void picker_select_handler(ClickRecognizerRef recognizer, void *context) {
  // Apply value
  switch (s_picker_type) {
    case PICKER_DAILY_GOAL:
      s_pending_daily_goal = (uint16_t)s_picker_value;
      if (s_pending_daily_goal < s_effective_daily_goal) {
        open_confirm_dialog();
        return;
      } else {
        s_daily_goal = s_pending_daily_goal;
        if (s_effective_daily_goal < s_daily_goal) {
          s_effective_daily_goal = s_daily_goal;
        }
      }
      break;
    case PICKER_REMINDER_INTERVAL:
      s_reminder_interval = (uint16_t)s_picker_value;
      break;
    case PICKER_START_HOUR:
      s_active_start_hour = (uint8_t)s_picker_value;
      // Enforce: start < end
      if (s_active_start_hour >= s_active_end_hour) {
        s_active_end_hour = s_active_start_hour + 1;
        if (s_active_end_hour > 23) s_active_end_hour = 23;
      }
      break;
    case PICKER_END_HOUR:
      s_active_end_hour = (uint8_t)s_picker_value;
      // Enforce: end > start
      if (s_active_end_hour <= s_active_start_hour) {
        s_active_start_hour = s_active_end_hour - 1;
        if (s_active_start_hour > 23) s_active_start_hour = 0; // underflow wrap
      }
      break;
  }

  save_settings();
  vibes_short_pulse();

  // Refresh settings menu to show updated values
  if (s_settings_menu_layer) {
    menu_layer_reload_data(s_settings_menu_layer);
  }

  window_stack_pop(true);
}

static void picker_back_handler(ClickRecognizerRef recognizer, void *context) {
  window_stack_pop(true);
}

static void picker_click_config_provider(void *context) {
  window_single_click_subscribe(BUTTON_ID_UP, picker_up_handler);
  window_single_click_subscribe(BUTTON_ID_DOWN, picker_down_handler);
  window_single_click_subscribe(BUTTON_ID_SELECT, picker_select_handler);
  window_single_click_subscribe(BUTTON_ID_BACK, picker_back_handler);
}

static void picker_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_picker_layer = layer_create(bounds);
  layer_set_update_proc(s_picker_layer, picker_layer_update_proc);
  layer_add_child(window_layer, s_picker_layer);

  window_set_click_config_provider(window, picker_click_config_provider);
}

static void picker_window_unload(Window *window) {
  layer_destroy(s_picker_layer);
  s_picker_layer = NULL;
}

static void open_picker(PickerType type, int current, int min, int max, int step) {
  s_picker_type  = type;
  s_picker_value = current;
  s_picker_min   = min;
  s_picker_max   = max;
  s_picker_step  = step;

  if (!s_picker_window) {
    s_picker_window = window_create();
    window_set_window_handlers(s_picker_window, (WindowHandlers) {
      .load = picker_window_load,
      .unload = picker_window_unload
    });
  }
  window_stack_push(s_picker_window, true);
}

// ============================================================================
// Quick Log Window
// ============================================================================
static uint16_t s_quicklog_count = 0;
static bool s_opened_from_reminder = false;

static void quicklog_layer_update_proc(Layer *layer, GContext *ctx) {
  GRect bounds = layer_get_bounds(layer);

  // Background
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);

  // Header
#ifdef PBL_ROUND
  bool large = (bounds.size.h >= 240);
  int header_h = large ? 56 : 44;
  graphics_context_set_fill_color(ctx, COLOR_HEADER_PRIMARY);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorWhite);
  graphics_draw_text(ctx, translate("QUICK LOG", "QUICK LOG"),
                     fonts_get_system_font(large ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD),
                     large ? GRect(36, 24, bounds.size.w - 72, 28)
                           : GRect(22, 16, bounds.size.w - 44, 24),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#else
  int header_h = 30;
  graphics_context_set_fill_color(ctx, COLOR_HEADER_PRIMARY);
  graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, header_h), 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorWhite);
  graphics_draw_text(ctx, translate("QUICK LOG", "QUICK LOG"),
                     fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                     GRect(4, 4, bounds.size.w - 8, header_h - 4),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#endif

  // Count display
  static char ql_buf[8];
  snprintf(ql_buf, sizeof(ql_buf), "%d", s_quicklog_count);
  graphics_context_set_text_color(ctx, GColorBlack);
  graphics_draw_text(ctx, ql_buf,
                     fonts_get_system_font(FONT_KEY_BITHAM_42_BOLD),
#ifdef PBL_ROUND
                     GRect(16, bounds.size.h / 2 - 26, bounds.size.w - 32, 50),
#else
                     GRect(10, bounds.size.h / 2 - 30, bounds.size.w - 20, 50),
#endif
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);

  // Arrows
#ifdef PBL_ROUND
  int arrow_y_up = header_h + (large ? 14 : 8);
  int arrow_y_dn = bounds.size.h - (large ? 68 : 48);
#else
  int arrow_y_up = header_h + 8;
  int arrow_y_dn = bounds.size.h - 22;
#endif
  graphics_context_set_fill_color(ctx, COLOR_TEXT_MUTED);

  GPoint up_pts[3] = {
    {bounds.size.w / 2, arrow_y_up},
    {bounds.size.w / 2 - 8, arrow_y_up + 10},
    {bounds.size.w / 2 + 8, arrow_y_up + 10}
  };
  GPathInfo up_info = { .num_points = 3, .points = up_pts };
  GPath *up_path = gpath_create(&up_info);
  gpath_draw_filled(ctx, up_path);
  gpath_destroy(up_path);

  GPoint dn_pts[3] = {
    {bounds.size.w / 2, arrow_y_dn + 10},
    {bounds.size.w / 2 - 8, arrow_y_dn},
    {bounds.size.w / 2 + 8, arrow_y_dn}
  };
  GPathInfo dn_info = { .num_points = 3, .points = dn_pts };
  GPath *dn_path = gpath_create(&dn_info);
  gpath_draw_filled(ctx, dn_path);
  gpath_destroy(dn_path);

  // Hint
  graphics_context_set_text_color(ctx, COLOR_TEXT_MUTED);
#ifdef PBL_ROUND
  graphics_draw_text(ctx, translate("SEL: OK | BACK: Abbruch",
                                     "SEL: Save | BACK: Cancel"),
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     large ? GRect(42, bounds.size.h - 46, bounds.size.w - 84, 20)
                           : GRect(24, bounds.size.h - 30, bounds.size.w - 48, 18),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
#else
  graphics_draw_text(ctx, translate("SEL: Speichern | BACK: Abbruch",
                                     "SEL: Save | BACK: Cancel"),
                     fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     GRect(4, bounds.size.h - 16, bounds.size.w - 8, 16),
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
#endif
}

static void quicklog_up_handler(ClickRecognizerRef recognizer, void *context) {
  s_quicklog_count++;
  if (s_quicklog_layer) layer_mark_dirty(s_quicklog_layer);
}

static void quicklog_down_handler(ClickRecognizerRef recognizer, void *context) {
  if (s_quicklog_count > 0) s_quicklog_count--;
  if (s_quicklog_layer) layer_mark_dirty(s_quicklog_layer);
}

static void quicklog_select_handler(ClickRecognizerRef recognizer, void *context) {
  if (s_quicklog_count > 0) {
    s_daily_count += s_quicklog_count;
    s_daily_ignores = 0;
    save_settings();
    update_app_glance();
    send_pushup_log(s_quicklog_count);
    schedule_next_wakeup();
    vibes_double_pulse();

    if (s_main_menu_layer) {
      menu_layer_reload_data(s_main_menu_layer);
    }
    
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Quick Log added %d, daily total now %d",
            s_quicklog_count, s_daily_count);

    if (s_reminder_style != REMINDER_STYLE_CLASSIC) {
      bool goal_met = (s_daily_count >= s_effective_daily_goal);
      if (quotes_get_log_feedback(s_reminder_style,
                                  s_language == LANG_EN,
                                  goal_met,
                                  s_current_feedback_quote,
                                  sizeof(s_current_feedback_quote))) {
        quotes_save(PERSIST_KEY_QUOTE_STATE);
        s_feedback_goal_met = goal_met;
        s_feedback_close_app_after = (s_opened_from_reminder && s_launched_by_wakeup);
        open_feedback_window();
        if (s_quicklog_window) {
          window_stack_remove(s_quicklog_window, false);
        }
        if (s_opened_from_reminder && s_reminder_window && window_stack_contains_window(s_reminder_window)) {
          window_stack_remove(s_reminder_window, false);
        }
        return;
      }
    }
            
    if (s_opened_from_reminder) {
      if (s_launched_by_wakeup) {
        window_stack_pop_all(true);
        return;
      } else {
        if (s_reminder_window) {
          window_stack_remove(s_reminder_window, false);
        }
      }
    }
  }
  window_stack_pop(true);
}

static void quicklog_back_handler(ClickRecognizerRef recognizer, void *context) {
  window_stack_pop(true);
}

static void quicklog_click_config_provider(void *context) {
  window_single_repeating_click_subscribe(BUTTON_ID_UP, 100, quicklog_up_handler);
  window_single_repeating_click_subscribe(BUTTON_ID_DOWN, 100, quicklog_down_handler);
  window_single_click_subscribe(BUTTON_ID_SELECT, quicklog_select_handler);
  window_single_click_subscribe(BUTTON_ID_BACK, quicklog_back_handler);
}

static void quicklog_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_quicklog_layer = layer_create(bounds);
  layer_set_update_proc(s_quicklog_layer, quicklog_layer_update_proc);
  layer_add_child(window_layer, s_quicklog_layer);

  window_set_click_config_provider(window, quicklog_click_config_provider);
}

static void quicklog_window_unload(Window *window) {
  layer_destroy(s_quicklog_layer);
  s_quicklog_layer = NULL;
}

static void open_quicklog(bool from_reminder) {
  s_quicklog_count = 0;
  s_opened_from_reminder = from_reminder;
  if (!s_quicklog_window) {
    s_quicklog_window = window_create();
    window_set_window_handlers(s_quicklog_window, (WindowHandlers) {
      .load = quicklog_window_load,
      .unload = quicklog_window_unload
    });
  }
  window_stack_push(s_quicklog_window, true);
}

// ============================================================================
// History Window
// ============================================================================
static uint16_t history_menu_get_num_rows(MenuLayer *menu_layer, uint16_t section_index, void *data) {
  // Row 0 = Streak, Row 1..N = up to 7 history days
  int count = 1 + (s_history_count > 7 ? 7 : s_history_count);
  return count;
}

static void history_menu_draw_row(GContext *ctx, const Layer *cell_layer, MenuIndex *cell_index, void *data) {
  static char title_buf[32];
  static char subtitle_buf[32];

  if (cell_index->row == 0) {
    uint16_t streak = calculate_streak();
    snprintf(title_buf, sizeof(title_buf), "%s: %d", translate("Aktuelle Streak", "Current Streak"), streak);
    snprintf(subtitle_buf, sizeof(subtitle_buf), "%s", translate("Tage in Folge", "Consecutive days"));
    menu_cell_basic_draw(ctx, cell_layer, title_buf, subtitle_buf, NULL);
  } else {
    // Offset by 1 for the streak row. Days are displayed from newest (index history_count - 1) backwards.
    int history_idx = s_history_count - cell_index->row;
    if (history_idx >= 0 && history_idx < s_history_count) {
      DayRecord *record = &s_history[history_idx];
      
      snprintf(title_buf, sizeof(title_buf), "%s %d", translate("Vor", "Days ago:"), cell_index->row);
      
      if (record->day_type == DAY_TYPE_REST) {
        snprintf(subtitle_buf, sizeof(subtitle_buf), "%s", translate("Ruhetag", "Rest Day"));
      } else {
        snprintf(subtitle_buf, sizeof(subtitle_buf), "%d / %d", record->achieved, record->target);
      }
      menu_cell_basic_draw(ctx, cell_layer, title_buf, subtitle_buf, NULL);
    }
  }
}

static void history_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_history_menu_layer = menu_layer_create(bounds);
  menu_layer_set_callbacks(s_history_menu_layer, NULL, (MenuLayerCallbacks) {
    .get_num_rows = history_menu_get_num_rows,
    .draw_row = history_menu_draw_row,
  });
  menu_layer_set_click_config_onto_window(s_history_menu_layer, window);

  #if defined(PBL_COLOR)
    menu_layer_set_normal_colors(s_history_menu_layer, GColorWhite, GColorBlack);
    menu_layer_set_highlight_colors(s_history_menu_layer, GColorCobaltBlue, GColorWhite);
  #endif

  layer_add_child(window_layer, menu_layer_get_layer(s_history_menu_layer));
}

static void history_window_unload(Window *window) {
  menu_layer_destroy(s_history_menu_layer);
  s_history_menu_layer = NULL;
}

static void open_history(void) {
  if (!s_history_window) {
    s_history_window = window_create();
    window_set_window_handlers(s_history_window, (WindowHandlers) {
      .load = history_window_load,
      .unload = history_window_unload
    });
  }
  window_stack_push(s_history_window, true);
}

// ============================================================================
// Settings Menu Window
// ============================================================================
#define SETTINGS_MENU_NUM_ROWS 5

static const char* get_reminder_style_label(ReminderStyle style) {
  switch (style) {
    case REMINDER_STYLE_MOTIVATOR:
      return "Motivator";
    case REMINDER_STYLE_PASSIVE_AGGRESSIVE:
      return translate("Passiv-Aggressiv", "Passive-Aggressive");
    case REMINDER_STYLE_CLASSIC:
    default:
      return translate("Klassisch", "Classic");
  }
}

static uint16_t settings_menu_get_num_rows(MenuLayer *menu_layer,
                                            uint16_t section_index,
                                            void *data) {
  return SETTINGS_MENU_NUM_ROWS;
}

static void settings_menu_draw_row(GContext *ctx, const Layer *cell_layer,
                                    MenuIndex *cell_index, void *data) {
  static char subtitle_buf[32];

  switch (cell_index->row) {
    case 0:
      snprintf(subtitle_buf, sizeof(subtitle_buf),
               translate("%d (Adaptiv: %d)", "%d (Adaptive: %d)"),
               s_daily_goal, s_effective_daily_goal);
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Minimalziel", "Minimum Goal"),
                           subtitle_buf, NULL);
      break;
    case 1:
      snprintf(subtitle_buf, sizeof(subtitle_buf), "%d min", s_reminder_interval);
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Erinnerungs-Intervall", "Reminder Interval"),
                           subtitle_buf, NULL);
      break;
    case 2:
      snprintf(subtitle_buf, sizeof(subtitle_buf), "%02d:00", s_active_start_hour);
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Startzeit", "Start Time"),
                           subtitle_buf, NULL);
      break;
    case 3:
      snprintf(subtitle_buf, sizeof(subtitle_buf), "%02d:00", s_active_end_hour);
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Endzeit", "End Time"),
                           subtitle_buf, NULL);
      break;
    case 4:
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Erinnerungs-Stil", "Reminder Style"),
                           get_reminder_style_label(s_reminder_style), NULL);
      break;
  }
}

static void settings_menu_select_callback(MenuLayer *menu_layer,
                                           MenuIndex *cell_index,
                                           void *data) {
  switch (cell_index->row) {
    case 0:
      open_picker(PICKER_DAILY_GOAL, s_daily_goal, 5, 500, 5);
      break;
    case 1:
      open_picker(PICKER_REMINDER_INTERVAL, s_reminder_interval, 15, 240, 15);
      break;
    case 2:
      open_picker(PICKER_START_HOUR, s_active_start_hour, 0, 22, 1);
      break;
    case 3:
      open_picker(PICKER_END_HOUR, s_active_end_hour, 1, 23, 1);
      break;
    case 4:
      s_reminder_style = (ReminderStyle)(((int)s_reminder_style + 1) % 3);
      save_settings();
      vibes_short_pulse();
      menu_layer_reload_data(menu_layer);
      break;
  }
}

static void settings_menu_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_settings_menu_layer = menu_layer_create(bounds);
  menu_layer_set_callbacks(s_settings_menu_layer, NULL, (MenuLayerCallbacks) {
    .get_num_rows = settings_menu_get_num_rows,
    .draw_row = settings_menu_draw_row,
    .select_click = settings_menu_select_callback,
  });
  menu_layer_set_click_config_onto_window(s_settings_menu_layer, window);

  #if defined(PBL_COLOR)
    menu_layer_set_normal_colors(s_settings_menu_layer, GColorWhite, GColorBlack);
    menu_layer_set_highlight_colors(s_settings_menu_layer, GColorCobaltBlue, GColorWhite);
  #endif

  layer_add_child(window_layer, menu_layer_get_layer(s_settings_menu_layer));
}

static void settings_menu_window_unload(Window *window) {
  menu_layer_destroy(s_settings_menu_layer);
  s_settings_menu_layer = NULL;
}

// ============================================================================
// Snooze Menu Window
// ============================================================================
static Window *s_snooze_menu_window = NULL;
static MenuLayer *s_snooze_menu_layer = NULL;

static uint16_t snooze_menu_get_num_rows(MenuLayer *menu_layer, uint16_t section_index, void *data) {
  return 4;
}

static void snooze_menu_draw_row(GContext *ctx, const Layer *cell_layer, MenuIndex *cell_index, void *data) {
  switch (cell_index->row) {
    case 0:
      menu_cell_basic_draw(ctx, cell_layer, translate("1 Stunde", "1 Hour"), NULL, NULL);
      break;
    case 1:
      menu_cell_basic_draw(ctx, cell_layer, translate("4 Stunden", "4 Hours"), NULL, NULL);
      break;
    case 2:
      menu_cell_basic_draw(ctx, cell_layer, translate("8 Stunden", "8 Hours"), NULL, NULL);
      break;
    case 3:
      menu_cell_basic_draw(ctx, cell_layer, translate("Bis morgen", "Until Tomorrow"), NULL, NULL);
      break;
  }
}

static void snooze_menu_select_callback(MenuLayer *menu_layer, MenuIndex *cell_index, void *data) {
  time_t now = time(NULL);
  
  switch (cell_index->row) {
    case 0: s_snooze_until = now + 3600; break;
    case 1: s_snooze_until = now + 14400; break;
    case 2: s_snooze_until = now + 28800; break;
    case 3: {
      struct tm *t = localtime(&now);
      struct tm tomorrow = *t;
      tomorrow.tm_mday += 1;
      tomorrow.tm_hour = s_active_start_hour;
      tomorrow.tm_min = 0;
      tomorrow.tm_sec = 0;
      s_snooze_until = mktime(&tomorrow);
      break;
    }
  }
  
  if (s_reminder_window && window_stack_contains_window(s_reminder_window) && s_daily_ignores < 255) {
    s_daily_ignores++;
  }

  save_settings();
  schedule_next_wakeup();
  
  // Close snooze menu
  window_stack_pop(true);
  
  // If reminder window is open, close it too
  if (s_reminder_window && window_stack_contains_window(s_reminder_window)) {
    window_stack_remove(s_reminder_window, false);
  }
}

static void snooze_menu_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_snooze_menu_layer = menu_layer_create(bounds);
  menu_layer_set_callbacks(s_snooze_menu_layer, NULL, (MenuLayerCallbacks) {
    .get_num_rows = snooze_menu_get_num_rows,
    .draw_row = snooze_menu_draw_row,
    .select_click = snooze_menu_select_callback,
  });
  menu_layer_set_click_config_onto_window(s_snooze_menu_layer, window);
  
  #if defined(PBL_COLOR)
    menu_layer_set_normal_colors(s_snooze_menu_layer, GColorWhite, GColorBlack);
    menu_layer_set_highlight_colors(s_snooze_menu_layer, GColorCobaltBlue, GColorWhite);
  #endif

  layer_add_child(window_layer, menu_layer_get_layer(s_snooze_menu_layer));
}

static void snooze_menu_window_unload(Window *window) {
  menu_layer_destroy(s_snooze_menu_layer);
  s_snooze_menu_layer = NULL;
}

static void open_snooze_menu(void) {
  if (!s_snooze_menu_window) {
    s_snooze_menu_window = window_create();
    window_set_window_handlers(s_snooze_menu_window, (WindowHandlers) {
      .load = snooze_menu_window_load,
      .unload = snooze_menu_window_unload
    });
  }
  window_stack_push(s_snooze_menu_window, true);
}

// ============================================================================
// Main Menu Window
// ============================================================================
#define MAIN_MENU_NUM_ROWS 4

static uint16_t main_menu_get_num_rows(MenuLayer *menu_layer,
                                        uint16_t section_index,
                                        void *data) {
  return MAIN_MENU_NUM_ROWS;
}

static void main_menu_draw_row(GContext *ctx, const Layer *cell_layer,
                                MenuIndex *cell_index, void *data) {
  static char status_buf[48];
  switch (cell_index->row) {
    case 0: {
      const char *indicator = "";
      if (s_today_day_type == DAY_TYPE_TRAINING_OVERLOAD) indicator = "[+] ";
      else if (s_today_day_type == DAY_TYPE_TRAINING_DELOAD) indicator = "[-] ";
      else if (s_today_day_type == DAY_TYPE_REST) indicator = "[Zzz] ";

      const char *status_text = "";
      switch (s_today_day_type) {
        case DAY_TYPE_TRAINING_OVERLOAD: status_text = translate("Steigerung", "Overload"); break;
        case DAY_TYPE_TRAINING_DELOAD: status_text = translate("Erholung", "Deload"); break;
        case DAY_TYPE_TRAINING_NORMAL: status_text = translate("Normal", "Normal"); break;
        case DAY_TYPE_REST: status_text = translate("Regeneration", "Recovery"); break;
      }

      if (s_today_day_type == DAY_TYPE_REST) {
        snprintf(status_buf, sizeof(status_buf), "%s%s", indicator, status_text);
      } else {
        snprintf(status_buf, sizeof(status_buf), "%d/%d %s%s",
                 s_daily_count, s_effective_daily_goal, indicator, status_text);
      }
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Eintragen", "Log Pushups"),
                           status_buf, NULL);
      break;
    }
    case 1:
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Verlauf", "History"),
                           translate("Letzte 7 Tage", "Last 7 days"), NULL);
      break;
    case 2:
      menu_cell_basic_draw(ctx, cell_layer,
                           translate("Einstellungen", "Settings"),
                           translate("Ziel, Timer, Zeitfenster", "Goal, Timer, Window"), NULL);
      break;
    case 3:
      if (s_snooze_until > time(NULL)) {
        menu_cell_basic_draw(ctx, cell_layer, 
                             translate("Snooze beenden", "Cancel Snooze"), 
                             translate("Erinnerungen fortsetzen", "Resume reminders"), NULL);
      } else {
        menu_cell_basic_draw(ctx, cell_layer, 
                             "Snooze", 
                             translate("Erinnerungen pausieren", "Pause reminders"), NULL);
      }
      break;
  }
}

static void main_menu_select_callback(MenuLayer *menu_layer,
                                       MenuIndex *cell_index,
                                       void *data) {
  switch (cell_index->row) {
    case 0:
      open_quicklog(false);
      break;
    case 1:
      open_history();
      break;
    case 2:
      // Open Settings Menu
      if (!s_settings_menu_window) {
        s_settings_menu_window = window_create();
        window_set_window_handlers(s_settings_menu_window, (WindowHandlers) {
          .load = settings_menu_window_load,
          .unload = settings_menu_window_unload
        });
      }
      window_stack_push(s_settings_menu_window, true);
      break;
    case 3:
      if (s_snooze_until > time(NULL)) {
        s_snooze_until = 0;
        persist_delete(PERSIST_KEY_SNOOZE_UNTIL);
        schedule_next_wakeup();
        menu_layer_reload_data(menu_layer);
      } else {
        open_snooze_menu();
      }
      break;
  }
}

static void main_menu_window_load(Window *window) {
  Layer *window_layer = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(window_layer);

  s_main_menu_layer = menu_layer_create(bounds);
  menu_layer_set_callbacks(s_main_menu_layer, NULL, (MenuLayerCallbacks) {
    .get_num_rows = main_menu_get_num_rows,
    .draw_row = main_menu_draw_row,
    .select_click = main_menu_select_callback,
  });
  menu_layer_set_click_config_onto_window(s_main_menu_layer, window);

  #if defined(PBL_COLOR)
    menu_layer_set_normal_colors(s_main_menu_layer, GColorWhite, GColorBlack);
    menu_layer_set_highlight_colors(s_main_menu_layer, GColorCobaltBlue, GColorWhite);
  #endif

  layer_add_child(window_layer, menu_layer_get_layer(s_main_menu_layer));
}

static void main_menu_window_unload(Window *window) {
  menu_layer_destroy(s_main_menu_layer);
  s_main_menu_layer = NULL;
}

// ============================================================================
// AppMessage Handler
// ============================================================================
static int tuple_to_int(const Tuple *t, int fallback) {
  if (!t) return fallback;
  if (t->type == TUPLE_CSTRING) {
    const char *str = t->value->cstring;
    return (t->length > 0 && str[0] != '\0') ? atoi(str) : fallback;
  } else if (t->type == TUPLE_INT) {
    if (t->length == 1) return t->value->int8;
    if (t->length == 2) return t->value->int16;
    return (int)t->value->int32;
  } else if (t->type == TUPLE_UINT) {
    if (t->length == 1) return t->value->uint8;
    if (t->length == 2) return t->value->uint16;
    return (int)t->value->uint32;
  }
  return fallback;
}

static void handle_restore_watch_state(const Tuple *restore_t) {
  if (!restore_t || restore_t->type != TUPLE_BYTE_ARRAY || restore_t->length < 6) {
    APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Invalid RESTORE_WATCH_STATE payload.");
    return;
  }

  const uint8_t *buf = restore_t->value->data;
  if (buf[0] != 1) {
    APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Unsupported restore schema version: %d", buf[0]);
    return;
  }

  uint8_t mode = buf[1]; // 0 = Merge, 1 = Replace
  uint16_t restored_daily_count = (uint16_t)(buf[2] | (buf[3] << 8));
  if (restored_daily_count > 10000) restored_daily_count = 10000;
  int16_t restored_yday = (int16_t)(buf[4] | (buf[5] << 8));

  time_t now = time(NULL);
  struct tm *t = localtime(&now);
  int today_yday = t->tm_yday;

  if (mode == 0) {
    // Merge mode: keep settings & adaptive state untouched; only raise today's count if higher
    check_and_reset_daily_count();
    if (restored_yday == today_yday && restored_daily_count > s_daily_count) {
      s_daily_count = restored_daily_count;
      save_settings();
      update_app_glance();
      schedule_next_wakeup();
      if (s_main_menu_layer) menu_layer_reload_data(s_main_menu_layer);
      if (s_history_menu_layer) menu_layer_reload_data(s_history_menu_layer);
      APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Merge restore updated today count to %d", s_daily_count);
    }
    return;
  }

  if (mode == 1) {
    // Replace mode: overwrite adaptive state, 14-day history, and today's count
    if (restore_t->length < 11) {
      APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Truncated Replace restore payload.");
      return;
    }

    uint16_t eff_goal = (uint16_t)(buf[6] | (buf[7] << 8));
    uint8_t day_type = buf[8];
    if (day_type > DAY_TYPE_REST) day_type = DAY_TYPE_TRAINING_NORMAL;
    uint8_t consec_days = buf[9];
    if (consec_days > 100) consec_days = 100;
    uint8_t hist_n = buf[10];
    if (hist_n > HISTORY_SIZE) hist_n = HISTORY_SIZE;

    if (restore_t->length < (uint16_t)(11 + hist_n * 7)) {
      APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Truncated Replace history data.");
      return;
    }

    s_today_day_type = (DayType)day_type;
    if (s_today_day_type == DAY_TYPE_REST) {
      s_effective_daily_goal = 0;
    } else {
      if (eff_goal < s_daily_goal) eff_goal = s_daily_goal;
      if (eff_goal > 2000) eff_goal = 2000;
      s_effective_daily_goal = eff_goal;
    }
    s_consecutive_train_days = consec_days;

    memset(s_history, 0, sizeof(s_history));
    s_history_count = hist_n;
    int off = 11;
    for (int i = 0; i < hist_n; i++) {
      uint16_t target = (uint16_t)(buf[off] | (buf[off + 1] << 8));
      uint16_t achieved = (uint16_t)(buf[off + 2] | (buf[off + 3] << 8));
      uint8_t rec_type = buf[off + 4];
      uint16_t rec_yday = (uint16_t)(buf[off + 5] | (buf[off + 6] << 8));
      off += 7;

      if (target > 2000) target = 2000;
      if (achieved > 10000) achieved = 10000;
      if (rec_type > DAY_TYPE_REST) rec_type = DAY_TYPE_TRAINING_NORMAL;
      if (rec_yday > 365) rec_yday = 0;

      s_history[i].target = target;
      s_history[i].achieved = achieved;
      s_history[i].day_type = rec_type;
      s_history[i].yday = rec_yday;
    }

    s_last_date_yday = today_yday;
    s_daily_count = (restored_yday == today_yday) ? restored_daily_count : 0;
    s_daily_ignores = 0;
    s_snooze_until = 0;

    save_settings();
    update_app_glance();
    schedule_next_wakeup();
    if (s_main_menu_layer) menu_layer_reload_data(s_main_menu_layer);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
    if (s_history_menu_layer) menu_layer_reload_data(s_history_menu_layer);
    APP_LOG(APP_LOG_LEVEL_INFO, "Pushups: Replace restore applied (%d history days, today=%d, goal=%d).",
            s_history_count, s_daily_count, s_effective_daily_goal);
  }
}

static void inbox_received_handler(DictionaryIterator *iter, void *context) {
  // Language
  Tuple *lang_t = dict_find(iter, MESSAGE_KEY_LANGUAGE);
  if (lang_t) {
    int lang_val = tuple_to_int(lang_t, LANG_DE);
    if (lang_val < LANG_DE || lang_val > LANG_EN) lang_val = LANG_DE;
    s_language = (AppLanguage)lang_val;
    persist_write_int(PERSIST_KEY_LANGUAGE, s_language);
    if (s_main_menu_layer) menu_layer_reload_data(s_main_menu_layer);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Daily Goal
  Tuple *goal_t = dict_find(iter, MESSAGE_KEY_DAILY_GOAL);
  if (goal_t) {
    int goal_val = tuple_to_int(goal_t, DEFAULT_DAILY_GOAL);
    if (goal_val < 5) goal_val = 5;
    if (goal_val > 500) goal_val = 500;
    s_daily_goal = (uint16_t)goal_val;
    persist_write_int(PERSIST_KEY_DAILY_GOAL, s_daily_goal);
    if (s_effective_daily_goal < s_daily_goal || s_effective_daily_goal > 2000) {
      s_effective_daily_goal = s_daily_goal;
      persist_write_int(PERSIST_KEY_EFFECTIVE_GOAL, s_effective_daily_goal);
    }
    update_app_glance();
    if (s_main_menu_layer) menu_layer_reload_data(s_main_menu_layer);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Reminder Interval
  Tuple *interval_t = dict_find(iter, MESSAGE_KEY_REMINDER_INTERVAL);
  if (interval_t) {
    int interval_val = tuple_to_int(interval_t, DEFAULT_REMINDER_INTERVAL);
    if (interval_val < 15) interval_val = 15;
    if (interval_val > 240) interval_val = 240;
    s_reminder_interval = (uint16_t)interval_val;
    persist_write_int(PERSIST_KEY_REMINDER_INTERVAL, s_reminder_interval);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Active Start Hour
  Tuple *start_t = dict_find(iter, MESSAGE_KEY_ACTIVE_START_HOUR);
  if (start_t) {
    int start_val = tuple_to_int(start_t, DEFAULT_ACTIVE_START_HOUR);
    if (start_val < 0) start_val = 0;
    if (start_val > 23) start_val = 23;
    s_active_start_hour = (uint8_t)start_val;
    persist_write_int(PERSIST_KEY_ACTIVE_START_HOUR, s_active_start_hour);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Active End Hour
  Tuple *end_t = dict_find(iter, MESSAGE_KEY_ACTIVE_END_HOUR);
  if (end_t) {
    int end_val = tuple_to_int(end_t, DEFAULT_ACTIVE_END_HOUR);
    if (end_val < 0) end_val = 0;
    if (end_val > 23) end_val = 23;
    s_active_end_hour = (uint8_t)end_val;
    persist_write_int(PERSIST_KEY_ACTIVE_END_HOUR, s_active_end_hour);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Auto-Dismiss Duration
  Tuple *auto_dismiss_t = dict_find(iter, MESSAGE_KEY_AUTO_DISMISS_DURATION);
  if (auto_dismiss_t) {
    int dismiss_val = tuple_to_int(auto_dismiss_t, DEFAULT_AUTO_DISMISS_DURATION);
    if (dismiss_val < 0) dismiss_val = 0;
    if (dismiss_val > 120) dismiss_val = 120;
    s_auto_dismiss_duration = dismiss_val;
    persist_write_int(PERSIST_KEY_AUTO_DISMISS_DURATION, s_auto_dismiss_duration);
  }

  // Strict Mode
  Tuple *strict_mode_t = dict_find(iter, MESSAGE_KEY_STRICT_MODE);
  if (strict_mode_t) {
    s_strict_mode = tuple_to_int(strict_mode_t, 0) == 1;
    persist_write_bool(PERSIST_KEY_STRICT_MODE, s_strict_mode);
  }

  // Reminder Style
  Tuple *style_t = dict_find(iter, MESSAGE_KEY_REMINDER_STYLE);
  if (style_t) {
    int style_val = tuple_to_int(style_t, REMINDER_STYLE_CLASSIC);
    if (style_val < REMINDER_STYLE_CLASSIC || style_val > REMINDER_STYLE_PASSIVE_AGGRESSIVE) {
      style_val = REMINDER_STYLE_CLASSIC;
    }
    s_reminder_style = (ReminderStyle)style_val;
    persist_write_int(PERSIST_KEY_REMINDER_STYLE, s_reminder_style);
    if (s_settings_menu_layer) menu_layer_reload_data(s_settings_menu_layer);
  }

  // Restore Watch State (must run after settings handlers and before REQUEST_SYNC)
  Tuple *restore_t = dict_find(iter, MESSAGE_KEY_RESTORE_WATCH_STATE);
  if (restore_t) {
    handle_restore_watch_state(restore_t);
  }

  // Sync Request
  Tuple *sync_req_t = dict_find(iter, MESSAGE_KEY_REQUEST_SYNC);
  if (sync_req_t) {
    send_offline_sync_data();
  }
}

static void inbox_dropped_handler(AppMessageResult reason, void *context) {
  APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Inbox dropped: %d", reason);
}

static void outbox_failed_handler(DictionaryIterator *iter, AppMessageResult reason, void *context) {
  APP_LOG(APP_LOG_LEVEL_ERROR, "Pushups: Outbox failed: %d", reason);
}

// ============================================================================
// App Init / Deinit
// ============================================================================
static void init(void) {
  // Load persistent settings
  load_settings();

  // Check for day rollover
  check_and_reset_daily_count();

  // Subscribe to wakeup service (handles wakeups while app is running)
  wakeup_service_subscribe(wakeup_handler);

  // Register AppMessage handlers
  app_message_register_inbox_received(inbox_received_handler);
  app_message_register_inbox_dropped(inbox_dropped_handler);
  app_message_register_outbox_failed(outbox_failed_handler);
  app_message_open(512, 256);

  // Check if app was launched by a wakeup
  if (launch_reason() == APP_LAUNCH_WAKEUP) {
    s_launched_by_wakeup = true;

    WakeupId id = 0;
    int32_t reason = 0;
    wakeup_get_launch_event(&id, &reason);

    if (reason == WAKEUP_COOKIE_REMINDER
        && s_today_day_type != DAY_TYPE_REST
        && s_daily_count < s_effective_daily_goal) {
      // Show reminder directly (main menu will be pushed below but reminder on top)
      s_main_menu_window = window_create();
      window_set_window_handlers(s_main_menu_window, (WindowHandlers) {
        .load = main_menu_window_load,
        .unload = main_menu_window_unload
      });
      window_stack_push(s_main_menu_window, false);
      show_reminder();
      return;
    }
  }

  // Normal launch: show main menu
  s_main_menu_window = window_create();
  window_set_window_handlers(s_main_menu_window, (WindowHandlers) {
    .load = main_menu_window_load,
    .unload = main_menu_window_unload
  });
  window_stack_push(s_main_menu_window, true);

  // Schedule next wakeup if none pending
  if (s_wakeup_id < 0 || !wakeup_query(s_wakeup_id, NULL)) {
    schedule_next_wakeup();
  }
}

static void deinit(void) {
  // Schedule next wakeup before exiting
  schedule_next_wakeup();

  // Save settings on exit
  save_settings();

  // Cancel timers
  if (s_auto_dismiss_timer) {
    app_timer_cancel(s_auto_dismiss_timer);
    s_auto_dismiss_timer = NULL;
  }
  if (s_feedback_timer) {
    app_timer_cancel(s_feedback_timer);
    s_feedback_timer = NULL;
  }

  // Destroy windows
  if (s_feedback_window) {
    window_destroy(s_feedback_window);
  }
  if (s_history_window) {
    window_destroy(s_history_window);
  }
  if (s_quicklog_window) {
    window_destroy(s_quicklog_window);
  }

  if (s_reminder_window) {
    window_destroy(s_reminder_window);
  }
  if (s_picker_window) {
    window_destroy(s_picker_window);
  }
  if (s_settings_menu_window) {
    window_destroy(s_settings_menu_window);
  }
  if (s_confirm_window) {
    window_destroy(s_confirm_window);
  }
  if (s_snooze_menu_window) {
    window_destroy(s_snooze_menu_window);
  }
  window_destroy(s_main_menu_window);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
