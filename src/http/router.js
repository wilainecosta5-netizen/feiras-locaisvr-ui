const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const MAX_BODY_BYTES = 1024 * 1024;

function compilePattern(pattern) {
  if (!pattern || pattern === '*') {
    return { regex: /^.*$/, keys: [] };
  }
  const normalized = pattern === '/' ? '/' : pattern.replace(/\/+$/, '');
  const parts = normalized.split('/').filter(Boolean);
  const keys = [];
  const regexParts = parts.map((part) => {
    if (part.startsWith(':')) {
      keys.push(part.slice(1));
      return '([^/]+)';
    }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  const regex = new RegExp(`^/${regexParts.join('/')}/?$`);
  return { regex, keys };
}

function enhanceResponse(res) {
  if (res._enhanced) return res;
  res._enhanced = true;
  res._statusCode = res.statusCode || 200;

  res.status = (code) => {
    res._statusCode = code;
    res.statusCode = code;
    return res;
  };

  res.json = (payload) => {
    if (res.headersSent || res.writableEnded) return res;
    const body = JSON.stringify(payload);
    res.writeHead(res._statusCode || 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
    return res;
  };

  res.sendFile = (filePath) => {
    if (res.headersSent || res.writableEnded) return res;
    fs.readFile(filePath, (err, content) => {
      if (err) {
        if (err.code === 'ENOENT') {
          return res.status(404).json({ error: 'Arquivo não encontrado.' });
        }
        return res.status(500).json({ error: 'Erro ao ler arquivo.' });
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(res._statusCode || 200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': content.length,
      });
      res.end(content);
    });
    return res;
  };

  return res;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        const trimmed = req.body.trim();
        if (!trimmed) {
          req.body = {};
          return resolve(req.body);
        }
        try {
          req.body = JSON.parse(trimmed);
          return resolve(req.body);
        } catch (_) {
          const err = new Error('JSON inválido na requisição.');
          err.status = 400;
          return reject(err);
        }
      }
      if (Buffer.isBuffer(req.body)) {
        const trimmed = req.body.toString('utf8').trim();
        if (!trimmed) {
          req.body = {};
          return resolve(req.body);
        }
        try {
          req.body = JSON.parse(trimmed);
          return resolve(req.body);
        } catch (_) {
          const err = new Error('JSON inválido na requisição.');
          err.status = 400;
          return reject(err);
        }
      }
      return resolve(req.body);
    }
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      req.body = {};
      return resolve(req.body);
    }

    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const err = new Error('Corpo da requisição excede o limite permitido.');
        err.status = 413;
        req.destroy(err);
        return reject(err);
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        req.body = {};
        return resolve(req.body);
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        req.body = {};
        return resolve(req.body);
      }
      try {
        req.body = JSON.parse(raw);
        resolve(req.body);
      } catch (_) {
        const err = new Error('JSON inválido na requisição.');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(rootDir, urlPrefix = '/') {
  const resolvedRoot = path.resolve(rootDir);
  const cleanPrefix = urlPrefix === '/' ? '' : urlPrefix.replace(/\/+$/, '');

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    let relPath = req.path;
    if (cleanPrefix) {
      if (relPath !== cleanPrefix && !relPath.startsWith(`${cleanPrefix}/`)) {
        return next();
      }
      relPath = relPath.slice(cleanPrefix.length) || '/';
    }

    if (relPath === '/') relPath = '/index.html';
    let decoded;
    try {
      decoded = decodeURIComponent(relPath);
    } catch (_) {
      return next();
    }

    const targetPath = path.resolve(resolvedRoot, `.${decoded}`);
    if (!targetPath.startsWith(resolvedRoot + path.sep) && targetPath !== resolvedRoot) {
      return res.status(403).json({ error: 'Acesso negado.' });
    }

    fs.stat(targetPath, (err, stat) => {
      if (err || !stat.isFile()) return next();
      res.sendFile(targetPath);
    });
  };
}

