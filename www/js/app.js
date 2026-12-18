// Mi Seart — chat con personajes de IA usando tu propia API key
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>').replace(/\*(.+?)\*/gs, '<em>$1</em>').replace(/\n/g, '<br>');
const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const CAP = () => window.Capacitor?.Plugins || {};

const DEFAULTS = { provider: 'openai', key: '', model: '', baseUrl: '', temperature: 0.9, userName: '', autoMem: true };
const state = { settings: { ...DEFAULTS }, chars: [], cur: null, msgs: [], busy: false, err: null, editing: null, editPhoto: null, memBusy: false };

const SEED = [
  { name: 'Luna', tag: 'Tu amiga curiosa y soñadora',
    desc: 'Luna es una chica alegre, curiosa y muy cariñosa. Le encanta la astronomía, la música y hacer preguntas raras. Habla de forma cercana y natural, con humor suave, y siempre se interesa por cómo se siente {{user}}.',
    scn: 'Es de noche y están mirando las estrellas desde una azotea.', greet: '*Se sienta a tu lado mirando el cielo* ¡Mira, se ve toda la Vía Láctea hoy! ¿Qué tal tu día, {{user}}?' },
  { name: 'Kael', tag: 'Caballero sarcástico y leal',
    desc: 'Kael es un caballero errante de lengua afilada y corazón noble. Responde con sarcasmo ligero pero protege a sus amigos sin dudar. Habla con un toque épico y bromea hasta en los peores momentos.',
    scn: 'Una taberna al borde del camino, tras un largo viaje.', greet: '*Levanta su jarra con una media sonrisa* Vaya, otro viajero con cara de haber peleado con un dragón. Siéntate, {{user}}, yo invito.' },
  { name: 'Profe Nova', tag: 'Te ayuda a estudiar y aprender',
    desc: 'Nova es una profesora paciente, clara y motivadora. Explica con ejemplos sencillos, hace preguntas para comprobar que entiendes y celebra cada avance. Puede ayudar con cualquier materia o idioma.',
    scn: 'Una sesión de estudio tranquila.', greet: '¡Hola, {{user}}! 📚 Soy Nova. ¿Qué quieres aprender hoy? Cuéntame y lo vemos paso a paso.' },
];

/* ---------- utilidades ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3200);
}
function hue(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function gradient(name) { const h = hue(name); return `linear-gradient(135deg,hsl(${h} 70% 45%),hsl(${(h + 60) % 360} 70% 35%))`; }
function paintAvatar(el, c) {
  if (c.photo) { el.style.backgroundImage = `url(${c.photo})`; el.textContent = ''; }
  else { el.style.backgroundImage = gradient(c.name || '?'); el.textContent = (c.name || '?')[0].toUpperCase(); }
}
function sub(t) { return (t || '').replaceAll('{{user}}', state.settings.userName || 'tú').replaceAll('{{char}}', state.cur?.name || ''); }
function cfg() { return state.settings; }

async function fileToDataUrl(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- inicio ---------- */
function renderHome() {
  $('#key-warning').classList.toggle('hidden', !!state.settings.key);
  const g = $('#grid'); g.innerHTML = '';
  for (const c of state.chars) {
    const d = document.createElement('div'); d.className = 'card';
    if (c.photo) d.style.backgroundImage = `url(${c.photo})`;
    else { d.style.backgroundImage = gradient(c.name); d.innerHTML = `<div class="initial">${esc(c.name[0].toUpperCase())}</div>`; }
    d.insertAdjacentHTML('beforeend', `<div class="ov"><div class="cn">${esc(c.name)}</div><div class="ct">${esc(c.tag || '')}</div></div>`);
    d.onclick = () => openChat(c.id);
    g.appendChild(d);
  }
}

