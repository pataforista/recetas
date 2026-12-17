import { INGREDIENTS, INGREDIENT_SHELF_LIFE } from "./data/ingredients.js";
import { SEASONALITY_MX } from "./data/seasonality_mx.js";
import { MEALPREP_BASES } from "./data/mealprep_bases.js";
import { HEALTH_RULES } from "./data/health_rules.js";
import { RECIPES } from "./data/recipes.js";
import {
    getAllRecipes,
    sortRecipes,
    getAllFamilies,
    getAllMealTypes
} from "./modules/recipes-module.js";
import {
    buildRecipeShareText,
    buildRecipePrintHtml,
    renderRecipeSheetImage,
    slugify
} from "./modules/recipe-share.js";

const STORAGE_KEYS = {
    inventory: "milpa_nime_inventory_v1",
    cravings: "milpa_nime_cravings_v1",
    weeklyPlan: "milpa_nime_weekly_plan_v1",
    shoppingList: "milpa_nime_shopping_list_v1",
    customLists: "milpa_nime_custom_lists_v1",
    wasteLog: "milpa_nime_waste_log_v1",
    recentSuggestedRecipes: "milpa_nime_recent_recipes_v1",
    cookHistory: "milpa_nime_cook_history_v1",
    favorites: "milpa_nime_favorites_v1"
};

const CRAVINGS = [
    { id: "rapido", label: "Rápido", icon: "⚡" },
    { id: "casero", label: "Casero", icon: "🏠" },
    { id: "ligero", label: "Ligero", icon: "🥗" },
    { id: "llenador", label: "Llenador", icon: "🍲" },
    { id: "saludable", label: "Saludable", icon: "❤️" }
];

const CATEGORY_ORDER = ["milpa", "leguminosas", "verduras", "proteinas", "lacteos", "cereales", "basicos", "grasas", "hierbas", "frutas"];

// ─── Storage Location System ───
const LOCATIONS = {
    refri:      { label: "Refri",      icon: "ac_unit",           shelfMultiplier: 1.0 },
    congelador: { label: "Congelador", icon: "kitchen",           shelfMultiplier: 6.0 },
    despensa:   { label: "Despensa",   icon: "shelves",           shelfMultiplier: 1.0 },
    otro:       { label: "Otro",       icon: "inventory_2",       shelfMultiplier: 1.0 }
};

// Default location based on ingredient category
function getDefaultLocation(category) {
    const refriCategories = ["lacteos", "proteinas", "frutas", "verduras", "milpa"];
    const despensaCategories = ["leguminosas", "cereales", "basicos", "grasas", "hierbas"];
    if (refriCategories.includes(category)) return "refri";
    if (despensaCategories.includes(category)) return "despensa";
    return "otro";
}

const CATEGORY_DESCRIPTIONS = {
    all: { name: "Todos", description: "Ver todos los ingredientes" },
    milpa: { name: "Milpa", description: "Base de la cocina mexicana 🌽" },
    verduras: { name: "Verduras y chiles", description: "Hortalizas frescas" },
    proteinas: { name: "Proteínas", description: "Carnes, huevos, pescado" },
    leguminosas: { name: "Leguminosas", description: "Frijoles y lentejas" },
    cereales: { name: "Cereales", description: "Granos y harinas" },
    lacteos: { name: "Lácteos", description: "Quesos y leche" },
    basicos: { name: "Básicos", description: "Aceite, sal, especias" },
    grasas: { name: "Grasas y aceites", description: "Ingredientes para cocinar" },
    hierbas: { name: "Hierbas y especias", description: "Para sazonar" },
    frutas: { name: "Frutas", description: "Frutas frescas" }
};

// Subcategorías para expandir - mapeo de keywords en ingredient IDs
const SUBCATEGORIES = {
    proteinas: [
        { id: "carnes_rojas", name: "Carnes rojas", keywords: ["res_", "cerdo_", "chorizo", "cecina", "longaniza", "barbacoa", "carnitas", "cabrito", "brisket"] },
        { id: "pollo", name: "Pollo", keywords: ["pollo", "pechuga"] },
        { id: "pescado", name: "Pescado y mariscos", keywords: ["atun", "salmon", "sardina", "pescado_", "camaron", "pulpo", "anchoa"] },
        { id: "huevos", name: "Huevos", keywords: ["huevo"] },
        { id: "vegetariano", name: "Vegetariano", keywords: ["tofu", "tempeh", "edamame", "hummus"] }
    ],
    verduras: [
        { id: "chiles", name: "Chiles", keywords: ["chile_", "rajas_"] },
        { id: "jitomates", name: "Tomates", keywords: ["jitomate", "tomate_"] },
        { id: "leafy_greens", name: "Verduras de hoja", keywords: ["lechuga", "espinaca", "verdolaga", "quelites"] },
        { id: "otros", name: "Otros" }
    ]
};

// ─── Urgency Calculation System ───

/**
 * Calcula el estado de urgencia de un item según fecha de compra y vida útil
 * @param {number} purchaseDate - timestamp de cuando se compró
 * @param {number} estimatedShelfLife - días de vida útil estimada
 * @returns {Object} {status, percentage, daysRemaining}
 */
function calculateUrgency(purchaseDate, estimatedShelfLife) {
    if (!purchaseDate) return { status: "unknown", percentage: 0, daysRemaining: estimatedShelfLife };
    const now = Date.now();
    const daysElapsed = Math.floor((now - purchaseDate) / (1000 * 60 * 60 * 24));
    const percentageUsed = (daysElapsed / estimatedShelfLife) * 100;
    const daysRemaining = estimatedShelfLife - daysElapsed;

    let status;
    if (percentageUsed > 100) {
        status = "expired";
    } else if (percentageUsed >= 70) {
        status = "urgent";
    } else if (percentageUsed >= 30) {
        status = "aging";
    } else {
        status = "fresh";
    }

    return { status, percentage: percentageUsed, daysRemaining };
}

/**
 * Obtiene la vida útil estimada para un ingrediente
 */
function getDefaultShelfLife(ingredientId, category) {
    const shelfLifeCategory = mapCategoryToShelfLifeKey(category);
    const categoryData = INGREDIENT_SHELF_LIFE[shelfLifeCategory];
    if (!categoryData) return 14;

    if (ingredientId && categoryData.items && categoryData.items[ingredientId]) {
        return categoryData.items[ingredientId];
    }

    return categoryData.default || 14;
}

const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const state = {
    inventory: loadInventory(),
    selectedCravings: loadCravings(),
    weeklyPlan: loadWeeklyPlan(),
    shoppingList: loadShoppingList(),
    wasteLog: loadWasteLog(),
    currentMonth: new Date().getMonth() + 1,
    recentSuggestedRecipes: loadRecentSuggestedRecipes(),
    cookHistory: loadCookHistory(),
    favorites: loadFavorites(),
    customLists: [],
    activeCustomListId: null,
    groceryView: "auto"
};

// ─── Global State & Timers ───
let _inventoryDebounceTimer = null;
let _globalSearchDebounceTimer = null;
let _browserDebounceTimer = null;
let _recipesSearchDebounceTimer = null;

function maybeImportFromUrl() {
    // Import sync payload from URL hash if present
    const hash = window.location.hash;
    if (!hash.includes("sync=")) return;
    try {
        const payload = decodeURIComponent(hash.split("sync=")[1]);
        const data = JSON.parse(payload);
        if (data.inventory) {
            showConfirm(
                "¿Importar datos del enlace?",
                "Se importarán tu inventario, plan y lista de compras desde el enlace compartido.",
                () => {
                    if (data.inventory) state.inventory = data.inventory;
                    if (data.weeklyPlan) state.weeklyPlan = data.weeklyPlan;
                    if (data.shoppingList) state.shoppingList = data.shoppingList;
                    if (data.selectedCravings) state.selectedCravings = data.selectedCravings;
                    persistInventory();
                    persistWeeklyPlan();
                    persistShoppingList();
                    persistCravings();
                    init();
                    showToast("Datos importados desde enlace");
                    history.replaceState(null, "", window.location.pathname);
                }
            );
        }
    } catch { /* silently ignore malformed URLs */ }
}

// ─── Helper Functions ───

function capitalize(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
}

// ─── Etiquetas compartidas (catálogo, selector y detalle) ───
const FAMILY_LABELS = {
    leguminosas: "Leguminosas", pollo: "Pollo", res: "Res", cerdo: "Cerdo",
    pescados: "Pescados", huevo: "Huevo", queso: "Queso", verduras: "Verduras",
    maiz: "Maíz", cereales: "Cereales", postres: "Postres", basicos: "Básicos"
};
const MEALTYPE_LABELS = {
    comida: "Comida", desayuno: "Desayuno", cena: "Cena", colacion: "Colación",
    comida_indulgente: "Antojo indulgente", postre: "Postre"
};
const EFFORT_LABELS = { bajo: "Esfuerzo bajo", medio: "Esfuerzo medio", alto: "Esfuerzo alto" };
// Preparaciones que una receta deja listas pero que no son una base del catálogo de meal prep
const EXTRA_BASE_LABELS = {
    stew_base: "Guiso de res base",
    tamales_congelados: "Tamales congelados",
    tortitas_lenteja: "Tortitas de lenteja",
    tinga_vegetal: "Tinga de zanahoria",
    caldo_habas: "Caldo de habas",
    lentejas_cocidas: "Lentejas cocidas"
};
function familyLabel(f) { return FAMILY_LABELS[f] || capitalize(f || ""); }
function mealTypeLabel(t) { return MEALTYPE_LABELS[t] || capitalize(String(t || "").replace(/_/g, " ")); }
function baseLabel(id) {
    const base = MEALPREP_BASES.find((b) => b.id === id);
    if (base) return base.name;
    return EXTRA_BASE_LABELS[id] || capitalize(String(id).replace(/_/g, " "));
}
function recipeLabelById(id) {
    const r = RECIPES.find((x) => x.id === id);
    return r ? r.name : capitalize(String(id).replace(/_/g, " "));
}
const baseLabels = (ids) => (ids || []).map(baseLabel).join(", ");
const recipeLabels = (ids) => (ids || []).map(recipeLabelById).join(", ");
/** Búsqueda de catálogo: sin acentos, sobre nombre, descripción, familia e ingredientes */
function recipeMatchesSearch(recipe, query) {
    const q = normalizeString(query);
    if (!q) return true;
    if (normalizeString(recipe.name).includes(q) ||
        normalizeString(recipe.description || "").includes(q) ||
        normalizeString(familyLabel(recipe.family)).includes(q)) return true;
    const ids = [...(recipe.ingredientsRequired || []), ...(recipe.ingredientsOptional || [])];
    return ids.some(id => {
        const name = INGREDIENTS.find(i => i.id === id)?.name || id;
        return normalizeString(name).includes(q);
    });
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeString(str) {
    if (!str) return "";
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function highlight(text, query) {
    if (!query) return escapeHtml(text);
    const escaped = escapeHtml(text);
    const re = new RegExp(`(${escapeRegExp(query)})`, "gi");
    return escaped.replace(re, "<mark>$1</mark>");
}

function getCategoryIcon(category) {
    const icons = {
        all: "category",
        milpa: "agriculture",
        leguminosas: "eco",
        verduras: "nutrition",
        proteinas: "egg_alt",
        lacteos: "water_drop",
        cereales: "grass",
        basicos: "kitchen",
        grasas: "oil_barrel",
        hierbas: "potted_plant",
        frutas: "nutrition"
    };
    return icons[category] || "inventory_2";
}

function getCravingIcon(craving) {
    const icons = {
        rapido: "speed",
        reconfortante: "volunteer_activism",
        mexicano: "flag",
        picante: "local_fire_department",
        ligero: "leafy_greens",
        saludable: "favorite",
        fresco: "ac_unit",
        caldoso: "ramen_dining",
        llenador: "restaurant",
        dulce: "cake",
        crujiente: "bakery_dining",
        cremoso: "icecream",
        elegante: "wine_bar",
        antojo: "fastfood",
        internacional: "public"
    };
    return icons[craving] || "mood";
}

/** Antojos de una receta. "Casero" (botón de la app) también abarca lo
 *  reconfortante: antes ninguna receta tenía "casero" y ese botón no hacía nada. */
function cravingsOf(recipe) {
    const c = recipe.cravings || [];
    return c.includes("reconfortante") && !c.includes("casero") ? [...c, "casero"] : c;
}

function humanizeCraving(value) {
    const table = {
        rapido: "Rápido",
        reconfortante: "Reconfortante",
        mexicano: "Mexicano",
        picante: "Picante 🌶️",
        ligero: "Ligero",
        saludable: "Saludable",
        fresco: "Fresco",
        caldoso: "Caldoso",
        llenador: "Llenador",
        dulce: "Dulce",
        crujiente: "Crujiente",
        cremoso: "Cremoso",
        elegante: "Elegante",
        antojo: "Antojo",
        internacional: "Internacional"
    };
    return table[value] || value.split("_").map(capitalize).join(" ");
}

/**
 * Mapea categorías de ingredientes (español) a categorías de vida útil (inglés)
 */
function mapCategoryToShelfLifeKey(category) {
    const map = {
        lacteos: "dairy",
        verduras: "produce",
        frutas: "produce",
        proteinas: "meat",
        milpa: "pantry",
        leguminosas: "pantry",
        cereales: "pantry",
        basicos: "pantry",
        grasas: "pantry",
        hierbas: "pantry"
    };
    return map[category] || "other";
}

// ─── DOM refs ───
const inventoryFiltersEl = document.getElementById("inventoryFilters");
const inventoryListEl = document.getElementById("inventoryList");
const cravingChipsEl = document.getElementById("cravingChips");
const suggestBtn = document.getElementById("suggestBtn");
const resultsEl = document.getElementById("results");
const summaryBoxEl = document.getElementById("summaryBox");
const mealPrepBoxEl = document.getElementById("mealPrepBox");

// ─── Chip group helper ───
function getSelectedChipValue(groupId) {
    const active = document.querySelector(`#${groupId} .option-chip.active`);
    return active ? active.dataset.value : null;
}

let activeCategoryFilter = "all";
// Pending day assignment state for day picker modal
let _pendingRecipeId = null;

// ─── Init ───
function init() {
    // Load customLists from storage on every init
    state.customLists = loadCustomLists();

    initCollapsibles();
    initModalDismiss();
    // Critical path - render UI immediately
    renderInventoryFilters();
    renderInventory();
    renderCravings();
    bindEvents();
    renderInitialMessage();

    updateGroceryBadge();
    setupBackupEvents();
    setupOfflineDetection();
    setupPWAInstall();

    // FAB starts hidden (default view is "today", FAB only shows in grocery)
    const fabContainer = document.getElementById("fabContainer");
    if (fabContainer) fabContainer.classList.add("fab-hidden");

    // Initialize FAB immediately (needed for quick navigation)
    initFAB();
    initRouting();
    renderQuickAccess();
    if (!document.body.dataset.shareWired) {
        document.body.dataset.shareWired = "true";
        setupShareRecipeEvents();
    }

    // Defer non-critical initialization to avoid blocking
    requestIdleCallback(() => {
        handleShortcutParam();
        maybeImportFromUrl();
        openRecipeFromHash();
        initSearch();
        registerSW();
    }, { timeout: 2000 });
}

function initCollapsibles() {
    document.querySelectorAll('.section-toggle').forEach(toggle => {
        const panel = toggle.closest('.panel');
        toggle.setAttribute('role', 'button');
        toggle.setAttribute('tabindex', '0');
        const sync = () => toggle.setAttribute('aria-expanded', String(!panel.classList.contains('collapsed')));
        const flip = () => { panel.classList.toggle('collapsed'); sync(); };
        sync();
        toggle.addEventListener('click', flip);
        toggle.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
        });
    });
}

// Handle ?view= query param from manifest shortcuts
function handleShortcutParam() {
    const params = new URLSearchParams(window.location.search);
    const view = params.get("view");
    if (view && VIEW_META[view]) {
        showView(view);
    }
}

function bindEvents() {
    if (document.body.dataset.eventsWired) return;
    document.body.dataset.eventsWired = "true";

    suggestBtn.addEventListener("click", handleSuggest);
    document.getElementById("surpriseBtn")?.addEventListener("click", handleSurprise);
    document.getElementById("surpriseBtnEmpty")?.addEventListener("click", handleSurprise);
    document.getElementById("topSurpriseBtn")?.addEventListener("click", handleQuickPick);
    document.getElementById("updateBtn")?.addEventListener("click", () => window.location.reload());

    // Acceso rápido a "Sorpréndeme" desde cualquier vista (header)
    document.getElementById("headerSurpriseBtn")?.addEventListener("click", () => {
        showView("today");
        window.scrollTo({ top: 0, behavior: "smooth" });
        handleQuickPick();
    });

    document.getElementById("clearFiltersBtn")?.addEventListener("click", () => {
        state.selectedCravings = [];
        renderCravings();
        document.querySelectorAll('.option-chip').forEach(c => c.classList.remove('active'));
        document.querySelector('#timeChips .option-chip[data-value="30"]')?.classList.add('active');
        document.querySelector('#modeChips .option-chip[data-value="today"]')?.classList.add('active');
    });

    const clearPlanBtn = document.getElementById("clearPlanBtn");
    if (clearPlanBtn) {
        clearPlanBtn.addEventListener("click", () => {
            showConfirm(
                "¿Borrar el plan semanal?",
                "Se eliminarán todas las recetas asignadas a la semana.",
                () => {
                    state.weeklyPlan = {};
                    persistWeeklyPlan();
                    renderPlanner();
                    showToast("Plan semanal borrado");
                }
            );
        });
    }

    // Chip groups for Time and Mode
    document.querySelectorAll('#timeChips .option-chip, #modeChips .option-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            chip.closest('.option-chips-group').querySelectorAll('.option-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
        });
    });

    // Expiring banner: "Cocinar esto" button
    document.getElementById("expiringRescueBtn")?.addEventListener("click", () => {
        const rescueChip = document.querySelector('#modeChips .option-chip[data-value="rescue"]');
        if (rescueChip) {
            document.querySelectorAll('#modeChips .option-chip').forEach(c => c.classList.remove('active'));
            rescueChip.classList.add('active');
        }
        showToast("Modo Rescate: buscando recetas para lo urgente");
        handleSuggest();
    });


    buildDayPickerButtons();
    setupGroceryEvents();
    initNavigation();

    // ─── Modal: Day Picker ───
    document.getElementById("cancelDayPicker")?.addEventListener("click", closeDayPicker);

    // ─── Modal: Confirm ───
    document.getElementById("confirmCancel")?.addEventListener("click", closeConfirmModal);

    // ─── Craving Menu Button ───
    document.getElementById("cravingMenuBtn")?.addEventListener("click", openCravingModal);
    document.getElementById("cravingMenuModal")?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeCravingModal();
    });
    document.querySelector("#cravingMenuModal .modal-close")?.addEventListener("click", closeCravingModal);

    // ─── Inventory Menu Button ───
    document.getElementById("inventoryMenuBtn")?.addEventListener("click", openInventoryModal);
    document.getElementById("inventoryFilterModal")?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeInventoryModal();
    });
    document.querySelector("#inventoryFilterModal .modal-close")?.addEventListener("click", closeInventoryModal);

    // ─── Sync / Share ───
    document.getElementById("shareSyncBtn")?.addEventListener("click", handleShareSync);
    document.getElementById("importSyncBtn")?.addEventListener("click", () => {
        document.getElementById("syncModal")?.classList.remove("hidden");
    });
    document.getElementById("syncCancel")?.addEventListener("click", () => {
        document.getElementById("syncModal")?.classList.add("hidden");
    });
    document.getElementById("syncApply")?.addEventListener("click", () => {
        const payload = document.getElementById("syncPayloadInput")?.value || "";
        if (payload) {
            try {
                const hashIdx = payload.indexOf("sync=");
                const rawData = hashIdx >= 0 ? decodeURIComponent(payload.slice(hashIdx + 5)) : payload;
                const data = JSON.parse(rawData);
                if (data.inventory) {
                    state.inventory = data.inventory;
                    if (data.weeklyPlan) state.weeklyPlan = data.weeklyPlan;
                    if (data.shoppingList) state.shoppingList = data.shoppingList;
                    if (data.selectedCravings) state.selectedCravings = data.selectedCravings;
                    persistInventory(); persistWeeklyPlan(); persistShoppingList(); persistCravings();
                    document.getElementById("syncModal")?.classList.add("hidden");
                    init();
                    showToast("Datos importados correctamente");
                } else {
                    showToast("Error: el enlace no contiene datos válidos");
                }
            } catch {
                showToast("Error: el enlace o código no es válido");
            }
        }
    });

    // ─── Add Recipe to List modal ───
    initAddRecipeToList();
}

