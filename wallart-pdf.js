// test_20261124.py の移植: 1ページ40枚(5列×8行)のA4・300dpiのPDFを作る(追加ライブラリなし)
async function buildTilesPdf({ canvas, tiles, tw, th, scale, onProgress = () => {} }) {
  const W = 2480, H = 3508, MX = 100, MY = 140, COLS = 5, ROWS = 8, per = COLS * ROWS;
  const cw = Math.floor((W - MX * 2) / COLS), ch = Math.floor((H - MY * 2) / ROWS);
  const right = MX + cw * COLS, bottom = MY + ch * ROWS;
  // タイル画像(tw*scale)をさらに3倍。大きいタイルは枠に収まる倍率に下げる
  const k = Math.min(3, (cw - 20) / (tw * scale), (ch - 90) / (th * scale));
  const iw = Math.round(tw * scale * k), ih = Math.round(th * scale * k);
  const page = document.createElement("canvas"); page.width = W; page.height = H;
  const g = page.getContext("2d", { willReadFrequently: true });
  const line = (x1, y1, x2, y2) => g.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1) || 2, Math.abs(y2 - y1) || 2);
  const text = (s, x, y, size, color) => { g.font = `${size}px Arial, sans-serif`; g.textBaseline = "top"; g.fillStyle = color; g.fillText(s, x, y); };
  const center = (s, x, y, size, color) => { g.font = `${size}px Arial, sans-serif`; text(s, x + (cw - g.measureText(s).width) / 2, y, size, color); };

  // 色数を抑える(タイルの色 + 灰色16段階)。可逆のFlate圧縮で格納する
  const src = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  const used = new Set(); for (let i = 0; i < src.length; i += 4) { used.add((src[i] << 16) | (src[i + 1] << 8) | src[i + 2]); if (used.size > 240) break; }
  for (let v = 0; v < 16; v++) used.add(v * 17 * 0x10101);
  const pal = [...used].slice(0, 256), lut = new Int16Array(1 << 24).fill(-1);
  const nearest = (c) => { let best = 0, bd = Infinity; pal.forEach((p, i) => { const d = ((c >> 16) - (p >> 16)) ** 2 + (((c >> 8) & 255) - ((p >> 8) & 255)) ** 2 + ((c & 255) - (p & 255)) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };

  const enc = new TextEncoder(), parts = [], offsets = []; let pos = 0;
  const put = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); pos += b.length; };
  const obj = (n, dict, stream) => { offsets[n] = pos; put(`${n} 0 obj\n${dict}\n`); if (stream) { put("stream\n"); put(stream); put("\nendstream\n"); } put("endobj\n"); };
  const pages = Math.ceil(tiles.length / per), pw = (W * 72 / 300).toFixed(2), ph = (H * 72 / 300).toFixed(2);
  const hex = pal.map((c) => c.toString(16).padStart(6, "0")).join("");
  put("%PDF-1.5\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);

  for (let p = 0; p < pages; p++) {
    const batch = tiles.slice(p * per, (p + 1) * per);
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = false;
    const head = `Page ${p + 1} / ${pages}   [ ${batch[0].label} - ${batch[batch.length - 1].label} ]`;
    g.font = "32px Arial, sans-serif"; text(head, right - g.measureText(head).width, 38, 32, "#000");
    g.fillStyle = "#5a5a5a";
    for (let c = 0; c <= COLS; c++) { const x = MX + c * cw; line(x, MY - 57, x, MY - 12); line(x, bottom + 12, x, bottom + 57); }
    for (let r = 0; r <= ROWS; r++) { const y = MY + r * ch; line(MX - 57, y, MX - 12, y); line(right + 12, y, right + 57, y); }
    batch.forEach((t, i) => {
      const x = MX + (i % COLS) * cw, y = MY + Math.floor(i / COLS) * ch;
      const ix = x + Math.floor((cw - iw) / 2), iy = y + Math.floor((ch - (ih + 6 + 8 + 26 + 6 + 20)) / 2) + 3;
      g.fillStyle = "#505050"; g.fillRect(ix - 3, iy - 3, iw + 6, ih + 6);
      g.drawImage(canvas, t.sx, t.sy, tw, th, ix, iy, iw, ih);
      center(t.label, x, iy + ih + 11, 26, "#000");
      if (t.counts) center(`(${t.counts.join(", ")})`, x, iy + ih + 43, 20, "#282828");
      g.strokeStyle = "#aaa"; g.lineWidth = 2; g.strokeRect(x, y, cw, ch);
    });
    const rgba = g.getImageData(0, 0, W, H).data, raw = new Uint8Array(W * H);
    for (let i = 0, o = 0; i < raw.length; i++, o += 4) { const c = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]; let n = lut[c]; if (n < 0) n = lut[c] = nearest(c); raw[i] = n; }
    const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    const id = 3 + p * 3, draw = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /I ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(id + 1, `<< /Length ${draw.length} >>`, draw);
    obj(id + 2, `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /BitsPerComponent 8 /ColorSpace [/Indexed /DeviceRGB ${pal.length - 1} <${hex}>] /Filter /FlateDecode /Length ${z.length} >>`, z);
    onProgress(p + 1, pages);
  }
  const xref = pos, n = 3 + pages * 3;
  put(`xref\n0 ${n}\n0000000000 65535 f \n`);
  for (let i = 1; i < n; i++) put(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}