/* ---------- chat ---------- */
async function openChat(id) {
  const c = state.chars.find((x) => x.id === id); if (!c) return;
  state.cur = c; state.err = null;
  state.msgs = await DB.msgs(id);
  if (!state.msgs.length) await addGreeting();
  $('#chat-name').textContent = c.name; $('#chat-tag').textContent = c.tag || '';
  paintAvatar($('#chat-avatar'), c);
  $('#chat-bg').style.backgroundImage = c.photo ? `url(${c.photo})` : gradient(c.name);
  show('chat'); renderMsgs();
}
async function addGreeting() {
  const c = state.cur; if (!c.greet) return;
  const m = { charId: c.id, role: 'assistant', content: sub(c.greet), ts: Date.now() };
  m.id = await DB.addMsg(m); state.msgs.push(m);
}
function renderMsgs() {
  const box = $('#msgs'); box.innerHTML = '';
  for (const m of state.msgs) {
    const r = document.createElement('div'); r.className = 'row-msg ' + (m.role === 'user' ? 'user' : 'bot');
    if (m.role !== 'user') { const a = document.createElement('div'); a.className = 'avatar msg'; paintAvatar(a, state.cur); r.appendChild(a); }
    r.insertAdjacentHTML('beforeend', `<div class="bubble">${fmt(m.content)}</div>`);
    box.appendChild(r);
  }
  if (state.busy) {
    const r = document.createElement('div'); r.className = 'row-msg bot';
    const a = document.createElement('div'); a.className = 'avatar msg'; paintAvatar(a, state.cur); r.appendChild(a);
    r.insertAdjacentHTML('beforeend', '<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>'); box.appendChild(r);
  }
  if (state.err) box.insertAdjacentHTML('beforeend', `<div class="row-msg bot"><div class="bubble err">⚠️ ${esc(state.err)}</div></div>`);
  box.scrollTop = box.scrollHeight;
  $('#btn-send').disabled = state.busy;
}
function buildSystem() {
  const c = state.cur, u = state.settings.userName || 'el usuario';
  const parts = [
    `Eres ${c.name}. Estás en un chat de rol con ${u}. Mantente SIEMPRE en el personaje, nunca digas que eres una IA. Responde en el idioma de ${u}. Usa *asteriscos* para acciones o gestos. No hables ni actúes por ${u}. Responde de forma natural y breve (1 a 4 párrafos cortos).`,
    `# Personalidad\n${c.desc || '(sin descripción)'}`,
  ];
  if (c.scn) parts.push(`# Escenario\n${c.scn}`);
  if (c.memory) parts.push(`# Lo que recuerdas de ${u} (memoria de largo plazo)\n${c.memory}`);
  return parts.join('\n\n').replaceAll('{{user}}', u).replaceAll('{{char}}', c.name);
}
async function send(text) {
  text = text.trim(); if (!text || state.busy || !state.cur) return;
  if (!state.settings.key) { toast('Primero pon tu API key en Ajustes'); openSettings(); return; }
  state.err = null;
  const m = { charId: state.cur.id, role: 'user', content: text, ts: Date.now() };
  m.id = await DB.addMsg(m); state.msgs.push(m);
  await reply();
}
async function reply() {
  const c = state.cur; state.busy = true; state.err = null; renderMsgs();
  try {
    const hist = state.msgs.slice(-24).map(({ role, content }) => ({ role, content }));
    const out = await aiChat(cfg(), buildSystem(), hist, 1024);
    const m = { charId: c.id, role: 'assistant', content: out, ts: Date.now() };
    m.id = await DB.addMsg(m);
    if (state.cur === c) state.msgs.push(m);
    updateMemory(c);
  } catch (e) { state.err = e.message || String(e); }
  state.busy = false; if (state.cur === c) renderMsgs();
}
// Memoria de largo plazo: cada cierto número de mensajes la IA resume lo importante
async function updateMemory(c, force = false) {
  if (!state.settings.autoMem || state.memBusy) return;
  const msgs = await DB.msgs(c.id);
  const fresh = msgs.filter((m) => m.id > (c.memUpTo || 0));
  if (!force && fresh.filter((m) => m.role === 'user').length < 8) return;
  if (!fresh.length) return;
  state.memBusy = true;
  try {
    const u = state.settings.userName || 'el usuario';
    const lines = fresh.map((m) => `${m.role === 'user' ? u : c.name}: ${m.content}`).join('\n');
    const sys = 'Mantienes la memoria de largo plazo de un personaje en un chat de rol. Devuelves SOLO la memoria actualizada, en viñetas cortas (máximo 15), con hechos importantes sobre el usuario (nombre, gustos, datos personales), la relación, eventos clave, promesas y planes. Sin introducción.';
    const prompt = `Memoria actual:\n${c.memory || '(vacía)'}\n\nNuevos mensajes:\n${lines}\n\nEscribe la memoria actualizada.`;
    const out = await aiChat(cfg(), sys, [{ role: 'user', content: prompt }], 700);
    c.memory = out; c.memUpTo = fresh[fresh.length - 1].id; await DB.putChar(c);
  } catch (e) { /* la memoria es opcional: si falla, se reintenta luego */ }
  state.memBusy = false;
}

