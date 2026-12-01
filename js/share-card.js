// Cartão para partilhar o resumo do mês: desenha uma imagem (formato story, 1080×1920)
// com as principais conquistas e partilha-a (ou descarrega-a, se não der para partilhar).

const W = 1080, H = 1920;
const FONT = 'Poppins, system-ui, -apple-system, "Segoe UI", sans-serif';

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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

// Escreve texto numa largura máxima, a encolher a letra se for preciso.
function fitText(ctx, text, x, y, maxW, size, weight = 700) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${FONT}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 16);
  ctx.fillText(text, x, y);
}

function wrapLines(ctx, text, maxW, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[\s,.;:!?]+$/, '')}…`;
  }
  return lines;
}

// card = { title, subtitle, name, img, c1, c2, deco: [emoji], tiles: [{ em, value, label }],
//          facts: [{ em, title, text }], quote, footer }
export async function drawShareCard(card) {
  try { await Promise.all([document.fonts.load(`700 40px Poppins`), document.fonts.load(`500 40px Poppins`), document.fonts.load(`600 40px Poppins`)]); } catch { /* sem Poppins usa a do sistema */ }
  const img = card.img ? await loadImg(card.img) : null;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  // fundo: gradiente com as cores do mês e bolhas suaves
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, card.c1 || '#F9C9D9');
  bg.addColorStop(1, card.c2 || '#D9CFF0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  [[160, 260, 320, 'rgba(255,255,255,.45)'], [960, 700, 380, 'rgba(255,255,255,.30)'], [180, 1650, 420, 'rgba(255,255,255,.28)']].forEach(([x, y, r, c]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });

  // decoração do mês nos cantos
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const deco = card.deco || [];
  [[110, 120, 64, -0.2], [970, 150, 56, 0.25], [90, 640, 50, 0.1], [990, 560, 52, -0.15], [120, H - 90, 46, 0.2], [960, H - 90, 46, -0.2]].forEach(([x, y, s, rot], i) => {
    if (!deco.length) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = 0.85;
    ctx.font = `${s}px ${FONT}`; ctx.fillText(deco[i % deco.length], 0, 0);
    ctx.restore();
  });

  const ink = '#6E3A52', soft = '#9C5A74';

  // cabeçalho
  ctx.fillStyle = soft;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(card.kicker || 'O meu resumo do mês', W / 2, 110);
  ctx.fillStyle = ink;
  fitText(ctx, card.title, W / 2, 190, W - 200, 92, 700);

  // Butty
  const imgY = 240, imgS = 400;
  ctx.save();
  const glow = ctx.createRadialGradient(W / 2, imgY + imgS / 2, 40, W / 2, imgY + imgS / 2, imgS * 0.62);
  glow.addColorStop(0, 'rgba(255,255,255,.95)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, imgY - 80, W, imgS + 160);
  ctx.restore();
  if (img) {
    const r = Math.min(imgS / img.width, imgS / img.height);
    const w = img.width * r, h = img.height * r;
    ctx.drawImage(img, (W - w) / 2, imgY + (imgS - h) / 2, w, h);
  }

  // frase principal
  let y = imgY + imgS + 60;
  if (card.subtitle) {
    ctx.fillStyle = ink;
    ctx.font = `600 46px ${FONT}`;
    ctx.fillText(card.subtitle, W / 2, y);
    y += 60;
  }

  // mosaico de números (2 colunas)
  const pad = 70, gap = 28;
  const tw = (W - pad * 2 - gap) / 2, th = 180;
  const tiles = (card.tiles || []).slice(0, 6);
  tiles.forEach((t, i) => {
    const x = pad + (i % 2) * (tw + gap);
    const ty = y + Math.floor(i / 2) * (th + gap);
    ctx.save();
    ctx.shadowColor = 'rgba(156,90,116,.18)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    roundRect(ctx, x, ty, tw, th, 40); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.font = `50px ${FONT}`;
    ctx.fillText(t.em, x + 30, ty + 62);
    const ew = Math.max(56, ctx.measureText(t.em).width);
    ctx.fillStyle = ink;
    fitText(ctx, String(t.value), x + 30 + ew + 16, ty + 64, tw - ew - 80, 66, 700);
    ctx.fillStyle = soft;
    ctx.font = `500 28px ${FONT}`;
    wrapLines(ctx, t.label, tw - 60, 2).forEach((l, k) => ctx.fillText(l, x + 30, ty + 124 + k * 34));
    ctx.textAlign = 'center';
  });
  y += Math.ceil(tiles.length / 2) * (th + gap) + 12;

  // factos (exercício favorito, mais treinado...)
  (card.facts || []).slice(0, 2).forEach((f) => {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    roundRect(ctx, pad, y, W - pad * 2, 100, 32); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.font = `46px ${FONT}`;
    ctx.fillText(f.em, pad + 28, y + 50);
    ctx.fillStyle = soft;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(f.title, pad + 104, y + 32);
    ctx.fillStyle = ink;
    fitText(ctx, f.text, pad + 104, y + 70, W - pad * 2 - 134, 34, 600);
    ctx.textAlign = 'center';
    y += 116;
  });

  // frase da Butty (o espaço que sobrar, até ao rodapé)
  const footY = H - 64;
  if (card.quote && footY - y > 150) {
    y += 20;
    ctx.fillStyle = ink;
    ctx.font = `italic 500 36px ${FONT}`;
    const maxLines = Math.max(1, Math.min(4, Math.floor((footY - 80 - y) / 50)));
    const lines = wrapLines(ctx, `“${card.quote}”`, W - pad * 2 - 40, maxLines);
    lines.forEach((l, k) => ctx.fillText(l, W / 2, y + 24 + k * 50));
    ctx.fillStyle = soft;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText('— Butty 🦌', W / 2, y + 24 + lines.length * 50 + 14);
  }

  // rodapé
  ctx.fillStyle = soft;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(card.footer || 'No ifs, just butts 🍑', W / 2, footY);

  return canvas;
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

// Partilha a imagem (menu do telemóvel) ou, se não der, descarrega-a.
// Devolve 'shared', 'downloaded' ou 'cancelled'.
export async function shareCanvas(canvas, filename, text) {
  const blob = await toBlob(canvas);
  if (!blob) throw new Error('sem imagem');
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // outro erro: tenta descarregar
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