function updateInventoryBadge() {
    const count = Object.values(state.inventory).filter((v) => v.has).length;
    const badge = document.getElementById("inventoryCount");
    if (badge) {
        badge.textContent = count > 0 ? `${count} seleccionados` : "Sin selección";
    }
}

function initNavigation() {
    if (document.body.dataset.navWired) return;
    document.body.dataset.navWired = "true";
    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.addEventListener("click", () => {
            const viewId = btn.getAttribute("data-view");
            showView(viewId);
        });
    });
}

const VIEW_META = {
    today:    { subtitle: "Qué cocinar hoy con lo que hay" },
    planner:  { subtitle: "Plan de comidas de la semana" },
    mealprep: { subtitle: "Prepara bases para la semana" },
    grocery:  { subtitle: "Lista de compras" },
    recipes:  { subtitle: "Todo el catálogo" },
};

function showView(viewId, { pushHistory = true } = {}) {
    if (!VIEW_META[viewId]) return;
    document.querySelectorAll(".nav-item").forEach((btn) => {
        const isActive = btn.getAttribute("data-view") === viewId;
        btn.classList.toggle("active", isActive);
        if (isActive) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
    });
    document.querySelectorAll(".page-view").forEach((view) => {
        view.classList.toggle("active", view.id === `view-${viewId}`);
    });

    // FAB only makes sense in grocery view
    const fabContainer = document.getElementById("fabContainer");
    if (fabContainer) fabContainer.classList.toggle("fab-hidden", viewId !== "grocery");

    // Update header subtitle
    const subtitle = document.querySelector(".app-header .subtitle");
    if (subtitle && VIEW_META[viewId]) subtitle.textContent = VIEW_META[viewId].subtitle;

    if (viewId === "planner") renderPlanner();
    if (viewId === "mealprep") renderMealPrepInitial();
    if (viewId === "grocery") { renderGroceryHub(); updateGroceryBadge(); }
    if (viewId === "recipes") initializeRecipesView();

    // Refleja la pestaña activa en la URL para que recargar la página o usar
    // el botón atrás/adelante del navegador no te regrese siempre a "Hoy".
    if (pushHistory) {
        const targetHash = `#${viewId}`;
        if (window.location.hash !== targetHash && !window.location.hash.includes("sync=")) {
            history.pushState({ view: viewId }, "", targetHash);
        }
    }
}

/** Restaura la pestaña activa desde el hash de la URL y engancha atrás/adelante */
function initRouting() {
    const hashView = window.location.hash.replace(/^#\/?/, "");
    if (hashView && hashView !== "today" && VIEW_META[hashView]) {
        showView(hashView, { pushHistory: false });
    }

    window.addEventListener("popstate", (e) => {
        // Atrás cierra primero cualquier diálogo abierto (compartir, elegir día…)
        document.querySelectorAll(".modal-overlay:not(.hidden)").forEach(m => m.classList.add("hidden"));
        // Atrás/adelante con una receta: abrirla o cerrarla según la URL
        if (recipeIdFromHash()) { openRecipeFromHash(); return; }
        const keep = _keepBrowserOnPop;
        _keepBrowserOnPop = false;
        const browser = document.getElementById("recipesBrowserModal");
        if (!keep && browser && !browser.classList.contains("hidden")) closeRecipesBrowserModal();
        const view = e.state?.view || window.location.hash.replace(/^#\/?/, "") || "today";
        if (VIEW_META[view]) {
            showView(view, { pushHistory: false });
        }
    });
}

// ─── Grocery Nav Badge ───
function updateGroceryBadge() {
    const badge = document.getElementById("groceryNavBadge");
    if (!badge) return;
    // Count unchecked items across all grocery lists
    const autoItems = (state.shoppingList || []).filter(i => !i.checked).length;
    const customLists = loadCustomLists();
    const customItems = customLists.reduce((sum, l) => sum + (l.items || []).filter(i => !i.checked).length, 0);
    const total = autoItems + customItems;
    if (total > 0) {
        badge.textContent = total > 99 ? "99+" : String(total);
        badge.classList.remove("hidden");
    } else {
        badge.classList.add("hidden");
    }
}

// ─── Offline Detection ───
function setupOfflineDetection() {
    const banner = document.getElementById("offlineBanner");
    const update = () => banner.classList.toggle("hidden", navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
}

// ─── Toast ───
function showToast(message, actionText = null, actionCb = null, duration = 4000) {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = "toast";

    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (actionText && actionCb) {
        const btn = document.createElement("button");
        btn.className = "toast-action";
        btn.textContent = actionText;
        btn.addEventListener("click", () => {
            actionCb();
            toast.classList.add("exit");
            setTimeout(() => toast.remove(), 300);
        });
        toast.appendChild(btn);
    }

    container.appendChild(toast);

    setTimeout(() => {
        if (toast.parentElement) {
            toast.classList.add("exit");
            toast.addEventListener("animationend", () => toast.remove());
        }
    }, duration);
}

/**
 * Shows a toast with multiple action buttons (choice toast).
 * choices = [{text, cb}]
 */

// ─── Shopping List Helpers ───


// ─── Confirm Modal ───
let _confirmCallback = null;

function showConfirm(title, message, onConfirm) {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmMessage").textContent = message;
    _confirmCallback = onConfirm;

    const modal = document.getElementById("confirmModal");
    modal.classList.remove("hidden");

    // onclick (no addEventListener): evita apilar un handler nuevo cada vez
    // que se abre el diálogo y se cancela.
    const okBtn = document.getElementById("confirmOk");
    okBtn.onclick = () => {
        const callback = _confirmCallback;
        closeConfirmModal();
        callback?.();
    };
    okBtn.focus();
}

function closeConfirmModal() {
    document.getElementById("confirmModal").classList.add("hidden");
    _confirmCallback = null;
}

// ─── Day Picker Modal ───
function buildDayPickerButtons() {
    const grid = document.getElementById("dayPickerGrid");
    grid.innerHTML = "";
    DAYS.forEach((day) => {
        const btn = document.createElement("button");
        btn.className = "day-btn";
        btn.type = "button";
        btn.textContent = capitalize(day);
        btn.addEventListener("click", () => assignRecipeToDay(day));
        grid.appendChild(btn);
    });
}

function openDayPicker(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    _pendingRecipeId = recipeId;
    document.getElementById("dayPickerRecipeName").textContent = recipe ? `"${recipe.name}"` : "";
    document.getElementById("dayPickerModal").classList.remove("hidden");
}

function closeDayPicker() {
    document.getElementById("dayPickerModal").classList.add("hidden");
    _pendingRecipeId = null;
}

function assignRecipeToDay(day) {
    if (!_pendingRecipeId) return;
    state.weeklyPlan[day] = _pendingRecipeId;
    persistWeeklyPlan();
    const recipe = RECIPES.find((r) => r.id === _pendingRecipeId);
    closeDayPicker();
    showToast(`${recipe?.name ?? "Receta"} asignada al ${day}`, "Ver Plan", () => showView("planner"));
}

// ─── Craving Modal ───
function openCravingModal() {
    const modal = document.getElementById("cravingMenuModal");
    if (modal) {
        modal.classList.remove("hidden");
    }
}

function closeCravingModal() {
    const modal = document.getElementById("cravingMenuModal");
    if (modal) {
        modal.classList.add("hidden");
    }
}

// ─── Inventory Modal ───
function openInventoryModal() {
    const modal = document.getElementById("inventoryFilterModal");
    if (modal) {
        modal.classList.remove("hidden");
    }
}

function closeInventoryModal() {
    const modal = document.getElementById("inventoryFilterModal");
    if (modal) {
        modal.classList.add("hidden");
    }
}

// ─── Inventory ───
function renderInventoryFilters() {
    const categories = ["all", ...CATEGORY_ORDER.filter((cat) => INGREDIENTS.some((i) => i.category === cat))];
    inventoryFiltersEl.innerHTML = "";

    const inventoryFilterGrid = document.getElementById("inventoryFilterGrid");
    if (inventoryFilterGrid) inventoryFilterGrid.innerHTML = "";

    // Mostrar solo 3 categorías principales en scroll, el resto en modal
    const visibleCount = 3;
    const visibleCategories = categories.slice(0, visibleCount);
    const hiddenCategories = categories.slice(visibleCount);

    const createCategoryChip = (category, showCounter = false) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `chip ${activeCategoryFilter === category ? "active" : ""}`;
        const iconName = getCategoryIcon(category);
        const categoryName = CATEGORY_DESCRIPTIONS[category]?.name || capitalize(category);
        btn.setAttribute("aria-label", `Filtrar por ${categoryName}`);

        if (showCounter && category !== "all") {
            const count = countIngredientsByCategory(category);
            btn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span> <span>${categoryName}</span> <span class="chip-counter">${count}</span>`;
        } else {
            btn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span> ${categoryName}`;
        }

        btn.addEventListener("click", () => {
            activeCategoryFilter = category;
            closeInventoryModal();
            renderInventoryFilters();
            renderInventory();
        });
        return btn;
    };

    // Render visible filters in scrollable container
    const filtersFragment = document.createDocumentFragment();
    visibleCategories.forEach((category) => {
        filtersFragment.appendChild(createCategoryChip(category));
    });
    inventoryFiltersEl.appendChild(filtersFragment);

    // Show/hide menu button based on hidden categories
    const menuBtn = document.getElementById("inventoryMenuBtn");
    if (hiddenCategories.length > 0) {
        menuBtn.style.display = "flex";
    } else {
        menuBtn.style.display = "none";
    }

    // Populate modal grid with enhanced category cards
    if (inventoryFilterGrid) {
        const gridFragment = document.createDocumentFragment();
        categories.forEach((category) => {
            const categoryCard = document.createElement("div");
            categoryCard.className = "category-card";
            const hasSubcategories = SUBCATEGORIES[category] && SUBCATEGORIES[category].length > 0;

            const iconName = getCategoryIcon(category);
            const desc = CATEGORY_DESCRIPTIONS[category] || { name: capitalize(category), description: "" };
            const count = countIngredientsByCategory(category);

            categoryCard.innerHTML = `
                <div class="category-card-inner ${activeCategoryFilter === category ? "active" : ""}">
                    <div class="category-icon">
                        <span class="material-symbols-outlined" aria-hidden="true">${iconName}</span>
                    </div>
                    <div class="category-info">
                        <div class="category-name">${desc.name}</div>
                        <div class="category-count">${count} ingredientes</div>
                        <div class="category-description">${desc.description}</div>
                    </div>
                    ${hasSubcategories ? `<div class="category-expand-icon">
                        <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>
                    </div>` : ''}
                </div>
                ${hasSubcategories ? `<div class="category-subcategories hidden">
                    ${SUBCATEGORIES[category].map(sub => `
                        <button type="button" class="subcategory-btn" data-category="${category}" data-subcategory="${sub.id}">
                            <span class="material-symbols-outlined" aria-hidden="true">subdirectory_arrow_right</span>
                            ${sub.name}
                        </button>
                    `).join('')}
                </div>` : ''}
            `;

            // Evento para categoría principal
            const cardInner = categoryCard.querySelector(".category-card-inner");
            if (cardInner) {
                cardInner.addEventListener("click", (e) => {
                    if (e.target.closest(".category-expand-icon")) {
                        // Expandir/contraer subcategorías
                        const subcats = categoryCard.querySelector(".category-subcategories");
                        if (subcats) {
                            subcats.classList.toggle("hidden");
                            categoryCard.querySelector(".category-expand-icon span").textContent =
                                subcats.classList.contains("hidden") ? "expand_more" : "expand_less";
                        }
                    } else {
                        // Click en categoría principal
                        activeCategoryFilter = category;
                        closeInventoryModal();
                        renderInventoryFilters();
                        renderInventory();
                    }
                });
            }

            // Eventos para subcategorías
            categoryCard.querySelectorAll(".subcategory-btn").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    activeCategoryFilter = category;
                    // TODO: En futuras versiones, permitir filtrar por subcategoría
                    closeInventoryModal();
                    renderInventoryFilters();
                    renderInventory();
                });
            });

            gridFragment.appendChild(categoryCard);
        });
        inventoryFilterGrid.appendChild(gridFragment);
    }
}


// Contar ingredientes por categoría
function countIngredientsByCategory(category) {
    if (category === "all") {
        return INGREDIENTS.length;
    }
    return INGREDIENTS.filter(i => i.category === category).length;
}

function renderInventory() {
    inventoryListEl.innerHTML = "";
    renderExpiringBanner();

    const allCategories = CATEGORY_ORDER.filter(cat => 
        INGREDIENTS.some(ing => ing.category === cat)
    );
    // El chip de categoría activo limita la lista; "all" muestra todo.
    const categories = activeCategoryFilter === "all"
        ? allCategories
        : allCategories.filter(cat => cat === activeCategoryFilter);

    const fragment = document.createDocumentFragment();

    categories.forEach(cat => {
        const categoryIngs = INGREDIENTS.filter(ing => ing.category === cat);
        const selectedCount = categoryIngs.filter(ing => state.inventory[ing.id]?.has).length;
        
        // Category Header
        const header = document.createElement("div");
        header.className = "inventory-section-header";
        header.id = `cat-header-${cat}`;
        header.innerHTML = `
            <span class="cat-icon material-symbols-outlined" aria-hidden="true">${getCategoryIcon(cat)}</span>
            <h3>${capitalize(cat)} <span class="cat-count">(${selectedCount}/${categoryIngs.length})</span></h3>
        `;
        fragment.appendChild(header);

        categoryIngs.forEach(item => {
            const isOwned = !!state.inventory[item.id]?.has;
            const row = document.createElement("div");
            row.className = `inventory-item ${isOwned ? "has-item" : ""}`;
            row.dataset.id = item.id;

            row.innerHTML = `
                <div class="checkbox-wrap">
                    <input type="checkbox" aria-label="Tengo ${escapeHtml(item.name)}" ${isOwned ? "checked" : ""} />
                </div>
                <div class="item-main">
                    <span class="item-icon material-symbols-outlined" aria-hidden="true">${getCategoryIcon(item.category)}</span>
                    <span class="item-name">${item.name}</span>
                </div>
                <div class="item-controls">
                    <select class="urgency-select" title="Urgencia">
                        <option value="normal" ${state.inventory[item.id]?.urgency === "normal" ? "selected" : ""}>Normal</option>
                        <option value="soon" ${state.inventory[item.id]?.urgency === "soon" ? "selected" : ""}>Pronto</option>
                        <option value="urgent" ${state.inventory[item.id]?.urgency === "urgent" ? "selected" : ""}>Urgente</option>
                    </select>
                    <select class="location-select" title="Ubicación">
                        <option value="pantry" ${state.inventory[item.id]?.location === "pantry" ? "selected" : ""}>Despensa</option>
                        <option value="fridge" ${state.inventory[item.id]?.location === "fridge" ? "selected" : ""}>Refri</option>
                        <option value="freezer" ${state.inventory[item.id]?.location === "freezer" ? "selected" : ""}>Congela</option>
                    </select>
                    ${isOwned ? `<button type="button" class="spoiled-btn" title="Se echó a perder" aria-label="Marcar ${item.name} como desperdiciado"><span class="material-symbols-outlined" aria-hidden="true">delete</span></button>` : ""}
                </div>
            `;

            const checkbox = row.querySelector('input[type="checkbox"]');
            checkbox.addEventListener('change', (e) => {
                e.stopPropagation();
                toggleIngredient(item.id);
            });

            const urgencySelect = row.querySelector('.urgency-select');
            urgencySelect.addEventListener('change', (e) => {
                e.stopPropagation();
                updateUrgency(item.id, e.target.value);
            });

            const locationSelect = row.querySelector('.location-select');
            locationSelect.addEventListener('change', (e) => {
                e.stopPropagation();
                updateLocation(item.id, e.target.value);
            });

            const spoiledBtn = row.querySelector('.spoiled-btn');
            if (spoiledBtn) {
                spoiledBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    markSpoiled(item.id);
                });
            }

            row.addEventListener('click', (e) => {
                if (e.target.tagName !== "SELECT" && e.target.tagName !== "INPUT") {
                    checkbox.click();
                }
            });

            fragment.appendChild(row);
        });
    });

    inventoryListEl.appendChild(fragment);
    // El atajo por categoría solo tiene sentido cuando se ven todas.
    renderInventoryQuickNav(activeCategoryFilter === "all" ? categories : []);
    updateInventoryBadge();

    // Marcar/desmarcar reconstruye la lista: reaplica la búsqueda vigente
    // para que no "se pierda" el filtro tras cada toque.
    const searchInput = document.getElementById("inventorySearch");
    if (searchInput && searchInput.value.trim()) filterInventory(searchInput.value);
}

function renderInventoryQuickNav(categories) {
    const nav = document.getElementById("categoryQuickNav");
    if (!nav) return;
    nav.innerHTML = "";

    categories.forEach(cat => {
        const btn = document.createElement("button");
        btn.className = "nav-chip";
        btn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${getCategoryIcon(cat)}</span> ${capitalize(cat)}`;
        btn.addEventListener("click", () => {
            const el = document.getElementById(`cat-header-${cat}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        nav.appendChild(btn);
    });
}

// ─── Expiring Banner ───
function renderExpiringBanner() {
    const banner = document.getElementById("expiringBanner");
    if (!banner) return;

    const urgentItems = Object.entries(state.inventory)
        .filter(([id, item]) => {
            if (!item.has) return false;
            if (item.urgency === "urgent" || item.urgency === "soon") return true;
            if (item.dateAdded) {
                const ing = INGREDIENTS.find(i => i.id === id);
                const shelfLife = getDefaultShelfLife(id, ing?.category || "other");
                const urgency = calculateUrgency(item.dateAdded, shelfLife);
                return urgency.status === "urgent" || urgency.status === "expired";
            }
            return false;
        })
        .map(([id]) => INGREDIENTS.find(i => i.id === id)?.name)
        .filter(Boolean);

    if (!urgentItems.length) {
        banner.classList.add("hidden");
        return;
    }

    banner.classList.remove("hidden");
    const countEl = document.getElementById("expiringCount");
    const namesEl = document.getElementById("expiringNames");
    if (countEl) countEl.textContent = `${urgentItems.length} ingrediente${urgentItems.length !== 1 ? "s" : ""} para usar pronto`;
    if (namesEl) namesEl.textContent = urgentItems.slice(0, 3).join(", ") + (urgentItems.length > 3 ? "…" : "");
}


