(function () {
  var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

  function formatArg(val) {
    if (typeof val === 'string') return val;
    if (val instanceof Error) return val.stack || val.message;
    try {
      return JSON.stringify(val);
    } catch (_e) {
      return String(val);
    }
  }

  function safeClone(val) {
    try {
      return JSON.parse(JSON.stringify(val));
    } catch (_e) {
      return val;
    }
  }

  function syncQueryToUrl(urlStr, prevQuery, nextQuery) {
    try {
      var prevJson = JSON.stringify(prevQuery || {});
      var nextJson = JSON.stringify(nextQuery || {});
      if (prevJson === nextJson) return urlStr;
      var parsed = new URL(urlStr);
      parsed.search = '';
      if (nextQuery && typeof nextQuery === 'object') {
        Object.keys(nextQuery).forEach(function (k) {
          var v = nextQuery[k];
          if (v !== undefined && v !== null) {
            parsed.searchParams.set(k, String(v));
          }
        });
      }
      return parsed.href;
    } catch (_e) {
      return urlStr;
    }
  }

  function syncBodyJson(obj, prevBody, prevBodyJsonStr) {
    if (!obj || typeof obj !== 'object') return obj;
    var bodyChanged = obj.body !== prevBody;
    var nextBodyJsonStr =
      obj.bodyJson === undefined ? undefined : JSON.stringify(obj.bodyJson);
    var jsonChanged = nextBodyJsonStr !== prevBodyJsonStr;

    if (!bodyChanged && jsonChanged) {
      if (obj.bodyJson === undefined) {
        obj.body = undefined;
      } else {
        obj.body = nextBodyJsonStr;
      }
    }
    return obj;
  }

  async function executeScript(payload) {
    var logs = [];
    var sandboxConsole = {
      log: function () {
        logs.push({ level: 'log', text: Array.prototype.slice.call(arguments).map(formatArg).join(' ') });
      },
      info: function () {
        logs.push({ level: 'info', text: Array.prototype.slice.call(arguments).map(formatArg).join(' ') });
      },
      warn: function () {
        logs.push({ level: 'warn', text: Array.prototype.slice.call(arguments).map(formatArg).join(' ') });
      },
      error: function () {
        logs.push({ level: 'error', text: Array.prototype.slice.call(arguments).map(formatArg).join(' ') });
      },
    };

    try {
      var code = String((payload && payload.code) || '');
      if (payload.phase === 'request') {
        var reqClone = safeClone(payload.req || {});
        var origQuery = safeClone(reqClone.query || {});
        var origBody = reqClone.body;
        var origBodyJsonStr =
          reqClone.bodyJson === undefined ? undefined : JSON.stringify(reqClone.bodyJson);

        var fn = new AsyncFunction('req', 'console', code);
        var returned = await fn(reqClone, sandboxConsole);

        if (returned && typeof returned === 'object' && returned.mock && typeof returned.mock === 'object') {
          var mockOut = safeClone(returned.mock);
          if (mockOut.bodyJson !== undefined && mockOut.body === undefined) {
            mockOut.body = JSON.stringify(mockOut.bodyJson);
          }
          return { ok: true, mock: mockOut, logs: logs };
        }

        var finalReq =
          returned && typeof returned === 'object' ? returned : reqClone;
        finalReq.url = syncQueryToUrl(finalReq.url, origQuery, finalReq.query);
        syncBodyJson(finalReq, origBody, origBodyJsonStr);
        return { ok: true, req: safeClone(finalReq), logs: logs };
      }

      if (payload.phase === 'response') {
        var resClone = safeClone(payload.res || {});
        var reqReadonly = safeClone(payload.req || {});
        var origResBody = resClone.body;
        var origResBodyJsonStr =
          resClone.bodyJson === undefined ? undefined : JSON.stringify(resClone.bodyJson);

        var respFn = new AsyncFunction('res', 'req', 'console', code);
        var respReturned = await respFn(resClone, reqReadonly, sandboxConsole);

        var finalRes =
          respReturned && typeof respReturned === 'object' ? respReturned : resClone;
        syncBodyJson(finalRes, origResBody, origResBodyJsonStr);
        return { ok: true, res: safeClone(finalRes), logs: logs };
      }

      return { ok: false, logs: logs, error: 'Unknown script phase: ' + String(payload.phase) };
    } catch (err) {
      return {
        ok: false,
        logs: logs,
        error: err && err.message ? err.message : String(err),
      };
    }
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || data.type !== 'SANDBOX_EXEC') return;
    var requestId = data.requestId;
    executeScript(data.payload).then(function (result) {
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage(
          { type: 'SANDBOX_RESULT', requestId: requestId, result: result },
          '*',
        );
      }
    });
  });
})();
