module.exports = function(minified) {
  var clayConfig = this;
  var _ = minified._;
  var $ = minified.$;
  var HTML = minified.HTML;

  clayConfig.on(clayConfig.EVENTS.AFTER_BUILD, function() {
    // Scroll-safe input validation (runs regardless of whether history exists)
    try {
      var dailyGoalItem = clayConfig.getItemByMessageKey('DAILY_GOAL');
      if (dailyGoalItem) {
        dailyGoalItem.on('change', function() {
          var rawVal = parseInt(dailyGoalItem.get(), 10);
          var clamped = isNaN(rawVal) ? 30 : rawVal;
          if (clamped < 5) clamped = 5;
          if (clamped > 500) clamped = 500;
          var targetStr = String(clamped);
          if (String(dailyGoalItem.get()) !== targetStr) {
            dailyGoalItem.set(targetStr);
          }
        });
      }

      var startHourItem = clayConfig.getItemByMessageKey('ACTIVE_START_HOUR');
      var endHourItem = clayConfig.getItemByMessageKey('ACTIVE_END_HOUR');
      if (startHourItem && endHourItem) {
        startHourItem.on('change', function() {
          var startVal = parseInt(startHourItem.get(), 10);
          var endVal = parseInt(endHourItem.get(), 10);
          if (!isNaN(startVal) && !isNaN(endVal) && startVal >= endVal) {
            if (startVal < 23) {
              var nextEnd = String(startVal + 1);
              if (String(endHourItem.get()) !== nextEnd) {
                endHourItem.set(nextEnd);
              }
            } else {
              if (String(startHourItem.get()) !== '22') startHourItem.set('22');
              if (String(endHourItem.get()) !== '23') endHourItem.set('23');
            }
          }
        });
        endHourItem.on('change', function() {
          var startVal = parseInt(startHourItem.get(), 10);
          var endVal = parseInt(endHourItem.get(), 10);
          if (!isNaN(startVal) && !isNaN(endVal) && endVal <= startVal) {
            if (endVal > 0) {
              var nextStart = String(endVal - 1);
              if (String(startHourItem.get()) !== nextStart) {
                startHourItem.set(nextStart);
              }
            } else {
              if (String(startHourItem.get()) !== '0') startHourItem.set('0');
              if (String(endHourItem.get()) !== '1') endHourItem.set('1');
            }
          }
        });
      }
    } catch (e) {
      console.log("Error initializing settings validation: " + e);
    }

    var historyStr = clayConfig.meta.userData && clayConfig.meta.userData.historyStr;
    if (!historyStr) historyStr = localStorage.getItem("pushup_history");

    // ========================================================================
    // Full JSON Backup & File-Based Restore (always available, even on empty history)
    // ========================================================================
    try {
      var pendingBackup = null;
      var exportBtnJson = document.getElementById('btn-export-json');
      var copyBtnJson = document.getElementById('btn-copy-json');
      var exportStatusEl = document.getElementById('json-export-status');
      var exportBoxEl = document.getElementById('json-export-box');
      var exportAreaEl = document.getElementById('json-export-area');
      var closeExportBtn = document.getElementById('btn-close-json-export');
      var selectFileBtn = document.getElementById('btn-select-backup-file');
      var fileInputEl = document.getElementById('backup-file-input');
      var fileStatusEl = document.getElementById('backup-file-status');
      var restoreModeEl = document.getElementById('restore-mode-select');
      var applyRestoreBtn = document.getElementById('btn-apply-restore');

      function clampNum(val, min, max, fallback) {
        var n = typeof val === 'number' ? Math.round(val) : parseInt(val, 10);
        if (isNaN(n)) return fallback;
        if (n < min) return min;
        if (n > max) return max;
        return n;
      }

      function snapNum(val, step, min, max, fallback) {
        var n = clampNum(val, min, max, fallback);
        var s = Math.round((n - min) / step) * step + min;
        if (s < min) return min;
        if (s > max) return max;
        return s;
      }

      function setStatus(el, msg, type) {
        if (!el) return;
        el.style.display = 'block';
        el.innerText = msg;
        if (type === 'success') {
          el.style.background = '#e6f4ea';
          el.style.color = '#1e7e34';
          el.style.border = '1px solid #b7dfbf';
        } else if (type === 'error') {
          el.style.background = '#fdecea';
          el.style.color = '#b71c1c';
          el.style.border = '1px solid #f5c6cb';
        } else {
          el.style.background = '#f0f4f8';
          el.style.color = '#334155';
          el.style.border = '1px solid #cbd5e1';
        }
      }

      function readLiveSettings() {
        var fallback = (clayConfig.meta.userData && clayConfig.meta.userData.settings) || {};
        function getVal(key, def) {
          try {
            var item = clayConfig.getItemByMessageKey(key);
            if (item && typeof item.get === 'function') {
              return item.get();
            }
          } catch (err) {}
          return fallback[key] !== undefined ? fallback[key] : def;
        }
        var strictRaw = getVal('STRICT_MODE', false);
        var s = {
          LANGUAGE: clampNum(getVal('LANGUAGE', 0), 0, 1, 0),
          DAILY_GOAL: clampNum(getVal('DAILY_GOAL', 30), 5, 500, 30),
          STRICT_MODE: (strictRaw === true || strictRaw === 1 || strictRaw === '1' || strictRaw === 'true'),
          REMINDER_INTERVAL: snapNum(getVal('REMINDER_INTERVAL', 60), 15, 15, 240, 60),
          ACTIVE_START_HOUR: clampNum(getVal('ACTIVE_START_HOUR', 8), 0, 23, 8),
          ACTIVE_END_HOUR: clampNum(getVal('ACTIVE_END_HOUR', 20), 0, 23, 20),
          AUTO_DISMISS_DURATION: snapNum(getVal('AUTO_DISMISS_DURATION', 20), 5, 0, 120, 20),
          REMINDER_STYLE: clampNum(getVal('REMINDER_STYLE', 0), 0, 2, 0)
        };
        if (s.ACTIVE_START_HOUR >= s.ACTIVE_END_HOUR) {
          if (s.ACTIVE_START_HOUR < 23) {
            s.ACTIVE_END_HOUR = s.ACTIVE_START_HOUR + 1;
          } else {
            s.ACTIVE_START_HOUR = 22;
            s.ACTIVE_END_HOUR = 23;
          }
        }
        return s;
      }

      function isStrictInt(v) {
        return typeof v === 'number' && isFinite(v) && Math.floor(v) === v;
      }

      function buildCurrentBackupJson() {
        var histArr = [];
        try {
          var parsedHist = JSON.parse(historyStr || '[]');
          if (Array.isArray(parsedHist)) {
            for (var i = 0; i < parsedHist.length; i++) {
              var entry = parsedHist[i];
              if (entry && isStrictInt(entry.time) && entry.time > 0 && isStrictInt(entry.count) && entry.count > 0) {
                histArr.push([entry.time, entry.count]);
              }
            }
          }
        } catch (err) {}
        histArr.sort(function(a, b) { return a[0] - b[0]; });

        var payload = {
          version: 1,
          exportedAt: Math.floor(Date.now() / 1000),
          settings: readLiveSettings()
        };

        var cachedWs = clayConfig.meta.userData && clayConfig.meta.userData.watchState;
        if (cachedWs && typeof cachedWs === 'object') {
          payload.watchState = cachedWs;
        }

        payload.history = histArr;
        return JSON.stringify(payload, null, 2);
      }

      function showCopyBox(jsonText) {
        if (exportBoxEl && exportAreaEl) {
          exportAreaEl.value = jsonText;
          exportBoxEl.style.display = 'block';
          exportAreaEl.focus();
          exportAreaEl.select();
          try { exportAreaEl.setSelectionRange(0, jsonText.length); } catch (err) {}
        }
      }

      function validateBackupJson(rawText) {
        var trimmed = (rawText || '').trim();
        if (!trimmed || trimmed.charAt(0) !== '{') {
          return { ok: false, error: 'Invalid file format. Only Pebble Pushups JSON backup files (.json) are supported.' };
        }
        var obj;
        try {
          obj = JSON.parse(trimmed);
        } catch (err) {
          return { ok: false, error: 'Malformed JSON file: ' + err.message };
        }
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
          return { ok: false, error: 'Invalid backup: root JSON value must be an object.' };
        }
        if (obj.version !== 1) {
          return { ok: false, error: 'Unsupported backup version (expected version 1).' };
        }
        if (!Array.isArray(obj.history)) {
          return { ok: false, error: 'Invalid backup: missing "history" array.' };
        }

        var compactHistory = [];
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
          if (!isStrictInt(time) || time <= 0 || !isStrictInt(count) || count <= 0 || count > 10000) {
            return { ok: false, error: 'Invalid timestamp or pushup count at history index ' + i + '.' };
          }
          compactHistory.push([time, count]);
        }
        compactHistory.sort(function(a, b) { return a[0] - b[0]; });

        var norm = {
          version: 1,
          exportedAt: (isStrictInt(obj.exportedAt) && obj.exportedAt > 0) ? obj.exportedAt : Math.floor(Date.now() / 1000),
          history: compactHistory
        };

        var hasSettings = false;
        if (obj.settings !== undefined && obj.settings !== null) {
          if (typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
            return { ok: false, error: 'Invalid backup: "settings" must be an object.' };
          }
          norm.settings = obj.settings;
          hasSettings = true;
        }

        var hasWatchState = false;
        if (obj.watchState !== undefined && obj.watchState !== null) {
          if (typeof obj.watchState !== 'object' || Array.isArray(obj.watchState)) {
            return { ok: false, error: 'Invalid backup: "watchState" must be an object.' };
          }
          norm.watchState = obj.watchState;
          hasWatchState = true;
        }

        return {
          ok: true,
          backup: norm,
          count: compactHistory.length,
          hasSettings: hasSettings,
          hasWatchState: hasWatchState
        };
      }

      if (exportBtnJson) {
        exportBtnJson.addEventListener('click', function(ev) {
          ev.preventDefault();
          var jsonStr = buildCurrentBackupJson();
          var now = new Date();
          var pad = function(n) { return (n < 10 ? '0' : '') + n; };
          var filename = 'pushups-backup-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.json';
          try {
            var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function() {
              try { URL.revokeObjectURL(url); } catch (e2) {}
            }, 1000);
            setStatus(exportStatusEl, 'Download started: ' + filename + '. If your WebView blocks file downloads, tap "Copy JSON".', 'info');
          } catch (err) {
            setStatus(exportStatusEl, 'Download not supported in this WebView. Use the text box below to copy your JSON backup.', 'error');
            showCopyBox(jsonStr);
          }
        });
      }

      if (copyBtnJson) {
        copyBtnJson.addEventListener('click', function(ev) {
          ev.preventDefault();
          var jsonStr = buildCurrentBackupJson();
          showCopyBox(jsonStr);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(jsonStr).then(function() {
              setStatus(exportStatusEl, 'JSON backup copied to clipboard.', 'success');
            }, function() {
              setStatus(exportStatusEl, 'Select and copy the JSON backup text below.', 'info');
            });
          } else {
            setStatus(exportStatusEl, 'Select and copy the JSON backup text below.', 'info');
          }
        });
      }

      if (closeExportBtn) {
        closeExportBtn.addEventListener('click', function(ev) {
          ev.preventDefault();
          if (exportBoxEl) exportBoxEl.style.display = 'none';
        });
      }

      if (selectFileBtn && fileInputEl) {
        selectFileBtn.addEventListener('click', function(ev) {
          ev.preventDefault();
          fileInputEl.value = '';
          fileInputEl.click();
        });

        fileInputEl.addEventListener('change', function(ev) {
          var file = ev.target.files && ev.target.files[0];
          pendingBackup = null;
          if (applyRestoreBtn) {
            applyRestoreBtn.disabled = true;
            applyRestoreBtn.style.opacity = '0.5';
          }
          if (!file) return;

          if (file.size > 2 * 1024 * 1024) {
            setStatus(fileStatusEl, 'Error: File is too large (max. 2 MB allowed).', 'error');
            fileInputEl.value = '';
            return;
          }

          setStatus(fileStatusEl, 'Reading ' + file.name + '...', 'info');
          var reader = new FileReader();
          reader.onload = function(loadEvt) {
            var res = validateBackupJson(loadEvt.target.result);
            if (!res.ok) {
              pendingBackup = null;
              setStatus(fileStatusEl, 'Error: ' + res.error, 'error');
              return;
            }
            pendingBackup = res.backup;
            var parts = [res.count + ' session(s)'];
            parts.push(res.hasSettings ? 'settings included' : 'no settings');
            parts.push(res.hasWatchState ? 'watch state included' : 'no watch state');
            setStatus(fileStatusEl, 'Valid backup: ' + file.name + ' (' + parts.join(', ') + ').', 'success');
            if (applyRestoreBtn) {
              applyRestoreBtn.disabled = false;
              applyRestoreBtn.style.opacity = '1';
            }
          };
          reader.onerror = function() {
            pendingBackup = null;
            setStatus(fileStatusEl, 'Error reading the selected file.', 'error');
          };
          reader.readAsText(file);
        });
      }

      if (applyRestoreBtn) {
        applyRestoreBtn.addEventListener('click', function(ev) {
          ev.preventDefault();
          if (!pendingBackup) return;
          var mode = (restoreModeEl && restoreModeEl.value === 'replace') ? 'replace' : 'merge';
          if (mode === 'replace') {
            var confirmed = window.confirm(
              'Replace all existing workout history, settings, and watch state with this backup? This cannot be undone.'
            );
            if (!confirmed) return;
          }
          var payload = {
            __BACKUP_RESTORE__: true,
            mode: mode,
            backup: pendingBackup
          };
          var returnTo = window.returnTo || 'pebblejs://close#';
          window.location.href = returnTo + encodeURIComponent(JSON.stringify(payload));
        });
      }
    } catch (e) {
      console.log("Error initializing backup/restore UI: " + e);
    }

    if (!historyStr || historyStr === "[]") {
      var btn = document.getElementById('btn-export-csv');
      if (btn) btn.style.display = 'none';
      return;
    }

    try {
      var history = JSON.parse(historyStr);
      if (!history || history.length === 0) {
        var btn = document.getElementById('btn-export-csv');
        if (btn) btn.style.display = 'none';
        return;
      }

      // Group by date (YYYY-MM-DD) for charting
      var dailyTotals = {};
      for (var i = 0; i < history.length; i++) {
        var entry = history[i];
        var d = new Date(entry.time * 1000);
        var dateStr = d.getFullYear() + "-" + (d.getMonth()+1) + "-" + d.getDate();
        if (!dailyTotals[dateStr]) {
          dailyTotals[dateStr] = 0;
        }
        dailyTotals[dateStr] += entry.count;
      }

      var currentLabels = [];
      var currentValues = [];
      var activeTimeframe = null;
      var activeViewMode = null;

      function renderDashboard() {
        if (activeTimeframe === null) {
          try { activeTimeframe = localStorage.getItem('dashboard_timeframe') || '7'; } catch(e) { activeTimeframe = '7'; }
        }
        if (activeViewMode === null) {
          try { activeViewMode = localStorage.getItem('dashboard_view') || 'chart'; } catch(e) { activeViewMode = 'chart'; }
        }

        var timeframe = activeTimeframe;
        var viewMode = activeViewMode;

        var dates = [];
        var today = new Date();
        today.setHours(0, 0, 0, 0);

        if (timeframe !== 'all') {
          var limit = parseInt(timeframe, 10);
          for (var i = limit - 1; i >= 0; i--) {
            var d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
            var dateStr = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
            dates.push(dateStr);
          }
        } else {
          var firstDate = today;
          if (history.length > 0) {
            firstDate = new Date(history[0].time * 1000);
            firstDate.setHours(0, 0, 0, 0);
          }
          var daysDiff = Math.floor((today.getTime() - firstDate.getTime()) / (1000 * 60 * 60 * 24));
          if (daysDiff > 1825) daysDiff = 1825; 
          if (daysDiff < 0) daysDiff = 0;
          for (var i = daysDiff; i >= 0; i--) {
            var d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
            var dateStr = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
            dates.push(dateStr);
          }
        }

        currentLabels = [];
        currentValues = [];
        for (var j = 0; j < dates.length; j++) {
          var parts = dates[j].split("-");
          currentLabels.push(parts[2] + "." + parts[1] + ".");
          currentValues.push(dailyTotals[dates[j]] || 0);
        }

        var controlsHTML = '<div style="display:flex; justify-content:space-between; margin-bottom:10px;">' +
          '<select id="timeframe-select" style="flex:1; margin-right:10px; padding:5px; border-radius:4px; font-size:14px;">' +
            '<option value="7"' + (timeframe==='7'?' selected':'') + '>Last 7 Days</option>' +
            '<option value="30"' + (timeframe==='30'?' selected':'') + '>Last 30 Days</option>' +
            '<option value="365"' + (timeframe==='365'?' selected':'') + '>Last Year</option>' +
            '<option value="all"' + (timeframe==='all'?' selected':'') + '>All Time</option>' +
          '</select>' +
          '<select id="view-select" style="flex:1; padding:5px; border-radius:4px; font-size:14px;">' +
            '<option value="chart"' + (viewMode==='chart'?' selected':'') + '>Chart</option>' +
            '<option value="table"' + (viewMode==='table'?' selected':'') + '>Table</option>' +
          '</select>' +
        '</div>';

        var contentHTML = '';

        if (viewMode === 'chart') {
          var iframeHTML = '<!DOCTYPE html>' +
            '<html>' +
            '<head>' +
            '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">' +
            '<script src="https://cdn.jsdelivr.net/npm/chart.js"></' + 'script>' +
            '<style>' +
            '  body, html { margin:0; padding:0; background:transparent; overflow:hidden; font-family:sans-serif; }' +
            '  canvas { display:block; width:100%; height:180px; }' +
            '</style>' +
            '</head>' +
            '<body>' +
            '<canvas id="chart"></canvas>' +
            '<script>' +
            '  var chart;' +
            '  window.addEventListener("message", function(e) {' +
            '    if(e.data && e.data.type === "render") {' +
            '      if(chart) chart.destroy();' +
            '      var ctx = document.getElementById("chart").getContext("2d");' +
            '      chart = new Chart(ctx, {' +
            '        type: "bar",' +
            '        data: {' +
            '          labels: e.data.labels,' +
            '          datasets: [{' +
            '            label: "Pushups",' +
            '            data: e.data.values,' +
            '            backgroundColor: "#FF4700",' +
            '            borderRadius: 4' +
            '          }]' +
            '        },' +
            '        options: {' +
            '          responsive: true,' +
            '          maintainAspectRatio: false,' +
            '          plugins: { legend: { display: false } },' +
            '          scales: {' +
            '            y: { beginAtZero: true, ticks: { precision: 0 } },' +
            '            x: { grid: { display: false } }' +
            '          }' +
            '        }' +
            '      });' +
            '    }' +
            '  });' +
            '  window.parent.postMessage("chartReady", "*");' +
            '</' + 'script>' +
            '</body>' +
            '</html>';

          var encodedSrc = "data:text/html;charset=utf-8," + encodeURIComponent(iframeHTML.trim());
          contentHTML = '<iframe id="chart-iframe" src="' + encodedSrc + '" style="width:100%; height:180px; border:none; margin-bottom:10px;"></iframe>';
        } else {
          contentHTML = '<div style="max-height:180px; overflow-y:auto; border:1px solid #ccc; border-radius:4px; margin-bottom:10px;">' +
            '<table style="width:100%; border-collapse:collapse; font-size:14px; font-family:sans-serif;">' +
            '<thead style="background:#eee; position:sticky; top:0;"><tr><th style="padding:8px; text-align:left; border-bottom:1px solid #ccc;">Date</th><th style="padding:8px; text-align:right; border-bottom:1px solid #ccc;">Pushups</th></tr></thead>' +
            '<tbody>';
          
          for (var k = dates.length - 1; k >= 0; k--) {
            contentHTML += '<tr><td style="padding:8px; border-bottom:1px solid #eee;">' + currentLabels[k] + '</td><td style="padding:8px; text-align:right; border-bottom:1px solid #eee;">' + currentValues[k] + '</td></tr>';
          }
          contentHTML += '</tbody></table></div>';
        }

        var sum = 0;
        for (var s = 0; s < currentValues.length; s++) sum += currentValues[s];

        var summaryHTML = '<p style="font-size:12px; color:#666; text-align:center;">Total Pushups in Period: ' + sum + '</p>';

        $('#dashboard-chart').set('innerHTML', controlsHTML + contentHTML + summaryHTML);

        var tfSelect = document.getElementById('timeframe-select');
        if (tfSelect) {
          tfSelect.addEventListener('change', function(e) {
            activeTimeframe = e.target.value;
            try { localStorage.setItem('dashboard_timeframe', activeTimeframe); } catch(err) {}
            renderDashboard();
          });
        }
        var vwSelect = document.getElementById('view-select');
        if (vwSelect) {
          vwSelect.addEventListener('change', function(e) {
            activeViewMode = e.target.value;
            try { localStorage.setItem('dashboard_view', activeViewMode); } catch(err) {}
            renderDashboard();
          });
        }
      }

      if (!window.__dashboardMessageListenerAdded) {
        window.addEventListener('message', function(e) {
          if(e.data === 'chartReady') {
            var iframe = document.getElementById('chart-iframe');
            if(iframe && iframe.contentWindow) {
              iframe.contentWindow.postMessage({ type: 'render', labels: currentLabels, values: currentValues }, '*');
            }
          }
        });
        window.__dashboardMessageListenerAdded = true;
      }

      renderDashboard();

      // Setup Export CSV
      $('#btn-export-csv').on('click', function(e) {
        e.preventDefault();
        
        var rawCsvContent = "Date,Timestamp,Pushups\n";
        for (var n = 0; n < history.length; n++) {
          var row = history[n];
          var rd = new Date(row.time * 1000);
          rawCsvContent += rd.toISOString() + "," + row.time + "," + row.count + "\n";
        }
        
        // Hide the export button
        var exportBtn = document.getElementById('btn-export-csv');
        if (exportBtn) exportBtn.style.display = 'none';
        
        // Replace dashboard chart with textarea
        var exportHTML = '<div style="margin-bottom:10px;">' +
          '<p style="font-size:14px; font-weight:bold; margin-top:0;">CSV Export (Copy Text below)</p>' +
          '<textarea id="csv-export-area" style="width:100%; height:180px; font-family:monospace; font-size:12px; padding:5px; box-sizing:border-box;">' + rawCsvContent + '</textarea>' +
          '<div style="display:flex; justify-content:flex-end; margin-top:10px;">' +
            '<button class="btn" id="btn-close-export" style="padding:4px 15px; font-size:14px; background-color:#aaa; border:none; border-radius:4px; color:#fff;">Close</button>' +
          '</div>' +
        '</div>';
        
        $('#dashboard-chart').set('innerHTML', exportHTML);
        
        // Auto-select text in textarea
        var textArea = document.getElementById('csv-export-area');
        if (textArea) {
          textArea.focus();
          textArea.select();
          try { textArea.setSelectionRange(0, 99999); } catch(err) {}
        }
        
        // Handle close button
        $('#btn-close-export').on('click', function(ev) {
          ev.preventDefault();
          if (exportBtn) exportBtn.style.display = 'block';
          renderDashboard();
        });
      });

    } catch (e) {
      try {
        $('#dashboard-chart').set('innerHTML', '<div style="color:red; font-size:12px;">Error: ' + e.message + '</div>');
      } catch(e2) {}
      console.log("Error rendering dashboard: " + e);
    }
  });
};