// ─── Cravings ───
function renderCravings() {
    cravingChipsEl.innerHTML = "";
    const cravingModalGrid = document.getElementById("cravingModalGrid");
    if (cravingModalGrid) cravingModalGrid.innerHTML = "";

    // Normalize CRAVINGS: support both string IDs and {id, label, icon} objects
    const cravingIds = CRAVINGS.map(c => (typeof c === 'object' && c !== null) ? c.id : c);

    const createCravingChip = (cravingId) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `chip ${state.selectedCravings.includes(cravingId) ? "active" : ""}`;
        btn.setAttribute("aria-label", `Seleccionar antojo: ${humanizeCraving(cravingId)}`);
        const iconName = getCravingIcon(cravingId);
        btn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span> ${humanizeCraving(cravingId)}`;
        btn.addEventListener("click", () => {
            if (state.selectedCravings.includes(cravingId)) {
                state.selectedCravings = state.selectedCravings.filter((c) => c !== cravingId);
            } else {
                state.selectedCravings.push(cravingId);
            }
            persistCravings();
            renderCravings();
        });
        return btn;
    };

    // Render chips in scrollable container - show first 6 items
    const visibleCount = 6;
    const cravingsFragment = document.createDocumentFragment();
    cravingIds.slice(0, visibleCount).forEach((cravingId) => {
        cravingsFragment.appendChild(createCravingChip(cravingId));
    });
    cravingChipsEl.appendChild(cravingsFragment);

    // Show menu toggle button if there are more items
    const menuBtn = document.getElementById("cravingMenuBtn");
    if (cravingIds.length > visibleCount) {
        menuBtn.style.display = "flex";
    } else {
        menuBtn.style.display = "none";
    }

    // Render all chips in modal
    if (cravingModalGrid) {
        const modalFragment = document.createDocumentFragment();
        cravingIds.forEach((cravingId) => {
            modalFragment.appendChild(createCravingChip(cravingId));
        });
        cravingModalGrid.appendChild(modalFragment);
    }
}



// ─── Suggest ───
function handleSuggest() {
    const originalText = suggestBtn.innerHTML;
    suggestBtn.disabled = true;
    suggestBtn.innerHTML = `<span class="material-symbols-outlined spinning" aria-hidden="true">sync</span> Pensando...`;

    const mode = getSelectedChipValue('modeChips') || 'today';
    const userContext = {
        cravings: [...state.selectedCravings],
        maxTime: Number(getSelectedChipValue('timeChips') || 30),
        mode,
        lowEnergy: mode === 'low_effort',
        seasonBoost: true,
        inventory: state.inventory,
        month: state.currentMonth
    };

    // Use rAF to allow button state to render before heavy work
    requestAnimationFrame(() => {
        setTimeout(() => {
            const ranked = rankRecipes(RECIPES, userContext).slice(0, 6);

            if (!ranked.length) {
                const hasInventory = Object.values(state.inventory).some(v => v.has);
                summaryBoxEl.textContent = hasInventory
                    ? "No encontré coincidencias suficientes. Marca más ingredientes o prueba otro modo."
                    : "Aún no marcas ingredientes. Selecciónalos en Inventario o toca \"Receta aleatoria\" para una idea sin inventario.";
                resultsEl.innerHTML = "";
                mealPrepBoxEl.innerHTML = renderMealPrepSuggestions([]);
                _lastRanked = [];
                document.getElementById("resultsToolbar")?.classList.add("hidden");
                suggestBtn.disabled = false;
                suggestBtn.innerHTML = originalText;
                return;
            }

            _lastRanked = ranked;

            // Save suggested recipes to history for diversity tracking
            addToRecentRecipes(ranked.map(item => item.recipe.id));

            _sortCriterion = "score";
            document.querySelectorAll(".sort-chip").forEach(c => c.classList.toggle("active", c.dataset.sort === "score"));
            document.getElementById("resultsToolbar")?.classList.remove("hidden");

            summaryBoxEl.textContent = buildSummary(userContext, ranked);
            renderRankedResults(ranked);
            const countEl = document.getElementById("resultsCount");
            if (countEl) countEl.textContent = `${ranked.length} receta${ranked.length !== 1 ? "s" : ""}`;
            mealPrepBoxEl.innerHTML = renderMealPrepSuggestions(ranked);
            suggestBtn.disabled = false;
            suggestBtn.innerHTML = originalText;

            // Scroll to results
            const resultsHeader = document.getElementById("resultsPanel");
            if (resultsHeader) {
                resultsHeader.scrollIntoView({ behavior: 'smooth' });
            }
        }, 600); // 600ms fake delay for better UX
    });
}

// ─── Receta al azar (un toque, una receta; "Otra" para volver a tirar) ───
let _lastQuickPickId = null;

// Ajuste por momento del día: desayunos por la mañana, postres solo de vez en cuando.
// Devuelve un factor multiplicativo: los desayunos son ~9 % del catálogo, así que un
// bono aditivo apenas se notaba (15 % por la mañana frente a 10 % por la tarde).
function mealTimeFactor(recipe, hour) {
    const t = recipe.mealType;
    if (t === "postre") return 0.35;
    if (t === "cena") return hour >= 18 || hour < 2 ? 3 : hour >= 5 && hour < 11 ? 0.4 : 0.8;
    if (hour >= 5 && hour < 11) return t === "desayuno" ? 6 : t === "comida_indulgente" ? 0.6 : 1;
    if (t === "desayuno") return hour >= 11 && hour < 20 ? 0.1 : 0.5;
    return 1;
}

function daysSinceCooked(recipeId) {
    const last = state.cookHistory[recipeId]?.lastCookedAt;
    return last ? (Date.now() - last) / (24 * 60 * 60 * 1000) : Infinity;
}

// Peso de una receta en las tiradas al azar (hero y "Ideas al azar").
function randomPoolWeight(recipe, { maxTime, cravings, recentIds, ownedIds, hour }) {
    const f = recipeFeasibility(recipe);
    let weight = f.score;
    if (recipe.timeMin > maxTime) weight -= 40;                                          // filtro suave de tiempo
    if (cravings.length && cravingsOf(recipe).some(c => cravings.includes(c))) weight += 25;
    if (recentIds.has(recipe.id)) weight -= 30;                                          // evita repetir lo reciente
    if (daysSinceCooked(recipe.id) < 3) weight -= 40;                                    // ya la cocinaste esta semana
    if (ownedIds.size) {                                                                 // si hay inventario, lo prefiere
        weight += Math.min(40, (recipe.ingredientsRequired || []).filter(id => ownedIds.has(id)).length * 10);
    }
    weight = Math.max(1, weight) * mealTimeFactor(recipe, hour);
    return { weight: Math.max(0.5, weight), feas: f.score, ratio: f.commonRatio };
}

function getRandomContext() {
    return {
        maxTime: Number(getSelectedChipValue("timeChips") || 60),
        cravings: [...state.selectedCravings],
        recentIds: new Set(state.recentSuggestedRecipes.map(i => i.id)),
        ownedIds: new Set(Object.entries(state.inventory).filter(([, v]) => v.has).map(([id]) => id)),
        hour: new Date().getHours()
    };
}

function handleQuickPick() {
    const box = document.getElementById("surpriseResult");
    if (!box) return handleSurprise();

    const ctx = getRandomContext();
    const pool = RECIPES.map(r => ({ recipe: r, ...randomPoolWeight(r, ctx) }))
        .filter(x => x.feas >= 45 && x.recipe.id !== _lastQuickPickId);

    const picks = weightedSampleDiverse(pool, 1);
    if (!picks.length) {
        box.classList.remove("hidden");
        box.textContent = "No encontré ideas ahora mismo. Intenta de nuevo.";
        return;
    }
    const r = picks[0].recipe;
    _lastQuickPickId = r.id;

    box.classList.remove("hidden");
    box.innerHTML = `
        <h3 class="surprise-pick-title"></h3>
        <p class="surprise-pick-meta">${escapeHtml(capitalize(r.family))} · ${escapeHtml(String(r.format || ""))} · ${r.timeMin} min</p>
        <p class="surprise-pick-desc"></p>
        <div class="surprise-pick-actions">
            <button type="button" class="surprise-pick-view">
                <span class="material-symbols-outlined" aria-hidden="true">menu_book</span> Ver receta
            </button>
            <button type="button" class="surprise-pick-again">
                <span class="material-symbols-outlined" aria-hidden="true">refresh</span> Otra
            </button>
        </div>`;
    box.querySelector(".surprise-pick-title").textContent = r.name;
    box.querySelector(".surprise-pick-desc").textContent = r.description || "";
    box.querySelector(".surprise-pick-view").addEventListener("click", () => showRecipeDetailOverlay(r.id));
    box.querySelector(".surprise-pick-again").addEventListener("click", handleQuickPick);
    box.querySelector(".surprise-pick-title").setAttribute("tabindex", "-1");
    box.querySelector(".surprise-pick-title").focus({ preventScroll: true });

    // La tarjeta ya trae "Otra": el botón grande sobra una vez que hay resultado.
    document.getElementById("topSurpriseBtn")?.classList.add("hidden");
    addToRecentRecipes([r.id]);
}

// ─── Cerrar diálogos con Esc o tocando el fondo ───
function initModalDismiss() {
    const dismissers = {
        confirmModal: closeConfirmModal,
        dayPickerModal: closeDayPicker,
        cravingMenuModal: closeCravingModal,
        shareRecipeModal: closeShareRecipe,
        inventoryFilterModal: closeInventoryModal,
        syncModal: () => document.getElementById("syncModal")?.classList.add("hidden"),
    };
    Object.entries(dismissers).forEach(([id, close]) => {
        const el = document.getElementById(id);
        el?.addEventListener("click", (e) => { if (e.target === el) close(); });
    });
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        for (const [id, close] of Object.entries(dismissers)) {
            const el = document.getElementById(id);
            // stopImmediatePropagation: que Escape cierre solo el diálogo de arriba
            // y no también el explorador de recetas que queda debajo.
            if (el && !el.classList.contains("hidden")) { close(); e.stopImmediatePropagation(); break; }
        }
    });
}

// ─── Sorpréndeme: ideas al azar factibles para México (sin necesidad de inventario) ───
function recipeFeasibility(recipe) {
    const req = recipe.ingredientsRequired || [];
    if (!req.length) return { score: 0, commonRatio: 0 };
    let common = 0;
    req.forEach(id => {
        const ing = INGREDIENTS.find(i => i.id === id);
        if (!ing || ing.frequency === "alta" || ing.frequency === "media") common++;
    });
    const commonRatio = common / req.length;
    let score = commonRatio * 60;            // hasta 60 pts por accesibilidad
    if (recipe.lowFriction) score += 12;
    if (recipe.effort === "bajo") score += 12; else if (recipe.effort === "medio") score += 6;
    if (recipe.timeMin <= 20) score += 12; else if (recipe.timeMin <= 35) score += 6;
    return { score: Math.round(score), commonRatio };
}

function weightedSampleDiverse(pool, n, maxPerFamily = 2) {
    const chosen = [];
    const famCount = {};
    const items = pool.slice();
    while (chosen.length < n && items.length) {
        const total = items.reduce((s, x) => s + x.weight, 0);
        let r = Math.random() * total;
        let idx = 0;
        for (; idx < items.length - 1; idx++) { r -= items[idx].weight; if (r <= 0) break; }
        const pick = items.splice(idx, 1)[0];
        const fam = pick.recipe.family || "x";
        if ((famCount[fam] || 0) >= maxPerFamily) continue;
        famCount[fam] = (famCount[fam] || 0) + 1;
        chosen.push(pick);
    }
    return chosen;
}

const MILPA_INGS = ["nopal", "nopales_cocidos", "elote", "frijol", "calabacita", "tortilla_maiz", "masa_maiz", "chile_poblano", "epazote"];

function handleSurprise() {
    summaryBoxEl.innerHTML = `<span class="material-symbols-outlined spinning" aria-hidden="true">sync</span> <span>Generando ideas...</span>`;
    document.getElementById("resultsToolbar")?.classList.add("hidden");
    if (resultsEl) resultsEl.innerHTML = "";
    if (mealPrepBoxEl) mealPrepBoxEl.innerHTML = "";

    setTimeout(() => {
        const ctx = getRandomContext();
        const cravings = ctx.cravings;

        const pool = RECIPES.map(r => ({ recipe: r, ...randomPoolWeight(r, ctx) }))
            .filter(x => x.feas >= 45);

        const picks = weightedSampleDiverse(pool, 6);

        if (!picks.length) {
            summaryBoxEl.textContent = "No encontré ideas factibles ahora mismo. Intenta de nuevo.";
            return;
        }

        const items = picks.map(p => {
            const reasons = [];
            if (p.ratio >= 0.8) reasons.push("Ingredientes muy comunes y fáciles de conseguir en México");
            if (p.recipe.lowFriction) reasons.push("Pocos pasos, sin complicaciones");
            if (p.recipe.timeMin <= 20) reasons.push(`Lista en ${p.recipe.timeMin} min`);
            if (cravingsOf(p.recipe).some(c => cravings.includes(c))) reasons.push("Coincide con tu antojo");
            if ((p.recipe.ingredientsRequired || []).some(id => MILPA_INGS.includes(id))) reasons.push("Bono: Base Milpa");
            if (!reasons.length) reasons.push("Idea factible para hoy");
            return { recipe: p.recipe, score: p.feas, reasons, requiredMatches: 1 };
        });

        _lastRanked = items;
        addToRecentRecipes(items.map(i => i.recipe.id));
        _sortCriterion = "score";
        document.querySelectorAll(".sort-chip").forEach(c => c.classList.toggle("active", c.dataset.sort === "score"));
        document.getElementById("resultsToolbar")?.classList.remove("hidden");

        summaryBoxEl.textContent = `🎲 ${items.length} ideas al azar, factibles con ingredientes fáciles de conseguir. Toca "Ideas al azar" para otras.`;
        renderRankedResults(items);
        const countEl = document.getElementById("resultsCount");
        if (countEl) countEl.textContent = `${items.length} idea${items.length !== 1 ? "s" : ""}`;
        mealPrepBoxEl.innerHTML = renderMealPrepSuggestions(items);

        document.getElementById("resultsPanel")?.scrollIntoView({ behavior: "smooth" });
    }, 600);
}

const SUBSTITUTIONS = {
    // Milpa / Proteína
    pollo: ["tofu", "huevo", "atun", "setas", "cerdo_magro"],
    tofu: ["pollo", "huevo", "atun", "garbanzo"],
    res_magra: ["pollo", "cerdo_magro", "setas", "res_molida"],
    frijol: ["garbanzo", "lenteja", "haba", "ayocote"],
    garbanzo: ["frijol", "lenteja", "haba"],
    lenteja: ["frijol", "garbanzo"],
    // Salsas / Bases / Grasas
    salsa_verde: ["salsa_roja", "jitomate", "tomate_verde", "chile_serrano", "chile_poblano"],
    salsa_roja: ["salsa_verde", "jitomate", "chile_guajillo", "chile_ancho"],
    crema: ["yogurt_natural", "crema_acida", "leche_coco"],
    manteca: ["aceite_vegtal", "aceite_oliva", "mantequilla"],
    aceite_oliva: ["aguacate", "aceite_vegtal"],
    // Carbohidratos
    tortilla_maiz: ["tostada", "pan_blanco", "masa_maiz", "totopos", "tlayuda"],
    arroz_blanco: ["arroz_integral", "quinoa", "pasta_seca", "maiz_pozolero", "coliflor"],
    papa: ["camote", "yuca", "chayote", "mandioca"],
    // Verduras
    calabacita: ["chayote", "nopal", "pimiento_verde", "pepino"],
    chayote: ["calabacita", "papa", "nopal", "mandioca"],
    pimiento_verde: ["chile_poblano", "calabacita", "nopal"],
    pimiento_rojo: ["jitomate", "chile_ancho", "zanahoria"],
    espinaca: ["acelga", "verdolaga", "quelites", "kale"],
};


function rankRecipes(recipes, context) {
    // Calculate frequency of each recipe in recent history
    const recipeFrequency = {};
    state.recentSuggestedRecipes.forEach(item => {
        recipeFrequency[item.id] = (recipeFrequency[item.id] || 0) + 1;
    });

    const scored = recipes.map((recipe) => {
        const baseScore = scoreRecipe(recipe, context);

        // Apply penalties based on frequency in history
        const frequency = recipeFrequency[recipe.id] || 0;
        const lastEntry = state.recentSuggestedRecipes.slice().reverse().find(item => item.id === recipe.id);

        // Haber salido en una lista solo empuja la receta unos puestos abajo (máx. 40 pts):
        // antes la penalización llegaba a 450 pts y vetaba la mejor opción durante una semana.
        if (frequency > 0 && lastEntry) {
            const daysSince = (Date.now() - lastEntry.timestamp) / (24 * 60 * 60 * 1000);
            baseScore.score -= Math.min(40, frequency * 8 + Math.max(0, 24 - daysSince * 4));
        }

        // Lo que sí cuenta como "repetir" es haberla cocinado: -56 pts hoy, 0 a los 7 días.
        const cookedDays = daysSinceCooked(recipe.id);
        if (cookedDays < 7) {
            baseScore.score -= Math.round((7 - cookedDays) * 8);
            baseScore.reasons.push("La cocinaste hace poco");
        }

        return baseScore;
    })
        .filter((item) => item.score > 10 && item.requiredMatches > 0);

    // Sort by score first
    scored.sort((a, b) => b.score - a.score);

    // DIVERSITY: Use soft penalties instead of strict exclusion
    // This allows exceptionally good matches to override diversity while still promoting variety
    const finalRanked = [];
    const familyCounts = {};

    scored.forEach((item) => {
        const family = item.recipe.family || 'none';
        const count = familyCounts[family] || 0;

        // Apply a penalty per existing member of the same family
        const diversityPenalty = count * 25;
        item.adjustedScore = item.score - diversityPenalty;


        finalRanked.push(item);
        familyCounts[family] = count + 1;
    });

    // Re-sort based on adjusted score
    return finalRanked.sort((a, b) => b.adjustedScore - a.adjustedScore);
}

function scoreRecipe(recipe, context) {
    let score = 0;
    const reasons = [];

    const ownedIngredients = Object.entries(context.inventory)
        .filter(([, value]) => value.has)
        .map(([id]) => id);

    // Ingredient matching with substitution logic
    const requiredMatches = recipe.ingredientsRequired.filter((id) => {
        if (ownedIngredients.includes(id)) return true;
        // Check substitutions
        const subs = SUBSTITUTIONS[id] || [];
        return subs.some(subId => ownedIngredients.includes(subId));
    }).length;

    const optionalMatches = recipe.ingredientsOptional.filter((id) => ownedIngredients.includes(id)).length;
    const requiredRatio = recipe.ingredientsRequired.length ? requiredMatches / recipe.ingredientsRequired.length : 0;

    score += requiredMatches * 20; // Increased base weight
    score += optionalMatches * 5;

    // Detect if we are using substitutions
    const usedSubs = recipe.ingredientsRequired.filter(id => !ownedIngredients.includes(id) && (SUBSTITUTIONS[id] || []).some(sid => ownedIngredients.includes(sid)));
    if (usedSubs.length) {
        score -= usedSubs.length * 5; // Slight penalty for not having precise ingredient
        reasons.push(`Puedes sustituir: ${usedSubs.join(', ')}`);
    }

    if (requiredRatio === 1) {
        score += 15;
        reasons.push("Tienes (o puedes sustituir) todos los ingredientes requeridos");
    } else if (requiredRatio >= 0.5) {
        score += 6;
        reasons.push("Tienes buena parte de la base");
    } else {
        score -= 15;
    }

    const cravingMatches = cravingsOf(recipe).filter((c) => context.cravings.includes(c));
    // Moderate boost for cravings, prioritizing ingredients
    score += cravingMatches.length * 10;
    if (cravingMatches.length) reasons.push(`Coincide con tu antojo: ${cravingMatches.map(humanizeCraving).join(", ")}`);

    // ─── Accessibility & Frequency (New!) ───
    const allIngsInRecipe = [...recipe.ingredientsRequired, ...(recipe.ingredientsOptional || [])];
    const ingsData = allIngsInRecipe.map(id => INGREDIENTS.find(i => i.id === id)).filter(Boolean);
    
    const highFreqCount = ingsData.filter(i => i.frequency === "alta").length;
    const highFreqRatio = allIngsInRecipe.length ? highFreqCount / allIngsInRecipe.length : 0;
    
    if (highFreqRatio >= 0.6) {
        score += 15;
        reasons.push("Ingredientes muy comunes y fáciles de conseguir 🇲🇽");
    }

    const bajaRequiredMissing = recipe.ingredientsRequired.filter(id => {
        const ing = INGREDIENTS.find(i => i.id === id);
        return ing?.frequency === "baja" && !ownedIngredients.includes(id);
    });

    if (bajaRequiredMissing.length > 0) {
        score -= bajaRequiredMissing.length * 10;
        reasons.push(`Requiere ingredientes especializados: ${bajaRequiredMissing.join(", ")}`);
    }

    // ─── Milpa / Clásico Bonus ───
    const milpaIngs = ["tortilla_maiz", "masa_maiz", "elote", "frijol", "nopal", "calabacita", "jitomate", "tomate_verde", "chile_serrano", "chile_poblano"];
    const milpaMatches = recipe.ingredientsRequired.filter(id => milpaIngs.includes(id)).length;
    if (milpaMatches >= 2) {
        score += 8;
        reasons.push("Bono: Base Milpa / Clásico Mexicano 🌽");
    }

    if (recipe.timeMin <= context.maxTime) {
        score += 14;
        reasons.push(`Cabe en tu tiempo (${recipe.timeMin} min)`);
    } else {
        const excess = recipe.timeMin - context.maxTime;
        score -= Math.min(excess, 15);
    }

    if (context.lowEnergy || context.mode === "low_effort") {
        if (recipe.lowFriction) {
            score += 12;
            reasons.push("Ideal para poca energía (baja fricción)");
        } else if (recipe.effort === "alto") {
            score -= 20;
            reasons.push("Evitado: requiere mucho esfuerzo");
        } else if (recipe.effort === "medio") {
            score -= 10;
            reasons.push("Evitado: requiere esfuerzo moderado");
        }
    }

    // Complete Protein Bonus (Cereal + Legume matching)
    const combinedIngs = [...recipe.ingredientsRequired, ...recipe.ingredientsOptional];
    const categoriesInRecipe = combinedIngs.map(id => INGREDIENTS.find(i => i.id === id)?.category).filter(Boolean);
    const hasCereal = categoriesInRecipe.includes('cereales') || combinedIngs.some(id => id.includes('maiz') || id.includes('tortilla') || id.includes('platano'));
    const hasLegume = categoriesInRecipe.includes('leguminosas') || combinedIngs.some(id => id.includes('frijol') || id.includes('lenteja') || id.includes('garbanzo'));
    
    if (hasCereal && hasLegume) {
        score += 10;
        reasons.push("Bono NiME: Proteína completa (Cereal + Leguminosa)");
    }

    const urgencies = ownedIngredients
        .filter((id) => recipe.ingredientsRequired.includes(id) || recipe.ingredientsOptional.includes(id))
        .map((id) => context.inventory[id]?.urgency);

    const urgentCount = urgencies.filter((u) => u === "urgent").length;
    const soonCount = urgencies.filter((u) => u === "soon").length;

    if (context.mode === "rescue" && urgentCount > 0) {
        score += urgentCount * 30; // High priority in rescue mode
        reasons.push(`PRIORIDAD RESCATE: Aprovecha ${urgentCount} ingrediente(s) crítico(s)`);
    } else if (urgentCount) {
        score += urgentCount * 12;
        reasons.push("Aprovecha ingredientes urgentes");
    }

    if (soonCount) {
        score += soonCount * 6;
    }

    if (context.seasonBoost) {
        const seasonalMatches = (recipe.seasonalBoostIngredients || []).filter((id) =>
            SEASONALITY_MX[context.month]?.includes(id)
        ).length;
        score += seasonalMatches * 3;
        if (seasonalMatches) reasons.push("Usa ingredientes en temporada");
    }

    score += metabolicScore(recipe, context.mode, reasons);
    score += mealPrepScore(recipe, context.mode, reasons);
    score += frequencyScore(recipe, reasons);

    return { recipe, score, reasons, requiredMatches };
}

/**
 * frequencyScore – bonus para recetas donde la mayoría de ingredientes
 * requeridos son de alta frecuencia de consumo en México (ENSANUT/SADER/Kaggle).
 * Refleja accesibilidad y familiaridad cultural del platillo.
 */
function frequencyScore(recipe, reasons) {
    const allIds = [...recipe.ingredientsRequired, ...recipe.ingredientsOptional];
    const highFreqCount = allIds.filter((id) => {
        const ing = INGREDIENTS.find((i) => i.id === id);
        return ing?.frequency === "alta";
    }).length;
    const ratio = allIds.length ? highFreqCount / allIds.length : 0;
    if (ratio >= 0.6) {
        reasons.push("Usa ingredientes muy accesibles en México");
        return 8;
    }
    if (ratio >= 0.35) return 4;
    return 0;
}

function metabolicScore(recipe, mode, reasons) {
    let score = 0;
    const p = recipe.profile || {};

    if (p.fiber === "alta") score += HEALTH_RULES.scoringBonuses.highFiber;
    if (p.fiber === "baja") score += HEALTH_RULES.scoringPenalties.lowFiber;

    if (p.satFat === "baja") score += HEALTH_RULES.scoringBonuses.lowSatFat;
    if (p.satFat === "alta") score += HEALTH_RULES.scoringPenalties.highSatFat;

    if (p.glyLoad === "alta") score += HEALTH_RULES.scoringPenalties.highGlyLoad;
    if (p.vegetableVolume === "alto") score += HEALTH_RULES.scoringBonuses.highVegetableVolume;
    if (p.protein === "alta") score += HEALTH_RULES.scoringBonuses.goodProtein;

    if (mode === "metabolic") {
        if (p.fiber === "alta") score += 10;
        if (p.satFat === "baja") score += 8;
        if (p.glyLoad === "baja") score += 8;
        if (p.energyDensity === "baja") score += 6;
        reasons.push("Favorecido por modo metabólico suave");
    }

    return score;
}

function mealPrepScore(recipe, mode, reasons) {
    let score = 0;
    const uses = recipe.mealPrep?.usesBases?.length || 0;
    const leaves = recipe.mealPrep?.leavesBases?.length || 0;
    const derivatives = recipe.mealPrep?.derivatives?.length || 0;

    score += uses * 2 + leaves * 4 + derivatives * 2;

    if (mode === "mealprep") {
        score += uses * 4 + leaves * 6 + derivatives * 4;
        reasons.push("Favorecido por meal prep");
    }

    if (mode === "today" && recipe.timeMin <= 20) {
        score += 6;
    }

    if (mode === "rescue" && (uses > 0 || derivatives > 0)) {
        score += 3;
    }

    return score;
}

// ─── Recipe Card ───
function createRecipeCard(item) {
    const template = document.getElementById("recipeCardTemplate");
    const node = template.content.firstElementChild.cloneNode(true);
    const { recipe, score, reasons } = item;

    node.querySelector(".recipe-title").textContent = recipe.name;
    node.querySelector(".recipe-meta").innerHTML = `
        <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">restaurant</span>${capitalize(recipe.family)}&nbsp;·&nbsp;
        <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">flatware</span>${recipe.format}&nbsp;·&nbsp;
        <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">schedule</span>${recipe.timeMin} min
    `;
    node.querySelector(".score-badge").textContent = Math.round(score);
    node.querySelector(".score-badge").setAttribute("aria-label", `Puntuación ${Math.round(score)}`);
    
    // Add Milpa/Clásico badges based on scoring reasons
    const isMilpa = reasons.some(r => r.includes("Bono: Base Milpa"));
    const isCommon = reasons.some(r => r.includes("Ingredientes muy comunes"));
    
    if (isMilpa || isCommon) {
        const badgesWrap = document.createElement("div");
        badgesWrap.className = "recipe-badges";
        if (isMilpa) badgesWrap.innerHTML += `<span class="badge-tag milpa" title="Basado en la milpa">🌽 Milpa</span>`;
        if (isCommon) badgesWrap.innerHTML += `<span class="badge-tag classico" title="Ingredientes comunes">🇲🇽 Clásico</span>`;
        node.querySelector(".recipe-top").appendChild(badgesWrap);
    }

    node.querySelector(".recipe-description").textContent = recipe.description;

    const allIngredients = recipe.ingredientsDetailed || [
        ...recipe.ingredientsRequired,
        ...recipe.ingredientsOptional
    ];
    node.querySelector(".ingredients-text").innerHTML = prettyIngredients(allIngredients);
    const profileSection = node.querySelector(".profile-section");
    if (recipe.profile) node.querySelector(".profile-text").innerHTML = buildProfileText(recipe.profile);
    else profileSection?.classList.add("hidden");
    node.querySelector(".mealprep-text").textContent = buildMealPrepText(recipe.mealPrep);

    // Populate Pro Tip if exists
    const protipSection = node.querySelector(".protip-section");
    if (recipe.pro_tip) {
        protipSection.classList.remove("hidden");
        protipSection.querySelector(".protip-text").textContent = recipe.pro_tip;
    } else {
        protipSection.classList.add("hidden");
    }

    const whyList = node.querySelector(".why-list");
    reasons.slice(0, 5).forEach((reason) => {
        const li = document.createElement("li");
        li.textContent = reason;
        whyList.appendChild(li);
    });

    // Wire template action buttons
    const addToPlanBtn = node.querySelector(".add-to-plan-btn");
    if (addToPlanBtn) {
        addToPlanBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openDayPicker(recipe.id);
        });
    }

    // Wire expand/collapse button
    const expandBtn = node.querySelector('.recipe-expand-btn');
    const collapsible = node.querySelector('.recipe-collapsible');
    if (expandBtn && collapsible) {
        expandBtn.setAttribute('aria-label', `Ver detalles de ${recipe.name}`);
        expandBtn.addEventListener('click', () => {
            const isExpanded = expandBtn.getAttribute('aria-expanded') === 'true';
            expandBtn.setAttribute('aria-expanded', String(!isExpanded));
            expandBtn.setAttribute('aria-label', !isExpanded ? `Ocultar detalles de ${recipe.name}` : `Ver detalles de ${recipe.name}`);
            expandBtn.querySelector('.expand-label').textContent = isExpanded ? 'Ver detalles' : 'Ocultar detalles';
            expandBtn.querySelector('.material-symbols-outlined').textContent = isExpanded ? 'expand_more' : 'expand_less';
            collapsible.classList.toggle('expanded', !isExpanded);
        });
    }

    const cookBtn = node.querySelector(".start-cooking-btn");
    if (cookBtn) {
        cookBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            handleCook(recipe.id);
        });
    }

    const viewDetailBtn = node.querySelector(".view-detail-btn");
    if (viewDetailBtn) {
        viewDetailBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            showRecipeDetailOverlay(recipe.id);
        });
    }

    // Toda la tarjeta es tocable para ver el detalle (patrón estándar en apps
    // modernas de recetas): un tap en cualquier parte que no sea un botón
    // abre la receta, igual que el botón explícito "Ver receta".
    node.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        showRecipeDetailOverlay(recipe.id);
    });

    return node;
}

function handleCook(recipeId) {
    const recipe = RECIPES.find(r => r.id === recipeId);
    if (!recipe) return;

    showConfirm(
        `¿Ya preparaste "${recipe.name}"?`,
        "Los ingredientes se quitarán de tu inventario automáticamente.",
        () => {
            // 1. Consume ingredients
            recipe.ingredientsRequired.forEach(ingId => {
                if (state.inventory[ingId]?.has) {
                    state.inventory[ingId].has = false;
                    state.inventory[ingId].urgency = "normal";
                    logWaste(ingId, INGREDIENTS.find(i => i.id === ingId)?.name || ingId, "consumed");
                }
            });

            // 2. Record cook history (veces cocinada / última vez)
            recordRecipeCooked(recipeId);

            persistInventory();
            renderInventory();

            // Refresh the recipe detail panel if it's showing this same recipe
            const detailPanel = document.getElementById("recipeDetailPanel");
            if (detailPanel && !detailPanel.classList.contains("hidden")) {
                openRecipeDetail(recipeId);
            }

            // Celebration
            showConfetti();
            showToast("¡Buen provecho! Ingredientes actualizados.");
        }
    );
}

function showConfetti() {
    const duration = 3000;
    const confettiEl = document.createElement("div");
    confettiEl.className = "confetti-overlay";
    confettiEl.innerHTML = "🎉🥘🌽✨";
    document.body.appendChild(confettiEl);
    setTimeout(() => confettiEl.remove(), duration);
}

function toggleIngredient(id) {
    if (!state.inventory[id]) {
        state.inventory[id] = { has: false, urgency: "normal", category: INGREDIENTS.find(i => i.id === id)?.category || "other" };
    }
    state.inventory[id].has = !state.inventory[id].has;
    
    if (state.inventory[id].has) {
        state.inventory[id].dateAdded = Date.now();
        if (!state.inventory[id].location) {
            state.inventory[id].location = getDefaultLocation(state.inventory[id].category);
        }
    } else {
        delete state.inventory[id].dateAdded;
    }
    
    persistInventory();
    updateInventoryBadge();
    renderInventory();
}

function updateUrgency(id, val) {
    if (!state.inventory[id]) return;
    state.inventory[id].urgency = val;
    persistInventory();
    renderExpiringBanner();
}

function updateLocation(id, val) {
    if (!state.inventory[id]) return;
    state.inventory[id].location = val;
    persistInventory();
}

function buildProfileText(profile) {
    const fiberClass = profile.fiber === "alta" ? "tag-good" : profile.fiber === "baja" ? "tag-bad" : "tag-warn";
    const satClass = profile.satFat === "baja" ? "tag-good" : profile.satFat === "alta" ? "tag-bad" : "tag-warn";
    const glyClass = profile.glyLoad === "baja" ? "tag-good" : profile.glyLoad === "alta" ? "tag-bad" : "tag-warn";

    return `
        <span class="${fiberClass}"><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle" aria-hidden="true">forest</span> Fibra: ${profile.fiber}</span> ·
        <span class="${satClass}"><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle" aria-hidden="true">oil_barrel</span> Grasa sat.: ${profile.satFat}</span> ·
        <span class="${glyClass}"><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle" aria-hidden="true">bolt</span> CG: ${profile.glyLoad}</span> ·
        <span><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle" aria-hidden="true">nutrition</span> Vegetal: ${profile.vegetableVolume}</span>
    `;
}

function buildMealPrepText(mealPrep) {
    const uses = mealPrep?.usesBases?.length ? `Usa bases: ${baseLabels(mealPrep.usesBases)}` : "No requiere bases";
    const leaves = mealPrep?.leavesBases?.length ? ` · Deja: ${baseLabels(mealPrep.leavesBases)}` : "";
    const derivatives = mealPrep?.derivatives?.length ? ` · Deriva a: ${recipeLabels(mealPrep.derivatives)}` : "";
    return `${uses}${leaves}${derivatives}`;
}

// ─── Meal Prep View ───
function renderMealPrepInitial() {
    mealPrepBoxEl.innerHTML = renderMealPrepSuggestions([]);
}

/** Recetas que salen de una base: botones con el nombre real, no el id interno */
function derivativeChipsHtml(ids) {
    return `<div class="mealprep-derivatives">${(ids || []).map(id =>
        `<button type="button" class="mealprep-recipe-chip" data-recipe-id="${escapeHtml(id)}">${escapeHtml(recipeLabelById(id))}</button>`
    ).join("")}</div>`;
}

function renderMealPrepSuggestions(ranked) {
    if (!ranked.length) {
        const topBases = MEALPREP_BASES.map((base) => `
            <div class="mealprep-block">
                <strong>${escapeHtml(base.name)}</strong>
                <p><span class="mealprep-label">Ingredientes</span> ${prettyIngredients(base.ingredients)}</p>
                <p class="mealprep-label">Te sirve para ${base.derivatives.length} receta${base.derivatives.length !== 1 ? "s" : ""}</p>
                ${derivativeChipsHtml(base.derivatives)}
            </div>
        `).join("");
        return `<p class="hint">Bases recomendadas para preparar una vez y reutilizar después.</p>${topBases}`;
    }

    const baseCounts = new Map();
    ranked.forEach(({ recipe }) => {
        (recipe.mealPrep?.usesBases || []).forEach((baseId) => {
            baseCounts.set(baseId, (baseCounts.get(baseId) || 0) + 1);
        });
    });

    const suggestedBases = [...baseCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([baseId]) => MEALPREP_BASES.find((base) => base.id === baseId))
        .filter(Boolean)
        .slice(0, 3);

    if (!suggestedBases.length) {
        return "<p class='hint'>Estas recetas no dependen mucho de bases previas.</p>";
    }

    return suggestedBases.map((base) => `
        <div class="mealprep-block">
            <strong>${escapeHtml(base.name)}</strong>
            <p><span class="mealprep-label">Ingredientes base</span> ${prettyIngredients(base.ingredients)}</p>
            <p class="mealprep-label">Te abre estas opciones</p>
            ${derivativeChipsHtml(base.derivatives)}
        </div>
    `).join("");
}

// ─── Summary ───
function buildSummary(context, ranked) {
    const top = ranked[0]?.recipe?.name || "sin resultado";
    const inventoryCount = Object.values(context.inventory).filter((v) => v.has).length;
    const cravingsText = context.cravings.length ? context.cravings.map(humanizeCraving).join(", ") : "sin antojo específico";
    return `Top sugerencia: ${top}. Evalué ${inventoryCount} ingrediente${inventoryCount !== 1 ? "s" : ""} marcado${inventoryCount !== 1 ? "s" : ""}, tiempo máximo de ${context.maxTime} min y antojo ${cravingsText}.`;
}

// ─── Planner ───
function renderPlanner() {
    const grid = document.getElementById("weeklyPlannerGrid");
    grid.innerHTML = "";

    DAYS.forEach((day) => {
        const dayEl = document.createElement("div");
        dayEl.className = "planner-day";
        dayEl.innerHTML = `<h3>${capitalize(day)}</h3>`;

        const slot = document.createElement("div");
        const plannedId = state.weeklyPlan[day];
        const recipe = plannedId ? RECIPES.find((r) => r.id === plannedId) : null;

        if (recipe) {
            slot.className = "planner-slot has-recipe";
            const nameSpan = document.createElement("span");
            nameSpan.className = "planner-slot-name";
            nameSpan.textContent = recipe.name;

            const removeBtn = document.createElement("button");
            removeBtn.className = "remove-btn";
            removeBtn.title = "Quitar receta";
            removeBtn.setAttribute("aria-label", `Quitar ${recipe.name} del ${day}`);
            removeBtn.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px" aria-hidden="true">delete</span>`;
            removeBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                delete state.weeklyPlan[day];
                persistWeeklyPlan();
                renderPlanner();
                showToast(`Receta quitada del ${day}`);
            });

            slot.appendChild(nameSpan);
            slot.appendChild(removeBtn);
        } else {
            slot.className = "planner-slot empty";
            slot.innerHTML = `
                <div class="planner-slot-empty-content">
                    <span class="material-symbols-outlined" aria-hidden="true">add_circle</span>
                    <span>Añadir receta</span>
                </div>
            `;
            slot.addEventListener("click", () => {
                openRecipesBrowserModal(true, (recipeId) => {
                    state.weeklyPlan[day] = recipeId;
                    persistWeeklyPlan();
                    renderPlanner();
                    const recipeName = RECIPES.find(r => r.id === recipeId)?.name || "Receta";
                    showToast(`${recipeName} añadida al ${day}`);
                });
            });
        }

        dayEl.appendChild(slot);
        grid.appendChild(dayEl);
    });
}

