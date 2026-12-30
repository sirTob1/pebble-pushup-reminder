#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const INPUT_JSON = path.join(ROOT, 'resources', 'data', 'quotes.json');

const LANGUAGES = ['de', 'en'];
const STYLES = ['motivator', 'passive_aggressive'];
const CATEGORIES = [
  'start',
  'in_progress',
  'escalation',
  'final_stretch',
  'streak_warning',
  'log_partial',
  'log_goal_met',
];
const EXPECTED_COUNTS = [20, 20, 20, 12, 12, 14, 12];
const PARAM_ALLOWED_CATEGORIES = new Set(['final_stretch', 'streak_warning']);
const MAX_UTF8_BYTES = 78;

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const UNSUPPORTED_CHARS_RE = /[\u2018\u2019\u201C\u201D\u201E\u2013\u2014\u2026]/;
const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/;

function assertExactKeys(obj, expectedKeys, label) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`${label} must be an object`);
  }
  const actual = Object.keys(obj).sort();
  const expected = expectedKeys.slice().sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label} keys mismatch: expected [${expected.join(', ')}], got [${actual.join(', ')}]`);
  }
}

function validateQuote(quote, lang, style, cat, idx) {
  const loc = `${lang}.${style}.${cat}[${idx}]`;
  if (typeof quote !== 'string') {
    throw new Error(`${loc}: must be a string`);
  }
  if (quote.length === 0) {
    throw new Error(`${loc}: must not be empty`);
  }
  if (quote.trim() !== quote) {
    throw new Error(`${loc}: must not have leading/trailing whitespace: "${quote}"`);
  }
  if (CONTROL_CHARS_RE.test(quote)) {
    throw new Error(`${loc}: contains control characters`);
  }
  if (EMOJI_RE.test(quote)) {
    throw new Error(`${loc}: contains emoji characters: "${quote}"`);
  }
  if (UNSUPPORTED_CHARS_RE.test(quote)) {
    throw new Error(`${loc}: contains unsupported smart quote/dash/ellipsis: "${quote}"`);
  }
  const byteLen = Buffer.byteLength(quote, 'utf8');
  if (byteLen > MAX_UTF8_BYTES) {
    throw new Error(`${loc}: UTF-8 byte length ${byteLen} exceeds ${MAX_UTF8_BYTES}: "${quote}"`);
  }

  // Format specifier safety: any '%' must be '%d', at most one, and only in allowed categories
  const percentMatches = quote.match(/%/g) || [];
  if (percentMatches.length > 0) {
    const validMatches = quote.match(/%d/g) || [];
    if (percentMatches.length !== validMatches.length) {
      throw new Error(`${loc}: contains invalid format specifier (only %d allowed): "${quote}"`);
    }
    if (validMatches.length > 1) {
      throw new Error(`${loc}: contains more than one %d placeholder: "${quote}"`);
    }
    if (!PARAM_ALLOWED_CATEGORIES.has(cat)) {
      throw new Error(`${loc}: %d placeholder not allowed in category "${cat}": "${quote}"`);
    }
  }
}

function packLanguage(lang, langData) {
  const numBuckets = STYLES.length * CATEGORIES.length;
  const buckets = [];
  const allStrings = [];

  for (let s = 0; s < STYLES.length; s++) {
    const style = STYLES[s];
    for (let c = 0; c < CATEGORIES.length; c++) {
      const cat = CATEGORIES[c];
      const quotes = langData[style][cat];
      const startIndex = allStrings.length;
      const count = quotes.length;
      buckets.push({ startIndex, count });
      for (let i = 0; i < count; i++) {
        allStrings.push(quotes[i]);
      }
    }
  }

  const totalStrings = allStrings.length;
  const encodedStrings = allStrings.map((str) => Buffer.concat([Buffer.from(str, 'utf8'), Buffer.from([0])]));

  const headerSize = 2 + numBuckets * 4 + (totalStrings + 1) * 4;
  let totalSize = headerSize;
  const offsets = [];
  for (let i = 0; i < encodedStrings.length; i++) {
    offsets.push(totalSize);
    totalSize += encodedStrings[i].length;
  }
  offsets.push(totalSize);

  const buf = Buffer.alloc(totalSize);
  let pos = 0;

  buf.writeUInt16LE(numBuckets, pos);
  pos += 2;

  for (let b = 0; b < buckets.length; b++) {
    buf.writeUInt16LE(buckets[b].startIndex, pos);
    buf.writeUInt16LE(buckets[b].count, pos + 2);
    pos += 4;
  }

  for (let i = 0; i < offsets.length; i++) {
    buf.writeUInt32LE(offsets[i], pos);
    pos += 4;
  }

  for (let i = 0; i < encodedStrings.length; i++) {
    encodedStrings[i].copy(buf, pos);
    pos += encodedStrings[i].length;
  }

  if (pos !== totalSize) {
    throw new Error(`${lang}: internal packing size mismatch (${pos} vs ${totalSize})`);
  }

  return { buf, numBuckets, totalStrings };
}

function selfTest(lang, binBuf, langData) {
  const numBuckets = binBuf.readUInt16LE(0);
  const expectedBuckets = STYLES.length * CATEGORIES.length;
  if (numBuckets !== expectedBuckets) {
    throw new Error(`${lang} self-test: numBuckets mismatch (${numBuckets} vs ${expectedBuckets})`);
  }
  const offsetsTableStart = 2 + numBuckets * 4;

  for (let s = 0; s < STYLES.length; s++) {
    const style = STYLES[s];
    for (let c = 0; c < CATEGORIES.length; c++) {
      const cat = CATEGORIES[c];
      const bucketId = s * CATEGORIES.length + c;
      const bucketOff = 2 + bucketId * 4;
      const startIndex = binBuf.readUInt16LE(bucketOff);
      const count = binBuf.readUInt16LE(bucketOff + 2);
      const expected = langData[style][cat];

      if (count !== expected.length) {
        throw new Error(`${lang} self-test: bucket ${bucketId} count mismatch (${count} vs ${expected.length})`);
      }

      for (let i = 0; i < count; i++) {
        const strOffPtr = offsetsTableStart + (startIndex + i) * 4;
        const startByte = binBuf.readUInt32LE(strOffPtr);
        const endByte = binBuf.readUInt32LE(strOffPtr + 4);
        if (endByte <= startByte || endByte > binBuf.length) {
          throw new Error(`${lang} self-test: invalid offsets [${startByte}, ${endByte}]`);
        }
        const raw = binBuf.subarray(startByte, endByte);
        if (raw[raw.length - 1] !== 0) {
          throw new Error(`${lang} self-test: string missing null terminator`);
        }
        const decoded = raw.subarray(0, raw.length - 1).toString('utf8');
        if (decoded !== expected[i]) {
          throw new Error(`${lang} self-test: mismatch at ${style}.${cat}[${i}]: "${decoded}" !== "${expected[i]}"`);
        }
      }
    }
  }
}

function main() {
  const data = JSON.parse(fs.readFileSync(INPUT_JSON, 'utf8'));
  assertExactKeys(data, LANGUAGES, 'root');

  let grandTotal = 0;
  let globalMaxBytes = 0;

  for (const lang of LANGUAGES) {
    assertExactKeys(data[lang], STYLES, lang);
    for (const style of STYLES) {
      assertExactKeys(data[lang][style], CATEGORIES, `${lang}.${style}`);
      for (let c = 0; c < CATEGORIES.length; c++) {
        const cat = CATEGORIES[c];
        const arr = data[lang][style][cat];
        if (!Array.isArray(arr)) {
          throw new Error(`${lang}.${style}.${cat} must be an array`);
        }
        if (arr.length !== EXPECTED_COUNTS[c]) {
          throw new Error(`${lang}.${style}.${cat}: expected ${EXPECTED_COUNTS[c]} quotes, got ${arr.length}`);
        }
        for (let i = 0; i < arr.length; i++) {
          validateQuote(arr[i], lang, style, cat, i);
          const byteLen = Buffer.byteLength(arr[i], 'utf8');
          if (byteLen > globalMaxBytes) globalMaxBytes = byteLen;
          grandTotal++;
        }
      }
    }

    const { buf, numBuckets, totalStrings } = packLanguage(lang, data[lang]);
    const outPath = path.join(ROOT, 'resources', 'data', `quotes_${lang}.bin`);
    fs.writeFileSync(outPath, buf);

    const readBack = fs.readFileSync(outPath);
    selfTest(lang, readBack, data[lang]);

    console.log(
      `[OK] ${path.relative(ROOT, outPath)}: ${totalStrings} quotes across ${numBuckets} buckets, ${buf.length} bytes`
    );
  }

  console.log(`[OK] Validated ${grandTotal} quotes total (max UTF-8 length: ${globalMaxBytes} bytes)`);
}

main();
