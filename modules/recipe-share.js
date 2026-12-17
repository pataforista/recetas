/**
 * Ficha compartible de una receta.
 *
 * Recibe una "ficha" ya resuelta (nombres legibles, cantidades, etiquetas) y
 * la convierte en tres formatos:
 *   - texto plano con formato de WhatsApp (*negritas*, listas),
 *   - imagen PNG dibujada en <canvas> (para enviar por chat o guardar),
 *   - HTML imprimible (imprimir o "Guardar como PDF").
 *
 * No depende del estado de la app: así la misma ficha sirve para compartir,
 * imprimir o probar sin tocar el inventario del usuario.
 */

const PALETTE = {
    paper: "#FDFBF7",
    ink: "#332211",
    pencil: "#5A4A3A",
    gold: "#FFB300",
    tomato: "#C7432A",
    grass: "#4E7D22",
    line: "#E2D8CB",
    chip: "#FFE0D9",
    chipInk: "#4A1100",
    tipBg: "#EEF4E6",
    good: "#2E7D32",
    warn: "#9A5B00",
    bad: "#B3261E",
};

const FONT = "Outfit, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Texto para WhatsApp / Telegram / notas */
export function buildRecipeShareText(sheet) {
    const lines = [];
    lines.push(`🌽 *${sheet.name}*`);
    if (sheet.description) lines.push(`_${sheet.description}_`);
    lines.push("");
    lines.push(sheet.meta.map(m => `${m.emoji} ${m.text}`).join("  ·  "));
    lines.push("");
    lines.push("*Ingredientes*");
    sheet.ingredients.forEach(i => lines.push(`• ${i.name}${i.amount ? ` — ${i.amount}` : ""}`));
    if (sheet.optional.length) {
        lines.push("");
        lines.push(`*Opcionales:* ${sheet.optional.join(", ")}`);
    }
    if (sheet.steps.length) {
        lines.push("");
        lines.push("*Preparación*");
        sheet.steps.forEach((s, idx) => lines.push(`${idx + 1}. ${s}`));
    }
    if (sheet.profile.length) {
        lines.push("");
        lines.push("*Perfil nutricional:* " + sheet.profile.map(p => `${p.label} ${p.value}`).join(" · "));
    }
    if (sheet.tip) {
        lines.push("");
        lines.push(`💡 *Tip:* ${sheet.tip}`);
    }
    lines.push("");
    lines.push(`Receta de Milpa NiME 👉 ${sheet.url}`);
    return lines.join("\n");
}

/** HTML de la ficha para imprimir / guardar como PDF */
export function buildRecipePrintHtml(sheet, escapeHtml) {
    const e = escapeHtml;
    return `
      <article class="print-sheet">
        <header class="print-sheet-head">
          <p class="print-sheet-brand">🌽 Milpa NiME</p>
          <h1>${e(sheet.name)}</h1>
          ${sheet.description ? `<p class="print-sheet-desc">${e(sheet.description)}</p>` : ""}
          <p class="print-sheet-meta">${sheet.meta.map(m => `<span>${m.emoji} ${e(m.text)}</span>`).join("")}</p>
        </header>
        <div class="print-sheet-cols">
          <section>
            <h2>Ingredientes</h2>
            <ul>${sheet.ingredients.map(i => `<li><span>${e(i.name)}</span>${i.amount ? `<b>${e(i.amount)}</b>` : ""}</li>`).join("")}</ul>
            ${sheet.optional.length ? `<p class="print-sheet-opt"><b>Opcionales:</b> ${e(sheet.optional.join(", "))}</p>` : ""}
          </section>
          <section>
            <h2>Preparación</h2>
            <ol>${sheet.steps.map(s => `<li>${e(s)}</li>`).join("")}</ol>
          </section>
        </div>
        ${sheet.profile.length ? `<section><h2>Perfil nutricional</h2><p class="print-sheet-profile">${sheet.profile.map(p => `<span>${e(p.label)}: <b>${e(p.value)}</b></span>`).join("")}</p></section>` : ""}
        ${sheet.tip ? `<section class="print-sheet-tip"><h2>Tip</h2><p>${e(sheet.tip)}</p></section>` : ""}
        <footer>${e(sheet.url)}</footer>
      </article>`;
}