// ─── Grocery List ───
function renderGroceryHub() {
    renderGroceryList();
    setupUnifiedQuickAdd();
    setupGroceryEvents();
    renderWasteStats();
}

function renderGroceryList() {
    const container = document.getElementById("shoppingListContainer");
    if (!container) return;
    
    // 1. Get Plan Items
    const planItems = generateGroceryListFromPlan(); 
    
    // 2. Get Manual Items
    const manualItems = state.shoppingList || [];
    
    // 3. Group by Aisle (Category)
    const groups = {}; 
    
    // Process Plan Items
    Object.entries(planItems).forEach(([id, data]) => {
        const ing = INGREDIENTS.find(i => i.id === id);
        const cat = ing?.category || "basicos";
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push({
            id,
            name: data.name,
            amount: data.amount,
            unit: data.unit,
            checked: !!state.inventory[id]?.has,
            type: 'plan'
        });
    });
    
    // Process Manual Items
    manualItems.forEach(item => {
        const cat = item.category || "basicos";
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push({
            ...item,
            type: 'manual'
        });
    });
    
    // 4. Render
    container.innerHTML = "";
    const sortedCats = CATEGORY_ORDER.filter(c => groups[c]);
    
    if (sortedCats.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">🛒</span>
                <p class="empty-title">Lista vacía</p>
                <p class="empty-sub">Tus ingredientes del plan y manuales aparecerán aquí.</p>
            </div>`;
        return;
    }
    
    const fragment = document.createDocumentFragment();
    sortedCats.forEach(cat => {
        const section = document.createElement("div");
        section.className = "grocery-aisle";
        section.innerHTML = `<h3 class="aisle-header"><span class="material-symbols-outlined" aria-hidden="true">${getCategoryIcon(cat)}</span> ${capitalize(cat)}</h3>`;
        
        const list = document.createElement("div");
        list.className = "aisle-list";
        
        groups[cat].forEach(item => {
            const row = document.createElement("div");
            row.className = `grocery-row ${item.checked ? "checked" : ""}`;

            const cbWrap = document.createElement("div");
            cbWrap.className = "checkbox-wrap";
            const cb = document.createElement("input");
            cb.type = "checkbox";
            if (item.checked) cb.checked = true;
            cbWrap.appendChild(cb);

            const info = document.createElement("div");
            info.className = "item-info";
            const nameSpan = document.createElement("span");
            nameSpan.className = "item-name";
            nameSpan.textContent = item.name;
            info.appendChild(nameSpan);
            if (item.amount) {
                const qtySpan = document.createElement("span");
                qtySpan.className = "item-qty";
                qtySpan.textContent = `${item.amount}${item.unit || ""}`;
                info.appendChild(qtySpan);
            }

            row.appendChild(cbWrap);
            row.appendChild(info);

            if (item.type === 'manual') {
                const rmBtn = document.createElement("button");
                rmBtn.className = "remove-btn";
                rmBtn.title = "Quitar";
                rmBtn.innerHTML = `<span class="material-symbols-outlined">close</span>`;
                row.appendChild(rmBtn);
            }
            
            cb.addEventListener("change", () => {
                if (item.type === 'plan') {
                    toggleIngredient(item.id);
                } else {
                    // `item` es una copia usada solo para renderizar; hay que mutar
                    // el objeto real dentro de state.shoppingList para que persista.
                    const realItem = state.shoppingList.find(i => i.id === item.id);
                    if (realItem) realItem.checked = cb.checked;
                    item.checked = cb.checked;
                    persistShoppingList();
                    // Si el item manual corresponde a un ingrediente conocido, marcarlo
                    // también como disponible en el inventario (vínculo compras → inventario)
                    if (item.ingredientId) {
                        if (!state.inventory[item.ingredientId]) {
                            state.inventory[item.ingredientId] = { has: false, urgency: "normal", category: INGREDIENTS.find(i => i.id === item.ingredientId)?.category || "other" };
                        }
                        state.inventory[item.ingredientId].has = cb.checked;
                        if (cb.checked) {
                            state.inventory[item.ingredientId].dateAdded = Date.now();
                            if (!state.inventory[item.ingredientId].location) {
                                state.inventory[item.ingredientId].location = getDefaultLocation(state.inventory[item.ingredientId].category);
                            }
                        } else {
                            delete state.inventory[item.ingredientId].dateAdded;
                        }
                        persistInventory();
                        updateInventoryBadge();
                        renderInventory();
                    }
                    renderGroceryList();
                }
            });

            const rm = row.querySelector(".remove-btn");
            if (rm) {
                rm.addEventListener("click", (e) => {
                    e.stopPropagation();
                    state.shoppingList = state.shoppingList.filter(i => i.id !== item.id);
                    persistShoppingList();
                    renderGroceryList();
                });
            }
            
            list.appendChild(row);
        });
        
        section.appendChild(list);
        fragment.appendChild(section);
    });
    container.appendChild(fragment);
}

function setupUnifiedQuickAdd() {
    const form = document.getElementById("unifiedQuickAddForm");
    const input = document.getElementById("unifiedQuickAddInput");
    if (!form || form.dataset.wired) return;
    
    form.addEventListener("submit", (e) => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name) return;
        
        // Try to find category if it's a known ingredient
        const known = INGREDIENTS.find(i => i.name.toLowerCase() === name.toLowerCase());
        const item = {
            id: `manual_${Date.now()}`,
            name,
            category: known ? known.category : "basicos",
            ingredientId: known ? known.id : null,
            checked: false,
            type: "manual"
        };
        
        if (!state.shoppingList) state.shoppingList = [];
        state.shoppingList.push(item);
        persistShoppingList();
        input.value = "";
        renderGroceryList();
    });
    form.dataset.wired = "true";
}

function setupGroceryEvents() {
    const clearBtn = document.getElementById("clearGroceryBtn");
    if (!clearBtn || clearBtn.dataset.wired) return;
    clearBtn.dataset.wired = "true";
    clearBtn.addEventListener("click", () => {
        showConfirm(
            "¿Limpiar lista?",
            "Se borrarán todos los items manuales. Los del plan se mantendrán hasta que borres el plan.",
            () => {
                state.shoppingList = [];
                persistShoppingList();
                renderGroceryList();
            }
        );
    });
}

function generateGroceryListFromPlan() {
    const list = {};
    Object.values(state.weeklyPlan).forEach((recipeId) => {
        const recipe = RECIPES.find((r) => r.id === recipeId);
        if (!recipe) return;

        // ingredientsDetailed también lista opcionales: a Compras solo van los requeridos.
        const required = new Set(recipe.ingredientsRequired);
        const ingredients = (recipe.ingredientsDetailed || recipe.ingredientsRequired.map((id) => ({ id })))
            .filter((ing) => required.has(ing.id));

        ingredients.forEach((ing) => {
            const ingredient = INGREDIENTS.find((i) => i.id === ing.id);
            if (!ingredient) return;
            if (state.inventory[ing.id]?.has) return;

            if (!list[ing.id]) {
                list[ing.id] = {
                    name: ingredient.name,
                    amount: ing.amount || 0,
                    unit: ing.unit || ""
                };
            } else if (typeof ing.amount === "number" && typeof list[ing.id].amount === "number" && list[ing.id].unit === ing.unit) {
                list[ing.id].amount += ing.amount;   // las fracciones en texto ("1/2") no se suman
            }
        });
    });
    return list;
}

// ─── Initial message ───
function renderInitialMessage() {
    summaryBoxEl.textContent = "Selecciona ingredientes, antojo y tiempo para obtener sugerencias.";
    mealPrepBoxEl.innerHTML = renderMealPrepSuggestions([]);
}

// ─── Reset ───

// ─── Utilities ───
function prettyIngredients(ingredients) {
    if (!ingredients || !ingredients.length) return "Sin ingredientes";
    return ingredients.map((item) => {
        let id, name, amount, unit;
        if (typeof item === "string") {
            id = item;
            const ing = INGREDIENTS.find((i) => i.id === item);
            name = ing ? ing.name : item;
        } else if (typeof item === "object") {
            id = item.id;
            const ing = INGREDIENTS.find((i) => i.id === item.id);
            name = ing ? ing.name : item.id;
            amount = item.amount;
            unit = item.unit;
        }

        const hasIt = state.inventory[id]?.has;
        const alt = INGREDIENTS.find(i => i.id === id)?.mexican_alt ? ` (o ${INGREDIENTS.find(i => i.id === id).mexican_alt})` : "";
        
        let text = amount && unit ? `${amount}${unit} de ${name}` : name;
        if (alt) text += alt;

        return hasIt ? `<span class="ing-owned" title="Lo tienes">${text} ✅</span>` : text;
    }).join(", ");
}



// ─── Storage ───
function loadInventory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.inventory)) || {}; } catch { return {}; }
}
function persistInventory() {
    localStorage.setItem(STORAGE_KEYS.inventory, JSON.stringify(state.inventory));
}
function loadWeeklyPlan() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.weeklyPlan)) || {}; } catch { return {}; }
}
function persistWeeklyPlan() {
    localStorage.setItem(STORAGE_KEYS.weeklyPlan, JSON.stringify(state.weeklyPlan));
}
function loadShoppingList() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.shoppingList)) || []; } catch { return []; }
}
function persistShoppingList() {
    localStorage.setItem(STORAGE_KEYS.shoppingList, JSON.stringify(state.shoppingList));
    updateGroceryBadge();
}

function loadCustomLists() {
    try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEYS.customLists)) || [];
        // Migrate old items to new schema (add missing fields)
        return data.map(list => ({
            ...list,
            items: (list.items || []).map(item => ({
                ...item,
                purchaseDate: (item.purchaseDate !== undefined) ? item.purchaseDate : null,
                estimatedShelfLife: item.estimatedShelfLife || getDefaultShelfLife(null, item.category || "other"),
                category: item.category || "other",
                ingredientId: item.ingredientId || null
            }))
        }));
    } catch {
        return [];
    }
}
function loadCravings() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.cravings)) || []; } catch { return []; }
}
function persistCravings() {
    localStorage.setItem(STORAGE_KEYS.cravings, JSON.stringify(state.selectedCravings));
}
function loadWasteLog() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.wasteLog)) || []; } catch { return []; }
}
function persistWasteLog() {
    localStorage.setItem(STORAGE_KEYS.wasteLog, JSON.stringify(state.wasteLog));
}

// ─── Waste Logging ───
function logWaste(ingredientId, ingredientName, action) {
    const now = new Date();
    state.wasteLog.push({
        ingredientId,
        ingredientName,
        action, // "consumed" | "wasted"
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        date: now.getTime()
    });
    persistWasteLog();
}

function markSpoiled(ingredientId) {
    const entry = state.inventory[ingredientId];
    if (!entry?.has) return;
    const name = INGREDIENTS.find(i => i.id === ingredientId)?.name || ingredientId;
    entry.has = false;
    entry.urgency = "normal";
    delete entry.dateAdded;
    logWaste(ingredientId, name, "wasted");
    persistInventory();
    renderInventory();
    renderWasteStats();
    showToast(`"${name}" marcado como desperdiciado`);
}

// ─── Waste Stats Rendering ───
function renderWasteStats() {
    const section = document.getElementById("wasteStatsSection");
    const content = document.getElementById("wasteStatsContent");
    if (!section || !content) return;

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const monthLog = state.wasteLog.filter(e => e.month === month && e.year === year);

    if (!monthLog.length) {
        section.classList.add("hidden");
        return;
    }

    section.classList.remove("hidden");
    const consumed = monthLog.filter(e => e.action === "consumed").length;
    const wasted = monthLog.filter(e => e.action === "wasted").length;
    const total = consumed + wasted;
    const consumedPct = total ? Math.round((consumed / total) * 100) : 0;
    const monthNames = ["Enero","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
    const monthName = monthNames[month - 1];

    content.innerHTML = `
        <div class="waste-stat-row">
            <span class="waste-stat-label"><span class="material-symbols-outlined waste-icon consumed">check_circle</span> Usados este ${monthName}</span>
            <span class="waste-stat-num consumed">${consumed}</span>
        </div>
        <div class="waste-stat-row">
            <span class="waste-stat-label"><span class="material-symbols-outlined waste-icon wasted">delete</span> Desperdiciados</span>
            <span class="waste-stat-num wasted">${wasted}</span>
        </div>
        <div class="waste-progress-track">
            <div class="waste-progress-fill" style="width:${consumedPct}%"></div>
        </div>
        <p class="hint" style="margin-top:4px;text-align:center;">${consumedPct}% aprovechado este mes</p>
    `;
}

function loadRecentSuggestedRecipes() {
    try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEYS.recentSuggestedRecipes)) || [];
        // Keep only recipes from the last 7 days and max 30 recipes
        const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
        return data.filter(item => item.timestamp > oneWeekAgo).slice(-30);
    } catch {
        return [];
    }
}

function persistRecentSuggestedRecipes() {
    localStorage.setItem(STORAGE_KEYS.recentSuggestedRecipes, JSON.stringify(state.recentSuggestedRecipes));
}

function addToRecentRecipes(recipeIds) {
    const now = Date.now();
    recipeIds.forEach(id => {
        state.recentSuggestedRecipes = state.recentSuggestedRecipes.filter(item => item.id !== id);
        state.recentSuggestedRecipes.push({ id, timestamp: now });
    });
    // Keep only last 30 entries
    state.recentSuggestedRecipes = state.recentSuggestedRecipes.slice(-30);
    persistRecentSuggestedRecipes();
}

// ─── Cook History (veces cocinada / última vez) ───
function loadCookHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.cookHistory)) || {}; } catch { return {}; }
}
function persistCookHistory() {
    localStorage.setItem(STORAGE_KEYS.cookHistory, JSON.stringify(state.cookHistory));
}
function recordRecipeCooked(recipeId) {
    const entry = state.cookHistory[recipeId] || { count: 0, lastCookedAt: null };
    entry.count += 1;
    entry.lastCookedAt = Date.now();
    state.cookHistory[recipeId] = entry;
    persistCookHistory();
    renderQuickAccess();
}
// ─── Favoritas ───
function loadFavorites() {
    try { return new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites)) || []); } catch { return new Set(); }
}
function persistFavorites() {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
}
function isFavorite(recipeId) { return state.favorites.has(String(recipeId)); }
function toggleFavorite(recipeId) {
    const id = String(recipeId);
    const nowFav = !state.favorites.has(id);
    if (nowFav) state.favorites.add(id); else state.favorites.delete(id);
    persistFavorites();
    showToast(nowFav ? "Guardada en tus favoritas ❤️" : "Quitada de favoritas", null, null, 2200);
    // Sincroniza todos los corazones visibles de esa receta
    document.querySelectorAll(`[data-fav-id="${CSS.escape(id)}"]`).forEach(btn => setFavButtonState(btn, nowFav));
    renderQuickAccess();
    if (document.getElementById("view-recipes")?.classList.contains("active")) renderRecipes();
    return nowFav;
}
function setFavButtonState(btn, fav) {
    btn.classList.toggle("is-fav", fav);
    btn.setAttribute("aria-pressed", String(fav));
    btn.setAttribute("aria-label", fav ? "Quitar de favoritas" : "Guardar en favoritas");
    const icon = btn.querySelector(".material-symbols-outlined");
    if (icon) icon.textContent = fav ? "favorite" : "favorite_border";
}
function favButtonHtml(recipeId, extraClass = "") {
    const fav = isFavorite(recipeId);
    return `<button type="button" class="fav-btn ${extraClass} ${fav ? "is-fav" : ""}" data-fav-id="${escapeHtml(String(recipeId))}"
        aria-pressed="${fav}" aria-label="${fav ? "Quitar de favoritas" : "Guardar en favoritas"}">
        <span class="material-symbols-outlined" aria-hidden="true">${fav ? "favorite" : "favorite_border"}</span>
    </button>`;
}

/** Fila "Tus favoritas y recientes" en Hoy: acceso de un toque a lo que más cocinas */
function renderQuickAccess() {
    const section = document.getElementById("section-quick-access");
    const row = document.getElementById("quickAccessRow");
    if (!section || !row) return;
    const byId = new Map(RECIPES.map(r => [String(r.id), r]));
    const favs = [...state.favorites].map(id => byId.get(id)).filter(Boolean);
    const recent = Object.entries(state.cookHistory)
        .filter(([id, e]) => e?.lastCookedAt && byId.has(String(id)) && !state.favorites.has(String(id)))
        .sort((a, b) => b[1].lastCookedAt - a[1].lastCookedAt)
        .slice(0, 6)
        .map(([id]) => byId.get(String(id)));
    const items = [
        ...favs.map(r => ({ r, kind: "fav" })),
        ...recent.map(r => ({ r, kind: "recent" }))
    ];
    section.classList.toggle("hidden", items.length === 0);
    row.innerHTML = items.map(({ r, kind }) => `
        <button type="button" class="quick-card" data-recipe-id="${escapeHtml(String(r.id))}">
            <span class="quick-card-kind ${kind}">
                <span class="material-symbols-outlined" aria-hidden="true">${kind === "fav" ? "favorite" : "history"}</span>
                ${kind === "fav" ? "Favorita" : "Reciente"}
            </span>
            <span class="quick-card-title">${escapeHtml(r.name)}</span>
            <span class="quick-card-meta">${r.timeMin} min · ${escapeHtml(familyLabel(r.family))}</span>
        </button>`).join("");
    row.querySelectorAll(".quick-card").forEach(btn => {
        btn.addEventListener("click", () => showRecipeDetailOverlay(btn.dataset.recipeId));
    });
}

function formatCookHistory(recipeId) {
    const entry = state.cookHistory[recipeId];
    if (!entry || !entry.count) return "Aún no la has cocinado";
    const days = Math.floor((Date.now() - entry.lastCookedAt) / (24 * 60 * 60 * 1000));
    const when = days <= 0 ? "hoy" : days === 1 ? "hace 1 día" : days < 30 ? `hace ${days} días` : `hace ${Math.floor(days / 30)} mes${Math.floor(days / 30) > 1 ? "es" : ""}`;
    return `Cocinada ${entry.count} ${entry.count === 1 ? "vez" : "veces"} · última vez ${when}`;
}

// ─── PWA Install ───
function setupPWAInstall() {
    let deferredPrompt;
    const installBtn = document.getElementById("installBtn");
    if (!installBtn) return;

    window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.classList.remove("hidden");
    });

    installBtn.addEventListener("click", () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then((choiceResult) => {
            if (choiceResult.outcome === "accepted") {
                installBtn.classList.add("hidden");
                showToast("¡App instalada! Búscala en tu pantalla de inicio.");
            }
            deferredPrompt = null;
        });
    });

    window.addEventListener("appinstalled", () => {
        installBtn.classList.add("hidden");
    });
}

// ─── FAB (Floating Action Button) ───
function initFAB() {
    const fabMainBtn = document.getElementById("fabMainBtn");
    const fabMenu = document.getElementById("fabMenu");
    const fabBackdrop = document.getElementById("fabBackdrop");
    const fabQuickAdd = document.getElementById("fabQuickAdd");
    const fabGoToGrocery = document.getElementById("fabGoToGrocery");

    if (!fabMainBtn) return;

    // Toggle FAB menu
    fabMainBtn.addEventListener("click", () => {
        const isExpanded = fabMainBtn.getAttribute("aria-expanded") === "true";
        fabMainBtn.setAttribute("aria-expanded", !isExpanded);
        fabMenu.classList.toggle("hidden");
        fabBackdrop.classList.toggle("hidden");
    });

    // Close FAB menu when clicking backdrop
    fabBackdrop.addEventListener("click", () => {
        fabMainBtn.setAttribute("aria-expanded", "false");
        fabMenu.classList.add("hidden");
        fabBackdrop.classList.add("hidden");
    });

    // FAB actions
    fabQuickAdd?.addEventListener("click", () => {
        showView("grocery");
        setTimeout(() => {
            const input = document.getElementById("unifiedQuickAddInput");
            input?.focus();
            input?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 300);
        closeFABMenu();
    });

    fabGoToGrocery?.addEventListener("click", () => {
        showView("grocery");
        closeFABMenu();
    });

    function closeFABMenu() {
        fabMainBtn.setAttribute("aria-expanded", "false");
        fabMenu.classList.add("hidden");
        fabBackdrop.classList.add("hidden");
    }
}

// ─── Add Recipe to Shopping List ───
function initAddRecipeToList() {
    document.addEventListener("click", (e) => {
        if (e.target.closest(".add-to-list-btn")) {
            const card = e.target.closest(".recipe-card");
            if (!card) return;

            const titleEl = card.querySelector(".recipe-title");
            const recipeName = titleEl?.textContent || "Receta";
            const ingredientsText = card.querySelector(".ingredients-text")?.textContent || "";

            addRecipeIngredientsToShoppingList(recipeName, ingredientsText);
        }
    });
}

function addRecipeIngredientsToShoppingList(recipeName, ingredientsText) {
    const names = ingredientsText.split(",")
        .map(s => s.trim())
        .filter(Boolean)
        .filter(s => !s.includes("✅")); // ya los tienes en inventario, no hace falta comprarlos
    if (!names.length) {
        showToast("Ya tienes todos los ingredientes de esta receta en tu inventario");
        return;
    }
    if (!state.shoppingList) state.shoppingList = [];
    const existing = new Set(state.shoppingList.map(i => (i.name || "").toLowerCase()));
    let added = 0;
    names.forEach((name, idx) => {
        if (existing.has(name.toLowerCase())) return;
        const known = INGREDIENTS.find(i => i.name.toLowerCase() === name.toLowerCase());
        state.shoppingList.push({
            id: `manual_${Date.now()}_${idx}`,
            name,
            category: known ? known.category : "basicos",
            ingredientId: known ? known.id : null,
            checked: false,
            type: "manual"
        });
        existing.add(name.toLowerCase());
        added++;
    });
    persistShoppingList();
    renderGroceryList();
    updateGroceryBadge();
    showToast(added > 0
        ? `${added} ingrediente${added !== 1 ? "s" : ""} de "${recipeName}" agregado${added !== 1 ? "s" : ""} a Compras`
        : `Los ingredientes de "${recipeName}" ya están en tu lista`);
}

/** Agrega solo los ingredientes REQUERIDOS que faltan en el inventario a la lista de compra */
function addMissingIngredientsToGrocery(recipe) {
    const missingIds = (recipe.ingredientsRequired || []).filter(id => !state.inventory[id]?.has);
    if (!missingIds.length) {
        showToast("Ya tienes todos los ingredientes de esta receta en tu inventario");
        return;
    }
    if (!state.shoppingList) state.shoppingList = [];
    const existing = new Set(state.shoppingList.map(i => (i.name || "").toLowerCase()));
    let added = 0;
    missingIds.forEach((id, idx) => {
        const ing = INGREDIENTS.find(i => i.id === id);
        const name = ing ? ing.name : id;
        if (existing.has(name.toLowerCase())) return;
        state.shoppingList.push({
            id: `manual_${Date.now()}_${idx}`,
            name,
            category: ing ? ing.category : "basicos",
            ingredientId: id,
            checked: false,
            type: "manual"
        });
        existing.add(name.toLowerCase());
        added++;
    });
    persistShoppingList();
    renderGroceryList();
    updateGroceryBadge();
    showToast(added > 0
        ? `${added} ingrediente${added !== 1 ? "s" : ""} faltante${added !== 1 ? "s" : ""} agregado${added !== 1 ? "s" : ""} a Compras`
        : `Esos ingredientes ya están en tu lista de compra`);
}



// Service Worker ───
function registerSW() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("./sw.js", { updateViaCache: 'none' }).then((registration) => {
        // Respaldo: el sw.js nuevo llama a self.skipWaiting() solo, pero por si
        // algún navegador lo retrasa, forzamos el paso a "waiting" -> activo.
        const forceActivate = () => {
            registration.waiting?.postMessage("skipWaiting");
        };

        // Detect when a new SW is waiting
        const onUpdateFound = () => {
            const newWorker = registration.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                    showUpdateBanner();
                    forceActivate();
                }
            });
        };

        registration.addEventListener("updatefound", onUpdateFound);

        // If there's already a waiting SW on load
        if (registration.waiting && navigator.serviceWorker.controller) {
            showUpdateBanner();
            forceActivate();
        }

        // Revisa si hay una versión nueva cada vez que la app vuelve a primer plano
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") registration.update().catch(() => {});
        });
    }).catch(console.error);

    // When the SW controller changes (after skipWaiting), reload
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        window.location.reload();
    });
}

function showUpdateBanner() {
    document.getElementById("updateBanner")?.classList.remove("hidden");
}

// ─── Search System ───────────────────────────────────────────────────────────

/** Ranked recipes kept in module scope so search/sort can re-render without re-ranking */
let _lastRanked = [];
let _sortCriterion = "score";

/**
 * Wraps every occurrence of `query` inside `text` with <mark> tags.
 * Returns a safe HTML string.
 */

/** Returns true if `query` matches an ingredient by name, alias, or category */
function ingredientMatches(ing, query) {
    const q = normalizeString(query);
    if (!q) return true;
    if (normalizeString(ing.name).includes(q)) return true;
    if (normalizeString(ing.category).includes(q)) return true;
    
    // Match humanized category name
    const categoryName = CATEGORY_DESCRIPTIONS[ing.category]?.name || "";
    if (normalizeString(categoryName).includes(q)) return true;

    if (ing.aliases?.some(a => normalizeString(a).includes(q))) return true;
    return false;
}

/** Returns true if `query` matches a recipe by name, description, or ingredients */
function recipeMatches(recipe, query) {
    const q = normalizeString(query);
    if (!q) return true;
    if (normalizeString(recipe.name).includes(q)) return true;
    if (normalizeString(recipe.description || "").includes(q)) return true;
    const allIds = [...(recipe.ingredientsRequired || []), ...(recipe.ingredientsOptional || [])];
    return allIds.some(id => {
        const ing = INGREDIENTS.find(i => i.id === id);
        return ing && normalizeString(ing.name).includes(q);
    });
}

// ── Inventory search ──────────────────────────────────────────────────────────

function filterInventory(query) {
    const q = query.trim();

    // Buscar debe abarcar todo el catálogo: si había una categoría activa,
    // se vuelve a "Todo" antes de filtrar.
    if (q && activeCategoryFilter !== "all") {
        activeCategoryFilter = "all";
        renderInventoryFilters();
        renderInventory();
        return; // renderInventory reaplica la búsqueda
    }

    const matchIds = q
        ? new Set(INGREDIENTS.filter(ing => ingredientMatches(ing, q)).map(i => i.id))
        : null;

    let visible = 0;
    inventoryListEl.querySelectorAll(".inventory-item").forEach(row => {
        const ing = INGREDIENTS.find(i => i.id === row.dataset.id);
        const nameEl = row.querySelector(".item-name");
        const show = !matchIds || matchIds.has(row.dataset.id);
        row.style.display = show ? "" : "none";
        if (show) visible++;
        if (nameEl && ing) nameEl.innerHTML = q && show ? highlight(ing.name, q) : escapeHtml(ing.name);
    });

    // Oculta encabezados de categoría que se quedaron sin filas visibles.
    inventoryListEl.querySelectorAll(".inventory-section-header").forEach(header => {
        let next = header.nextElementSibling;
        let hasVisible = false;
        while (next && next.classList.contains("inventory-item")) {
            if (next.style.display !== "none") { hasVisible = true; break; }
            next = next.nextElementSibling;
        }
        header.style.display = hasVisible ? "" : "none";
    });

    let empty = inventoryListEl.querySelector(".inventory-no-results");
    if (q && visible === 0) {
        if (!empty) {
            empty = document.createElement("div");
            empty.className = "empty-state inventory-no-results";
            inventoryListEl.appendChild(empty);
        }
        empty.innerHTML = `<span class="empty-icon">🔍</span><p class="empty-title">Sin resultados para "${escapeHtml(q)}"</p><p class="empty-sub">Prueba con otro nombre o revisa la ortografía.</p>`;
    } else if (empty) {
        empty.remove();
    }
}

// ── Results search & sort ─────────────────────────────────────────────────────

function renderRankedResults(ranked, query = "") {
    resultsEl.innerHTML = "";
    if (!ranked.length) {
        resultsEl.innerHTML = `<div class="empty-state">
            <span class="empty-icon">🔍</span>
            <p class="empty-title">Sin resultados</p>
            <p class="empty-sub">Intenta con otro término o amplía el inventario</p>
        </div>`;
        return;
    }
    ranked.forEach(item => {
        const card = createRecipeCard(item);
        // Highlight recipe title if searching
        if (query) {
            const titleEl = card.querySelector(".recipe-title");
            if (titleEl) titleEl.innerHTML = highlight(titleEl.textContent, query);
        }
        resultsEl.appendChild(card);
    });
}

function applySortAndFilter() {
    let working = [..._lastRanked];

    // "Solo comunes" Toggle
    const commonOnly = document.getElementById("commonOnlyToggle")?.checked;
    if (commonOnly) {
        working = working.filter(item => {
            const allIngs = [...item.recipe.ingredientsRequired, ...(item.recipe.ingredientsOptional || [])];
            return allIngs.every(id => {
                const ing = INGREDIENTS.find(i => i.id === id);
                return !ing || ing.frequency !== "baja";
            });
        });
    }

    // Sort
    if (_sortCriterion === "time") {
        working.sort((a, b) => a.recipe.timeMin - b.recipe.timeMin);
    } else if (_sortCriterion === "name") {
        working.sort((a, b) => a.recipe.name.localeCompare(b.recipe.name, "es"));
    }
    // default: score (already sorted from rankRecipes)

    renderRankedResults(working);
    const countEl = document.getElementById("resultsCount");
    if (countEl) countEl.textContent = `${working.length} receta${working.length !== 1 ? "s" : ""}`;
}

function sortResults(criterion) {
    _sortCriterion = criterion;
    document.querySelectorAll(".sort-chip").forEach(chip => {
        chip.classList.toggle("active", chip.dataset.sort === criterion);
    });
    applySortAndFilter();
}

// ── Recipe Browser Modal ──────────────────────────────────────────────────────

const _browserState = { 
    search: "", 
    family: "", 
    maxTime: 0,
    selectionMode: false,
    onSelect: null
};

/** Abre el detalle de una receta como overlay, sin importar desde qué vista se llame */
function showRecipeDetailOverlay(recipeId) {
    openRecipesBrowserModal(false);
    openRecipeDetail(recipeId);
}

function openRecipesBrowserModal(selectionMode = false, onSelect = null) {
    const modal = document.getElementById("recipesBrowserModal");
    const list = document.getElementById("recipesBrowserList");
    const detail = document.getElementById("recipeDetailPanel");

    _browserState.selectionMode = selectionMode;
    _browserState.onSelect = onSelect;

    if (list) list.classList.remove("hidden");
    if (detail) detail.classList.add("hidden");

    modal.classList.remove("hidden");
    _browserState.opener = document.activeElement;
    const browserTitle = document.getElementById("recipesBrowserTitle");
    if (browserTitle) { browserTitle.setAttribute("tabindex", "-1"); browserTitle.focus({ preventScroll: true }); }

    // Reset internal state
    _browserState.search = "";
    _browserState.family = "";
    _browserState.maxTime = 0;
    
    // Update title based on mode
    const titleEl = document.getElementById("recipesBrowserTitle");
    if (titleEl) {
        titleEl.textContent = selectionMode ? "Seleccionar receta" : "Explorar recetas";
    }

    // Clear search and rebuild family filters to ensure clean state
    const searchInput = document.getElementById("recipesBrowserSearch");
    if (searchInput) {
        searchInput.value = "";
        const clearBtn = document.getElementById("recipesBrowserSearchClear");
        if (clearBtn) clearBtn.classList.add("hidden");
    }

    const familyContainer = document.getElementById("recipesFamilyFilter");
    if (familyContainer) familyContainer.innerHTML = "";

    _buildFamilyFilterChips();

    // Reset filter buttons to default state
    document.querySelectorAll("#recipesFamilyFilter .option-chip").forEach(b => {
        b.classList.toggle("active", b.dataset.family === "");
    });
    document.querySelectorAll("#recipesTimeFilter .option-chip").forEach(b => {
        b.classList.toggle("active", b.dataset.time === "0");
    });

    _renderRecipesBrowser();
    requestAnimationFrame(() => {
        document.getElementById("recipesBrowserSearch")?.focus();
    });
    document.body.style.overflow = "hidden";
}

function closeRecipesBrowserModal() {
    const modal = document.getElementById("recipesBrowserModal");
    if (!modal) return;
    
    modal.classList.add("hidden");
    setCookMode(false);
    clearRecipeHash();
    document.getElementById("recipeDetailPanel")?.classList.add("hidden");
    // Devuelve el foco al elemento que abrió el explorador
    _browserState.opener?.focus?.({ preventScroll: true });
    _browserState.opener = null;

    _browserState.search = "";
    _browserState.family = "";
    _browserState.maxTime = 0;
    _browserState.selectionMode = false;
    _browserState.onSelect = null;
    
    const input = document.getElementById("recipesBrowserSearch");
    if (input) input.value = "";

    // Reset active states on all filter buttons
    document.querySelectorAll("#recipesFamilyFilter .option-chip").forEach(b => b.classList.remove("active"));
    document.querySelectorAll("#recipesTimeFilter .option-chip").forEach(b => b.classList.remove("active"));

    document.body.style.overflow = "";
}

function _buildFamilyFilterChips() {
    const container = document.getElementById("recipesFamilyFilter");
    if (!container) return;

    const families = [...new Set(RECIPES.map(r => r.family))].sort();
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "option-chip active";
    allBtn.dataset.family = "";
    allBtn.textContent = "Todas";
    allBtn.addEventListener("click", () => _setBrowserFamily("", allBtn));
    container.appendChild(allBtn);

    families.forEach(fam => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "option-chip";
        btn.dataset.family = fam;
        btn.textContent = familyLabel(fam);
        btn.addEventListener("click", () => _setBrowserFamily(fam, btn));
        container.appendChild(btn);
    });
}

function _setBrowserFamily(family, clickedBtn) {
    _browserState.family = family;
    document.querySelectorAll("#recipesFamilyFilter .option-chip").forEach(b => b.classList.remove("active"));
    clickedBtn.classList.add("active");
    _renderRecipesBrowser();
}

function _setBrowserTime(maxTime, clickedBtn) {
    _browserState.maxTime = maxTime;
    document.querySelectorAll("#recipesTimeFilter .option-chip").forEach(b => b.classList.remove("active"));
    clickedBtn.classList.add("active");
    _renderRecipesBrowser();
}

function _renderRecipesBrowser() {
    const box = document.getElementById("recipesBrowserResults");
    const countEl = document.getElementById("recipesBrowserCount");
    if (!box) return;

    const q = _browserState.search.toLowerCase().trim();
    const fam = _browserState.family;
    const maxT = _browserState.maxTime;

    const filtered = RECIPES.filter(r => {
        if (fam && r.family !== fam) return false;
        if (maxT && r.timeMin > maxT) return false;
        return recipeMatchesSearch(r, q);
    });

    if (countEl) countEl.textContent = filtered.length;

    if (!filtered.length) {
        box.innerHTML = `<div class="recipes-browser-empty">
            <span class="material-symbols-outlined">search_off</span>
            <p>Sin resultados para los filtros seleccionados</p>
        </div>`;
        return;
    }

    box.innerHTML = "";
    filtered.forEach(recipe => {
        const card = document.createElement("button");
        card.type = "button";
        let cardClass = `recipe-browser-card rbc-f-${recipe.family || 'default'}`;
        if (_browserState.selectionMode) cardClass += " selection-mode";
        card.className = cardClass;
        card.setAttribute("aria-label", _browserState.selectionMode ? `Seleccionar ${recipe.name}` : `Ver detalle de ${recipe.name}`);
        
        card.innerHTML = `
            <div class="rbc-top">
                <span class="rbc-name">${escapeHtml(recipe.name)}</span>
                <span class="rbc-arrow material-symbols-outlined" aria-hidden="true">${_browserState.selectionMode ? 'add_circle' : 'chevron_right'}</span>
            </div>
            <div class="rbc-meta">
                <span class="rbc-badge">
                    <span class="material-symbols-outlined" aria-hidden="true">restaurant</span>
                    ${escapeHtml(familyLabel(recipe.family))}
                </span>
                <span class="rbc-badge">
                    <span class="material-symbols-outlined" aria-hidden="true">schedule</span>
                    ${recipe.timeMin} min
                </span>
            </div>
            <p class="rbc-desc">${escapeHtml(recipe.description || "")}</p>
        `;
        
        card.addEventListener("click", () => {
            if (_browserState.selectionMode && _browserState.onSelect) {
                _browserState.onSelect(recipe.id);
                closeRecipesBrowserModal();
            } else {
                openRecipeDetail(recipe.id);
            }
        });
        box.appendChild(card);
    });
}

function openRecipeDetail(recipeId) {
    const recipe = RECIPES.find(r => String(r.id) === String(recipeId));
    if (!recipe) return;

    const panel = document.getElementById("recipeDetailPanel");
    const titleEl = document.getElementById("recipeDetailTitle");
    const contentEl = document.getElementById("recipeDetailContent");

    titleEl.textContent = recipe.name;

    // Build ingredients HTML
    // Las cantidades (ingredientsDetailed) se buscan por id; la lista de necesarios
    // la define siempre ingredientsRequired. Antes, si había cantidades, los
    // opcionales detallados aparecían como "necesarios".
    const amountById = new Map((recipe.ingredientsDetailed || []).map(i => [i.id, i]));
    const allRequired = (recipe.ingredientsRequired || []).map(id => amountById.get(id) || { id });

    const requiredHtml = allRequired.map(item => {
        const id = typeof item === "string" ? item : item.id;
        const ing = INGREDIENTS.find(i => i.id === id);
        const name = ing ? ing.name : id;
        const amountStr = item.amount && item.unit ? `${item.amount} ${item.unit}` : "";
        const notes = item.notes ? ` — ${item.notes}` : "";
        const owned = !!state.inventory[id]?.has;
        return `<li class="rd-ingredient-item ${owned ? "owned" : "missing"}">
            <span class="material-symbols-outlined rd-ingredient-status" aria-hidden="true">${owned ? "check_circle" : "remove_shopping_cart"}</span>
            <span class="rd-ingredient-name">${escapeHtml(name)}${escapeHtml(notes)}</span>
            ${amountStr ? `<span class="rd-ingredient-amount">${escapeHtml(amountStr)}</span>` : ""}
        </li>`;
    }).join("");

    const missingCount = allRequired.filter(item => {
        const id = typeof item === "string" ? item : item.id;
        return !state.inventory[id]?.has;
    }).length;

    const optionalIngredients = (recipe.ingredientsOptional || []).filter(id => !(recipe.ingredientsRequired || []).includes(id));
    const optionalHtml = optionalIngredients.map(id => {
        const ing = INGREDIENTS.find(i => i.id === id);
        const name = ing ? ing.name : id;
        const d = amountById.get(id);
        const amountStr = d?.amount ? `${d.amount}${d.unit ? " " + d.unit : ""}` : "";
        return `<li class="rd-ingredient-item optional"><span class="rd-ingredient-name">${escapeHtml(name)}</span>${amountStr ? `<span class="rd-ingredient-amount">${escapeHtml(amountStr)}</span>` : ""}</li>`;
    }).join("");

    // Profile colors
    function profileColor(field, value) {
        const goodHigh = ["fiber", "protein", "vegetableVolume"];
        const goodLow = ["satFat", "glyLoad", "energyDensity"];
        if (goodHigh.includes(field)) {
            return value === "alta" || value === "alto" || value === "muy alta" ? "good" : value === "baja" || value === "bajo" ? "bad" : "warn";
        }
        if (goodLow.includes(field)) {
            return value === "baja" || value === "bajo" ? "good" : value === "alta" || value === "alto" ? "bad" : "warn";
        }
        return "";
    }

    const profileLabels = {
        fiber: "Fibra", protein: "Proteína", satFat: "Grasa sat.",
        glyLoad: "Carga gluc.", vegetableVolume: "Vol. vegetal", energyDensity: "Dens. energética"
    };
    const profileHtml = Object.entries(recipe.profile || {}).map(([key, val]) => `
        <div class="rd-profile-item">
            <span class="rd-profile-label">${profileLabels[key] || key}</span>
            <span class="rd-profile-value ${profileColor(key, val)}">${val}</span>
        </div>
    `).join("");

    // Cravings
    const cravingsHtml = (recipe.cravings || []).map(c =>
        `<span class="rd-craving-chip">${humanizeCraving(c)}</span>`
    ).join("");

    // Meal prep
    const mp = recipe.mealPrep || {};
    const mpParts = [];
    if (mp.usesBases?.length) mpParts.push(`<strong>Usa bases:</strong> ${baseLabels(mp.usesBases)}`);
    if (mp.leavesBases?.length) mpParts.push(`<strong>Deja bases:</strong> ${baseLabels(mp.leavesBases)}`);
    if (mp.derivatives?.length) mpParts.push(`<strong>Deriva en:</strong> ${recipeLabels(mp.derivatives)}`);
    const mpHtml = mpParts.length ? mpParts.join("<br>") : "Sin relaciones de meal prep";

    // Pro Tip
    const protipHtml = recipe.pro_tip ? `
        <div class="rd-section rd-protip-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">psychology_alt</span>Pro Tip Técnico</p>
            <p class="rd-protip-text">${escapeHtml(recipe.pro_tip)}</p>
        </div>` : "";

    const effortLabel = { bajo: "Esfuerzo bajo", medio: "Esfuerzo medio", alto: "Esfuerzo alto" };
    const mealTypeLabel = { comida: "Comida", desayuno: "Desayuno", cena: "Cena", colacion: "Colación", comida_indulgente: "Comida no tan sana" };

    contentEl.innerHTML = `
        <div class="rd-quickbar">
            <button type="button" class="rd-quick-btn" id="rdCookModeBtn" aria-pressed="false">
                <span class="material-symbols-outlined" aria-hidden="true">skillet</span>
                Modo cocina
            </button>
            <button type="button" class="rd-quick-btn" id="rdShareQuickBtn">
                <span class="material-symbols-outlined" aria-hidden="true">share</span>
                Compartir
            </button>
        </div>
        <div class="rd-hero">
            <h3 class="rd-title">${escapeHtml(recipe.name)}</h3>
            <div class="rd-badges">
                <span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">restaurant</span>${escapeHtml(familyLabel(recipe.family))}</span>
                <span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">schedule</span>${recipe.timeMin} min</span>
                <span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">flatware</span>${escapeHtml(recipe.format || "")}</span>
                ${recipe.servings ? `<span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">groups</span>${recipe.servings} porc.</span>` : ""}
                ${recipe.effort ? `<span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">fitness_center</span>${effortLabel[recipe.effort] || recipe.effort}</span>` : ""}
                ${recipe.mealType ? `<span class="rd-badge"><span class="material-symbols-outlined" aria-hidden="true">sunny</span>${mealTypeLabel[recipe.mealType] || recipe.mealType}</span>` : ""}
            </div>
            <p class="rd-desc">${escapeHtml(recipe.description || "")}</p>
            <p class="rd-cook-history"><span class="material-symbols-outlined" aria-hidden="true">history</span>${escapeHtml(formatCookHistory(recipe.id))}</p>
        </div>

        ${cravingsHtml ? `
        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">mood</span>Antojos que satisface</p>
            <div class="rd-craving-chips">${cravingsHtml}</div>
        </div>` : ""}

        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">grocery</span>Ingredientes necesarios${missingCount ? ` · te faltan ${missingCount}` : " · los tienes todos ✅"}</p>
            <ul class="rd-ingredients-list">${requiredHtml}</ul>
        </div>

        ${optionalHtml ? `
        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">add_circle</span>Ingredientes opcionales</p>
            <ul class="rd-ingredients-list">${optionalHtml}</ul>
        </div>` : ""}

        ${recipe.steps?.length ? `
        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">format_list_numbered</span>Preparación</p>
            <p class="rd-steps-hint">Toca cada paso al terminarlo para no perderte.</p>
            <ol class="rd-steps-list">${recipe.steps.map((step, idx) => `<li><button type="button" class="rd-step" aria-pressed="false"><span class="rd-step-num" aria-hidden="true">${idx + 1}</span><span class="rd-step-text">${escapeHtml(step)}</span></button></li>`).join("")}</ol>
        </div>` : ""}

        ${profileHtml ? `
        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">nutrition</span>Perfil nutricional</p>
            <div class="rd-profile-grid">${profileHtml}</div>
        </div>` : ""}

        ${protipHtml}

        <div class="rd-section">
            <p class="rd-section-title"><span class="material-symbols-outlined" aria-hidden="true">inventory</span>Meal prep</p>
            <p class="rd-mealprep-text">${mpHtml}</p>
        </div>

        <div class="rd-share-cta">
            <div>
                <p class="rd-share-cta-title">¿Se la recomiendas a alguien?</p>
                <p class="rd-share-cta-sub">Envía la ficha completa como imagen, texto o PDF.</p>
            </div>
            <button type="button" class="action-btn primary-action" id="rdShareBtn">
                <span class="material-symbols-outlined" aria-hidden="true">ios_share</span>
                Compartir ficha
            </button>
        </div>

        <div class="rd-actions">
            <button type="button" class="action-btn primary-action" id="rdCookedBtn">
                <span class="material-symbols-outlined" aria-hidden="true">local_fire_department</span>
                Ya la cociné
            </button>
            <button type="button" class="action-btn" id="rdAddToPlanBtn">
                <span class="material-symbols-outlined" aria-hidden="true">calendar_add_on</span>
                Añadir al plan
            </button>
            ${missingCount ? `
            <button type="button" class="action-btn" id="rdAddMissingBtn">
                <span class="material-symbols-outlined" aria-hidden="true">shopping_cart</span>
                Agregar ${missingCount} faltante${missingCount !== 1 ? "s" : ""} a Compras
            </button>` : ""}
        </div>
    `;

    document.getElementById("rdAddToPlanBtn")?.addEventListener("click", () => {
        openDayPicker(recipe.id);
    });
    document.getElementById("rdShareBtn")?.addEventListener("click", () => openShareRecipe(recipe.id));
    document.getElementById("rdShareQuickBtn")?.addEventListener("click", () => openShareRecipe(recipe.id));
    document.getElementById("rdCookModeBtn")?.addEventListener("click", (e) => toggleCookMode(e.currentTarget));
    contentEl.querySelectorAll(".rd-step").forEach(btn => {
        btn.addEventListener("click", () => {
            const done = btn.getAttribute("aria-pressed") !== "true";
            btn.setAttribute("aria-pressed", String(done));
            btn.closest("li")?.classList.toggle("done", done);
        });
    });
    // Corazón del encabezado: se reasigna a la receta abierta
    const headerFav = document.getElementById("recipeDetailFav");
    if (headerFav) {
        headerFav.dataset.favId = String(recipe.id);
        setFavButtonState(headerFav, isFavorite(recipe.id));
    }
    // Al abrir otra receta se sale del modo cocina
    setCookMode(false);
    // Enlace directo: #receta=<id> permite reabrir o compartir esta misma vista
    // Se apila una entrada de historial al abrir la primera receta: así el botón
    // Atrás de Android cierra la receta en vez de sacarte de la app.
    if (!window.location.hash.includes("sync=")) {
        const hash = `#receta=${encodeURIComponent(recipe.id)}`;
        if (recipeIdFromHash()) history.replaceState(history.state, "", hash);
        else history.pushState({ ...(history.state || {}), recipeOverlay: true }, "", hash);
    }
    document.getElementById("rdCookedBtn")?.addEventListener("click", () => {
        handleCook(recipe.id);
    });
    document.getElementById("rdAddMissingBtn")?.addEventListener("click", () => {
        addMissingIngredientsToGrocery(recipe);
    });

    const list = document.getElementById("recipesBrowserList");
    const detail = document.getElementById("recipeDetailPanel");
    if (list) list.classList.add("hidden");
    if (detail) {
        detail.classList.remove("hidden");
        const content = detail.querySelector(".recipe-detail-content");
        if (content) content.scrollTop = 0;
        // Foco al título del diálogo para lectores de pantalla y teclado
        const title = document.getElementById("recipeDetailTitle");
        if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
    }
}

