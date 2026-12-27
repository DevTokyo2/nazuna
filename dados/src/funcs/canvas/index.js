
import fs from 'fs';
import verificarAPI from '../API.js';
import criarPlay from './play.js';

const CONFIG_FILE = JSON.parse(
  fs.readFileSync(new URL('../../config.json', import.meta.url), 'utf8')
);

const cache = new Map();
const CACHE_TTL = 60 * 60 * 1000;
const CACHE_MAX = 100;
const REQUEST_TIMEOUT = 60000;
const CHUNK_IDLE_TIMEOUT = 15000;

function getCached(key) {
  const item = cache.get(key);

  if (!item) return null;

  if (Date.now() - item.ts > CACHE_TTL) {
    cache.delete(key);
    return null;
  }

  return item.val;
}

function setCache(key, val) {
  if (cache.size >= CACHE_MAX) {
    cache.delete(cache.keys().next().value);
  }

  cache.set(key, {
    val,
    ts: Date.now()
  });
}

async function lerCorpoComTimeout(res, controller, totalTimeoutMs, idleTimeoutMs) {
  if (!res.body) {
    return Buffer.from(await res.arrayBuffer());
  }

  const reader = res.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  const totalTimer = setTimeout(() => {
    controller.abort(new Error('Tempo limite total excedido ao baixar o corpo'));
  }, totalTimeoutMs);

  let idleTimer = null;

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);

    idleTimer = setTimeout(() => {
      controller.abort(new Error('Conexão travada durante o download do corpo'));
    }, idleTimeoutMs);
  };

  try {
    resetIdleTimer();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      if (value && value.byteLength > 0) {
        chunks.push(Buffer.from(value));
        totalBytes += value.byteLength;
        resetIdleTimer();
      }
    }

    return Buffer.concat(chunks, totalBytes);
  } finally {
    clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);

    try {
      reader.releaseLock();
    } catch {}
  }
}

async function gerarCanvas(rota, params) {
  const checkAPI = await verificarAPI();

  if (checkAPI !== true) {
    return { ok: false, msg: checkAPI };
  }

  const inicio = Date.now();

  try {
    const { apikey_vex, site_vex } = CONFIG_FILE;

    const url = new URL(`/api/canvas/${rota}`, site_vex);

    for (const [nome, valor] of Object.entries(params)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        url.searchParams.set(nome, String(valor));
      }
    }

    const cacheKey = `${rota}?${url.searchParams}`;
    const cached = getCached(cacheKey);

    if (cached) {
      return {
        ok: true,
        buffer: cached,
        cached: true
      };
    }

    url.searchParams.set('apikey', apikey_vex);

    const controller = new AbortController();

    const res = await fetch(url, {
      signal: controller.signal
    });

    const tipo = res.headers.get('content-type') || '';

    if (!res.ok || !tipo.startsWith('image/')) {
      const json = await res.json().catch(() => null);

      if (json) {
        const checkAfter = await verificarAPI(json);

        if (checkAfter !== true) {
          return {
            ok: false,
            msg: checkAfter
          };
        }
      }

      return {
        ok: false,
        msg: `❌ ${json?.message || `A API não retornou uma imagem (HTTP ${res.status}).`}`
      };
    }

    const buffer = await lerCorpoComTimeout(
      res,
      controller,
      REQUEST_TIMEOUT,
      CHUNK_IDLE_TIMEOUT
    );

    if (!buffer || buffer.length === 0) {
      return {
        ok: false,
        msg: '❌ A API retornou uma imagem vazia.'
      };
    }

    setCache(cacheKey, buffer);

    return {
      ok: true,
      buffer
    };
  } catch (err) {
    console.error('[CANVAS] Erro:', {
      rota,
      nome: err.name,
      mensagem: err.message,
      tempo: `${((Date.now() - inicio) / 1000).toFixed(2)}s`
    });

    if (
      err.name === 'AbortError' ||
      err.name === 'TimeoutError' ||
      err.name === 'Error' && /Tempo limite|Conexão travada/.test(err.message)
    ) {
      return {
        ok: false,
        msg: `❌ Tempo limite excedido ao gerar/baixar o canvas (${Math.round(REQUEST_TIMEOUT / 1000)}s).`
      };
    }

    return {
      ok: false,
      msg: `❌ Erro ao gerar o canvas: ${err.message}`
    };
  }
}

const canvas = {
  play: criarPlay(gerarCanvas)
};

export default canvas;
