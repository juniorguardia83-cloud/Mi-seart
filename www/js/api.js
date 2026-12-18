// Conexión con cualquier proveedor de IA usando la API key del usuario
const PROVIDERS = {
  openai:     { name: 'OpenAI (ChatGPT)',      type: 'openai',    base: 'https://api.openai.com/v1',        model: 'gpt-4o-mini' },
  anthropic:  { name: 'Anthropic (Claude)',    type: 'anthropic', base: 'https://api.anthropic.com/v1',     model: 'claude-haiku-5-5' },
  gemini:     { name: 'Google Gemini',         type: 'gemini',    base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' },
  openrouter: { name: 'OpenRouter (muchos modelos)', type: 'openai', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  deepseek:   { name: 'DeepSeek',              type: 'openai',    base: 'https://api.deepseek.com/v1',      model: 'deepseek-chat' },
  groq:       { name: 'Groq',                  type: 'openai',    base: 'https://api.groq.com/openai/v1',   model: 'llama-3.3-70b-versatile' },
  mistral:    { name: 'Mistral',               type: 'openai',    base: 'https://api.mistral.ai/v1',        model: 'mistral-small-latest' },
  xai:        { name: 'xAI (Grok)',            type: 'openai',    base: 'https://api.x.ai/v1',              model: 'grok-3-mini' },
  custom:     { name: 'Otro (compatible con OpenAI)', type: 'openai', base: '',                             model: '' },
};

// Adivina el proveedor por el formato de la key
function detectProvider(key) {
  key = (key || '').trim();
  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('xai-')) return 'xai';
  if (/^sk-[a-f0-9]{32}$/i.test(key)) return 'deepseek';
  if (key.startsWith('sk-proj-') || key.startsWith('sk-svcacct-') || key.startsWith('sk-admin-')) return 'openai';
  return null; // "sk-..." genérico es ambiguo (OpenAI, DeepSeek, otros): no se adivina
}

// Deja los mensajes alternados user/assistant empezando por user (lo exigen Claude y Gemini)
function normalize(messages) {
  const out = [];
  for (const m of messages) {
    if (!m.content || !m.content.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += '\n\n' + m.content;
    else out.push({ role: m.role, content: m.content });
  }
  if (out.length && out[0].role !== 'user') out.unshift({ role: 'user', content: '(inicio de la conversación)' });
  return out;
}

async function httpJson(url, headers, body) {
  const allHeaders = { 'Content-Type': 'application/json', ...headers };
  const native = window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.CapacitorHttp;
  let status, data;
  try {
    if (native) {
      const r = await native.request({ url, method: 'POST', headers: allHeaders, data: body, responseType: 'json', connectTimeout: 30000, readTimeout: 120000 });
      status = r.status; data = r.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) {} }
    } else {
      const res = await fetch(url, { method: 'POST', headers: allHeaders, body: JSON.stringify(body) });
      status = res.status;
      try { data = await res.json(); } catch (e) {}
    }
  } catch (e) {
    throw new Error('No se pudo conectar a ' + url + '. Revisa tu internet y la URL. (' + (e.message || e) + ')');
  }
  if (status < 200 || status >= 300) {
    const msg = data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : '') || ('Error HTTP ' + status);
    const hint = status === 401 || status === 403 ? ' — revisa que la API key y el proveedor sean los correctos.'
      : status === 404 || status === 405 ? ' — revisa el proveedor, el modelo y la URL base en Ajustes.' : '';
    throw new Error(`${msg} [HTTP ${status} en ${url}]${hint}`);
  }
  return data;
}

// cfg: {provider, key, model, baseUrl, temperature}
async function aiChat(cfg, system, history, maxTokens = 1024) {
  const prov = PROVIDERS[cfg.provider] || PROVIDERS.custom;
  const key = (cfg.key || '').trim();
  if (!key) throw new Error('Falta la API key. Ponla en Ajustes ⚙️.');
  const model = (cfg.model || prov.model || '').trim();
  if (!model) throw new Error('Falta el nombre del modelo en Ajustes.');
  // La URL base personalizada solo se usa con "Otro"; los demás proveedores usan su dirección oficial
  const base = ((cfg.provider === 'custom' ? (cfg.baseUrl || '').trim() : '') || prov.base).replace(/\/+$/, '');
  if (!base) throw new Error('Falta la URL base en Ajustes.');
  const temperature = Number(cfg.temperature ?? 0.9);
  const msgs = normalize(history);

  if (prov.type === 'anthropic') {
    const d = await httpJson(base + '/messages', {
      'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
    }, { model, max_tokens: maxTokens, system, messages: msgs, temperature: Math.min(temperature, 1) });
    const t = (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!t) throw new Error('La IA no devolvió texto.');
    return t.trim();
  }

  if (prov.type === 'gemini') {
    const d = await httpJson(`${base}/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key }, {
      systemInstruction: { parts: [{ text: system }] },
      contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { temperature: Math.min(temperature, 2), maxOutputTokens: maxTokens },
    });
    const t = (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    if (!t) throw new Error(d.promptFeedback?.blockReason ? 'Gemini bloqueó el mensaje (' + d.promptFeedback.blockReason + ').' : 'La IA no devolvió texto.');
    return t.trim();
  }

  // Compatible con OpenAI (OpenAI, OpenRouter, DeepSeek, Groq, Mistral, xAI, LM Studio, etc.)
  const headers = { Authorization: 'Bearer ' + key };
  const d = await httpJson(base + '/chat/completions', headers, {
    model, temperature, max_tokens: maxTokens,
    messages: [{ role: 'system', content: system }, ...msgs],
  });
  const t = d.choices?.[0]?.message?.content;
  if (!t) throw new Error('La IA no devolvió texto.');
  return String(t).trim();
}