function closeRecipeDetail() {
    setCookMode(false);
    _keepBrowserOnPop = true; // la flecha "volver" regresa a la lista, no cierra el explorador
    clearRecipeHash();
    document.getElementById("recipeDetailPanel").classList.add("hidden");
    document.getElementById("recipesBrowserList").classList.remove("hidden");
    const title = document.getElementById("recipesBrowserTitle");
    if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
}

// ── Ficha compartible ─────────────────────────────────────────────────────────

const PROFILE_LABELS = {
    fiber: "Fibra", protein: "Proteína", satFat: "Grasa sat.",
    glyLoad: "Carga gluc.", vegetableVolume: "Vol. vegetal", energyDensity: "Dens. energética"
};
function profileTone(field, value) {
    const high = ["alta", "alto", "muy alta"], low = ["baja", "bajo"];
    if (["fiber", "protein", "vegetableVolume"].includes(field)) return high.includes(value) ? "good" : low.includes(value) ? "bad" : "warn";
    if (["satFat", "glyLoad", "energyDensity"].includes(field)) return low.includes(value) ? "good" : high.includes(value) ? "bad" : "warn";
    return "";
}

function recipeShareUrl(recipe) {
    return `${location.origin}${location.pathname}#receta=${encodeURIComponent(recipe.id)}`;
}

