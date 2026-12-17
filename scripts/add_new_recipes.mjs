// Agrega las recetas de scripts/data_new_recipes.py (exportadas a JSON) a data/recipes.js
// con validación: ids únicos, ingredientes existentes y valores de perfil válidos.
import fs from "node:fs";
import { RECIPES } from "../data/recipes.js";
import { INGREDIENTS } from "../data/ingredients.js";
const NEW = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ingIds = new Set(INGREDIENTS.map(i => i.id));
const existing = new Set(RECIPES.map(r => r.id));
const allowed = {
  family: new Set(RECIPES.map(r => r.family)), format: new Set(RECIPES.map(r => r.format)),
  cravings: new Set([...RECIPES.flatMap(r => r.cravings), "casero"]), // "casero" es un botón de la app
  mealType: new Set(["desayuno","comida","cena","colacion","comida_indulgente","postre"]),
  effort: new Set(["bajo","medio","alto"]),
};
const profVals = {};
RECIPES.forEach(r => Object.entries(r.profile).forEach(([k, v]) => (profVals[k] ||= new Set()).add(v)));
const errors = [];
const built = NEW.map(n => {
  const e = (m) => errors.push(`${n.id}: ${m}`);
  if (existing.has(n.id)) e("id duplicado");
  existing.add(n.id);
  for (const k of ["family","format","mealType","effort"]) if (!allowed[k].has(n[k])) e(`${k} inválido ${n[k]}`);
  n.cravings.forEach(c => { if (!allowed.cravings.has(c)) e(`antojo inválido ${c}`); });
  Object.entries(n.profile).forEach(([k, v]) => { if (!profVals[k]?.has(v)) e(`perfil ${k}=${v}`); });
  const req = n.req.map(i => i[0]);
  [...req, ...n.opt].forEach(id => { if (!ingIds.has(id)) e(`ingrediente desconocido ${id}`); });
  if (n.steps.length < 4) e("pocos pasos");
  return {
    id: n.id, name: n.name, family: n.family, format: n.format, description: n.description,
    servings: n.servings, timeMin: n.timeMin, effort: n.effort, mealType: n.mealType, lowFriction: n.lowFriction,
    ingredientsRequired: req, ingredientsOptional: n.opt,
    ingredientsDetailed: n.req.map(([id, amount, unit, notes]) => ({ id, amount, unit, ...(notes ? { notes } : {}) })),
    steps: n.steps, cravings: n.cravings, profile: n.profile,
    mealPrep: { usesBases: [], leavesBases: [], derivatives: [] },
    pro_tip: n.tip,
  };
});
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const out = [...RECIPES, ...built];
const src = fs.readFileSync("data/recipes.js", "utf8");
const head = src.slice(0, src.indexOf("export const RECIPES = "));
fs.writeFileSync("data/recipes.js", head + "export const RECIPES = " + JSON.stringify(out, null, 4) + ";\n");
console.log("ok: +", built.length, "recetas, total", out.length);
