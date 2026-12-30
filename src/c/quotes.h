#pragma once

#include <pebble.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef enum {
  REMINDER_STYLE_CLASSIC            = 0,
  REMINDER_STYLE_MOTIVATOR          = 1,
  REMINDER_STYLE_PASSIVE_AGGRESSIVE = 2
} ReminderStyle;

typedef enum {
  QUOTE_CAT_START          = 0,
  QUOTE_CAT_IN_PROGRESS    = 1,
  QUOTE_CAT_ESCALATION     = 2,
  QUOTE_CAT_FINAL_STRETCH  = 3,
  QUOTE_CAT_STREAK_WARNING = 4,
  QUOTE_CAT_LOG_PARTIAL    = 5,
  QUOTE_CAT_LOG_GOAL_MET   = 6,
  QUOTE_CAT_COUNT          = 7
} QuoteCategory;

#define QUOTE_NUM_ACTIVE_STYLES 2
#define QUOTE_NUM_BUCKETS       (QUOTE_NUM_ACTIVE_STYLES * QUOTE_CAT_COUNT)
#define QUOTE_MAX_LEN           96

void quotes_init(uint32_t persist_key);
void quotes_save(uint32_t persist_key);

bool quotes_get_reminder(ReminderStyle style,
                         bool is_english,
                         uint16_t daily_count,
                         uint16_t effective_goal,
                         uint16_t streak,
                         uint8_t daily_ignores,
                         uint8_t active_end_hour,
                         int current_hour,
                         char *out_buf,
                         size_t out_size);

bool quotes_get_log_feedback(ReminderStyle style,
                             bool is_english,
                             bool goal_met,
                             char *out_buf,
                             size_t out_size);