/** Reúne toda la información de la receta en un objeto listo para compartir */
function buildRecipeSheet(recipe) {
    const ingName = (id) => INGREDIENTS.find(i => i.id === id)?.name || capitalize(String(id).replace(/_/g, " "));
    const amountById = new Map((recipe.ingredientsDetailed || []).map(i => [i.id, i]));
    const fmt = (id) => {
        const item = amountById.get(id) || {};
        const amount = item.amount ? `${item.amount}${item.unit ? " " + item.unit : ""}` : "";
        return { name: ingName(id) + (item.notes ? ` — ${item.notes}` : ""), amount };
    };
    const ingredients = (recipe.ingredientsRequired || []).map(fmt);
    const optional = (recipe.ingredientsOptional || [])
        .filter(id => !(recipe.ingredientsRequired || []).includes(id))
        .map(id => { const f = fmt(id); return f.amount ? `${f.name} (${f.amount})` : f.name; });
    const meta = [
        { emoji: "⏱️", text: `${recipe.timeMin} min` },
        recipe.servings ? { emoji: "👥", text: `${recipe.servings} porciones` } : null,
        recipe.effort ? { emoji: "💪", text: EFFORT_LABELS[recipe.effort] || recipe.effort } : null,
        recipe.family ? { emoji: "🌱", text: familyLabel(recipe.family) } : null,
        recipe.mealType ? { emoji: "🕐", text: mealTypeLabel(recipe.mealType) } : null,
    ].filter(Boolean);
    const profile = Object.entries(recipe.profile || {}).map(([k, v]) => ({
        label: PROFILE_LABELS[k] || k, value: String(v), tone: profileTone(k, v)
    }));
    return {
        id: recipe.id,
        name: recipe.name,
        description: recipe.description || "",
        meta,
        ingredients,
        optional,
        steps: recipe.steps || [],
        profile,
        tip: recipe.pro_tip || "",
        url: recipeShareUrl(recipe),
    };
}

