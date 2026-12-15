const DIAS       = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo'];
const DIAS_LABEL = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const API        = 'https://japozo.dev/app/api.php';
const HOLD_MS    = 700;

// ── CAMPOS FICHA (ampliar aquí para añadir campos futuros) ──
const CAMPOS_FICHA = [
  { key: 'nombre',  label: 'Nombre y apellidos' },
  { key: 'dni',     label: 'DNI' },
  { key: 'nss',     label: 'N.º Astursalud' },
  { key: 'tarjeta', label: 'Tarjeta ciudadana' },
];


// ── TEMA (claro/oscuro) ──
function temaActual() {
  const guardado = localStorage.getItem('pozoapp_theme');
  if (guardado === 'dark' || guardado === 'light') return guardado;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function aplicarIconoTema() {
  const esOscuro = temaActual() === 'dark';
  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (sun)  sun.style.display  = esOscuro ? 'none'  : 'block';
  if (moon) moon.style.display = esOscuro ? 'block' : 'none';
}

function aplicarThemeColorMeta() {
  const color = temaActual() === 'dark' ? '#1a1a2e' : '#f7f4ef';
  let meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

function toggleTheme() {
  const nuevo = temaActual() === 'dark' ? 'light' : 'dark';
  localStorage.setItem('pozoapp_theme', nuevo);
  document.documentElement.setAttribute('data-theme', nuevo);
  aplicarIconoTema();
  aplicarThemeColorMeta();
}

// ── AUTENTICACION ──
let APP_TOKEN = localStorage.getItem('pozoapp_token') || '';
let _tokenRefreshing = false;
let _tokenRefused = false;
let _tokenRefreshResolvers = [];

function pedirToken() {
  const t = prompt('Introduce la clave de acceso:');
  if (t) { APP_TOKEN = t; localStorage.setItem('pozoapp_token', t); }
  return !!t;
}

function authHeaders(extra = {}) {
  return { 'Content-Type': 'application/json', ...extra, 'X-App-Token': APP_TOKEN };
}

async function apiFetch(url, opts = {}) {
  if (_tokenRefused) throw new Error('No autorizado');
  if (_tokenRefreshing) {
    await new Promise(r => _tokenRefreshResolvers.push(r));
    if (_tokenRefused) throw new Error('No autorizado');
  }
  opts = { ...opts, headers: authHeaders(opts.headers) };
  const r = await fetch(url, opts);
  if (r.status === 401) {
    if (_tokenRefreshing) {
      await new Promise(r => _tokenRefreshResolvers.push(r));
      if (_tokenRefused) throw new Error('No autorizado');
      return apiFetch(url, opts);
    }
    _tokenRefreshing = true;
    localStorage.removeItem('pozoapp_token');
    APP_TOKEN = '';
    const ok = pedirToken();
    if (!ok) _tokenRefused = true;
    _tokenRefreshing = false;
    _tokenRefreshResolvers.splice(0).forEach(fn => fn());
    if (ok) return apiFetch(url, opts);
    throw new Error('No autorizado');
  }
  return r;
}

// ── SEMANA ISO (YYYY-Www) ──
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2,'0')}`;
}

function semanaActual() { return isoWeek(new Date()); }

// Primer lunes de una semana ISO
function lunesDeSemana(isoStr) {
  const [year, w] = isoStr.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1 + (w - 1) * 7);
  return monday;
}

function formatSemana(isoStr) {
  const lunes = lunesDeSemana(isoStr);
  const domingo = new Date(lunes);
  domingo.setUTCDate(lunes.getUTCDate() + 6);
  const fmt = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${fmt(lunes)} – ${fmt(domingo)}`;
}

function sumarSemanas(isoStr, n) {
  const lunes = lunesDeSemana(isoStr);
  lunes.setUTCDate(lunes.getUTCDate() + n * 7);
  return isoWeek(lunes);
}

function diaHoyIdx() {
  const d = new Date().getDay();
  return d === 0 ? 6 : d - 1;
}

// ── ESTADO ──
let semanaSeleccionada = semanaActual();
let menuActual = {};
let compra = { items: [] };
let nextItemId = 1;
const SUPERS = ['alimerka', 'mercadona', 'lidl'];

let checklist = { items: [] };
let nextCheckId = 1;
const CHECKLIST_CATS = ['camping', 'finSemana', 'vacaciones'];
const CHECKLIST_LABELS = { camping: 'Camping', finSemana: 'Fin de semana', vacaciones: 'Vacaciones' };
let pelis = { items: [] };
let tareas = { pendiente: [], eliminados: [] };
let recetario = { items: [] };
let recetaEditando = -1;
let recetaBackup = null;
let recetaExpandida = -1;

let restaurantes = { items: [] };
let nextRestId = 1;
let restEditando = -1;
let restBackup = null;
const REST_CATS = ['merendero', 'restaurante'];
const REST_LABELS = { merendero: 'Merenderos', restaurante: 'Restaurantes' };
const REST_VIEWS = { merendero: 'restMerendero', restaurante: 'restRestaurante' };

// ── NAVEGACIÓN ──
let vistaActual = 'home';

const BTN_VIEW_MAP = { menu: '.menu-btn', compra: '.compra-btn', pelis: '.pelis-btn', tareas: '.tareas-btn', datos: '.datos-btn', timers: '.timer-btn', checklist: '.checklist-btn', recetario: '.recetas-btn', restaurantes: '.rest-btn' };

function goTo(view) {
  if (vistaActual === 'datos' && view !== 'datos') {
    datosPlaintext = null;
    datosPinActual = '';
  }
  const fromHome = vistaActual === 'home' && view !== 'home';
  if (fromHome) {
    const btn = document.querySelector(BTN_VIEW_MAP[view]);
    if (btn) { animateButtonToHeader(btn, view); return; }
  }
  completeNavigation(view);
}

function completeNavigation(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(view).classList.add('active');
  window.scrollTo(0, 0);
  document.body.style.overflow = view === 'home' ? 'hidden' : '';
  if (view !== 'home' && vistaActual === 'home') {
    history.pushState({ view }, '', '');
  }
  vistaActual = view;
  actualizarHomeBadges();
  if (view === 'home') {
    document.querySelectorAll('.home-btn').forEach(b => { b.style.animation = 'none'; b.offsetHeight; b.style.animation = ''; });
  }
}

function animateButtonToHeader(btn, view) {
  const btnRect = btn.getBoundingClientRect();

  // Fase 1: desvanecer hermanos y logo
  const logo = document.querySelector('.home-topbar');
  logo.style.transition = 'opacity .2s ease';
  logo.style.opacity = '0';
  document.querySelectorAll('.home-btn').forEach(b => {
    if (b !== btn) {
      b.style.transition = 'opacity .2s ease';
      b.style.opacity = '0';
    }
  });

  // Crear clon fijo del botón pulsado
  const clone = btn.cloneNode(true);
  clone.className = 'home-btn btn-clone-animating';
  clone.style.cssText = `position:fixed;left:${btnRect.left}px;top:${btnRect.top}px;width:${btnRect.width}px;height:${btnRect.height}px;z-index:200;margin:0;pointer-events:none;opacity:1;animation:none;`;
  document.body.appendChild(clone);
  btn.style.opacity = '0';

  // Fase 2: tras fade de hermanos, subir el botón arriba
  setTimeout(() => {
    clone.style.transition = 'top .4s cubic-bezier(.4,0,.15,1), left .4s cubic-bezier(.4,0,.15,1), width .4s cubic-bezier(.4,0,.15,1), height .4s cubic-bezier(.4,0,.15,1), border-radius .4s ease, border-top-width .3s ease, padding .4s ease';
    clone.style.top = '0px';
    clone.style.left = '0px';
    clone.style.width = '100vw';
    clone.style.borderRadius = '0';
    clone.style.borderTopWidth = '0';
    clone.style.boxShadow = 'none';
  }, 180);

  // Fase 3: mostrar sección real, eliminar clon
  setTimeout(() => {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const targetView = document.getElementById(view);
    targetView.classList.add('active');
    targetView.querySelector('.inner-header').style.opacity = '0';

    // Fade clon → header real
    clone.style.transition = 'opacity .15s ease';
    clone.style.opacity = '0';

    setTimeout(() => {
      targetView.querySelector('.inner-header').style.transition = 'opacity .15s ease';
      targetView.querySelector('.inner-header').style.opacity = '1';
      setTimeout(() => {
        targetView.querySelector('.inner-header').style.transition = '';
        targetView.querySelector('.inner-header').style.opacity = '';
      }, 150);
    }, 80);

    // Contenido aparece desde abajo
    const content = targetView.querySelector('.scroll-content');
    if (content) {
      content.style.opacity = '0';
      content.style.transform = 'translateY(20px)';
      content.style.transition = 'opacity .25s ease, transform .25s ease';
      requestAnimationFrame(() => {
        content.style.opacity = '1';
        content.style.transform = 'translateY(0)';
      });
      setTimeout(() => { content.style.transition = ''; content.style.transform = ''; content.style.opacity = ''; }, 300);
    }

    setTimeout(() => {
      clone.remove();
      // Reset home elements
      logo.style.transition = ''; logo.style.opacity = '';
      document.querySelectorAll('.home-btn').forEach(b => { b.style.transition = ''; b.style.opacity = ''; });
      window.scrollTo(0, 0);
      document.body.style.overflow = '';
      if (vistaActual === 'home') history.pushState({ view }, '', '');
      vistaActual = view;
      actualizarHomeBadges();
    }, 200);
  }, 580);
}

window.addEventListener('popstate', () => {
  if (vistaActual !== 'home') {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('home').classList.add('active');
    document.body.style.overflow = 'hidden';
    vistaActual = 'home';
    actualizarHomeBadges();
    document.querySelectorAll('.home-btn').forEach(b => { b.style.animation = 'none'; b.offsetHeight; b.style.animation = ''; });
  }
});


const pozoAudio = new Audio('audio/pozo.mp3');
pozoAudio.preload = 'auto';

function pozoTap() {
  try { pozoAudio.currentTime = 0; pozoAudio.play(); } catch (e) {}
  toast('PozApp v1.9');
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function confetti(e) {
  const colors = ['#c84b31','#2d6a4f','#6c63ff','#e6a817','#0d9488','#ff6b6b','#ffd93d'];
  const x = e.clientX, y = e.clientY;
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-particle';
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    const size = 5 + Math.random() * 7;
    p.style.width = size + 'px';
    p.style.height = (Math.random() > 0.5 ? size : size * 0.5) + 'px';
    p.style.borderRadius = Math.random() > 0.4 ? '50%' : '2px';
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 120;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 60;
    const rot = Math.floor(Math.random() * 360);
    p.style.setProperty('--dx', dx + 'px');
    p.style.setProperty('--dy', dy + 'px');
    p.style.setProperty('--rot', rot + 'deg');
    p.style.animationDuration = (0.7 + Math.random() * 0.4) + 's';
    document.body.appendChild(p);
    p.addEventListener('animationend', () => p.remove());
  }
}


