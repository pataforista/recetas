// Aplica scripts/data_amounts.py (exportado a JSON) sobre data/recipes.js,
// validando que cada ingrediente necesario tenga cantidad.
import fs from "node:fs";
import { RECIPES } from "../data/recipes.js";
import { INGREDIENTS } from "../data/ingredients.js";
const { D, TIPS_ONLY } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ingIds = new Set(INGREDIENTS.map(i => i.id));
const ORDER = ["id","name","family","format","description","servings","timeMin","effort","mealType","lowFriction",
  "ingredientsRequired","ingredientsOptional","ingredientsDetailed","steps","cravings","seasonalBoostIngredients","profile","mealPrep","pro_tip"];
const errors = [];
const out = RECIPES.map(r => {
  const n = { ...r };
  if (D[r.id]) {
    const [items, tip] = D[r.id];
    const ids = items.map(i => i[0]);
    const missing = r.ingredientsRequired.filter(id => !ids.includes(id));
    const extra = ids.filter(id => !r.ingredientsRequired.includes(id) && !r.ingredientsOptional.includes(id));
    if (missing.length) errors.push(`${r.id}: faltan ${missing}`);
    if (extra.length) errors.push(`${r.id}: sobran ${extra}`);
    n.ingredientsDetailed = items.map(([id, amount, unit, notes]) => ({ id, amount, unit, ...(notes ? { notes } : {}) }));
    n.pro_tip = tip;
  } else if (TIPS_ONLY[r.id]) {
    n.pro_tip = TIPS_ONLY[r.id];
  } else if (!r.pro_tip) errors.push(`${r.id}: sin datos`);
  (n.ingredientsDetailed || []).forEach(i => { if (!ingIds.has(i.id)) errors.push(`${r.id}: ingrediente desconocido ${i.id}`); });
  const ordered = {};
  ORDER.forEach(k => { if (k in n) ordered[k] = n[k]; });
  Object.keys(n).forEach(k => { if (!(k in ordered)) ordered[k] = n[k]; });
  return ordered;
});
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const src = fs.readFileSync("data/recipes.js", "utf8");
const head = src.slice(0, src.indexOf("export const RECIPES = "));
fs.writeFileSync("data/recipes.js", head + "export const RECIPES = " + JSON.stringify(out, null, 4) + ";\n");
console.log("ok", out.length, "recetas;", out.filter(r => r.ingredientsDetailed).length, "con cantidades;", out.filter(r => r.pro_tip).length, "con tip");