let _shareState = { recipe: null, sheet: null, blob: null, previewUrl: null };

async function openShareRecipe(recipeId) {
    const recipe = RECIPES.find(r => String(r.id) === String(recipeId));
    if (!recipe) return;
    const modal = document.getElementById("shareRecipeModal");
    const preview = document.getElementById("sharePreview");
    const status = document.getElementById("sharePreviewStatus");
    if (!modal) return;

    if (_shareState.previewUrl) URL.revokeObjectURL(_shareState.previewUrl);
    _shareState = { recipe, sheet: buildRecipeSheet(recipe), blob: null, previewUrl: null, opener: document.activeElement };
    document.getElementById("shareRecipeName").textContent = recipe.name;
    preview.removeAttribute("src");
    preview.classList.add("hidden");
    status.textContent = "Preparando la ficha…";
    status.classList.remove("hidden");
    modal.classList.remove("hidden");
    document.getElementById("shareImageBtn")?.focus();

    try {
        const blob = await renderRecipeSheetImage(_shareState.sheet);
        if (_shareState.recipe !== recipe) return; // se abrió otra receta mientras tanto
        _shareState.blob = blob;
        _shareState.previewUrl = URL.createObjectURL(blob);
        preview.src = _shareState.previewUrl;
        preview.alt = `Ficha de la receta ${recipe.name}`;
        preview.classList.remove("hidden");
        status.classList.add("hidden");
    } catch {
        status.textContent = "No se pudo generar la imagen; puedes compartir el texto o imprimir.";
    }
}

function closeShareRecipe() {
    document.getElementById("shareRecipeModal")?.classList.add("hidden");
    _shareState.opener?.focus?.({ preventScroll: true });
}

async function shareRecipeImage() {
    const { blob, sheet } = _shareState;
    if (!sheet) return;
    if (!blob) { showToast("La imagen aún se está preparando…"); return; }
    const file = new File([blob], `${slugify(sheet.name)}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: sheet.name, text: `${sheet.name} — ${sheet.url}` });
            return;
        } catch (err) {
            if (err?.name === "AbortError") return;
        }
    }
    downloadRecipeImage();
}

function downloadRecipeImage() {
    const { previewUrl, sheet } = _shareState;
    if (!previewUrl) { showToast("La imagen aún se está preparando…"); return; }
    const a = document.createElement("a");
    a.href = previewUrl;
    a.download = `${slugify(sheet.name)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast("Ficha descargada como imagen 📥");
}

async function shareRecipeText() {
    const { sheet } = _shareState;
    if (!sheet) return;
    const text = buildRecipeShareText(sheet);
    if (navigator.share) {
        try { await navigator.share({ title: sheet.name, text }); return; }
        catch (err) { if (err?.name === "AbortError") return; }
    }
    copyText(text, "Receta copiada. Pégala en WhatsApp o donde quieras 📋");
}

function copyRecipeLink() {
    const { sheet } = _shareState;
    if (!sheet) return;
    copyText(sheet.url, "Enlace copiado: abre la receta directo en la app 🔗");
}

function copyText(text, okMsg) {
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(okMsg)).catch(() => fallbackCopy(text, okMsg));
    } else {
        fallbackCopy(text, okMsg);
    }
}
function fallbackCopy(text, okMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    showToast(ok ? okMsg : "No se pudo copiar automáticamente");
}