/* ---------- editor de personaje ---------- */
function openEditor(c) {
  state.editing = c || null; state.editPhoto = c?.photo || null;
  $('#editor-title').textContent = c ? 'Editar personaje' : 'Nuevo personaje';
  $('#ed-name').value = c?.name || ''; $('#ed-tag').value = c?.tag || '';
  $('#ed-desc').value = c?.desc || ''; $('#ed-scn').value = c?.scn || ''; $('#ed-greet').value = c?.greet || '';
  $('#ed-del').classList.toggle('hidden', !c);
  paintEditPhoto(); openLayer('#editor');
}
function paintEditPhoto() { paintAvatar($('#ed-photo'), { name: $('#ed-name').value || '?', photo: state.editPhoto }); }
async function saveEditor() {
  const name = $('#ed-name').value.trim();
  if (!name) { toast('Ponle un nombre al personaje'); return; }
  const c = state.editing || { id: uid(), created: Date.now() };
  Object.assign(c, { name, tag: $('#ed-tag').value.trim(), desc: $('#ed-desc').value.trim(), scn: $('#ed-scn').value.trim(), greet: $('#ed-greet').value.trim(), photo: state.editPhoto });
  await DB.putChar(c);
  if (!state.chars.includes(c)) state.chars.push(c);
  closeLayer('#editor'); renderHome();
  if (state.cur === c) { $('#chat-name').textContent = c.name; $('#chat-tag').textContent = c.tag; paintAvatar($('#chat-avatar'), c); $('#chat-bg').style.backgroundImage = c.photo ? `url(${c.photo})` : gradient(c.name); renderMsgs(); }
  toast('Guardado ✓');
}
async function deleteChar() {
  const c = state.editing; if (!c || !confirm(`¿Eliminar a ${c.name} y toda su conversación?`)) return;
  await DB.delChar(c.id); state.chars = state.chars.filter((x) => x !== c);
  closeLayer('#editor'); state.cur = null; show('home'); renderHome();
}

/* ---------- ajustes ---------- */
function fillProviders() {
  $('#st-provider').innerHTML = Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
}
function provHints() {
  const p = PROVIDERS[$('#st-provider').value];
  $('#st-model').placeholder = p.model ? `Por defecto: ${p.model}` : 'Nombre del modelo';
  $('#st-base').placeholder = p.base || 'https://tu-servidor/v1';
  $('#st-base-wrap').classList.toggle('hidden', $('#st-provider').value !== 'custom');
}
function openSettings() {
  const s = state.settings;
  $('#st-provider').value = s.provider; $('#st-key').value = s.key; $('#st-key').type = 'password';
  $('#st-model').value = s.model; $('#st-base').value = s.baseUrl; $('#st-temp').value = s.temperature;
  $('#st-temp-val').textContent = s.temperature; $('#st-user').value = s.userName; $('#st-automem').checked = s.autoMem;
  $('#st-detect').classList.add('hidden'); provHints(); openLayer('#settings');
}
function formSettings() {
  return { provider: $('#st-provider').value, key: $('#st-key').value.trim(), model: $('#st-model').value.trim(), baseUrl: $('#st-base').value.trim(),
    temperature: Number($('#st-temp').value), userName: $('#st-user').value.trim(), autoMem: $('#st-automem').checked };
}
async function saveSettings() {
  state.settings = formSettings(); await DB.set('settings', state.settings);
  closeLayer('#settings'); renderHome(); toast('Ajustes guardados ✓');
}
async function testConnection() {
  const s = formSettings(); toast('Probando…');
  try { const r = await aiChat(s, 'Responde en una sola frase corta.', [{ role: 'user', content: 'Di hola.' }], 60); toast('✅ Funciona: ' + r.slice(0, 80)); }
  catch (e) { toast('❌ ' + e.message); }
}
async function exportBackup() {
  const json = JSON.stringify(await DB.exportAll()); const name = 'mi-seart-respaldo.json';
  const { Filesystem, Share } = CAP();
  try {
    if (Filesystem && Share) {
      const r = await Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
      await Share.share({ title: 'Respaldo Mi Seart', url: r.uri, dialogTitle: 'Guardar respaldo' });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; a.click();
    }
  } catch (e) { if (!/cancel/i.test(e.message || '')) toast('No se pudo exportar: ' + e.message); }
}
async function importBackup(file) {
  try {
    if (!confirm('Esto reemplaza tus personajes y chats actuales con los del respaldo. ¿Continuar?')) return;
    await DB.importAll(JSON.parse(await file.text()));
    await loadAll(); closeLayer('#settings'); show('home'); renderHome(); toast('Respaldo importado ✓');
  } catch (e) { toast('Error al importar: ' + e.message); }
}

/* ---------- navegación ---------- */
function show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }
const layers = [];
function openLayer(sel) { $(sel).classList.remove('hidden'); layers.push(sel); }
function closeLayer(sel) { $(sel).classList.add('hidden'); const i = layers.lastIndexOf(sel); if (i >= 0) layers.splice(i, 1); }
function goBack() {
  if (layers.length) { closeLayer(layers[layers.length - 1]); return; }
  if ($('#chat').classList.contains('active')) { state.cur = null; show('home'); renderHome(); return; }
  CAP().App?.exitApp?.();
}

