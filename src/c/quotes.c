#include "quotes.h"
#include <string.h>

typedef struct __attribute__((packed)) {
  uint8_t cursor;
  uint8_t seed;
} QuoteBucketState;

static QuoteBucketState s_bucket_states[QUOTE_NUM_BUCKETS];

static uint8_t gcd_u8(uint8_t a, uint8_t b) {
  while (b != 0) {
    uint8_t t = (uint8_t)(a % b);
    a = b;
    b = t;
  }
  return a;
}

void quotes_init(uint32_t persist_key) {
  memset(s_bucket_states, 0, sizeof(s_bucket_states));
  if (persist_exists(persist_key)) {
    persist_read_data(persist_key, s_bucket_states, sizeof(s_bucket_states));
  }

  uint32_t now = (uint32_t)time(NULL);
  for (int i = 0; i < QUOTE_NUM_BUCKETS; i++) {
    if (s_bucket_states[i].seed == 0) {
      s_bucket_states[i].seed = (uint8_t)(((now + (uint32_t)i * 37u) & 0xFFu) | 1u);
    }
  }
}

void quotes_save(uint32_t persist_key) {
  persist_write_data(persist_key, s_bucket_states, sizeof(s_bucket_states));
}

static uint16_t next_shuffled_index(int bucket_id, uint16_t count) {
  if (count <= 1) {
    return 0;
  }

  QuoteBucketState *st = &s_bucket_states[bucket_id];
  if (st->cursor >= count) {
    st->cursor = 0;
    st->seed = (uint8_t)((st->seed + 13u + ((uint32_t)time(NULL) & 0x3Fu)) & 0xFFu);
    if (st->seed == 0) {
      st->seed = 1;
    }
  }

  uint8_t start = (uint8_t)(((uint16_t)st->seed * 7u) % count);
  uint8_t step = (uint8_t)(1u + (st->seed % (count - 1u)));
  while (gcd_u8(step, (uint8_t)count) != 1) {
    step = (uint8_t)((step % (count - 1u)) + 1u);
  }

  uint16_t idx = (uint16_t)((start + (uint16_t)st->cursor * step) % count);
  st->cursor++;
  return idx;
}

static void format_quote_with_int(const char *tmpl, int value, char *out, size_t out_size) {
  if (!out || out_size == 0) {
    return;
  }

  const char *pos = strstr(tmpl, "%d");
  if (!pos) {
    snprintf(out, out_size, "%s", tmpl);
    return;
  }

  size_t prefix_len = (size_t)(pos - tmpl);
  if (prefix_len >= out_size) {
    prefix_len = out_size - 1;
  }
  memcpy(out, tmpl, prefix_len);
  size_t written = prefix_len;

  if (written < out_size - 1) {
    int n = snprintf(out + written, out_size - written, "%d", value);
    if (n > 0) {
      size_t added = (size_t)n;
      if (added >= out_size - written) {
        written = out_size - 1;
      } else {
        written += added;
      }
    }
  }

  if (written < out_size - 1) {
    snprintf(out + written, out_size - written, "%s", pos + 2);
  } else {
    out[out_size - 1] = '\0';
  }
}