function printRecipeSheet() {
    const { sheet } = _shareState;
    if (!sheet) return;
    const host = document.getElementById("printSheetHost");
    host.innerHTML = buildRecipePrintHtml(sheet, escapeHtml);
    document.body.classList.add("printing-recipe");
    const cleanup = () => {
        document.body.classList.remove("printing-recipe");
        host.innerHTML = "";
        window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
}

function setupShareRecipeEvents() {
    document.getElementById("shareImageBtn")?.addEventListener("click", shareRecipeImage);
    document.getElementById("shareDownloadBtn")?.addEventListener("click", downloadRecipeImage);
    document.getElementById("shareTextBtn")?.addEventListener("click", shareRecipeText);
    document.getElementById("sharePrintBtn")?.addEventListener("click", printRecipeSheet);
    document.getElementById("shareLinkBtn")?.addEventListener("click", copyRecipeLink);
    document.getElementById("closeShareRecipe")?.addEventListener("click", closeShareRecipe);
    // Contiene el foco con Tab dentro del diálogo abierto (WCAG 2.4.3):
    // sin esto, el teclado se "escapa" a la página de atrás.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        const dialog = [...document.querySelectorAll(".modal-overlay")].reverse()
            .find(el => !el.classList.contains("hidden"));
        if (!dialog) return;
        const focusables = [...dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
            .filter(el => !el.disabled && el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (!dialog.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    // Recetas derivadas de una base (Prep y sugerencias): abren el detalle
    document.addEventListener("click", (e) => {
        const chip = e.target.closest?.(".mealprep-recipe-chip");
        if (chip?.dataset.recipeId) showRecipeDetailOverlay(chip.dataset.recipeId);
    });
    // Corazones: un solo listener delegado para toda la app
    document.addEventListener("click", (e) => {
        const btn = e.target.closest?.(".fav-btn");
        if (!btn || !btn.dataset.favId) return;
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(btn.dataset.favId);
    }, true);
}

// ── Modo cocina: pantalla encendida y pasos grandes ───────────────────────────

let _wakeLock = null;
async function setCookMode(on) {
    const panel = document.getElementById("recipeDetailPanel");
    const btn = document.getElementById("rdCookModeBtn");
    panel?.classList.toggle("cook-mode", on);
    if (btn) btn.setAttribute("aria-pressed", String(on));
    if (on) {
        try {
            if ("wakeLock" in navigator) {
                _wakeLock = await navigator.wakeLock.request("screen");
                _wakeLock.addEventListener?.("release", () => { _wakeLock = null; });
            }
        } catch { _wakeLock = null; }
    } else if (_wakeLock) {
        _wakeLock.release().catch(() => {});
        _wakeLock = null;
    }
}
function toggleCookMode(btn) {
    const on = btn.getAttribute("aria-pressed") !== "true";
    setCookMode(on);
    if (on) {
        showToast("Modo cocina: la pantalla no se apagará y los pasos se ven más grandes 👩‍🍳", null, null, 3200);
        document.querySelector("#recipeDetailContent .rd-steps-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}
// El navegador suelta el wake lock al cambiar de pestaña; lo recuperamos al volver.
document.addEventListener("visibilitychange", () => {
    const panel = document.getElementById("recipeDetailPanel");
    if (document.visibilityState === "visible" && panel?.classList.contains("cook-mode") && !_wakeLock) {
        setCookMode(true);
    }
});

// ── Enlace directo a una receta (#receta=<id>) ───────────────────────────────

function recipeIdFromHash() {
    const m = window.location.hash.match(/^#receta=(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
}
function openRecipeFromHash() {
    const id = recipeIdFromHash();
    if (id && RECIPES.some(r => String(r.id) === id)) {
        showRecipeDetailOverlay(id);
        return true;
    }
    return false;
}
let _keepBrowserOnPop = false;
function clearRecipeHash() {
    if (!recipeIdFromHash()) return;
    if (history.state?.recipeOverlay) { history.back(); return; }
    _keepBrowserOnPop = false;
    const active = document.querySelector(".page-view.active")?.id?.replace("view-", "") || "today";
    history.replaceState(history.state, "", active === "today" ? window.location.pathname + window.location.search : `#${active}`);
}

// ── Global Search Modal ───────────────────────────────────────────────────────

function openSearchModal() {
    const modal = document.getElementById("searchModal");
    modal.classList.remove("hidden");
    requestAnimationFrame(() => {
        document.getElementById("globalSearch")?.focus();
    });
}

function closeSearchModal() {
    document.getElementById("searchModal").classList.add("hidden");
    const input = document.getElementById("globalSearch");
    if (input) input.value = "";
    const resultsBox = document.getElementById("searchResults");
    if (resultsBox) resultsBox.innerHTML = `<p class="search-placeholder">Escribe para buscar entre ${INGREDIENTS.length} ingredientes y recetas</p>`;
}

function searchAll(query) {
    const q = query.trim();
    const box = document.getElementById("searchResults");
    if (!box) return;

    if (!q) {
        box.innerHTML = `<p class="search-placeholder">Escribe para buscar entre ${INGREDIENTS.length} ingredientes y recetas</p>`;
        return;
    }

    const matchedIngredients = INGREDIENTS.filter(ing => ingredientMatches(ing, q)).slice(0, 12);
    const matchedRecipes = RECIPES.filter(r => recipeMatches(r, q)).slice(0, 8);

    if (!matchedIngredients.length && !matchedRecipes.length) {
        box.innerHTML = `<p class="search-placeholder">Sin resultados para "<strong>${escapeHtml(q)}</strong>"</p>`;
        return;
    }

    const freqIcon = { alta: "🇲🇽", media: "🍽️", baja: "✨" };
    const catIcon = getCategoryIcon;

    let html = "";

    if (matchedIngredients.length) {
        html += `<div class="search-result-group">
            <span class="material-symbols-outlined" aria-hidden="true">inventory_2</span>
            Ingredientes
        </div>`;
        html += matchedIngredients.map(ing => {
            const hasIt = !!state.inventory[ing.id]?.has;
            return `<button class="search-result-item" role="option" data-type="ingredient" data-id="${ing.id}">
                <span class="sri-icon material-symbols-outlined" aria-hidden="true">${catIcon(ing.category)}</span>
                <span class="sri-main">
                    <span class="sri-name">${highlight(ing.name, q)}</span>
                    <span class="sri-sub">${capitalize(ing.category)} · ${freqIcon[ing.frequency || "media"]}</span>
                </span>
                <span class="sri-check ${hasIt ? "has" : ""} material-symbols-outlined" aria-hidden="true">${hasIt ? "check_circle" : "add_circle"}</span>
            </button>`;
        }).join("");
    }

    if (matchedRecipes.length) {
        html += `<div class="search-result-group">
            <span class="material-symbols-outlined" aria-hidden="true">restaurant_menu</span>
            Recetas
        </div>`;
        html += matchedRecipes.map(r => {
            const inPlan = Object.values(state.weeklyPlan).includes(r.id);
            return `<button class="search-result-item" role="option" data-type="recipe" data-id="${r.id}">
                <span class="sri-icon material-symbols-outlined" aria-hidden="true">skillet</span>
                <span class="sri-main">
                    <span class="sri-name">${highlight(r.name, q)}</span>
                    <span class="sri-sub">${r.timeMin} min · ${capitalize(r.family || "")}</span>
                </span>
                ${inPlan ? `<span class="sri-check has material-symbols-outlined" aria-hidden="true">event_available</span>` : ""}
            </button>`;
        }).join("");
    }

    box.innerHTML = html;

    // Wire click handlers
    box.querySelectorAll(".search-result-item[data-type='ingredient']").forEach(btn => {
        btn.addEventListener("click", () => {
            const id = btn.dataset.id;
            // Toggle has
            if (!state.inventory[id]) state.inventory[id] = { has: false, urgency: "normal" };
            state.inventory[id].has = !state.inventory[id].has;
            persistInventory();
            updateInventoryBadge();

            // Find and selectively update main inventory list DOM node if visible
            const invNode = document.querySelector(`.inventory-item[data-ing-id="${id}"]`);
            if (invNode) {
                invNode.classList.toggle("has-item", state.inventory[id].has);
                const checkbox = invNode.querySelector("input[type='checkbox']");
                if (checkbox) checkbox.checked = state.inventory[id].has;
                const select = invNode.querySelector("select");
                if (select) {
                    if (!state.inventory[id].has) select.value = "normal";
                    select.disabled = !state.inventory[id].has;
                }
            }
            
            // Re-render this result to reflect change in search modal
            searchAll(document.getElementById("globalSearch")?.value || "");
            showToast(
                state.inventory[id].has
                    ? `${INGREDIENTS.find(i => i.id === id)?.name} añadido al inventario ✓`
                    : `${INGREDIENTS.find(i => i.id === id)?.name} retirado del inventario`,
                null, null, 2500
            );
        });
    });

    box.querySelectorAll(".search-result-item[data-type='recipe']").forEach(btn => {
        btn.addEventListener("click", () => {
            closeSearchModal();
            showRecipeDetailOverlay(btn.dataset.id);
        });
    });
}

// ── initSearch ────────────────────────────────────────────────────────────────

function initSearch() {
    // ── Global palette trigger ─────────────────────────────────
    document.getElementById("searchBtn")?.addEventListener("click", openSearchModal);

    document.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "k") {
            e.preventDefault();
            openSearchModal();
        }
        if (e.key === "Escape") {
            const modal = document.getElementById("searchModal");
            if (modal && !modal.classList.contains("hidden")) closeSearchModal();
        }
    });

    document.getElementById("searchModal")?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeSearchModal();
    });

    const globalInput = document.getElementById("globalSearch");
    if (globalInput) {
        globalInput.addEventListener("input", () => {
            clearTimeout(_globalSearchDebounceTimer);
            _globalSearchDebounceTimer = setTimeout(() => searchAll(globalInput.value), 150);
        });
    }

    // ── Inventory search ───────────────────────────────────────
    const invSearch = document.getElementById("inventorySearch");
    const invClear = document.getElementById("inventorySearchClear");

    if (invSearch) {
        invSearch.addEventListener("input", () => {
            const q = invSearch.value;
            invClear?.classList.toggle("hidden", !q);
            clearTimeout(_inventoryDebounceTimer);
            _inventoryDebounceTimer = setTimeout(() => filterInventory(q), 120);
        });
    }

    if (invClear) {
        invClear.addEventListener("click", () => {
            invSearch.value = "";
            invClear.classList.add("hidden");
            filterInventory("");
            invSearch.focus();
        });
    }

    // ── Results toolbar ────────────────────────────────────────
    document.querySelectorAll(".sort-chip").forEach(chip => {
        chip.addEventListener("click", () => sortResults(chip.dataset.sort));
    });

    document.getElementById("commonOnlyToggle")?.addEventListener("change", () => {
        applySortAndFilter();
    });

    // ── Recipe Browser Modal ────────────────────────────────────
    // "Explorar todas" lleva al catálogo único (pestaña Recetas) en vez de abrir
    // un segundo explorador con sus propios filtros — una sola forma de navegar
    // el catálogo completo, en vez de dos experiencias distintas para lo mismo.
    document.getElementById("browseAllRecipesBtn")?.addEventListener("click", () => {
        showView("recipes");
        requestAnimationFrame(() => {
            document.getElementById("recipeSearchInput")?.focus();
        });
    });

    document.getElementById("closeRecipesBrowser")?.addEventListener("click", closeRecipesBrowserModal);

    document.getElementById("recipesBrowserModal")?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeRecipesBrowserModal();
    });

    document.getElementById("backToRecipesList")?.addEventListener("click", closeRecipeDetail);

    document.getElementById("closeRecipeDetail")?.addEventListener("click", closeRecipesBrowserModal);

    const rbSearch = document.getElementById("recipesBrowserSearch");
    const rbClear = document.getElementById("recipesBrowserSearchClear");
    if (rbSearch) {
        rbSearch.addEventListener("input", () => {
            rbClear?.classList.toggle("hidden", !rbSearch.value);
            _browserState.search = rbSearch.value;
            clearTimeout(_recipesSearchDebounceTimer);
            _recipesSearchDebounceTimer = setTimeout(() => _renderRecipesBrowser(), 150);
        });
    }
    if (rbClear) {
        rbClear.addEventListener("click", () => {
            rbSearch.value = "";
            rbClear.classList.add("hidden");
            _browserState.search = "";
            _renderRecipesBrowser();
            rbSearch.focus();
        });
    }

    document.querySelectorAll("#recipesTimeFilter .option-chip").forEach(btn => {
        btn.addEventListener("click", () => _setBrowserTime(Number(btn.dataset.time), btn));
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            const browser = document.getElementById("recipesBrowserModal");
            if (browser && !browser.classList.contains("hidden")) {
                const detail = document.getElementById("recipeDetailPanel");
                if (detail && !detail.classList.contains("hidden")) {
                    closeRecipeDetail();
                } else {
                    closeRecipesBrowserModal();
                }
            }
        }
    });
}

// ─── Recipes Module Functions ───

let _recipesFilterState = {
    family: "",
    mealType: "",
    maxTime: "",
    effort: "",
    search: "",
    quick: "",
    sortBy: "name",
    sortOrder: "asc"
};

function initializeRecipesView() {
    loadRecipeFilters();
    renderRecipes();
    setupRecipesEventListeners();
}

function loadRecipeFilters() {
    const familySelect = document.getElementById("recipeFilterFamily");
    if (familySelect && familySelect.options.length <= 1) {
        getAllFamilies().forEach((family) => {
            const option = document.createElement("option");
            option.value = family;
            option.textContent = familyLabel(family);
            familySelect.appendChild(option);
        });
    }

    const mealTypeSelect = document.getElementById("recipeFilterMealType");
    if (mealTypeSelect && mealTypeSelect.options.length <= 1) {
        getAllMealTypes().forEach((type) => {
            const option = document.createElement("option");
            option.value = type;
            option.textContent = mealTypeLabel(type);
            mealTypeSelect.appendChild(option);
        });
    }
}

function renderRecipes() {
    // Get all recipes and apply filters
    let recipes = getAllRecipes();

    // Apply filters
    if (_recipesFilterState.family) {
        recipes = recipes.filter((r) => r.family === _recipesFilterState.family);
    }

    if (_recipesFilterState.mealType) {
        recipes = recipes.filter((r) => r.mealType === _recipesFilterState.mealType);
    }

    if (_recipesFilterState.maxTime) {
        recipes = recipes.filter((r) => r.timeMin <= Number(_recipesFilterState.maxTime));
    }

    if (_recipesFilterState.effort) {
        recipes = recipes.filter((r) => r.effort === _recipesFilterState.effort);
    }

    if (_recipesFilterState.search) {
        recipes = recipes.filter((r) => recipeMatchesSearch(r, _recipesFilterState.search));
    }

    const quick = _recipesFilterState.quick;
    if (quick === "fav") recipes = recipes.filter((r) => isFavorite(r.id));
    if (quick === "fast") recipes = recipes.filter((r) => r.timeMin <= 20);
    if (quick === "new") recipes = recipes.filter((r) => !state.cookHistory[r.id]?.count);

    const favBadge = document.getElementById("favCountBadge");
    if (favBadge) favBadge.textContent = state.favorites.size ? String(state.favorites.size) : "";
    const activeBadge = document.getElementById("activeFiltersBadge");
    if (activeBadge) {
        const n = ["family", "mealType", "maxTime", "effort"].filter(k => _recipesFilterState[k]).length;
        activeBadge.textContent = n ? String(n) : "";
    }

    // Sort recipes
    recipes = sortRecipes(recipes, _recipesFilterState.sortBy, _recipesFilterState.sortOrder);

    // Update stats
    const statsEl = document.getElementById("recipeCount");
    if (statsEl) {
        const total = getAllRecipes().length;
        statsEl.textContent = `Mostrando ${recipes.length} de ${total} receta${total !== 1 ? "s" : ""}`;
    }

    // Render recipes
    const container = document.getElementById("recipesContainer");
    if (!container) return;

    if (recipes.length === 0) {
        const favEmpty = quick === "fav" && state.favorites.size === 0;
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">${favEmpty ? "❤️" : "🍳"}</span>
                <p class="empty-title">${favEmpty ? "Aún no tienes favoritas" : "Sin resultados"}</p>
                <p class="empty-sub">${favEmpty ? "Toca el corazón de una receta para tenerla siempre a la mano." : "Intenta cambiar los filtros de búsqueda"}</p>
            </div>
        `;
        return;
    }

    container.innerHTML = recipes.map((recipe) => `
        <article class="recipe-card" data-recipe-id="${recipe.id}">
            <div class="recipe-card-header">
                <h3 class="recipe-card-title">${escapeHtml(recipe.name)}</h3>
                ${favButtonHtml(recipe.id, "fav-btn-card")}
            </div>
            <span class="recipe-family-badge">${escapeHtml(familyLabel(recipe.family))}</span>
            <p class="recipe-card-description">${escapeHtml(recipe.description || "")}</p>
            <div class="recipe-card-meta">
                <span class="recipe-meta-item">
                    <span class="material-symbols-outlined" aria-hidden="true">schedule</span>
                    ${recipe.timeMin} min
                </span>
                <span class="recipe-meta-item">
                    <span class="material-symbols-outlined" aria-hidden="true">psychology</span>
                    ${escapeHtml(EFFORT_LABELS[recipe.effort] || recipe.effort)}
                </span>
                <span class="recipe-meta-item">
                    <span class="material-symbols-outlined" aria-hidden="true">restaurant</span>
                    ${escapeHtml(mealTypeLabel(recipe.mealType))}
                </span>
                ${recipe.lowFriction ? '<span class="recipe-meta-item low-friction-badge">⚡ Rápido</span>' : ""}
            </div>
            <div class="recipe-card-cravings">
                ${(recipe.cravings || []).slice(0, 3).map((craving) =>
                    `<span class="craving-chip">${escapeHtml(humanizeCraving(craving))}</span>`
                ).join("")}
            </div>
            ${state.cookHistory[recipe.id]?.count ? `<p class="recipe-card-history"><span class="material-symbols-outlined" aria-hidden="true">history</span>${escapeHtml(formatCookHistory(recipe.id))}</p>` : ""}
            <button class="recipe-card-view-btn" type="button">Ver receta</button>
        </article>
    `).join("");

    // Add event listeners to recipe cards — reutiliza el mismo panel de detalle
    // enriquecido (ingredientes vs. inventario, pasos, historial de cocinado) que
    // usa el explorador modal, para que la experiencia sea consistente sin importar
    // desde dónde se llegue a una receta. Toda la tarjeta es tocable, no solo el
    // botón "Ver detalle".
    container.querySelectorAll(".recipe-card").forEach((card) => {
        card.addEventListener("click", () => showRecipeDetailOverlay(card.dataset.recipeId));
    });
}

function setupRecipesEventListeners() {
    // Se llama en cada visita a la vista: engancha los listeners una sola vez
    // (antes se duplicaban y, p. ej., "ordenar" invertía el orden dos veces).
    const root = document.getElementById("view-recipes");
    if (!root || root.dataset.wired) return;
    root.dataset.wired = "true";
    // Filter listeners
    document.getElementById("recipeFilterFamily")?.addEventListener("change", (e) => {
        _recipesFilterState.family = e.target.value;
        renderRecipes();
    });

    document.getElementById("recipeFilterMealType")?.addEventListener("change", (e) => {
        _recipesFilterState.mealType = e.target.value;
        renderRecipes();
    });

    document.getElementById("recipeFilterTime")?.addEventListener("change", (e) => {
        _recipesFilterState.maxTime = e.target.value;
        renderRecipes();
    });

    document.getElementById("recipeFilterEffort")?.addEventListener("change", (e) => {
        _recipesFilterState.effort = e.target.value;
        renderRecipes();
    });

    // Filtros rápidos (Todas / Favoritas / ≤20 min / Nunca cocinadas)
    document.querySelectorAll(".quick-filter-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
            _recipesFilterState.quick = chip.dataset.quick;
            document.querySelectorAll(".quick-filter-chip").forEach((c) => {
                const on = c === chip;
                c.classList.toggle("active", on);
                c.setAttribute("aria-pressed", String(on));
            });
            renderRecipes();
        });
    });

    // Search listener
    let searchDebounceTimer;
    document.getElementById("recipeSearchInput")?.addEventListener("input", (e) => {
        _recipesFilterState.search = e.target.value;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => renderRecipes(), 200);
    });

    // Sort listeners
    document.querySelectorAll(".sort-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            const sortBy = e.currentTarget.dataset.sort;

            // Toggle sort order if same button clicked
            if (_recipesFilterState.sortBy === sortBy) {
                _recipesFilterState.sortOrder = _recipesFilterState.sortOrder === "asc" ? "desc" : "asc";
            } else {
                _recipesFilterState.sortBy = sortBy;
                _recipesFilterState.sortOrder = "asc";
            }

            // Update active button
            document.querySelectorAll(".sort-btn").forEach((b) => b.classList.remove("active"));
            e.currentTarget.classList.add("active");

            renderRecipes();
        });
    });
}

function setupBackupEvents() {
    document.getElementById("exportJsonBtn")?.addEventListener("click", exportDataAsJson);
    document.getElementById("importJsonBtn")?.addEventListener("click", () => {
        document.getElementById("importJsonInput")?.click();
    });
    document.getElementById("importJsonInput")?.addEventListener("change", importDataFromJson);
}

function handleShareSync() {
    const data = {
        inventory: state.inventory,
        weeklyPlan: state.weeklyPlan,
        shoppingList: state.shoppingList,
        selectedCravings: state.selectedCravings,
        version: "1.0",
        timestamp: Date.now()
    };
    const encoded = encodeURIComponent(JSON.stringify(data));
    const url = `${location.origin}${location.pathname}#sync=${encoded}`;
    
    if (navigator.share) {
        navigator.share({ title: "Milpa NiME – mis datos", url }).catch(() => {});
    } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => {
            showToast("¡Enlace copiado! Ábrelo en otro dispositivo.");
        }).catch(() => {
            showToast("No se pudo copiar. Comparte manualmente.");
        });
    } else {
        showToast("Comparte la URL de tu barra de direcciones (incluye #sync=...)");
    }
}

function exportDataAsJson() {
    const data = {
        inventory: state.inventory,
        weeklyPlan: state.weeklyPlan,
        shoppingList: state.shoppingList,
        wasteLog: state.wasteLog,
        selectedCravings: state.selectedCravings,
        version: "1.0",
        timestamp: Date.now()
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `milpa_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Respaldo exportado con éxito");
}

function importDataFromJson(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const data = JSON.parse(event.target.result);
            if (!data.inventory) throw new Error("Archivo inválido");
            
            showConfirm(
                "¿Importar respaldo?",
                "Se reemplazarán todos tus datos actuales (inventario, plan, etc.).",
                () => {
                    state.inventory = data.inventory || {};
                    state.weeklyPlan = data.weeklyPlan || {};
                    state.shoppingList = data.shoppingList || [];
                    state.wasteLog = data.wasteLog || [];
                    state.selectedCravings = data.selectedCravings || [];
                    
                    persistInventory();
                    persistWeeklyPlan();
                    persistShoppingList();
                    persistWasteLog();
                    persistCravings();
                    
                    // Reload UI
                    init();
                    showToast("Datos importados con éxito");
                }
            );
        } catch (err) {
            showToast("Error: El archivo no es un respaldo válido");
        }
    };
    reader.readAsText(file);
    e.target.value = ""; 
}

init();