function bigConfetti(msg) {
  const colors = ['#c84b31','#2d6a4f','#6c63ff','#e6a817','#0d9488','#ff6b6b','#ffd93d'];
  const w = window.innerWidth, h = window.innerHeight;
  const origins = [
    [w * 0.5, h * 0.45],
    [w * 0.15, h * 0.2],
    [w * 0.85, h * 0.2],
    [w * 0.25, h * 0.7],
    [w * 0.75, h * 0.7]
  ];
  origins.forEach(([ox, oy]) => {
    for (let i = 0; i < 22; i++) {
      const p = document.createElement('div');
      p.className = 'confetti-particle';
      p.style.left = ox + 'px';
      p.style.top = oy + 'px';
      p.style.background = colors[Math.floor(Math.random() * colors.length)];
      const size = 8 + Math.random() * 8;
      p.style.width = size + 'px';
      p.style.height = (Math.random() > 0.5 ? size : size * 0.5) + 'px';
      p.style.borderRadius = Math.random() > 0.4 ? '50%' : '2px';
      const angle = Math.random() * Math.PI * 2;
      const speed = 100 + Math.random() * 150;
      p.style.setProperty('--dx', Math.cos(angle) * speed + 'px');
      p.style.setProperty('--dy', (Math.sin(angle) * speed - 80) + 'px');
      p.style.setProperty('--rot', Math.floor(Math.random() * 360) + 'deg');
      p.style.animationDuration = (1 + Math.random() * 0.5) + 's';
      document.body.appendChild(p);
      p.addEventListener('animationend', () => p.remove());
    }
  });
  const overlay = document.createElement('div');
  overlay.className = 'compra-done-overlay';
  overlay.innerHTML = `<span>${msg || '¡Compra completada!'}</span>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('animationend', () => overlay.remove());
}

let scrollStartY = null, wasScrolling = false;
(function initScrollGuard() {
  const sc = document.querySelector('#compra .scroll-content');
  if (!sc) return;
  sc.addEventListener('touchstart', e => { scrollStartY = e.touches[0].clientY; wasScrolling = false; }, { passive: true });
  sc.addEventListener('touchmove', e => { if (scrollStartY !== null && Math.abs(e.touches[0].clientY - scrollStartY) > 10) wasScrolling = true; }, { passive: true });
})();

function resizeFoto(file, maxSize = 96) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function cambiarFoto(fi) {
  const input = document.getElementById('fotoInput');
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast('Foto demasiado grande (máx 10 MB)');
      input.value = '';
      return;
    }
    datosPlaintext.fichas[fi].foto = await resizeFoto(file, 96);
    renderDatos();
    await guardarDatosApi();
    input.value = '';
  };
  input.click();
}

// ── API ──
async function cargarMenu(week) {
  try {
    const r = await apiFetch(`${API}?action=menu&week=${week}`);
    menuActual = await r.json();
  } catch(e) { menuActual = {}; }
  renderMenu();
}

let _ultimoCompraHash = null;

function _hashCompra(c) {
  const items = ((c && c.items) || []).slice().sort((a, b) => a.id - b.id);
  return JSON.stringify(items.map(x => [x.id, x.name, x.super, x.comprado ? 1 : 0]));
}

async function cargarCompra() {
  let data = null;
  try {
    const r = await apiFetch(`${API}?action=compra`);
    data = await r.json();
  } catch(e) {}
  let migrated = false;
  if (data && (Array.isArray(data.pendiente) || Array.isArray(data.eliminados))) {
    // Migración del formato viejo (arrays de strings) a items[].
    const items = [];
    (data.pendiente || []).forEach(n => items.push({ id: nextItemId++, name: n, super: 'general', comprado: false }));
    (data.eliminados || []).forEach(n => items.push({ id: nextItemId++, name: n, super: 'general', comprado: true }));
    compra = { items };
    migrated = true;
  } else if (data && Array.isArray(data.items)) {
    compra = { items: data.items };
    // Asegurar ids únicos
    compra.items.forEach(it => {
      if (typeof it.id !== 'number') it.id = nextItemId++;
      else if (it.id >= nextItemId) nextItemId = it.id + 1;
    });
  } else {
    compra = { items: [] };
  }
  if (migrated) {
    try { await guardarCompraApi(); } catch(e) {}
  }
  _ultimoCompraHash = _hashCompra(compra);
  renderCompra();
  actualizarHomeBadges();
}

async function guardarMenuApi() {
  await apiFetch(`${API}?action=menu&week=${semanaSeleccionada}`, {
    method: 'POST',
    body: JSON.stringify(menuActual)
  });
}

async function guardarCompraApi() {
  await apiFetch(`${API}?action=compra`, {
    method: 'POST',
    body: JSON.stringify(compra)
  });
  _ultimoCompraHash = _hashCompra(compra);
}

async function cargarPelis() {
  try { const r = await apiFetch(`${API}?action=pelis`); pelis = await r.json(); } catch(e) {}
  renderPelis();
  actualizarHomeBadges();
}

async function guardarPelisApi() {
  await apiFetch(`${API}?action=pelis`, { method: 'POST', body: JSON.stringify(pelis) });
}

async function cargarRecetario() {
  try { const r = await apiFetch(`${API}?action=recetario`); recetario = await r.json(); } catch(e) {}
  renderRecetario();
  actualizarHomeBadges();
}

async function guardarRecetarioApi() {
  await apiFetch(`${API}?action=recetario`, { method: 'POST', body: JSON.stringify(recetario) });
}

async function cargarTareas() {
  try { const r = await apiFetch(`${API}?action=tareas`); tareas = await r.json(); } catch(e) {}
  renderTareas();
  actualizarHomeBadges();
}

async function guardarTareasApi() {
  await apiFetch(`${API}?action=tareas`, { method: 'POST', body: JSON.stringify(tareas) });
}

// ── SEMANA ──
function cambiarSemana(n) {
  semanaSeleccionada = sumarSemanas(semanaSeleccionada, n);
  cargarMenu(semanaSeleccionada);
  actualizarHomeBadges();
}

function irSemanaActual() {
  semanaSeleccionada = semanaActual();
  cargarMenu(semanaSeleccionada);
  actualizarHomeBadges();
}

// ── MENÚ ──
function renderMenu() {
  const esEstaSemana = semanaSeleccionada === semanaActual();
  const hoy = diaHoyIdx();

  document.getElementById('semanaDisplay').textContent = formatSemana(semanaSeleccionada);

  const container = document.getElementById('diasList');
  container.innerHTML = '';

  DIAS.forEach((dia, i) => {
    const datos = menuActual[dia] || { comida: '', cena: '' };
    const esHoy = esEstaSemana && i === hoy;
    const card = document.createElement('div');
    card.className = 'dia-card' + (esHoy ? ' hoy' : '');
    card.innerHTML = `
      <div class="dia-nombre">
        ${DIAS_LABEL[i]}
        ${esHoy ? '<span class="hoy-pill">Hoy</span>' : ''}
      </div>
      <div>
        <div class="comida-row">
          <span class="comida-tipo">Comida</span>
          <input class="comida-input" data-dia="${dia}" data-tipo="comida" value="${escHtml(datos.comida||'')}" placeholder="¿Qué hay?" />
        </div>
        <div class="comida-row">
          <span class="comida-tipo">Cena</span>
          <input class="comida-input" data-dia="${dia}" data-tipo="cena" value="${escHtml(datos.cena||'')}" placeholder="¿Qué hay?" />
        </div>
      </div>`;
    container.appendChild(card);
    if (esHoy) setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
  });

  container.querySelectorAll('.comida-input').forEach(input => {
    input.addEventListener('input', e => {
      const { dia, tipo } = e.target.dataset;
      if (!menuActual[dia]) menuActual[dia] = { comida: '', cena: '' };
      menuActual[dia][tipo] = e.target.value;
    });
  });
}

async function guardarMenu() {
  await guardarMenuApi();
  actualizarHomeBadges();
  const btn = document.getElementById('saveMenuBtn');
  btn.classList.add('saved');
  setTimeout(() => btn.classList.remove('saved'), 1800);
}

async function limpiarMenu() {
  if (!confirm('¿Limpiar todos los campos de esta semana?')) return;
  DIAS.forEach(dia => { menuActual[dia] = { comida: '', cena: '' }; });
  renderMenu();
  await guardarMenuApi();
  toast('Menú limpiado ✓');
}

// ── BADGES ──
function actualizarHomeBadges() {
  const p = (compra.items || []).filter(it => !it.comprado).length;
  document.getElementById('homePendientes').textContent = p > 0 ? `${p}` : '';
  document.getElementById('homeSemana').textContent = '';
  const np = pelis.items?.length || 0;
  document.getElementById('homePelis').textContent = np > 0 ? `${np}` : '';
  const nt = tareas.pendiente?.length || 0;
  document.getElementById('homeTareas').textContent = nt > 0 ? `${nt}` : '';
  const el = document.getElementById('homeDatos');
  if (el) el.textContent = '';
  const ht = document.getElementById('homeTimers');
  if (ht) ht.textContent = (_timerActivo || _timers.some(t => !t.alarming)) ? '▶' : '';
  const hc = document.getElementById('homeChecklist');
  if (hc) {
    const nc = (checklist.items || []).filter(it => !it.hecho).length;
    hc.textContent = nc > 0 ? `${nc}` : '';
  }
  const hr = document.getElementById('homeRecetas');
  if (hr) {
    const nrec = recetario.items?.length || 0;
    hr.textContent = nrec > 0 ? `${nrec}` : '';
  }
  const hrest = document.getElementById('homeRestaurantes');
  if (hrest) {
    const nrest = restaurantes.items?.length || 0;
    hrest.textContent = nrest > 0 ? `${nrest}` : '';
  }
}

// ── COMPRA ──
function itemsForSuper(superId) {
  // Pendientes del super: los exclusivos de ese super + los generales.
  return (compra.items || []).filter(it => it.super === superId || it.super === 'general');
}

function renderCompra() {
  // Badge total = todos los pendientes (sin duplicar generales).
  const totalPend = (compra.items || []).filter(it => !it.comprado).length;
  document.getElementById('badgePendientes').textContent = totalPend > 0 ? `${totalPend}` : '';

  // Badges de cada super en la pantalla principal de compra.
  SUPERS.forEach(s => {
    const pend = itemsForSuper(s).filter(it => !it.comprado).length;
    const el = document.getElementById('badge' + s.charAt(0).toUpperCase() + s.slice(1));
    if (el) el.textContent = pend > 0 ? `${pend} pendiente${pend > 1 ? 's' : ''}` : '';
  });

  // Renderizar las 3 vistas de super.
  SUPERS.forEach(renderSuper);
  renderCompraGlobal();
}

function renderSuper(superId) {
  const all = itemsForSuper(superId);
  const pendiente  = all.filter(it => !it.comprado).slice().sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  const eliminados = all.filter(it =>  it.comprado).slice().sort((a, b) => (b.compradoAt || 0) - (a.compradoAt || 0));

  const cap = superId.charAt(0).toUpperCase() + superId.slice(1);
  const badgeHdr = document.getElementById('badgePendientes' + cap);
  if (badgeHdr) badgeHdr.textContent = pendiente.length > 0 ? `${pendiente.length}` : '';

  const lp = document.getElementById('listaPendiente_' + superId);
  const le = document.getElementById('listaEliminados_' + superId);
  if (!lp || !le) return;

  lp.innerHTML = pendiente.length === 0
    ? '<div class="empty-msg">La lista está vacía</div>'
    : pendiente.map(it => `
        <div class="item" data-id="${it.id}" onclick="eliminarItem(${it.id}, event)">
          <span class="item-check"></span>
          <span class="item-name">${escHtml(it.name)}</span>
          ${it.super !== 'general' ? `<span class="super-dot super-dot-${it.super}"></span>` : ''}
        </div>`).join('');

  le.innerHTML = eliminados.length === 0
    ? '<div class="empty-msg">Nada comprado aún</div>'
    : eliminados.map(it => `
        <div class="item eliminado" data-id="${it.id}">
          <span class="item-check">✓</span>
          <span class="item-name">${escHtml(it.name)}</span>
          ${it.super !== 'general' ? `<span class="super-dot super-dot-${it.super}"></span>` : ''}
          <span class="item-hint">mantén p. borrar</span>
        </div>`).join('');

  const view = document.getElementById('super' + cap);
  if (view) {
    if (pendiente.length > 8) view.classList.add('compact');
    else view.classList.remove('compact');
  }

  le.querySelectorAll('.item.eliminado').forEach(el => {
    let timer = null, fired = false;
    const id = parseInt(el.dataset.id);
    const start = () => { fired = false; el.classList.add('holding'); timer = setTimeout(() => { fired = true; borrarDefinitivo(id); }, HOLD_MS); };
    const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
    el.addEventListener('click', () => { if (!fired) recuperarItem(id); });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchcancel', cancel);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  });
}

function renderCompraGlobal() {
  const all = compra.items || [];
  const pendiente  = all.filter(it => !it.comprado).slice().sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  const eliminados = all.filter(it =>  it.comprado).slice().sort((a, b) => (b.compradoAt || 0) - (a.compradoAt || 0));

  const lp = document.getElementById('listaPendiente_global');
  const le = document.getElementById('listaEliminados_global');
  if (!lp || !le) return;

  lp.innerHTML = pendiente.length === 0
    ? '<div class="empty-msg">La lista está vacía</div>'
    : pendiente.map(it => `
        <div class="item" data-id="${it.id}" onclick="eliminarItem(${it.id}, event)">
          <span class="item-check"></span>
          <span class="item-name">${escHtml(it.name)}</span>
          ${it.super !== 'general' ? `<span class="super-dot super-dot-${it.super}"></span>` : ''}
        </div>`).join('');

  le.innerHTML = eliminados.length === 0
    ? '<div class="empty-msg">Nada comprado aún</div>'
    : eliminados.map(it => `
        <div class="item eliminado" data-id="${it.id}">
          <span class="item-check">✓</span>
          <span class="item-name">${escHtml(it.name)}</span>
          ${it.super !== 'general' ? `<span class="super-dot super-dot-${it.super}"></span>` : ''}
          <span class="item-hint">mantén p. borrar</span>
        </div>`).join('');

  const view = document.getElementById('compra');
  if (view) {
    if (pendiente.length > 8) view.classList.add('compact');
    else view.classList.remove('compact');
  }

  le.querySelectorAll('.item.eliminado').forEach(el => {
    let timer = null, fired = false;
    const id = parseInt(el.dataset.id);
    const start = () => { fired = false; el.classList.add('holding'); timer = setTimeout(() => { fired = true; borrarDefinitivo(id); }, HOLD_MS); };
    const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
    el.addEventListener('click', () => { if (!fired) recuperarItem(id); });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchcancel', cancel);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  });
}

async function anyadirItem() {
  const input = document.getElementById('nuevoItem');
  const sel   = document.getElementById('superSelect');
  const val   = input.value.trim();
  const sup   = sel ? sel.value : 'general';
  if (!val) return;

  const lower = val.toLowerCase();
  // Detectar duplicados:
  // - Si añades general → no debe existir ya en NINGÚN super (general ni exclusivo).
  // - Si añades a un super → no debe existir como general ni como exclusivo del mismo super.
  const dup = (compra.items || []).find(it => {
    if (it.name.toLowerCase() !== lower) return false;
    if (sup === 'general') return true;
    return it.super === 'general' || it.super === sup;
  });
  if (dup) {
    const dupSup = dup.super === 'general' ? 'general' : dup.super;
    toast(`"${dup.name}" ya está en la lista (${dupSup})`);
    return;
  }

  compra.items.push({ id: nextItemId++, name: val, super: sup, comprado: false });
  input.value = '';
  if (sel) sel.value = 'general';

  renderCompra();
  actualizarHomeBadges();
  await guardarCompraApi();
}

async function eliminarItem(id, e) {
  if (wasScrolling) { wasScrolling = false; return; }
  const it = (compra.items || []).find(x => x.id === id);
  if (!it) return;
  if (e) confetti(e);

  // Snapshot ANTES del cambio: pendientes por super
  const pendBefore = {};
  SUPERS.forEach(s => { pendBefore[s] = itemsForSuper(s).filter(x => !x.comprado).length; });

  it.comprado = true;
  it.compradoAt = Date.now();

  // Detectar transición >0 → 0 en cualquier super y disparar bigConfetti
  let algunoCompletado = false;
  SUPERS.forEach(s => {
    const after = itemsForSuper(s).filter(x => !x.comprado).length;
    if (pendBefore[s] > 0 && after === 0) {
      bigConfetti();
      algunoCompletado = true;
    }
  });

  // Final épico: si tras este cambio TODOS los supers están a 0 y al menos uno se acaba de completar
  const totalPend = compra.items.filter(x => !x.comprado).length;
  if (totalPend === 0 && algunoCompletado) {
    setTimeout(() => bigConfetti(), 600);
  }

  renderCompra();
  actualizarHomeBadges();
  await guardarCompraApi();
}

async function recuperarItem(id) {
  const it = (compra.items || []).find(x => x.id === id);
  if (!it) return;
  it.comprado = false;
  delete it.compradoAt;
  renderCompra();
  actualizarHomeBadges();
  await guardarCompraApi();
  toast(`"${it.name}" recuperado ✓`);
}

async function borrarDefinitivo(id) {
  const idx = (compra.items || []).findIndex(x => x.id === id);
  if (idx < 0) return;
  const it = compra.items[idx];

  if (!confirm(`¿Borrar "${it.name}" definitivamente?`)) return;

  compra.items.splice(idx, 1);
  renderCompra();
  actualizarHomeBadges();
  await guardarCompraApi();
  toast(`"${it.name}" borrado definitivamente`);
}

document.getElementById('nuevoItem').addEventListener('keydown', e => { if (e.key === 'Enter') anyadirItem(); });

(function() {
  const input = document.getElementById('nuevoItem');
  const box   = document.getElementById('compra-sugerencias');
  let _blockGhostClick = false;

  // Intercepta el "ghost click" que Android dispara tras el pointerdown sobre la sugerencia.
  // Sin esto, el click cae sobre los botones de super que quedan debajo del dropdown.
  document.addEventListener('click', function(e) {
    if (_blockGhostClick) {
      _blockGhostClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  function ocultarSug() { box.style.display = 'none'; box.innerHTML = ''; }

  input.addEventListener('input', function() {
    const val = this.value.trim();
    if (val.length < 3) { ocultarSug(); return; }
    const lower = val.toLowerCase();
    const matches = (compra.items || []).filter(it => it.name.toLowerCase().includes(lower)).slice(0, 8);
    if (!matches.length) { ocultarSug(); return; }
    box.innerHTML = matches.map(it => {
      const tagClass = it.comprado ? 'sug-tag-comprado' : 'sug-tag-pendiente';
      const tagText  = it.comprado ? 'comprado' : 'en lista';
      const name = it.name.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
      return `<div class="sug-item" data-id="${it.id}" data-name="${name}" data-comprado="${it.comprado}"><span>${it.name}</span><span class="sug-tag ${tagClass}">${tagText}</span></div>`;
    }).join('');
    box.style.display = 'block';
    box.querySelectorAll('.sug-item').forEach(el => {
      el.addEventListener('pointerdown', async function(e) {
        e.preventDefault();
        _blockGhostClick = true;
        const id = +this.dataset.id;
        input.value = '';
        ocultarSug();
        if (this.dataset.comprado === 'true') {
          await recuperarItem(id);
        } else {
          input.value = this.dataset.name;
          input.focus();
        }
      });
    });
  });

  input.addEventListener('blur', () => setTimeout(ocultarSug, 150));
})();

// ── SYNC COMPRA (polling ligero entre dispositivos) ──
let _compraPollTimer = null;

function _enPantallaCompra() {
  return vistaActual === 'compra' || (typeof vistaActual === 'string' && vistaActual.startsWith('super'));
}

async function pollCompra() {
  if (document.visibilityState !== 'visible') return;
  if (!_enPantallaCompra()) return;
  let remoto = null;
  try {
    const r = await apiFetch(`${API}?action=compra`);
    remoto = await r.json();
  } catch(e) { return; }
  if (!remoto || !Array.isArray(remoto.items)) return;
  const hashRemoto = _hashCompra(remoto);
  if (hashRemoto === _ultimoCompraHash) return;
  compra = { items: remoto.items };
  compra.items.forEach(it => {
    if (typeof it.id !== 'number') it.id = nextItemId++;
    else if (it.id >= nextItemId) nextItemId = it.id + 1;
  });
  _ultimoCompraHash = hashRemoto;
  renderCompra();
  actualizarHomeBadges();
}

function startCompraPolling() {
  if (_compraPollTimer) return;
  _compraPollTimer = setInterval(pollCompra, 3000);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') pollCompra();
});

// ── PELIS ──
let peliEditando = -1;
let peliBackup = null;

function renderPelis() {
  const list = document.getElementById('listaPelis');
  const items = pelis.items || [];
  document.getElementById('badgePelis').textContent = items.length > 0 ? items.length : '';
  if (items.length === 0) {
    list.innerHTML = '<div class="empty-msg">Sin pelis todavia</div>';
    return;
  }
  list.innerHTML = items.map((p, i) => {
    if (i === peliEditando) {
      return `<div class="item peli-editing">
        <div class="peli-edit-fields">
          <input class="compra-field peli-field" data-key="titulo" value="${escHtml(p.titulo)}" placeholder="Titulo..." />
          <div class="peli-edit-row">
            <input class="compra-field peli-field" data-key="nota" value="${escHtml(p.nota || '')}" placeholder="Nota" />
            <input class="compra-field peli-field" data-key="plataforma" value="${escHtml(p.plataforma || '')}" placeholder="Plataforma" />
          </div>
          <div class="peli-edit-actions">
            <button class="ficha-save-btn" style="background:#6c63ff" onclick="guardarPeli(${i})">Guardar</button>
            <button class="ficha-cancel-btn" onclick="cancelarEdicionPeli()">Cancelar</button>
          </div>
        </div>
      </div>`;
    }
    const badges = [
      p.plataforma ? `<span class="item-plat">${escHtml(p.plataforma)}</span>` : '',
      p.nota ? `<span class="item-nota">${escHtml(p.nota)}</span>` : ''
    ].filter(Boolean).join(' ');
    return `<div class="item peli-item">
      <div class="peli-top">
        <span class="item-name">${escHtml(p.titulo)}</span>
        <button class="ficha-edit-btn" onclick="editarPeli(${i})">&#9998;</button>
        <button class="ficha-del-btn" onclick="borrarPeli(${i})">&#10005;</button>
      </div>
      ${badges ? `<div class="peli-badges">${badges}</div>` : ''}
    </div>`;
  }).join('');
}

function editarPeli(i) {
  peliBackup = JSON.parse(JSON.stringify(pelis.items[i]));
  peliEditando = i;
  renderPelis();
}

async function guardarPeli(i) {
  const card = document.querySelectorAll('#listaPelis .item')[i];
  card.querySelectorAll('.peli-field').forEach(input => {
    pelis.items[i][input.dataset.key] = input.value.trim();
  });
  peliEditando = -1;
  peliBackup = null;
  renderPelis(); actualizarHomeBadges();
  await guardarPelisApi();
}

function cancelarEdicionPeli() {
  if (peliBackup !== null && peliEditando >= 0) {
    pelis.items[peliEditando] = peliBackup;
  }
  peliEditando = -1;
  peliBackup = null;
  renderPelis();
}

async function anyadirPeli() {
  const tInput = document.getElementById('nuevaPeli');
  const nInput = document.getElementById('nuevaNota');
  const pInput = document.getElementById('nuevaPlataforma');
  const titulo = tInput.value.trim();
  if (!titulo) return;
  pelis.items.push({ titulo, nota: nInput.value.trim(), plataforma: pInput.value.trim() });
  tInput.value = ''; nInput.value = ''; pInput.value = '';

  renderPelis(); actualizarHomeBadges();
  await guardarPelisApi();
}

async function borrarPeli(i) {
  const nombre = pelis.items[i].titulo;
  if (!confirm(`Borrar "${nombre}"?`)) return;
  pelis.items.splice(i, 1);
  if (peliEditando === i) { peliEditando = -1; peliBackup = null; }
  else if (peliEditando > i) peliEditando--;
  renderPelis(); actualizarHomeBadges();
  await guardarPelisApi();
  toast(`"${nombre}" borrado`);
}

document.getElementById('nuevaPeli').addEventListener('keydown', e => { if (e.key === 'Enter') anyadirPeli(); });

// ── RECETARIO ──
function renderRecetario() {
  const list = document.getElementById('listaRecetas');
  const items = recetario.items || [];
  const badge = document.getElementById('badgeRecetas');
  if (badge) badge.textContent = items.length > 0 ? items.length : '';
  if (!items.length) {
    list.innerHTML = '<div class="empty-msg">Sin recetas todavía</div>';
    return;
  }
  list.innerHTML = items.map((r, i) => {
    if (i === recetaEditando) {
      return `<div class="item peli-editing" style="border-color:var(--recetas)">
        <div class="peli-edit-fields">
          <input class="compra-field" data-rkey="nombre" value="${escHtml(r.nombre)}" placeholder="Nombre..." />
          <div><div class="receta-field-label">Ingredientes</div>
          <textarea class="receta-textarea" data-rkey="ingredientes">${escHtml(r.ingredientes)}</textarea></div>
          <div><div class="receta-field-label">Preparación</div>
          <textarea class="receta-textarea" data-rkey="preparacion">${escHtml(r.preparacion)}</textarea></div>
        </div>
        <div class="peli-edit-actions" style="margin-top:12px">
          <button class="add-btn receta-action-btn" style="background:var(--recetas);flex:1" onclick="guardarReceta(${i})">Guardar</button>
          <button class="add-btn receta-action-btn" style="background:var(--ink-soft);flex:1" onclick="cancelarReceta(${i})">Cancelar</button>
        </div>
      </div>`;
    }
    const expandida = i === recetaExpandida;
    const ingLines = (r.ingredientes || '').trim();
    const prepLines = (r.preparacion || '').trim();
    return `<div class="item peli-item receta-item${expandida ? ' receta-open' : ''}" onclick="toggleReceta(${i})">
      <div class="peli-top">
        <span class="item-name">${escHtml(r.nombre)}</span>
        <span class="receta-chevron">${expandida ? '▲' : '▼'}</span>
      </div>
      ${expandida ? `
      <div class="receta-detalle" onclick="event.stopPropagation()">
        ${ingLines ? `<div><div class="receta-section-title">Ingredientes</div><div class="receta-body">${escHtml(ingLines)}</div></div>` : ''}
        ${prepLines ? `<div><div class="receta-section-title">Preparación</div><div class="receta-body">${escHtml(prepLines)}</div></div>` : ''}
        <div class="receta-btns">
          <button class="receta-accion-btn" onclick="editarReceta(${i})" title="Editar">✏️ Editar</button>
          <button class="receta-accion-btn receta-accion-borrar" onclick="borrarReceta(${i})" title="Borrar">🗑 Borrar</button>
        </div>
      </div>` : ''}
    </div>`;
  }).join('');
}

function toggleReceta(i) {
  if (recetaEditando >= 0) return;
  recetaExpandida = recetaExpandida === i ? -1 : i;
  renderRecetario();
}

function editarReceta(i) {
  recetaBackup = JSON.parse(JSON.stringify(recetario.items[i]));
  recetaExpandida = -1;
  recetaEditando = i;
  renderRecetario();
}

async function guardarReceta(i) {
  const editCard = document.querySelector('#listaRecetas .peli-editing');
  if (editCard) {
    editCard.querySelectorAll('[data-rkey]').forEach(el => {
      recetario.items[i][el.dataset.rkey] = el.value.trim();
    });
  }
  recetaEditando = -1;
  recetaBackup = null;
  recetaExpandida = -1;
  renderRecetario(); actualizarHomeBadges();
  await guardarRecetarioApi();
}

function cancelarReceta(i) {
  if (recetaBackup !== null && recetaEditando >= 0) {
    recetario.items[recetaEditando] = recetaBackup;
  }
  recetaEditando = -1;
  recetaBackup = null;
  recetaExpandida = -1;
  renderRecetario();
}

async function anyadirReceta() {
  const nInput = document.getElementById('nuevaRecetaNombre');
  const nombre = nInput.value.trim();
  if (!nombre) { nInput.focus(); return; }
  const ingredientes = document.getElementById('nuevaRecetaIngredientes').value.trim();
  const preparacion = document.getElementById('nuevaRecetaPreparacion').value.trim();
  recetario.items.push({ nombre, ingredientes, preparacion });
  nInput.value = '';
  document.getElementById('nuevaRecetaIngredientes').value = '';
  document.getElementById('nuevaRecetaPreparacion').value = '';
  renderRecetario(); actualizarHomeBadges();
  await guardarRecetarioApi();
}

async function borrarReceta(i) {
  const nombre = recetario.items[i].nombre;
  if (!confirm(`¿Borrar "${nombre}"?`)) return;
  recetario.items.splice(i, 1);
  if (recetaEditando === i) { recetaEditando = -1; recetaBackup = null; }
  else if (recetaEditando > i) recetaEditando--;
  if (recetaExpandida === i) recetaExpandida = -1;
  else if (recetaExpandida > i) recetaExpandida--;
  renderRecetario(); actualizarHomeBadges();
  await guardarRecetarioApi();
  toast(`"${nombre}" borrado`);
}

document.getElementById('nuevaRecetaNombre').addEventListener('keydown', e => { if (e.key === 'Enter') anyadirReceta(); });

// ── TAREAS ──
function formatFecha(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function renderTareas() {
  const pend = tareas.pendiente || [];
  const elim = tareas.eliminados || [];
  document.getElementById('badgeTareas').textContent = pend.length > 0 ? pend.length : '';

  const lp = document.getElementById('listaTareasPend');
  const le = document.getElementById('listaTareasHechas');

  lp.innerHTML = pend.length === 0
    ? '<div class="empty-msg">Sin tareas pendientes</div>'
    : pend.map((t, i) => `
        <div class="item" onclick="completarTarea(${i}, event)">
          <span class="urgencia-dot urgencia-${t.urgencia || 'ninguna'}"></span>
          <span class="item-name">${escHtml(t.texto)}</span>
          ${t.fecha ? `<span class="item-fecha">${formatFecha(t.fecha)}</span>` : ''}
        </div>`).join('');

  le.innerHTML = elim.length === 0
    ? '<div class="empty-msg">Nada hecho aun</div>'
    : elim.map((t, i) => `
        <div class="item eliminado" data-idx="${i}">
          <span class="item-check">✓</span>
          <span class="item-name">${escHtml(t.texto)}</span>
          ${t.fecha ? `<span class="item-fecha">${formatFecha(t.fecha)}</span>` : ''}
          <span class="item-hint">manten p. borrar</span>
        </div>`).join('');

  le.querySelectorAll('.item.eliminado').forEach(el => {
    let timer = null, fired = false;
    const start = () => { fired = false; el.classList.add('holding'); timer = setTimeout(() => { fired = true; borrarTareaDefinitivo(parseInt(el.dataset.idx)); }, HOLD_MS); };
    const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
    el.addEventListener('click', () => { if (!fired) recuperarTarea(parseInt(el.dataset.idx)); });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchcancel', cancel);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  });
}

async function anyadirTarea() {
  const tInput = document.getElementById('nuevaTarea');
  const fInput = document.getElementById('nuevaFecha');
  const uSelect = document.getElementById('nuevaUrgencia');
  const texto = tInput.value.trim();
  if (!texto) return;
  tareas.pendiente.push({ texto, fecha: fInput.value, urgencia: uSelect.value });
  tInput.value = ''; fInput.value = ''; uSelect.value = 'ninguna';

  renderTareas(); actualizarHomeBadges();
  await guardarTareasApi();
}

async function completarTarea(i, e) {
  if (e) confetti(e);
  tareas.eliminados.unshift(tareas.pendiente.splice(i, 1)[0]);

  renderTareas(); actualizarHomeBadges();
  await guardarTareasApi();
}

async function recuperarTarea(i) {
  const t = tareas.eliminados.splice(i, 1)[0];
  tareas.pendiente.push(t);
  renderTareas(); actualizarHomeBadges();
  await guardarTareasApi();
  toast(`"${t.texto}" recuperado`);
}

async function borrarTareaDefinitivo(i) {
  const t = tareas.eliminados.splice(i, 1)[0];

  renderTareas(); actualizarHomeBadges();
  await guardarTareasApi();
  toast(`"${t.texto}" borrado definitivamente`);
}

document.getElementById('nuevaTarea').addEventListener('keydown', e => { if (e.key === 'Enter') anyadirTarea(); });

// ── DATOS PERSONALES (cifrado client-side) ──
let datosPlaintext = null;
let datosEnvelope = null;
let datosPinActual = '';
let pinBuffer = '';
let pinMode = 'unlock';
let pinFirst = '';
let fichaEditando = -1;
let fichaBackup = null;

// Crypto helpers
async function derivarClave(pin, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function cifrarDatos(pin, obj) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derivarClave(pin, salt);
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return {
    cifrado: btoa(String.fromCharCode(...new Uint8Array(cifrado))),
    salt: Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join(''),
    iv: Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join('')
  };
}

async function descifrarDatos(pin, envelope) {
  const salt = new Uint8Array(envelope.salt.match(/.{2}/g).map(h => parseInt(h, 16)));
  const iv = new Uint8Array(envelope.iv.match(/.{2}/g).map(h => parseInt(h, 16)));
  const cifrado = Uint8Array.from(atob(envelope.cifrado), c => c.charCodeAt(0));
  const key = await derivarClave(pin, salt);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cifrado);
  return JSON.parse(new TextDecoder().decode(decrypted));
}

// PIN UI
function pinActualizarDots() {
  const dots = document.querySelectorAll('#pinDots .pin-dot');
  dots.forEach((d, i) => d.classList.toggle('filled', i < pinBuffer.length));
}

function pinMostrarError(msg) {
  document.getElementById('pinError').textContent = msg;
  const dots = document.getElementById('pinDots');
  dots.classList.add('shake');
  setTimeout(() => dots.classList.remove('shake'), 400);
}

function pinReset() {
  pinBuffer = '';
  document.getElementById('pinError').textContent = '';
  pinActualizarDots();
}

function pinDigit(d) {
  if (pinBuffer.length >= 6) return;
  pinBuffer += d;

  pinActualizarDots();
  if (pinBuffer.length === 6) {
    setTimeout(() => pinSubmit(), 150);
  }
}

function pinBorrar() {
  if (pinBuffer.length === 0) return;
  pinBuffer = pinBuffer.slice(0, -1);
  pinActualizarDots();
  document.getElementById('pinError').textContent = '';
}

function pinCancelar() {
  document.getElementById('pinOverlay').style.display = 'none';
  pinReset();
}

async function pinSubmit() {
  if (pinMode === 'set') {
    pinFirst = pinBuffer;
    pinMode = 'confirm';
    document.getElementById('pinTitle').textContent = 'Confirma tu PIN';
    document.getElementById('pinSubtitle').textContent = '';
    pinReset();
  } else if (pinMode === 'confirm') {
    if (pinBuffer === pinFirst) {
      datosPinActual = pinBuffer;
      datosPlaintext = { fichas: [] };
      const envelope = await cifrarDatos(datosPinActual, datosPlaintext);
      await apiFetch(`${API}?action=datos`, { method: 'POST', body: JSON.stringify(envelope) });
      document.getElementById('pinOverlay').style.display = 'none';
      pinReset();
      goTo('datos');
      renderDatos();
    } else {
      pinMostrarError('Los PIN no coinciden');
      pinMode = 'set';
      document.getElementById('pinTitle').textContent = 'Crea un PIN de 6 dígitos';
      document.getElementById('pinSubtitle').textContent = 'Si lo olvidas, los datos no se pueden recuperar';
      pinFirst = '';
      setTimeout(() => pinReset(), 400);
    }
  } else {
    try {
      datosPlaintext = await descifrarDatos(pinBuffer, datosEnvelope);
      datosPinActual = pinBuffer;
      document.getElementById('pinOverlay').style.display = 'none';
      pinReset();
      goTo('datos');
      renderDatos();
    } catch (e) {
      pinMostrarError('PIN incorrecto');
      setTimeout(() => pinReset(), 400);
    }
  }
}

async function abrirDatos() {
  try {
    const r = await apiFetch(`${API}?action=datos`);
    const data = await r.json();
    if (data && data.cifrado) {
      datosEnvelope = data;
      pinMode = 'unlock';
      document.getElementById('pinTitle').textContent = 'Introduce tu PIN';
      document.getElementById('pinSubtitle').textContent = '';
    } else {
      datosEnvelope = null;
      pinMode = 'set';
      document.getElementById('pinTitle').textContent = 'Crea un PIN de 6 dígitos';
      document.getElementById('pinSubtitle').textContent = 'Si lo olvidas, los datos no se pueden recuperar';
    }
  } catch (e) {
    datosEnvelope = null;
    pinMode = 'set';
    document.getElementById('pinTitle').textContent = 'Crea un PIN de 6 dígitos';
    document.getElementById('pinSubtitle').textContent = 'Si lo olvidas, los datos no se pueden recuperar';
  }
  pinReset();
  document.getElementById('pinOverlay').style.display = '';
}

function cerrarDatos() {
  datosPlaintext = null;
  datosPinActual = '';
  goTo('home');
}

// Datos CRUD
function renderDatos() {
  if (!datosPlaintext) return;
  const fichas = datosPlaintext.fichas || [];
  const badge = document.getElementById('badgeDatos');
  badge.textContent = fichas.length > 0 ? fichas.length : '';
  const container = document.getElementById('listaFichas');
  if (fichas.length === 0) {
    container.innerHTML = '<div class="empty-msg">Sin fichas guardadas</div>';
    return;
  }
  container.innerHTML = fichas.map((ficha, fi) => {
    const editing = fi === fichaEditando;
    const fotoHtml = `<div class="ficha-foto" onclick="cambiarFoto(${fi})">${ficha.foto ? `<img src="${ficha.foto}" class="ficha-foto-img" />` : `<span class="ficha-foto-placeholder">\u{1F4F7}</span>`}</div>`;
    if (editing) {
      return `<div class="ficha-card ficha-editing">
        <div class="ficha-header">
          ${fotoHtml}
          <span class="ficha-nombre">${escHtml(ficha.nombre || 'Sin nombre')}</span>
        </div>
        ${CAMPOS_FICHA.map(c => `
          <div class="ficha-campo">
            <span class="ficha-label">${escHtml(c.label)}</span>
            <input class="ficha-input" data-fi="${fi}" data-key="${c.key}" value="${escHtml(ficha[c.key] || '')}" placeholder="..." />
          </div>`).join('')}
        <div class="ficha-actions">
          <button class="ficha-save-btn" onclick="guardarFicha(${fi})">Guardar</button>
          <button class="ficha-cancel-btn" onclick="cancelarEdicion()">Cancelar</button>
        </div>
      </div>`;
    }
    return `<div class="ficha-card">
      <div class="ficha-header">
        ${fotoHtml}
        <span class="ficha-nombre">${escHtml(ficha.nombre || 'Sin nombre')}</span>
        <button class="ficha-edit-btn" onclick="editarFicha(${fi})">&#9998;</button>
        <button class="ficha-del-btn" onclick="borrarFicha(${fi})">&#10005;</button>
      </div>
      ${CAMPOS_FICHA.map(c => `
        <div class="ficha-campo">
          <span class="ficha-label">${escHtml(c.label)}</span>
          <span class="ficha-value">${escHtml(ficha[c.key] || '\u2014')}</span>
        </div>`).join('')}
    </div>`;
  }).join('');

  if (fichaEditando >= 0) {
    container.querySelectorAll('.ficha-editing .ficha-input').forEach(input => {
      input.addEventListener('input', e => {
        if (e.target.dataset.key === 'nombre') {
          e.target.closest('.ficha-card').querySelector('.ficha-nombre').textContent = e.target.value || 'Sin nombre';
        }
      });
    });
  }
}

function editarFicha(fi) {
  fichaBackup = JSON.parse(JSON.stringify(datosPlaintext.fichas[fi]));
  fichaEditando = fi;
  renderDatos();
}

async function guardarFicha(fi) {
  const card = document.querySelectorAll('.ficha-card')[fi];
  card.querySelectorAll('.ficha-input').forEach(input => {
    datosPlaintext.fichas[fi][input.dataset.key] = input.value;
  });
  fichaEditando = -1;
  fichaBackup = null;

  renderDatos();
  await guardarDatosApi();
}

function cancelarEdicion() {
  if (fichaBackup !== null && fichaEditando >= 0) {
    datosPlaintext.fichas[fichaEditando] = fichaBackup;
  }
  fichaEditando = -1;
  fichaBackup = null;
  renderDatos();
}

async function anyadirFicha() {
  if (!datosPlaintext) return;
  const ficha = {};
  CAMPOS_FICHA.forEach(c => ficha[c.key] = '');
  datosPlaintext.fichas.push(ficha);
  fichaEditando = datosPlaintext.fichas.length - 1;
  fichaBackup = JSON.parse(JSON.stringify(ficha));

  renderDatos();
  await guardarDatosApi();
}

async function borrarFicha(idx) {
  if (!datosPlaintext) return;
  const nombre = datosPlaintext.fichas[idx].nombre || 'esta ficha';
  if (!confirm(`\u00BFBorrar "${nombre}"?`)) return;
  datosPlaintext.fichas.splice(idx, 1);
  if (fichaEditando === idx) { fichaEditando = -1; fichaBackup = null; }
  else if (fichaEditando > idx) fichaEditando--;

  renderDatos();
  await guardarDatosApi();
}

async function guardarDatosApi() {
  if (!datosPlaintext || !datosPinActual) return;
  const envelope = await cifrarDatos(datosPinActual, datosPlaintext);
  await apiFetch(`${API}?action=datos`, { method: 'POST', body: JSON.stringify(envelope) });
}

// ── TEMPORIZADORES ──
// ── Capacitor Local Notifications ──
const _notifOk = () => typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

async function _initNative() {
  if (!_notifOk()) return;
  // Status bar oscura para coincidir con el tema de la app
  try {
    const { StatusBar } = Capacitor.Plugins;
    await StatusBar.setBackgroundColor({ color: '#1a1a2e' });
    await StatusBar.setStyle({ style: 'DARK' });
  } catch(e) {}
  // Notificaciones
  try {
    const { LocalNotifications } = Capacitor.Plugins;
    const p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') await LocalNotifications.requestPermissions();
    await LocalNotifications.createChannel({
      id: 'timer_alarm_v3',
      name: 'Alarma Timer',
      importance: 5,
      sound: 'alarm',
      vibration: false,
      visibility: 1
    });
  } catch(e) {}
}

async function _requestNotifPermission() {
  // Mantenido por compatibilidad, ahora gestionado en _initNative
}

// Programa la notificación al INICIAR el timer — Android la entrega aunque la app esté cerrada
async function _scheduleTimerNotif(label, endMs, notifId = 1) {
  if (!_notifOk()) return;
  try {
    const { LocalNotifications } = Capacitor.Plugins;
    await LocalNotifications.cancel({ notifications: [{ id: notifId }] });
    await LocalNotifications.schedule({ notifications: [{
      id: notifId,
      title: 'PozApp',
      body: label + ' completado',
      schedule: { at: new Date(endMs), allowWhileIdle: true },
      sound: 'alarm',
      channelId: 'timer_alarm_v3',
      smallIcon: 'ic_launcher'
    }]});
  } catch(e) {}
}

async function _cancelNotif(notifId = 1) {
  if (!_notifOk()) return;
  try { await Capacitor.Plugins.LocalNotifications.cancel({ notifications: [{ id: notifId }] }); } catch(e) {}
}

let _timerActivo = false;
let _timerInterval = null;
let _timerPausado = false;
let _timerConfig = null;   // { type, totalSecs, endTime, remaining, rounds, currentRound, phase, workSecs, restSecs }
let _timers = [];          // timers simples múltiples: [{ id, label, totalSecs, remaining, endTime, paused, alarming }]
let _timerNextId = 100;    // IDs de notificación para timers simples
function _requestWakeLock() {
  try { if (_notifOk()) Capacitor.Plugins.CapacitorKeepAwake.keepAwake(); } catch(e) {}
}

function _releaseWakeLock() {
  try { if (_notifOk()) Capacitor.Plugins.CapacitorKeepAwake.allowSleep(); } catch(e) {}
}
function _releaseWakeLockIfIdle() {
  if (_timers.length === 0 && !_timerActivo) _releaseWakeLock();
}
function _clearComplexTimerInterval() {
  if (_timers.length === 0) clearInterval(_timerInterval);
}
// ── Sonidos intercambiables ──
// Para cambiar sonidos, sustituir los mp3 en audio/
//   audio/beep.mp3       → fin de timer simple
//   audio/alarm.mp3      → fin de todas las rondas (tabata/rehab) y fin de timer simple
//   audio/countdown.mp3  → se reproduce UNA vez al inicio de la cuenta atrás (5s)
//   audio/work-end.mp3   → fin de ejercicio (pasa a descanso)
//   audio/rest-end.mp3   → fin de descanso (pasa a ejercicio)
const _sndBeep      = new Audio('audio/beep.mp3');
const _sndAlarm     = new Audio('audio/alarm.mp3');
const _sndCountdown = new Audio('audio/countdown.mp3');
const _sndWorkEnd   = new Audio('audio/work-end.mp3');
const _sndRestEnd   = new Audio('audio/rest-end.mp3');
const _sndDescanso  = new Audio('audio/descanso.mp3');
[_sndBeep, _sndAlarm, _sndCountdown, _sndWorkEnd, _sndRestEnd, _sndDescanso].forEach(a => { a.preload = 'auto'; });

function _playAudio(audio) {
  try { audio.currentTime = 0; audio.play().catch(() => {}); } catch(e) {}
}

function _playAlarm()     { _sndAlarm.loop = true; _sndAlarm.volume = 1; _sndAlarm.currentTime = 0; _sndAlarm.play().catch(() => {}); }
function _stopAlarm()     { try { _sndAlarm.pause(); _sndAlarm.volume = 0; _sndAlarm.currentTime = 0; } catch(e) {} }
function _playBeep()      { _playAudio(_sndBeep); }
function _playCountdown() { _playAudio(_sndCountdown); }
function _playWorkEnd()   { _playAudio(_sndWorkEnd); }
function _playRestEnd()   { _playAudio(_sndRestEnd); }
function _playDescanso()  { _playAudio(_sndDescanso); }

function _fmtTime(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function _fmtTimeHMS(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

const COUNTDOWN_SECS = 5;

function iniciarTimer(type, totalSecs, nombre) {
  try { [_sndBeep, _sndAlarm, _sndCountdown, _sndWorkEnd, _sndRestEnd, _sndDescanso].forEach(a => a.load()); } catch(e) {}

  if (type === 'simple') {
    const label = (nombre && nombre.trim()) ? nombre.trim() : (totalSecs >= 60 ? (totalSecs / 60) + ' min' : totalSecs + 's');
    const notifId = _timerNextId++;
    const t = { id: notifId, label, totalSecs, remaining: totalSecs, endTime: Date.now() + totalSecs * 1000, paused: false, alarming: false };
    _timers.push(t);
    _scheduleTimerNotif(label, t.endTime, notifId);
    _requestWakeLock();
    _startTick();
    _renderSimpleTimers();
    actualizarHomeBadges();
    return;
  }

  if (type === 'tabata') {
    _timerConfig = { type: 'interval', isTabata: true, superDescansoSecs: 60, label: 'Tabata', rounds: 8, currentRound: 1, phase: 'countdown', workSecs: 20, restSecs: 10, totalSecs: COUNTDOWN_SECS, remaining: COUNTDOWN_SECS, endTime: Date.now() + COUNTDOWN_SECS * 1000 };
  } else if (type === 'comida') {
    _timerConfig = { type: 'stopwatch', label: 'Comida', elapsed: 0, startTime: Date.now(), beepFired: false };
  }
  _timerActivo = true;
  _timerPausado = false;
  _requestWakeLock();
  _mostrarTimerUI();
  if (_timerConfig.phase === 'countdown') _playCountdown();
  _startTick();
  actualizarHomeBadges();
}

function abrirPomodoroConfig() {
  document.getElementById('timerPresets').style.display = 'none';
  document.getElementById('pomodoroConfig').style.display = '';
  document.getElementById('pomoWork').focus();
}

function cerrarPomodoroConfig() {
  document.getElementById('pomodoroConfig').style.display = 'none';
  document.getElementById('timerPresets').style.display = '';
}

function iniciarPomodoro() {
  const wInput = document.getElementById('pomoWork');
  const rInput = document.getElementById('pomoRest');
  const w = parseInt(wInput.value);
  const r = parseInt(rInput.value);
  if (!w || w < 1 || !r || r < 1) { toast('Introduce tiempos válidos'); return; }
  try { [_sndBeep, _sndAlarm, _sndCountdown, _sndWorkEnd, _sndRestEnd, _sndDescanso].forEach(a => a.load()); } catch(e) {}
  _timerConfig = { type: 'interval', isPomo: true, label: 'Pomodoro ' + w + '/' + r, rounds: Infinity, currentRound: 1, phase: 'countdown', workSecs: w * 60, restSecs: r * 60, totalSecs: COUNTDOWN_SECS, remaining: COUNTDOWN_SECS, endTime: Date.now() + COUNTDOWN_SECS * 1000 };
  _timerActivo = true;
  _timerPausado = false;
  _requestWakeLock();
  // Pomodoro: sin notificación
  document.getElementById('pomodoroConfig').style.display = 'none';
  _mostrarTimerUI();
  _playCountdown();
  _startTick();
  actualizarHomeBadges();
  wInput.value = '';
  rInput.value = '';
}

function abrirIntervalosConfig() {
  document.getElementById('timerPresets').style.display = 'none';
  document.getElementById('intervalosConfig').style.display = '';
  document.getElementById('intEjercicio').focus();
}

function cerrarIntervalosConfig() {
  document.getElementById('intervalosConfig').style.display = 'none';
  document.getElementById('timerPresets').style.display = '';
}

function iniciarIntervalos() {
  const ej  = parseInt(document.getElementById('intEjercicio').value);
  const des = parseInt(document.getElementById('intDescanso').value);
  const ron = parseInt(document.getElementById('intRondas').value);
  const sup = parseInt(document.getElementById('intSuperDescanso').value);
  if (!ej || ej < 1 || !des || des < 1 || !ron || ron < 1 || !sup || sup < 1) { toast('Introduce todos los valores'); return; }
  try { [_sndBeep, _sndAlarm, _sndCountdown, _sndWorkEnd, _sndRestEnd, _sndDescanso].forEach(a => a.load()); } catch(e) {}
  _timerConfig = {
    type: 'interval',
    label: 'Intervalos ' + ej + 's/' + des + 's ×' + ron,
    rounds: ron, currentRound: 1,
    phase: 'countdown',
    workSecs: ej, restSecs: des,
    superDescansoSecs: sup,
    totalSecs: COUNTDOWN_SECS, remaining: COUNTDOWN_SECS,
    endTime: Date.now() + COUNTDOWN_SECS * 1000
  };
  _timerActivo = true;
  _timerPausado = false;
  _requestWakeLock();
  document.getElementById('intervalosConfig').style.display = 'none';
  _mostrarTimerUI();
  _playCountdown();
  _startTick();
  actualizarHomeBadges();
  ['intEjercicio','intDescanso','intRondas','intSuperDescanso'].forEach(id => { document.getElementById(id).value = ''; });
}

function iniciarTimerCustom() {
  const input = document.getElementById('timerCustomMin');
  const nameInput = document.getElementById('timerCustomName');
  const mins = parseInt(input.value);
  if (!mins || mins < 1) { toast('Introduce minutos válidos'); return; }
  iniciarTimer('simple', mins * 60, nameInput ? nameInput.value : '');
  input.value = '';
  if (nameInput) nameInput.value = '';
}

function iniciarTimerPreset(secs) {
  const nameInput = document.getElementById('timerCustomName');
  const nombre = nameInput ? nameInput.value.trim() : '';
  iniciarTimer('simple', secs, nombre);
  if (nameInput) nameInput.value = '';
}

function _mostrarTimerUI() {
  document.getElementById('timerPresets').style.display = 'none';
  document.getElementById('timerDisplay').style.display = '';
  _renderTimer();
}

function toggleTimerLandscape() {
  const display = document.getElementById('timerDisplay');
  const btn = document.getElementById('timerLandscapeBtn');
  const isLandscape = display.classList.toggle('landscape-mode');
  btn.textContent = isLandscape ? '✕' : '⛶';
  if (isLandscape) {
    try { Capacitor.Plugins.ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {}); } catch(e) {}
  } else {
    _unlockOrientation();
  }
}

function _unlockOrientation() {
  try { Capacitor.Plugins.ScreenOrientation.unlock().catch(() => {}); } catch(e) {}
}

function _ocultarTimerUI() {
  document.getElementById('timerPresets').style.display = '';
  const display = document.getElementById('timerDisplay');
  display.style.display = 'none';
  display.classList.remove('pomo-mode', 'pomo-work', 'pomo-rest', 'pomo-countdown', 'comida-mode', 'comida-sobremesa', 'landscape-mode');
  const btn = document.getElementById('timerLandscapeBtn');
  if (btn) btn.textContent = '⛶';
  const badge = document.getElementById('badgeTimerActivo');
  if (badge) badge.style.display = 'none';
}

function _renderTimer() {
  const c = _timerConfig;
  if (!c) return;
  document.getElementById('timerLabel').textContent = c.label;

  const pauseBtn = document.getElementById('timerPauseBtn');
  pauseBtn.textContent = _timerPausado ? 'Reanudar' : 'Pausa';
  pauseBtn.style.display = c.type === 'stopwatch' ? 'none' : '';

  const badge = document.getElementById('badgeTimerActivo');

  if (c.type === 'stopwatch') {
    document.getElementById('timerTime').textContent = _fmtTimeHMS(c.elapsed);
    const past30 = c.elapsed >= 1800;
    document.getElementById('timerPhase').textContent = past30 ? 'Sobremesa' : 'Comiendo';
    document.getElementById('timerPhase').className = 'timer-phase ' + (past30 ? 'timer-phase-rest' : 'timer-phase-work');
    document.getElementById('timerRound').textContent = '';
    const pct = Math.min(100, (c.elapsed / 1800) * 100);
    document.getElementById('timerProgress').style.width = pct + '%';
    const display = document.getElementById('timerDisplay');
    display.classList.add('comida-mode');
    display.classList.toggle('comida-sobremesa', past30);
    const ring = document.getElementById('timerRingFg');
    if (ring) {
      const C = 2 * Math.PI * 120;
      ring.style.strokeDasharray = C;
      ring.style.strokeDashoffset = C * (1 - pct / 100);
    }
    if (badge) { badge.style.display = ''; badge.textContent = _fmtTimeHMS(c.elapsed); }
    return;
  }

  document.getElementById('timerTime').textContent = _fmtTime(Math.max(0, c.remaining));

  if (c.type === 'interval') {
    const phaseNames = c.isPomo
      ? { countdown: 'Preparado...', work: 'Tiempo de trabajo', rest: 'Tiempo de descanso' }
      : { countdown: 'Preparado...', work: 'Ejercicio', rest: 'Descanso', superrest: 'Descanso entre series' };
    const phaseClasses = { countdown: 'timer-phase-countdown', work: 'timer-phase-work', rest: 'timer-phase-rest', superrest: 'timer-phase-rest' };
    document.getElementById('timerPhase').textContent = phaseNames[c.phase] || '';
    document.getElementById('timerPhase').className = 'timer-phase ' + (phaseClasses[c.phase] || '');
    const roundsTxt = isFinite(c.rounds) ? (' / ' + c.rounds) : '';
    document.getElementById('timerRound').textContent = c.phase === 'countdown' ? '' : c.phase === 'superrest' ? '' : 'Ronda ' + c.currentRound + roundsTxt;
    const phaseSecs = c.phase === 'countdown' ? COUNTDOWN_SECS : c.phase === 'superrest' ? (c.superDescansoSecs || 60) : (c.phase === 'work' ? c.workSecs : c.restSecs);
    const pct = ((phaseSecs - c.remaining) / phaseSecs) * 100;
    document.getElementById('timerProgress').style.width = pct + '%';
    // Pomodoro: actualizar anillo circular
    const display = document.getElementById('timerDisplay');
    if (c.isPomo) {
      display.classList.add('pomo-mode');
      display.classList.toggle('pomo-work', c.phase === 'work');
      display.classList.toggle('pomo-rest', c.phase === 'rest');
      display.classList.toggle('pomo-countdown', c.phase === 'countdown');
      const ring = document.getElementById('timerRingFg');
      if (ring) {
        const C = 2 * Math.PI * 120; // r=120
        ring.style.strokeDasharray = C;
        ring.style.strokeDashoffset = C * (1 - pct / 100);
      }
    } else {
      display.classList.remove('pomo-mode', 'pomo-work', 'pomo-rest', 'pomo-countdown', 'comida-mode', 'comida-sobremesa');
    }
    if (badge) { badge.style.display = ''; badge.textContent = c.phase === 'countdown' ? 'Preparando...' : c.phase === 'superrest' ? 'Descanso serie' : c.label + ' R' + c.currentRound; }
  } else {
    document.getElementById('timerPhase').textContent = '';
    document.getElementById('timerPhase').className = 'timer-phase';
    document.getElementById('timerRound').textContent = '';
    const pct = ((c.totalSecs - c.remaining) / c.totalSecs) * 100;
    document.getElementById('timerProgress').style.width = pct + '%';
    if (badge) { badge.style.display = ''; badge.textContent = _fmtTime(Math.max(0, c.remaining)); }
  }
}

function _startTick() {
  clearInterval(_timerInterval);
  _timerInterval = setInterval(_tick, 250);
}

function _tick() {
  // ── Timers simples múltiples ──
  if (_timers.length > 0) {
    let newlyFinished = false;
    _timers.forEach(t => {
      if (t.alarming || t.paused) return;
      t.remaining = Math.max(0, Math.ceil((t.endTime - Date.now()) / 1000));
      if (t.remaining <= 0) { t.alarming = true; newlyFinished = true; }
    });
    if (newlyFinished && _sndAlarm.paused) _playAlarm();
    _renderSimpleTimers();
    actualizarHomeBadges();
  }

  if (!_timerActivo || _timerPausado || !_timerConfig) return;
  const c = _timerConfig;

  if (c.type === 'stopwatch') {
    c.elapsed = Math.floor((Date.now() - c.startTime) / 1000);
    if (!c.beepFired && c.elapsed >= 1800) {
      c.beepFired = true;
      _playAlarm();
      setTimeout(() => { _stopAlarm(); }, 4000);
    }
    _renderTimer();
    return;
  }

  c.remaining = Math.max(0, Math.ceil((c.endTime - Date.now()) / 1000));

  if (c.remaining <= 0) {
    if (c.type === 'interval') {
      if (c.phase === 'countdown') {
        // Cuenta atrás terminada → empezar ronda 1 de ejercicio
        _playRestEnd();
        c.phase = 'work';
        c.remaining = c.workSecs;
        c.totalSecs = c.workSecs;
        c.endTime = Date.now() + c.workSecs * 1000;
      } else if (c.phase === 'work') {
        // Fin de ejercicio → descanso
        _playWorkEnd();
        c.phase = 'rest';
        c.remaining = c.restSecs;
        c.totalSecs = c.restSecs;
        c.endTime = Date.now() + c.restSecs * 1000;
      } else if (c.phase === 'superrest') {
        // Fin del descanso entre series Tabata → nueva serie
        _playRestEnd();
        c.currentRound = 1;
        c.phase = 'work';
        c.remaining = c.workSecs;
        c.totalSecs = c.workSecs;
        c.endTime = Date.now() + c.workSecs * 1000;
      } else {
        // Fin de descanso normal
        if (c.currentRound >= c.rounds) {
          if (c.superDescansoSecs != null) {
            _playDescanso();
            c.phase = 'superrest';
            c.remaining = c.superDescansoSecs;
            c.totalSecs = c.superDescansoSecs;
            c.endTime = Date.now() + c.superDescansoSecs * 1000;
          } else {
            _playAlarm();
            _timerFinish();
            return;
          }
        } else {
          _playRestEnd();
          c.currentRound++;
          c.phase = 'work';
          c.remaining = c.workSecs;
          c.totalSecs = c.workSecs;
          c.endTime = Date.now() + c.workSecs * 1000;
        }
      }
    } else {
      // Timer simple terminado
      _playAlarm();
      _timerFinish();
      return;
    }
  }
  _renderTimer();
}

function _timerFinish() {
  _clearComplexTimerInterval();
  _timerActivo = false;
  _timerPausado = false;
  document.getElementById('timerTime').textContent = '00:00';
  document.getElementById('timerProgress').style.width = '100%';
  document.getElementById('timerControls').style.display = 'none';
  document.getElementById('timerAlarmRing').style.display = '';
  actualizarHomeBadges();
}

function pararAlarma() {
  _stopAlarm();
  _cancelNotif();
  _releaseWakeLock();
  _unlockOrientation();
  document.getElementById('timerControls').style.display = '';
  document.getElementById('timerAlarmRing').style.display = 'none';
  _timerConfig = null;
  _ocultarTimerUI();
  toast('Alarma detenida');
}

function pausarTimer() {
  if (!_timerActivo) return;
  if (_timerPausado) {
    // Reanudar: recalcular endTime y reprogramar notificación
    _timerConfig.endTime = Date.now() + _timerConfig.remaining * 1000;
    _timerPausado = false;
    if (_timerConfig.type === 'simple') _scheduleTimerNotif(_timerConfig.label, _timerConfig.endTime);
    _startTick();
  } else {
    // Pausar: guardar remaining y cancelar notificación
    _timerConfig.remaining = Math.max(0, Math.ceil((_timerConfig.endTime - Date.now()) / 1000));
    _timerPausado = true;
    _cancelNotif();
    _clearComplexTimerInterval();
  }
  _renderTimer();
}

function reiniciarTimer() {
  if (!_timerConfig) return;
  const c = _timerConfig;
  if (c.type === 'stopwatch') {
    c.elapsed = 0;
    c.startTime = Date.now();
    c.beepFired = false;
    _timerActivo = true;
    _timerPausado = false;
    _startTick();
    _renderTimer();
    return;
  }
  if (c.type === 'interval') {
    c.currentRound = 1;
    c.phase = 'countdown';
    c.remaining = COUNTDOWN_SECS;
    c.totalSecs = COUNTDOWN_SECS;
  } else {
    c.remaining = c.totalSecs;
  }
  c.endTime = Date.now() + c.remaining * 1000;
  _timerPausado = false;
  if (c.phase === 'countdown') _playCountdown();
  _startTick();
  _renderTimer();
}

function detenerTimer() {
  _timerActivo = false;
  _timerPausado = false;
  _timerConfig = null;
  _cancelNotif();
  _clearComplexTimerInterval();
  _releaseWakeLockIfIdle();
  _unlockOrientation();
  _ocultarTimerUI();
  actualizarHomeBadges();
}

function backDesdeTimers() {
  if (document.getElementById('timerDisplay').style.display !== 'none') {
    if (_timerActivo) {
      goTo('home');
    } else {
      detenerTimer();
    }
  } else if (document.getElementById('pomodoroConfig').style.display !== 'none') {
    cerrarPomodoroConfig();
  } else if (document.getElementById('intervalosConfig').style.display !== 'none') {
    cerrarIntervalosConfig();
  } else {
    goTo('home');
  }
}

function _renderSimpleTimers() {
  const container = document.getElementById('simpleTimersList');
  if (!container) return;
  if (_timers.length === 0) { container.style.display = 'none'; container.innerHTML = ''; return; }
  container.style.display = '';
  container.innerHTML = _timers.map(t => {
    const pct = t.alarming ? 100 : Math.round(((t.totalSecs - t.remaining) / t.totalSecs) * 100);
    const timeStr = t.alarming ? '00:00' : _fmtTime(t.remaining);
    const alarmingClass = t.alarming ? ' alarming' : '';
    const pausedClass = (!t.alarming && t.paused) ? ' stc-paused' : '';
    return `<div class="simple-timer-card${alarmingClass}${pausedClass}">
      <div class="stc-inner">
        <div class="stc-row">
          <span class="stc-label">${t.label}</span>
          <span class="stc-time">${timeStr}</span>
          ${!t.alarming ? `<button class="stc-btn" onclick="_pausarSimpleTimer(${t.id})">${t.paused ? 'Reanudar' : 'Pausa'}</button>` : ''}
          <button class="stc-btn stc-btn-stop" onclick="${t.alarming ? '_pararAlarmaSimple' : '_detenerSimpleTimer'}(${t.id})">${t.alarming ? 'Parar' : 'Detener'}</button>
        </div>
        <div class="stc-progress-track"><div class="stc-progress-fill" style="width:${pct}%"></div></div>
      </div>
    </div>`;
  }).join('');
}

function _detenerSimpleTimer(id) {
  const idx = _timers.findIndex(t => t.id === id);
  if (idx === -1) return;
  _cancelNotif(_timers[idx].id);
  _timers.splice(idx, 1);
  if (_timers.length === 0 && !_timerActivo) clearInterval(_timerInterval);
  _releaseWakeLockIfIdle();
  _renderSimpleTimers();
  actualizarHomeBadges();
}

function _pararAlarmaSimple(id) {
  const idx = _timers.findIndex(t => t.id === id);
  if (idx === -1) return;
  _cancelNotif(_timers[idx].id);
  _timers.splice(idx, 1);
  if (!_timers.some(t => t.alarming)) _stopAlarm();
  if (_timers.length === 0 && !_timerActivo) clearInterval(_timerInterval);
  _releaseWakeLockIfIdle();
  _renderSimpleTimers();
  actualizarHomeBadges();
}

function _pausarSimpleTimer(id) {
  const t = _timers.find(t => t.id === id);
  if (!t || t.alarming) return;
  if (t.paused) {
    t.endTime = Date.now() + t.remaining * 1000;
    t.paused = false;
    _scheduleTimerNotif(t.label, t.endTime, t.id);
    if (_timers.some(tt => !tt.paused && !tt.alarming) || _timerActivo) _startTick();
  } else {
    t.remaining = Math.max(0, Math.ceil((t.endTime - Date.now()) / 1000));
    t.paused = true;
    _cancelNotif(t.id);
  }
  _renderSimpleTimers();
}

// Recalcular al volver del background
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (_timerActivo || _timers.length > 0) && !_timerPausado) {
    _tick();
  }
});

// ── CHECKLIST ──
function itemsForCat(catId) {
  return (checklist.items || []).filter(it => it.cat === catId);
}

async function cargarChecklist() {
  try {
    const r = await apiFetch(`${API}?action=checklist`);
    const data = await r.json();
    if (data && Array.isArray(data.items)) {
      checklist = { items: data.items };
      checklist.items.forEach(it => {
        if (typeof it.id !== 'number') it.id = nextCheckId++;
        else if (it.id >= nextCheckId) nextCheckId = it.id + 1;
      });
    } else {
      checklist = { items: [] };
    }
  } catch(e) { checklist = { items: [] }; }
  renderChecklist();
  actualizarHomeBadges();
}

async function guardarChecklistApi() {
  await apiFetch(`${API}?action=checklist`, { method: 'POST', body: JSON.stringify(checklist) });
}

function renderChecklist() {
  const totalPend = (checklist.items || []).filter(it => !it.hecho).length;
  const badgeMain = document.getElementById('badgeChecklist');
  if (badgeMain) badgeMain.textContent = totalPend > 0 ? `${totalPend}` : '';

  CHECKLIST_CATS.forEach(c => {
    const pend = itemsForCat(c).filter(it => !it.hecho).length;
    const cap = c.charAt(0).toUpperCase() + c.slice(1);
    const el = document.getElementById('badge' + cap);
    if (el) el.textContent = pend > 0 ? `${pend} pendiente${pend > 1 ? 's' : ''}` : '';
  });

  CHECKLIST_CATS.forEach(renderChecklistCat);
}

function _attachCheckHoldHandlers(container, recuperarFn, borrarFn) {
  container.querySelectorAll('.item.eliminado').forEach(el => {
    let timer = null, fired = false;
    const id = parseInt(el.dataset.id);
    const start = () => { fired = false; el.classList.add('holding'); timer = setTimeout(() => { fired = true; borrarFn(id); }, HOLD_MS); };
    const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
    el.addEventListener('click', () => { if (!fired) recuperarFn(id); });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchcancel', cancel);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  });
}

function renderChecklistCat(catId) {
  const all = itemsForCat(catId);
  const pendiente = all.filter(it => !it.hecho).slice().sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  const hechos    = all.filter(it =>  it.hecho).slice().sort((a, b) => (b.hechoAt || 0) - (a.hechoAt || 0));

  const cap = catId.charAt(0).toUpperCase() + catId.slice(1);
  const badgeHdr = document.getElementById('badgePendientes' + cap);
  if (badgeHdr) badgeHdr.textContent = pendiente.length > 0 ? `${pendiente.length}` : '';

  const lp = document.getElementById('listaPendiente_check_' + catId);
  const lh = document.getElementById('listaHecho_check_' + catId);
  if (!lp || !lh) return;

  lp.innerHTML = pendiente.length === 0
    ? '<div class="empty-msg">La lista está vacía</div>'
    : pendiente.map(it => `
        <div class="item" data-id="${it.id}" onclick="eliminarCheckItem(${it.id}, event)">
          <span class="item-check"></span>
          <span class="item-name">${escHtml(it.name)}</span>
        </div>`).join('');

  lh.innerHTML = hechos.length === 0
    ? '<div class="empty-msg">Nada hecho aún</div>'
    : hechos.map(it => `
        <div class="item eliminado" data-id="${it.id}">
          <span class="item-check">✓</span>
          <span class="item-name">${escHtml(it.name)}</span>
          <span class="item-hint">mantén p. borrar</span>
        </div>`).join('');

  const view = document.getElementById('checklist' + cap);
  if (view) { if (pendiente.length > 8) view.classList.add('compact'); else view.classList.remove('compact'); }

  _attachCheckHoldHandlers(lh, recuperarCheckItem, borrarDefinitivoCheck);
}

async function anyadirCheckItem(catId) {
  const input = document.getElementById('nuevoCheckItem_' + catId);
  const val   = (input.value || '').trim();
  if (!val) return;

  const lower = val.toLowerCase();
  const dup = (checklist.items || []).find(it => it.cat === catId && it.name.toLowerCase() === lower);
  if (dup) { toast(`"${val}" ya está en la lista`); return; }

  checklist.items.push({ id: nextCheckId++, name: val, cat: catId, hecho: false });
  input.value = '';

  renderChecklist();
  actualizarHomeBadges();
  await guardarChecklistApi();
}

async function maletaTerminada(catId) {
  const hechos = itemsForCat(catId).filter(it => it.hecho);
  if (hechos.length === 0) { toast('No hay elementos hechos que resetear'); return; }
  hechos.forEach(it => { it.hecho = false; delete it.hechoAt; });
  renderChecklist();
  actualizarHomeBadges();
  await guardarChecklistApi();
  toast('Lista reseteada. ¡A preparar la maleta!');
}

async function eliminarCheckItem(id, e) {
  if (wasScrolling) { wasScrolling = false; return; }
  const it = (checklist.items || []).find(x => x.id === id);
  if (!it) return;
  if (e) confetti(e);

  const pendBefore = {};
  CHECKLIST_CATS.forEach(c => { pendBefore[c] = itemsForCat(c).filter(x => !x.hecho).length; });

  it.hecho = true;
  it.hechoAt = Date.now();

  let algunoCompletado = false;
  CHECKLIST_CATS.forEach(c => {
    const after = itemsForCat(c).filter(x => !x.hecho).length;
    if (pendBefore[c] > 0 && after === 0) { bigConfetti('¡Maleta terminada!'); algunoCompletado = true; }
  });

  const totalPend = checklist.items.filter(x => !x.hecho).length;
  if (totalPend === 0 && algunoCompletado) setTimeout(() => bigConfetti('¡Maleta terminada!'), 600);

  renderChecklist();
  actualizarHomeBadges();
  await guardarChecklistApi();
}

async function recuperarCheckItem(id) {
  const it = (checklist.items || []).find(x => x.id === id);
  if (!it) return;
  it.hecho = false;
  delete it.hechoAt;
  renderChecklist();
  actualizarHomeBadges();
  await guardarChecklistApi();
  toast(`"${it.name}" recuperado ✓`);
}

async function borrarDefinitivoCheck(id) {
  const idx = (checklist.items || []).findIndex(x => x.id === id);
  if (idx < 0) return;
  const it = checklist.items[idx];
  if (!confirm(`¿Borrar "${it.name}" definitivamente?`)) return;
  checklist.items.splice(idx, 1);
  renderChecklist();
  actualizarHomeBadges();
  await guardarChecklistApi();
  toast(`"${it.name}" borrado definitivamente`);
}

CHECKLIST_CATS.forEach(catId => {
  const input = document.getElementById('nuevoCheckItem_' + catId);
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') anyadirCheckItem(catId); });
});

(function initChecklistScrollGuard() {
  ['#checklist', '#checklistCamping', '#checklistFinSemana', '#checklistVacaciones', '#restMerendero', '#restRestaurante'].forEach(sel => {
    const sc = document.querySelector(sel + ' .scroll-content');
    if (!sc) return;
    sc.addEventListener('touchstart', e => { scrollStartY = e.touches[0].clientY; wasScrolling = false; }, { passive: true });
    sc.addEventListener('touchmove', e => { if (scrollStartY !== null && Math.abs(e.touches[0].clientY - scrollStartY) > 10) wasScrolling = true; }, { passive: true });
  });
})();

// ── RESTAURANTES ──
function restForCat(catId) {
  return (restaurantes.items || []).filter(it => it.cat === catId);
}

async function cargarRestaurantes() {
  try {
    const r = await apiFetch(`${API}?action=restaurantes`);
    const data = await r.json();
    if (data && Array.isArray(data.items)) {
      restaurantes = { items: data.items };
      restaurantes.items.forEach(it => {
        if (typeof it.id !== 'number') it.id = nextRestId++;
        else if (it.id >= nextRestId) nextRestId = it.id + 1;
      });
    } else {
      restaurantes = { items: [] };
    }
  } catch(e) { restaurantes = { items: [] }; }
  renderRestaurantes();
  actualizarHomeBadges();
}

async function guardarRestaurantesApi() {
  await apiFetch(`${API}?action=restaurantes`, { method: 'POST', body: JSON.stringify(restaurantes) });
}

function renderRestaurantes() {
  const total = (restaurantes.items || []).length;
  const badgeMain = document.getElementById('badgeRestaurantes');
  if (badgeMain) badgeMain.textContent = total > 0 ? `${total}` : '';

  REST_CATS.forEach(c => {
    const n = restForCat(c).length;
    const cap = c.charAt(0).toUpperCase() + c.slice(1);
    const el = document.getElementById('badge' + cap);
    if (el) el.textContent = n > 0 ? `${n} sitio${n > 1 ? 's' : ''}` : '';
  });

  REST_CATS.forEach(renderRestCat);
}

function renderRestCat(catId) {
  const items = restForCat(catId).slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));

  const badgeHdr = document.getElementById('badgeRestHdr_' + catId);
  if (badgeHdr) badgeHdr.textContent = items.length > 0 ? `${items.length}` : '';

  const list = document.getElementById('listaRest_' + catId);
  if (!list) return;

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-msg">Sin sitios todavía</div>';
    return;
  }

  list.innerHTML = items.map(it => {
    if (it.id === restEditando) {
      return `<div class="item peli-editing" style="border-color:var(--rest)">
        <div class="peli-edit-fields">
          <input class="compra-field" data-restkey="nombre" value="${escHtml(it.nombre)}" placeholder="Nombre..." />
          <input class="compra-field" data-restkey="url" value="${escHtml(it.url || '')}" placeholder="Enlace de Google Maps" />
          <div class="peli-edit-row">
            <input class="compra-field" data-restkey="zona" value="${escHtml(it.zona || '')}" placeholder="Zona" />
            <input class="compra-field" data-restkey="nota" value="${escHtml(it.nota || '')}" placeholder="Nota" />
          </div>
          <div class="peli-edit-actions">
            <button class="ficha-save-btn" style="background:var(--rest)" onclick="guardarRestaurante(${it.id})">Guardar</button>
            <button class="ficha-cancel-btn" onclick="cancelarRestaurante()">Cancelar</button>
          </div>
        </div>
      </div>`;
    }
    const badges = [
      it.zona ? `<span class="item-plat">${escHtml(it.zona)}</span>` : '',
      it.url ? '<span class="rest-maps-tag">Maps</span>' : ''
    ].filter(Boolean).join(' ');
    return `<div class="item peli-item rest-item" onclick="abrirRestaurante(${it.id})">
      <div class="peli-top">
        <span class="item-name">${escHtml(it.nombre)}</span>
        <button class="ficha-edit-btn" onclick="event.stopPropagation();editarRestaurante(${it.id})">&#9998;</button>
        <button class="ficha-del-btn" onclick="event.stopPropagation();borrarRestaurante(${it.id})">&#10005;</button>
      </div>
      ${badges ? `<div class="peli-badges">${badges}</div>` : ''}
      ${it.nota ? `<div class="rest-nota">${escHtml(it.nota)}</div>` : ''}
    </div>`;
  }).join('');
}

function toggleRestForm(catId, show) {
  const form = document.getElementById('restForm_' + catId);
  const btn = document.getElementById('restFormBtn_' + catId);
  if (!form) return;
  const abrir = (typeof show === 'boolean') ? show : form.style.display === 'none';
  form.style.display = abrir ? '' : 'none';
  if (btn) btn.textContent = abrir ? '✕ Cancelar' : '+ Añadir sitio';
  if (abrir) {
    const n = document.getElementById('nuevoRestNombre_' + catId);
    if (n) n.focus();
  } else {
    ['Nombre', 'Url', 'Zona', 'Nota'].forEach(k => {
      const el = document.getElementById('nuevoRest' + k + '_' + catId);
      if (el) el.value = '';
    });
  }
}

function abrirRestaurante(id) {
  if (wasScrolling) { wasScrolling = false; return; }
  if (restEditando >= 0) return;
  const it = (restaurantes.items || []).find(x => x.id === id);
  if (!it) return;
  if (!it.url) { toast('Este sitio no tiene enlace guardado'); return; }
  window.open(it.url, '_blank');
}

async function anyadirRestaurante(catId) {
  const nInput = document.getElementById('nuevoRestNombre_' + catId);
  const uInput = document.getElementById('nuevoRestUrl_' + catId);
  const zInput = document.getElementById('nuevoRestZona_' + catId);
  const tInput = document.getElementById('nuevoRestNota_' + catId);
  const nombre = nInput.value.trim();
  if (!nombre) { nInput.focus(); return; }

  const lower = nombre.toLowerCase();
  const dup = (restaurantes.items || []).find(it => it.cat === catId && it.nombre.toLowerCase() === lower);
  if (dup) { toast(`"${dup.nombre}" ya está guardado`); return; }

  restaurantes.items.push({
    id: nextRestId++,
    nombre,
    url: uInput.value.trim(),
    zona: zInput.value.trim(),
    nota: tInput.value.trim(),
    cat: catId
  });
  toggleRestForm(catId, false);

  renderRestaurantes();
  actualizarHomeBadges();
  await guardarRestaurantesApi();
  toast(`"${nombre}" guardado ✓`);
}

function editarRestaurante(id) {
  const it = (restaurantes.items || []).find(x => x.id === id);
  if (!it) return;
  restBackup = JSON.parse(JSON.stringify(it));
  restEditando = id;
  renderRestaurantes();
}

async function guardarRestaurante(id) {
  const it = (restaurantes.items || []).find(x => x.id === id);
  const editCard = document.querySelector('.peli-editing [data-restkey]');
  if (it && editCard) {
    document.querySelectorAll('[data-restkey]').forEach(el => {
      it[el.dataset.restkey] = el.value.trim();
    });
  }
  restEditando = -1;
  restBackup = null;
  renderRestaurantes();
  actualizarHomeBadges();
  await guardarRestaurantesApi();
}

function cancelarRestaurante() {
  if (restBackup !== null && restEditando >= 0) {
    const idx = (restaurantes.items || []).findIndex(x => x.id === restEditando);
    if (idx >= 0) restaurantes.items[idx] = restBackup;
  }
  restEditando = -1;
  restBackup = null;
  renderRestaurantes();
}

async function borrarRestaurante(id) {
  const idx = (restaurantes.items || []).findIndex(x => x.id === id);
  if (idx < 0) return;
  const nombre = restaurantes.items[idx].nombre;
  if (!confirm(`¿Borrar "${nombre}"?`)) return;
  restaurantes.items.splice(idx, 1);
  if (restEditando === id) { restEditando = -1; restBackup = null; }
  renderRestaurantes();
  actualizarHomeBadges();
  await guardarRestaurantesApi();
  toast(`"${nombre}" borrado`);
}

REST_CATS.forEach(catId => {
  const input = document.getElementById('nuevoRestNombre_' + catId);
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') anyadirRestaurante(catId); });
});

// ── SHARE DESDE GOOGLE MAPS (Android ACTION_SEND) ──
let _sharePending = null;

function renderShareBanner() {
  const el = document.getElementById('shareBanner');
  if (!el) return;
  if (_sharePending) {
    el.innerHTML = `<span class="share-banner-name">${escHtml(_sharePending.nombre || 'Sitio recibido')}</span><span class="share-banner-hint">Elige dónde guardarlo ↓</span>`;
    el.style.display = '';
  } else {
    el.style.display = 'none';
  }
}

function goToRestCat(catId) {
  goTo(REST_VIEWS[catId]);
  if (_sharePending) {
    const p = _sharePending;
    _sharePending = null;
    renderShareBanner();
    toggleRestForm(catId, true);
    const nInput = document.getElementById('nuevoRestNombre_' + catId);
    const uInput = document.getElementById('nuevoRestUrl_' + catId);
    if (nInput) nInput.value = p.nombre || '';
    if (uInput) uInput.value = p.url || '';
    toast('Revisa los datos y pulsa Guardar');
  }
}

// Llamada desde MainActivity.java cuando llega un ACTION_SEND (compartir de Google Maps).
// Debe devolver 'ok' para que el lado nativo deje de reintentar.
window.pozoReceiveShare = function(text) {
  try {
    const raw = String(text || '');
    const m = raw.match(/https?:\/\/\S+/);
    const url = m ? m[0] : '';
    let nombre = raw.split('\n')
      .map(s => s.trim())
      .filter(s => s && !/https?:\/\//.test(s))[0] || '';
    nombre = nombre.replace(/^(mira\s+|echa un vistazo a\s+|check out\s+)/i, '').replace(/[.:!,]+$/, '').trim();
    if (!url && !nombre) { toast('No se pudo leer lo compartido'); return 'ok'; }
    _sharePending = { nombre, url };
    if (vistaActual !== 'restaurantes') goTo('restaurantes');
    renderShareBanner();
  } catch(e) {}
  return 'ok';
};

// ── INIT ──
document.body.style.overflow = 'hidden';
aplicarIconoTema();
aplicarThemeColorMeta();
if (!APP_TOKEN) pedirToken();

(async function init() {
  _initNative();
  await Promise.all([
    cargarMenu(semanaSeleccionada),
    cargarCompra(),
    cargarPelis(),
    cargarTareas(),
    cargarChecklist(),
    cargarRecetario(),
    cargarRestaurantes()
  ]);
  actualizarHomeBadges();
  startCompraPolling();
  // Mínimo 1.4s de splash para que se vea la animación completa
  const elapsed = performance.now();
  const minSplash = 1400;
  if (elapsed < minSplash) await new Promise(r => setTimeout(r, minSplash - elapsed));


  document.getElementById('splash').classList.add('hide');
})();