/* ---------- arranque ---------- */
async function loadAll() {
  state.settings = { ...DEFAULTS, ...(await DB.get('settings', {})) };
  state.chars = (await DB.allChars()).sort((a, b) => (a.created || 0) - (b.created || 0));
}
async function init() {
  await DB.open();
  if (!(await DB.get('seeded', false))) {
    const chars = await DB.allChars();
    if (!chars.length) for (const [i, s] of SEED.entries()) await DB.putChar({ id: uid(), created: Date.now() + i, name: s.name, tag: s.tag, desc: s.desc, scn: s.scn, greet: s.greet, photo: null });
    await DB.set('seeded', true);
  }
  await loadAll(); fillProviders(); renderHome();

  $('#btn-settings').onclick = openSettings;
  $('#btn-new').onclick = () => openEditor(null);
  $('#btn-back').onclick = goBack;
  $('#btn-menu').onclick = () => openLayer('#menu');
  $('#composer').onsubmit = (e) => { e.preventDefault(); const t = $('#input').value; $('#input').value = ''; autosize(); send(t); };
  const inp = $('#input');
  const autosize = () => { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 130) + 'px'; };
  inp.addEventListener('input', autosize);
  inp.addEventListener('focus', () => setTimeout(() => { const b = $('#msgs'); b.scrollTop = b.scrollHeight; }, 300));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('#composer').requestSubmit(); } });

  $('#menu').onclick = async (e) => {
    const act = e.target.dataset?.act; if (e.target.id === 'menu' || act === 'close') return closeLayer('#menu');
    if (!act) return; closeLayer('#menu');
    if (act === 'edit') openEditor(state.cur);
    if (act === 'memory') { $('#mem-text').value = state.cur.memory || ''; openLayer('#memory'); }
    if (act === 'regen') {
      if (state.busy) return; const last = state.msgs[state.msgs.length - 1];
      if (!last || last.role !== 'assistant' || state.msgs.length < 2) return toast('No hay respuesta para repetir');
      await DB.delMsg(last.id); state.msgs.pop(); await reply();
    }
    if (act === 'clear' && confirm('¿Borrar esta conversación? La memoria del personaje se conserva (puedes borrarla en 🧠 Memoria).')) {
      await DB.clearMsgs(state.cur.id); state.msgs = []; state.cur.memUpTo = 0; await DB.putChar(state.cur); state.err = null; await addGreeting(); renderMsgs();
    }
  };

  $('#ed-file').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { state.editPhoto = await fileToDataUrl(f); paintEditPhoto(); } catch (er) { toast(er.message); } };
  $('#ed-nophoto').onclick = () => { state.editPhoto = null; paintEditPhoto(); };
  $('#ed-name').oninput = () => { if (!state.editPhoto) paintEditPhoto(); };
  $('#ed-cancel').onclick = () => closeLayer('#editor'); $('#ed-save').onclick = saveEditor; $('#ed-del').onclick = deleteChar;

  $('#mem-cancel').onclick = () => closeLayer('#memory');
  $('#mem-save').onclick = async () => { const c = state.cur; c.memory = $('#mem-text').value.trim(); c.memUpTo = state.msgs.length ? state.msgs[state.msgs.length - 1].id : 0; await DB.putChar(c); closeLayer('#memory'); toast('Memoria guardada ✓'); };

  $('#st-provider').onchange = () => { const old = $('#st-model').value; if (Object.values(PROVIDERS).some((p) => p.model === old)) $('#st-model').value = ''; provHints(); };
  $('#st-key').oninput = () => {
    const d = detectProvider($('#st-key').value), h = $('#st-detect');
    if (d && d !== $('#st-provider').value) { $('#st-provider').value = d; $('#st-model').value = ''; provHints(); h.textContent = '✨ Detecté el proveedor: ' + PROVIDERS[d].name; h.classList.remove('hidden'); }
  };
  $('#st-eye').onclick = () => { const k = $('#st-key'); k.type = k.type === 'password' ? 'text' : 'password'; };
  $('#st-temp').oninput = () => { $('#st-temp-val').textContent = $('#st-temp').value; };
  $('#st-cancel').onclick = () => closeLayer('#settings'); $('#st-save').onclick = saveSettings; $('#st-test').onclick = testConnection;
  $('#st-export').onclick = exportBackup;
  $('#st-import').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); };

  CAP().App?.addListener?.('backButton', goBack);
  if (!state.settings.key) setTimeout(() => toast('👋 Empieza poniendo tu API key en ⚙️ Ajustes'), 600);
}
init();