function createRouter() {
  const stack = [];

  function addRoute(method, pattern, handlers) {
    const { regex, keys } = compilePattern(pattern);
    stack.push({ type: 'route', method, regex, keys, handlers: handlers.flat() });
  }

  function router(req, res, out) {
    runStack(stack, req, res, out);
  }

  router._isRouter = true;
  router._stack = stack;

  router.get = (pattern, ...handlers) => addRoute('GET', pattern, handlers);
  router.post = (pattern, ...handlers) => addRoute('POST', pattern, handlers);
  router.put = (pattern, ...handlers) => addRoute('PUT', pattern, handlers);
  router.patch = (pattern, ...handlers) => addRoute('PATCH', pattern, handlers);
  router.delete = (pattern, ...handlers) => addRoute('DELETE', pattern, handlers);

  router.use = (prefixOrFn, ...rest) => {
    if (typeof prefixOrFn === 'string') {
      const prefix = prefixOrFn === '/' ? '' : prefixOrFn.replace(/\/+$/, '');
      for (const fn of rest.flat()) {
        stack.push({ type: 'use', prefix, fn });
      }
    } else {
      for (const fn of [prefixOrFn, ...rest].flat()) {
        stack.push({ type: 'use', prefix: '', fn });
      }
    }
  };

  router.handler = () => async (req, res) => {
    enhanceResponse(res);
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    let pathname = parsedUrl.pathname;

    if (parsedUrl.searchParams.has('__path')) {
      const forwarded = String(parsedUrl.searchParams.get('__path') || '').replace(/^\/+/, '');
      parsedUrl.searchParams.delete('__path');
      if (pathname === '/api/index.js' || pathname === '/api/index' || pathname === '/api') {
        pathname = forwarded ? `/api/${forwarded}` : '/api';
      }
    } else if (pathname === '/api/index.js' || pathname === '/api/index') {
      const origHeader =
        req.headers['x-vercel-original-url'] ||
        req.headers['x-forwarded-uri'] ||
        req.headers['x-rewrite-url'];
      if (origHeader) {
        try {
          const origUrl = new URL(String(origHeader), 'http://localhost');
          if (origUrl.pathname.startsWith('/api')) {
            pathname = origUrl.pathname;
          }
        } catch (_) {}
      }
    }

    req.path = pathname;
    req.query = Object.fromEntries(parsedUrl.searchParams.entries());
    req.params = req.params || {};

    try {
      await readJsonBody(req);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }

    runStack(stack, req, res, (err) => {
      if (res.headersSent || res.writableEnded) return;
      if (err) {
        console.error(err);
        return res.status(err.status || 500).json({ error: err.message || 'Erro interno do servidor.' });
      }
      res.status(404).json({ error: 'Rota não encontrada.' });
    });
  };

  return router;
}

function runStack(stack, req, res, done) {
  let idx = 0;

  function next(err) {
    if (res.headersSent || res.writableEnded) return;
    if (err) return done(err);
    if (idx >= stack.length) return done();

    const layer = stack[idx++];
    if (layer.type === 'use') {
      if (layer.prefix) {
        if (req.path !== layer.prefix && !req.path.startsWith(`${layer.prefix}/`)) {
          return next();
        }
        const prevPath = req.path;
        req.path = prevPath.slice(layer.prefix.length) || '/';
        const restoreAndNext = (e) => {
          req.path = prevPath;
          next(e);
        };
        return invokeHandler(layer.fn, req, res, restoreAndNext);
      }
      return invokeHandler(layer.fn, req, res, next);
    }

    if (layer.method !== req.method) return next();
    const match = req.path.match(layer.regex);
    if (!match) return next();

    const params = {};
    layer.keys.forEach((k, i) => {
      params[k] = decodeURIComponent(match[i + 1]);
    });
    req.params = params;

    runHandlers(layer.handlers, req, res, next);
  }

  next();
}

function runHandlers(handlers, req, res, done) {
  let idx = 0;
  function next(err) {
    if (res.headersSent || res.writableEnded) return;
    if (err || idx >= handlers.length) return done(err);
    const fn = handlers[idx++];
    invokeHandler(fn, req, res, next);
  }
  next();
}

function invokeHandler(fn, req, res, next) {
  try {
    const result = fn(req, res, next);
    if (result && typeof result.then === 'function') {
      result.catch(next);
    }
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createRouter,
  serveStatic,
};