static bool load_quote_from_bucket(ReminderStyle style,
                                   bool is_english,
                                   QuoteCategory cat,
                                   bool has_param,
                                   uint16_t param_value,
                                   char *out_buf,
                                   size_t out_size) {
  if ((style != REMINDER_STYLE_MOTIVATOR && style != REMINDER_STYLE_PASSIVE_AGGRESSIVE) ||
      cat >= QUOTE_CAT_COUNT || !out_buf || out_size <= 1) {
    return false;
  }

  ResHandle rh = resource_get_handle(is_english ? RESOURCE_ID_QUOTES_EN : RESOURCE_ID_QUOTES_DE);
  if (!rh) {
    return false;
  }

  uint16_t num_buckets = 0;
  if (resource_load_byte_range(rh, 0, (uint8_t *)&num_buckets, sizeof(num_buckets)) != sizeof(num_buckets)) {
    return false;
  }

  int style_idx = (int)style - 1;
  int bucket_id = style_idx * QUOTE_CAT_COUNT + (int)cat;
  if (bucket_id < 0 || bucket_id >= (int)num_buckets || bucket_id >= QUOTE_NUM_BUCKETS) {
    return false;
  }

  uint16_t bucket_info[2] = {0, 0};
  uint32_t bucket_offset = 2u + (uint32_t)bucket_id * 4u;
  if (resource_load_byte_range(rh, bucket_offset, (uint8_t *)bucket_info, sizeof(bucket_info)) != sizeof(bucket_info)) {
    return false;
  }

  uint16_t start_index = bucket_info[0];
  uint16_t count = bucket_info[1];
  if (count == 0) {
    return false;
  }

  uint16_t local_idx = next_shuffled_index(bucket_id, count);
  uint32_t off_pair[2] = {0, 0};
  uint32_t off_table_pos = 2u + (uint32_t)num_buckets * 4u + ((uint32_t)start_index + local_idx) * 4u;
  if (resource_load_byte_range(rh, off_table_pos, (uint8_t *)off_pair, sizeof(off_pair)) != sizeof(off_pair)) {
    return false;
  }

  if (off_pair[1] <= off_pair[0]) {
    return false;
  }

  uint32_t str_len = off_pair[1] - off_pair[0];
  char raw_buf[QUOTE_MAX_LEN];
  size_t to_read = (str_len < sizeof(raw_buf) - 1) ? str_len : (sizeof(raw_buf) - 1);
  if (resource_load_byte_range(rh, off_pair[0], (uint8_t *)raw_buf, to_read) != to_read) {
    return false;
  }
  raw_buf[to_read] = '\0';

  if (has_param) {
    format_quote_with_int(raw_buf, (int)param_value, out_buf, out_size);
  } else {
    snprintf(out_buf, out_size, "%s", raw_buf);
  }
  return true;
}

bool quotes_get_reminder(ReminderStyle style,
                         bool is_english,
                         uint16_t daily_count,
                         uint16_t effective_goal,
                         uint16_t streak,
                         uint8_t daily_ignores,
                         uint8_t active_end_hour,
                         int current_hour,
                         char *out_buf,
                         size_t out_size) {
  QuoteCategory cat = QUOTE_CAT_IN_PROGRESS;
  bool has_param = false;
  uint16_t param_value = 0;

  if (effective_goal > 0 && daily_count > 0 && daily_count < effective_goal &&
      ((uint32_t)daily_count * 100u / effective_goal) >= 80u) {
    cat = QUOTE_CAT_FINAL_STRETCH;
    has_param = true;
    param_value = (uint16_t)(effective_goal - daily_count);
  } else if (streak >= 2 && active_end_hour > 0 &&
             current_hour < (int)active_end_hour &&
             (current_hour + 2 >= (int)active_end_hour)) {
    cat = QUOTE_CAT_STREAK_WARNING;
    has_param = true;
    param_value = streak;
  } else if (daily_ignores >= 2) {
    cat = QUOTE_CAT_ESCALATION;
  } else if (daily_count == 0) {
    cat = QUOTE_CAT_START;
  } else {
    cat = QUOTE_CAT_IN_PROGRESS;
  }

  return load_quote_from_bucket(style, is_english, cat, has_param, param_value, out_buf, out_size);
}

bool quotes_get_log_feedback(ReminderStyle style,
                             bool is_english,
                             bool goal_met,
                             char *out_buf,
                             size_t out_size) {
  QuoteCategory cat = goal_met ? QUOTE_CAT_LOG_GOAL_MET : QUOTE_CAT_LOG_PARTIAL;
  return load_quote_from_bucket(style, is_english, cat, false, 0, out_buf, out_size);
}