// ── Imagen (canvas) ─────────────────────────────────────────────────────────

function wrapLines(ctx, text, maxWidth) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let current = "";
    for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth || !current) {
            current = test;
        } else {
            lines.push(current);
            current = word;
        }
    }
    if (current) lines.push(current);
    return lines;
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/**
 * Dibuja la ficha. Se ejecuta dos veces: la primera solo mide (draw=false)
 * para saber la altura total; la segunda pinta sobre un canvas del tamaño justo.
 */
function layout(ctx, sheet, draw) {
    const W = 1080;
    const PAD = 72;
    const INNER = W - PAD * 2;
    let y = 0;

    const font = (weight, size) => { ctx.font = `${weight} ${size}px ${FONT}`; };
    const text = (str, x, yy, color) => { if (draw) { ctx.fillStyle = color; ctx.fillText(str, x, yy); } };

    // Encabezado dorado
    font(800, 64);
    const titleLines = wrapLines(ctx, sheet.name, INNER);
    font(400, 32);
    const descLines = sheet.description ? wrapLines(ctx, sheet.description, INNER) : [];
    const headH = 60 + 40 + 24 + titleLines.length * 76 + (descLines.length ? 16 + descLines.length * 44 : 0) + 56;
    if (draw) {
        ctx.fillStyle = PALETTE.gold;
        ctx.fillRect(0, 0, W, headH);
    }
    y = 60 + 30;
    font(700, 30);
    text("🌽  MILPA NiME · FICHA DE RECETA", PAD, y, PALETTE.ink);
    y += 24 + 64;
    font(800, 64);
    titleLines.forEach(l => { text(l, PAD, y, PALETTE.ink); y += 76; });
    if (descLines.length) {
        y += 4;
        font(400, 32);
        descLines.forEach(l => { text(l, PAD, y, PALETTE.ink); y += 44; });
    }
    y = headH + 40;

    // Chips de metadatos
    font(600, 28);
    let x = PAD;
    const chipH = 52;
    sheet.meta.forEach(m => {
        const label = `${m.emoji} ${m.text}`;
        const w = ctx.measureText(label).width + 40;
        if (x + w > W - PAD) { x = PAD; y += chipH + 14; }
        if (draw) {
            ctx.fillStyle = PALETTE.chip;
            roundRect(ctx, x, y, w, chipH, chipH / 2);
            ctx.fill();
        }
        text(label, x + 20, y + 36, PALETTE.chipInk);
        x += w + 12;
    });
    y += chipH + 80;

    const sectionTitle = (label) => {
        font(800, 30);
        text(label.toUpperCase(), PAD, y, PALETTE.tomato);
        y += 16;
        if (draw) { ctx.fillStyle = PALETTE.line; ctx.fillRect(PAD, y, INNER, 3); }
        y += 44;
    };

    // Ingredientes
    sectionTitle("Ingredientes");
    sheet.ingredients.forEach(i => {
        font(700, 30);
        const amountW = i.amount ? ctx.measureText(i.amount).width + 24 : 0;
        font(400, 32);
        const nameLines = wrapLines(ctx, i.name, INNER - 36 - amountW);
        if (draw) {
            ctx.fillStyle = PALETTE.grass;
            ctx.beginPath(); ctx.arc(PAD + 9, y - 10, 8, 0, Math.PI * 2); ctx.fill();
        }
        nameLines.forEach((l, idx) => {
            text(l, PAD + 36, y, PALETTE.ink);
            if (idx === 0 && i.amount) {
                font(700, 30);
                if (draw) { ctx.textAlign = "right"; text(i.amount, W - PAD, y, PALETTE.pencil); ctx.textAlign = "left"; }
                font(400, 32);
            }
            y += 44;
        });
        y += 6;
    });
    if (sheet.optional.length) {
        font(400, 28);
        const optLines = wrapLines(ctx, `Opcionales: ${sheet.optional.join(", ")}`, INNER);
        y += 6;
        optLines.forEach(l => { text(l, PAD, y, PALETTE.pencil); y += 38; });
    }
    y += 36;

    // Pasos
    if (sheet.steps.length) {
        sectionTitle("Preparación");
        sheet.steps.forEach((s, idx) => {
            font(400, 31);
            const lines = wrapLines(ctx, s, INNER - 72);
            if (draw) {
                ctx.fillStyle = PALETTE.tomato;
                ctx.beginPath(); ctx.arc(PAD + 22, y - 11, 22, 0, Math.PI * 2); ctx.fill();
                font(800, 24);
                ctx.textAlign = "center";
                text(String(idx + 1), PAD + 22, y - 2, "#FFFFFF");
                ctx.textAlign = "left";
                font(400, 31);
            }
            lines.forEach(l => { text(l, PAD + 72, y, PALETTE.ink); y += 43; });
            y += 14;
        });
        y += 22;
    }

    // Perfil nutricional (rejilla de 3 columnas)
    if (sheet.profile.length) {
        sectionTitle("Perfil nutricional");
        const cols = 3;
        const gap = 16;
        const cellW = (INNER - gap * (cols - 1)) / cols;
        const cellH = 100;
        sheet.profile.forEach((p, idx) => {
            const cx = PAD + (idx % cols) * (cellW + gap);
            const cy = y + Math.floor(idx / cols) * (cellH + gap) - 30;
            if (draw) {
                ctx.fillStyle = "#F1EAE0";
                roundRect(ctx, cx, cy, cellW, cellH, 18);
                ctx.fill();
            }
            font(600, 22);
            text(p.label.toUpperCase(), cx + 20, cy + 38, PALETTE.pencil);
            font(800, 32);
            text(p.value, cx + 20, cy + 80, PALETTE[p.tone] || PALETTE.ink);
        });
        y += Math.ceil(sheet.profile.length / cols) * (cellH + gap) + 30;
    }

    // Tip
    if (sheet.tip) {
        font(400, 30);
        const tipLines = wrapLines(ctx, sheet.tip, INNER - 64);
        const boxH = 72 + tipLines.length * 42 + 20;
        if (draw) {
            ctx.fillStyle = PALETTE.tipBg;
            roundRect(ctx, PAD, y - 20, INNER, boxH, 24);
            ctx.fill();
            ctx.fillStyle = PALETTE.grass;
            ctx.fillRect(PAD, y - 20, 8, boxH);
        }
        font(800, 26);
        text("💡 TIP DE COCINA", PAD + 32, y + 26, PALETTE.grass);
        let ty = y + 72;
        font(400, 30);
        tipLines.forEach(l => { text(l, PAD + 32, ty, PALETTE.ink); ty += 42; });
        y += boxH + 30;
    }

    // Pie
    y += 20;
    if (draw) { ctx.fillStyle = PALETTE.ink; ctx.fillRect(0, y, W, 110); }
    font(700, 28);
    text("Ábrela en la app:", PAD, y + 48, PALETTE.gold);
    font(400, 24);
    const urlLines = wrapLines(ctx, sheet.url, INNER);
    text(urlLines[0] || "", PAD, y + 86, "#FFFFFF");
    y += 110;

    return { width: W, height: Math.ceil(y) };
}

/** Devuelve un Blob PNG con la ficha completa */
export async function renderRecipeSheetImage(sheet) {
    try {
        if (document.fonts?.load) {
            await Promise.all([
                document.fonts.load(`400 32px Outfit`),
                document.fonts.load(`800 64px Outfit`),
            ]);
        }
    } catch { /* si la fuente no carga se usa la del sistema */ }

    const measure = document.createElement("canvas").getContext("2d");
    measure.textBaseline = "alphabetic";
    const { width, height } = layout(measure, sheet, false);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "alphabetic";
    layout(ctx, sheet, true);

    return new Promise((resolve, reject) => {
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob falló"))), "image/png");
    });
}

export function slugify(str) {
    return String(str || "receta")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
        .slice(0, 60) || "receta";
}
