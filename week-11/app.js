/* Картотека Ріка і Морті — фіча: нескінченний скрол (п.1-п.6 ТЗ + бонуси, п.4 сумісно)
 * Правила з ТЗ (п.8), яких тримаємось вже зараз:
 * - один об'єкт стану (state) + одна функція render();
 * - події лише змінюють state і викликають render();
 * - без innerHTML з даними — тільки createElement / textContent;
 * - перевіряємо response.ok / response.status; ловимо помилки try/catch;
 * - у формах — preventDefault.
 */

const API_BASE = "https://rickandmortyapi.com/api/character";

// ---------- helpers для localStorage (п.7 ТЗ) ----------
function loadFavorites() {
  try {
    const raw = localStorage.getItem("favorites");
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadNotes() {
  try {
    const raw = localStorage.getItem("notes");
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveFavorites() {
  try {
    localStorage.setItem("favorites", JSON.stringify(state.favorites));
  } catch {
    // ignore quota errors — стан все одно в пам'яті
  }
}

function saveNotes() {
  try {
    localStorage.setItem("notes", JSON.stringify(state.notes));
  } catch {
    // ignore quota errors
  }
}

// ---------- ЄДИНИЙ стан ----------
const state = {
  characters: [], // результати поточної сторінки
  info: { next: null, prev: null, pages: 1 }, // з API
  loading: true,
  error: null, // текст для <p class="error">
  empty: false, // true -> <p class="empty"> (404 на пошук)
  search: "",
  selectedId: null, // п.2: обрана картка для нотатки
  favorites: loadFavorites(), // п.5: масив id
  onlyFavorites: false, // п.5: чекбокс
  notes: loadNotes(), // п.6: { id: текст }
  noteError: null, // п.6: "Введіть нотатку"
  statusFilter: "", // бонус: "", "Alive", "Dead", "unknown" — фільтр на клієнті
  loadingMore: false, // нескінченний скрол: догрузка наступної сторінки
  infiniteScroll: true, // перемикач режиму скролу
};

let currentController = null; // бонус 4: скасування попереднього запиту

// ---------- helper для створення елементів (без innerHTML) ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

// ---------- API (п.1 ТЗ) ----------
// бонус 4: AbortController — скасовуємо попередній запит при швидкому пошуку/пагінації,
// щоб старий повільний ответ не затирав новий (демо: Slow 3G + 3 сабміти -> 2 canceled)
async function fetchCharacters(url) {
  // бонус 4: скасовуємо попередній запит при швидкому пошуку/пагінації
  if (currentController) currentController.abort();
  const controller = new AbortController();
  currentController = controller;

  state.loading = true;
  state.error = null;
  state.empty = false;
  render();

  try {
    const response = await fetch(url, { signal: controller.signal });

    // 404 на пошук — це НЕ помилка мережі, а "порожньо" (п.3)
    if (response.status === 404) {
      state.characters = [];
      state.info = { next: null, prev: null, pages: 0 };
      state.empty = true;
      return;
    }

    if (!response.ok) {
      throw new Error("Помилка завантаження: " + response.status);
    }

    const data = await response.json();
    // Очікуємо { info: { next, prev, pages }, results: [...] }
    state.characters = data.results || [];
    state.info = data.info || { next: null, prev: null, pages: 1 };
  } catch (err) {
    if (err && err.name === "AbortError") return; // ігноруємо скасований запит
    state.error = err && err.message ? err.message : "Сталася помилка";
    state.characters = [];
  } finally {
    // бонус 4: старий скасований запит не гасить лоадер нового
    if (currentController === controller) {
      state.loading = false;
      render();
    }
  }
}

function buildUrl() {
  // п.3: пошук через ?name=, завжди з першої сторінки
  const params = new URLSearchParams();
  if (state.search) params.set("name", state.search);
  const qs = params.toString();
  return qs ? API_BASE + "?" + qs : API_BASE;
}

// ---------- бонус: пошук в адресі (#name=...) ----------
function readSearchFromHash() {
  try {
    const hash = window.location.hash.slice(1); // без #
    const name = new URLSearchParams(hash).get("name");
    return name ? name.trim() : "";
  } catch {
    return "";
  }
}

function writeSearchToHash() {
  try {
    const base = window.location.pathname + window.location.search;
    if (!state.search) {
      history.replaceState(null, "", base);
    } else {
      history.replaceState(
        null,
        "",
        base + "#name=" + encodeURIComponent(state.search),
      );
    }
  } catch {
    // ignore — хеш не критичний
  }
}

let scrollObserver = null;

// ---------- фіча: нескінченний скрол (append наступної сторінки) ----------
async function fetchNextPage() {
  if (state.loading || state.loadingMore) return;
  if (!state.infiniteScroll) return;
  if (!state.info.next) return;

  state.loadingMore = true;
  renderMoreLoader();

  try {
    const response = await fetch(state.info.next);
    if (!response.ok) {
      throw new Error("Помилка завантаження: " + response.status);
    }
    const data = await response.json();
    // append, а не replace: лінива підгрузка
    const seen = new Set(state.characters.map((c) => c.id));
    const fresh = (data.results || []).filter((c) => !seen.has(c.id));
    state.characters = [...state.characters, ...fresh];
    state.info = data.info || { next: null, prev: state.info.prev, pages: 1 };
  } catch (err) {
    state.error = err && err.message ? err.message : "Сталася помилка";
  } finally {
    state.loadingMore = false;
    render();
  }
}

function renderMoreLoader() {
  const old = document.querySelector(".loading-more");
  if (old) return;
  const app = document.getElementById("app");
  if (app) app.appendChild(el("p", "loading-more", "Завантаження…"));
}

function observeSentinel() {
  if (scrollObserver) scrollObserver.disconnect();
  if (!state.infiniteScroll) return;
  const sentinel = document.getElementById("scroll-sentinel");
  if (!sentinel) return;
  scrollObserver = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) fetchNextPage();
  });
  scrollObserver.observe(sentinel);
}

// ---------- бонус: випадковий персонаж (/api/character/N) ----------
async function fetchRandomCharacter() {
  if (currentController) currentController.abort();
  const controller = new AbortController();
  currentController = controller;

  state.loading = true;
  state.error = null;
  state.empty = false;
  render();

  try {
    const randomId = Math.floor(Math.random() * 826) + 1; // всього 826 персонажів
    const response = await fetch(API_BASE + "/" + randomId, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error("Помилка завантаження: " + response.status);
    }
    const data = await response.json();
    // одиночний персонаж -> показуємо як список з 1 картки, без пагінації
    state.characters = [data];
    state.info = { next: null, prev: null, pages: 1 };
    state.search = "";
    writeSearchToHash();
    state.selectedId = null;
    state.noteError = null;
  } catch (err) {
    if (err && err.name === "AbortError") return;
    state.error = err && err.message ? err.message : "Сталася помилка";
    state.characters = [];
  } finally {
    if (currentController === controller) {
      state.loading = false;
      render();
    }
  }
}

// ---------- RENDER: єдина функція, малює все зі state ----------
function render() {
  const app = document.getElementById("app");
  // очищення без innerHTML
  while (app.firstChild) app.removeChild(app.firstChild);

  // Панель керування: пошук (п.3), пагінація (п.4), фільтр обраних (п.5), нотатка (п.6)
  app.appendChild(buildControls());

  if (state.loading) {
    app.appendChild(el("p", "loading", "Завантаження…"));
    return;
  }

  if (state.error) {
    app.appendChild(el("p", "error", state.error));
    return;
  }

  if (state.empty) {
    app.appendChild(el("p", "empty", "Нічого не знайдено"));
    return;
  }

  app.appendChild(buildList());

  // фіча: сентинел для лінивої підгрузки (п.4 кнопки лишаємо для сумісності)
  if (state.infiniteScroll && state.info.next) {
    const sentinel = el("div", null, null);
    sentinel.id = "scroll-sentinel";
    app.appendChild(sentinel);
    if (state.loadingMore) {
      app.appendChild(el("p", "loading-more", "Завантаження…"));
    }
    observeSentinel();
  }

  return;
}

// Панель: search-form, prev/next, only-favorites, note-form
function buildControls() {
  const controls = el("div", "controls");

  // --- п.3 Пошук ---
  const searchForm = document.createElement("form");
  searchForm.id = "search-form";
  const searchInput = document.createElement("input");
  searchInput.id = "search";
  searchInput.type = "search";
  searchInput.placeholder = "Пошук за ім’ям…";
  searchInput.value = state.search;
  const searchBtn = document.createElement("button");
  searchBtn.type = "submit";
  searchBtn.textContent = "Шукати";
  searchForm.appendChild(searchInput);
  searchForm.appendChild(searchBtn);
  // п.3: submit -> запит до API з ?name=, повернення на першу сторінку
  // бонус: + зберігаємо запит в #name=...
  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    state.search = searchInput.value.trim();
    state.selectedId = null;
    state.noteError = null;
    writeSearchToHash();
    fetchCharacters(buildUrl());
  });
  controls.appendChild(searchForm);

  // --- п.4 Пагінація ---
  const pager = el("div", "pager");
  const prevBtn = document.createElement("button");
  prevBtn.id = "prev";
  prevBtn.type = "button";
  prevBtn.textContent = "← Prev";
  prevBtn.disabled = !state.info.prev;
  const nextBtn = document.createElement("button");
  nextBtn.id = "next";
  nextBtn.type = "button";
  nextBtn.textContent = "Next →";
  nextBtn.disabled = !state.info.next;
  // п.4: працюють через info.next / info.prev, disabled коли сторінки нема
  prevBtn.addEventListener("click", () => {
    if (!state.info.prev) return;
    state.selectedId = null;
    state.noteError = null;
    fetchCharacters(state.info.prev);
  });
  nextBtn.addEventListener("click", () => {
    if (!state.info.next) return;
    state.selectedId = null;
    state.noteError = null;
    fetchCharacters(state.info.next);
  });
  pager.appendChild(prevBtn);
  pager.appendChild(nextBtn);
  controls.appendChild(pager);

  // --- бонус: випадковий персонаж ---
  const randomBtn = document.createElement("button");
  randomBtn.id = "random";
  randomBtn.type = "button";
  randomBtn.textContent = "🎲 Випадковий";
  randomBtn.addEventListener("click", () => {
    fetchRandomCharacter();
  });
  controls.appendChild(randomBtn);

  // --- фіча: перемикач нескінченного скролу ---
  const scrollLabel = document.createElement("label");
  const scrollToggle = document.createElement("input");
  scrollToggle.type = "checkbox";
  scrollToggle.id = "infinite-scroll";
  scrollToggle.checked = state.infiniteScroll;
  scrollToggle.addEventListener("change", () => {
    state.infiniteScroll = scrollToggle.checked;
    render();
  });
  scrollLabel.appendChild(scrollToggle);
  scrollLabel.appendChild(document.createTextNode(" Нескінченний скрол"));
  controls.appendChild(scrollLabel);

  // --- п.5 Тільки обрані ---
  const favLabel = document.createElement("label");
  const onlyFav = document.createElement("input");
  onlyFav.type = "checkbox";
  onlyFav.id = "only-favorites";
  onlyFav.checked = state.onlyFavorites;
  // п.5: чекбокс показує лише обрані з поточної сторінки
  onlyFav.addEventListener("change", () => {
    state.onlyFavorites = onlyFav.checked;
    render();
  });
  favLabel.appendChild(onlyFav);
  favLabel.appendChild(document.createTextNode(" Тільки обрані"));
  controls.appendChild(favLabel);

  // --- бонус: фільтр за статусом на клієнті (Alive / Dead / unknown) ---
  const statusLabel = document.createElement("label");
  statusLabel.appendChild(document.createTextNode("Статус: "));
  const statusSelect = document.createElement("select");
  statusSelect.id = "status-filter";
  const statusOptions = [
    ["", "Всі"],
    ["Alive", "Alive"],
    ["Dead", "Dead"],
    ["unknown", "unknown"],
  ];
  statusOptions.forEach(([value, label]) => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    if (state.statusFilter === value) opt.selected = true;
    statusSelect.appendChild(opt);
  });
  statusSelect.addEventListener("change", () => {
    state.statusFilter = statusSelect.value;
    render();
  });
  statusLabel.appendChild(statusSelect);
  controls.appendChild(statusLabel);

  // --- п.6 Нотатка ---
  const noteForm = document.createElement("form");
  noteForm.id = "note-form";
  const noteInput = document.createElement("input");
  noteInput.name = "note";
  noteInput.placeholder = state.selectedId
    ? "Нотатка для #" + state.selectedId
    : "Оберіть картку для нотатки";
  const noteBtn = document.createElement("button");
  noteBtn.type = "submit";
  noteBtn.textContent = "Зберегти";
  noteForm.appendChild(noteInput);
  noteForm.appendChild(noteBtn);
  // п.6: зберігає текст для обраної картки; порожній -> <p class="error">
  noteForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = new FormData(noteForm).get("note");
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) {
      state.noteError = "Введіть нотатку";
      render();
      return;
    }
    if (!state.selectedId) {
      state.noteError = "Оберіть картку для нотатки";
      render();
      return;
    }
    state.notes[state.selectedId] = text;
    saveNotes();
    state.noteError = null;
    render();
  });
  controls.appendChild(noteForm);

  if (state.noteError) {
    controls.appendChild(el("p", "error", state.noteError));
  }

  return controls;
}

// Список карток (п.1 + п.2 база)
function buildList() {
  const list = el("div", "list");

  let items = state.characters;
  // п.5: фільтр "тільки обрані" — з поточної сторінки
  if (state.onlyFavorites) {
    items = items.filter((c) => state.favorites.includes(c.id));
  }
  // бонус: фільтр за статусом — тільки на клієнті, без нового запиту
  if (state.statusFilter) {
    items = items.filter((c) => c.status === state.statusFilter);
  }

  items.forEach((character) => {
    list.appendChild(buildCard(character));
  });

  return list;
}

// Картка (п.2 контракт: .card, data-id, img, .name, статус і вид)
function buildCard(character) {
  const card = el("div", "card");
  card.dataset.id = String(character.id);

  if (state.selectedId === character.id) card.classList.add("selected");
  if (state.favorites.includes(character.id)) card.classList.add("favorite");

  const img = document.createElement("img");
  img.src = character.image;
  img.alt = character.name;
  card.appendChild(img);

  card.appendChild(el("div", "name", character.name));
  card.appendChild(
    el("div", "meta", character.status + " — " + character.species),
  );

  // Нотатка, якщо є (п.6)
  if (state.notes[character.id]) {
    card.appendChild(el("div", "note", state.notes[character.id]));
  }

  // п.5: клік додає/прибирає id з масиву обраних + localStorage
  const favBtn = document.createElement("button");
  favBtn.type = "button";
  favBtn.className = "fav";
  favBtn.textContent = state.favorites.includes(character.id) ? "★" : "☆";
  favBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (state.favorites.includes(character.id)) {
      state.favorites = state.favorites.filter((id) => id !== character.id);
    } else {
      state.favorites = [...state.favorites, character.id];
    }
    saveFavorites();
    render();
  });
  card.appendChild(favBtn);

  // п.2: клік по картці -> обрана для нотатки (клас selected)
  card.addEventListener("click", () => {
    state.selectedId = state.selectedId === character.id ? null : character.id;
    state.noteError = null;
    render();
  });

  return card;
}

// ---------- INIT ----------
// бонус: відновлюємо пошук з #name=... при старті / кнопках назад-вперед
state.search = readSearchFromHash();
window.addEventListener("hashchange", () => {
  const fromHash = readSearchFromHash();
  if (fromHash === state.search) return;
  state.search = fromHash;
  state.selectedId = null;
  state.noteError = null;
  fetchCharacters(buildUrl());
});
fetchCharacters(buildUrl());
