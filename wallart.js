(() => {
  const $ = (id) => document.getElementById(id);

  // Wallart generation: the color conversion, Atkinson diffusion, tile geometry,
  // filenames, and nearest-neighbor enlargement follow the supplied wallart.js.
  const palette = [[0,0,0],[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255],[0,255,255],[255,255,255]];
  const paletteNames = ["黒","赤","緑","青","黄","マゼンタ","シアン","白"];
  const paletteList = $("wallart-palette-list");
  const colorPicker = $("wallart-color-picker");
  const rgbLabel = (rgb) => `RGB(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  const hexToRgb = (hex) => { const n = parseInt(hex.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; };

  function renderPalette() {
    paletteList.replaceChildren();
    if (!palette.length) { const p=document.createElement("p"); p.className="palette-empty"; p.textContent="パレットはまだ空です。色を追加してください。"; paletteList.append(p); return; }
    palette.forEach((rgb, index) => {
      const li=document.createElement("li"); li.className="palette-item";
      const swatch=document.createElement("span"); swatch.className="palette-swatch"; swatch.style.backgroundColor=`rgb(${rgb.join(",")})`; swatch.setAttribute("aria-hidden","true");
      const name=document.createElement("input"); name.className="palette-name"; name.type="text"; name.maxLength=30; name.value=paletteNames[index]||`色${index+1}`; name.setAttribute("aria-label",`色${index+1}の名前`);
      name.addEventListener("input",()=>{paletteNames[index]=name.value.trim()||`色${index+1}`;});
      const label=document.createElement("span"); label.className="palette-label"; label.textContent=rgbLabel(rgb);
      const remove=document.createElement("button"); remove.type="button"; remove.className="palette-remove"; remove.textContent="×"; remove.title="この色を削除";
      remove.addEventListener("click",()=>{palette.splice(index,1);paletteNames.splice(index,1);renderPalette();});
      li.append(swatch,name,label,remove); paletteList.append(li);
    });
  }
  $("wallart-add-color").addEventListener("click",()=>{palette.push(hexToRgb(colorPicker.value));paletteNames.push(`色${palette.length}`);renderPalette();});
  renderPalette();

  function rgbToXyz(r,g,b) {
    let rr=r/255, gg=g/255, bb=b/255;
    rr=rr>0.04045?Math.pow((rr+0.055)/1.055,2.4):rr/12.92;
    gg=gg>0.04045?Math.pow((gg+0.055)/1.055,2.4):gg/12.92;
    bb=bb>0.04045?Math.pow((bb+0.055)/1.055,2.4):bb/12.92;
    rr*=100;gg*=100;bb*=100;
    return [rr*.4124+gg*.3576+bb*.1805,rr*.2126+gg*.7152+bb*.0722,rr*.0193+gg*.1192+bb*.9505];
  }
  function xyzToLab(x,y,z) {
    const f=(t)=>t>0.008856?Math.cbrt(t):7.787*t+16/116;
    const xx=f(x/95.047), yy=f(y/100), zz=f(z/108.883);
    return [116*yy-16,500*(xx-yy),200*(yy-zz)];
  }
  function rgbToLab(r,g,b) { return xyzToLab(...rgbToXyz(r,g,b)); }

  function atkinsonDither(data,width,height) {
    const diffusion=[[0,1],[0,2],[1,-1],[1,0],[1,1],[2,0]];
    for(let c=0;c<3;c++) {
      const plane=new Float64Array(width*height);
      for(let i=0;i<width*height;i++) plane[i]=data[i*4+c];
      for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
        const idx=y*width+x, old=plane[idx];
        const err=(old>127?old-255:old)/8;
        plane[idx]=old>127?255:0;
        for(const [dy,dx] of diffusion) { const ny=y+dy,nx=x+dx; if(ny>=0&&ny<height&&nx>=0&&nx<width) plane[ny*width+nx]+=err; }
      }
      for(let i=0;i<width*height;i++) data[i*4+c]=plane[i];
    }
  }
  function quantizeToPalette(data,width,height,colors) {
    const labs=colors.map(([r,g,b])=>rgbToLab(r,g,b)),idx=new Uint16Array(width*height);
    for(let i=0;i<width*height;i++) {
      const o=i*4,[l1,a1,b1]=rgbToLab(data[o],data[o+1],data[o+2]); let best=0,bestDist=Infinity;
      for(let p=0;p<colors.length;p++) { const [l2,a2,b2]=labs[p], d=(l1-l2)**2+(a1-a2)**2+(b1-b2)**2; if(d<bestDist){bestDist=d;best=p;} }
      [data[o],data[o+1],data[o+2]]=colors[best];idx[i]=best;
    }
    return idx;
  }
  function readImage(file) {
    return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{const c=document.createElement("canvas");c.width=img.width;c.height=img.height;const ctx=c.getContext("2d");ctx.drawImage(img,0,0);URL.revokeObjectURL(img.src);resolve({img,canvas:c,ctx,width:img.width,height:img.height});};img.onerror=()=>reject(new Error("画像を読み込めませんでした"));img.src=URL.createObjectURL(file);});
  }
  function canvasBlob(canvas) { return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("PNGの生成に失敗しました")),"image/png")); }
  async function makeTile(canvas,sx,sy,w,h,scale) {
    const out=document.createElement("canvas");out.width=w*scale;out.height=h*scale;
    const ctx=out.getContext("2d");ctx.imageSmoothingEnabled=false;ctx.drawImage(canvas,sx,sy,w,h,0,0,out.width,out.height);return canvasBlob(out);
  }

  // Uncompressed ZIP writer (ZIP STORE), so all original PNG tile files retain
  // their bytes and names inside one convenient download.
  const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
  function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function zipDosTime(date=new Date()){const year=Math.max(1980,date.getFullYear());return {time:(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1),date:((year-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate()};}
  async function zipTiles(tiles) {
    const enc=new TextEncoder(), local=[], central=[];let offset=0;const stamp=zipDosTime();
    for(const tile of tiles){const name=enc.encode(tile.filename),bytes=new Uint8Array(await tile.blob.arrayBuffer()),crc=crc32(bytes);
      const lh=new Uint8Array(30),lv=new DataView(lh.buffer);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,stamp.time,true);lv.setUint16(12,stamp.date,true);lv.setUint32(14,crc,true);lv.setUint32(18,bytes.length,true);lv.setUint32(22,bytes.length,true);lv.setUint16(26,name.length,true);lv.setUint16(28,0,true);local.push(lh,name,bytes);
      const ch=new Uint8Array(46),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,stamp.time,true);cv.setUint16(14,stamp.date,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,name.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);central.push(ch,name);offset+=lh.length+name.length+bytes.length;
    }
    const centralSize=central.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);ev.setUint16(8,tiles.length,true);ev.setUint16(10,tiles.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);return new Blob([...local,...central,end],{type:"application/zip"});
  }
  function downloadBlob(blob,filename) { const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000); }

  // ---- 色の集計（減色後のピクセルをタイルごとに数える） ----
  const ROUND_UNIT=100, MULTIPLIERS=[1,1.1,1.2,1.3,1.4,1.5];
  function countTileColors(idx,width,divWid,divHei,tw,th,n){
    const counts=[];
    for(let ty=0;ty<divHei;ty++)for(let tx=0;tx<divWid;tx++){const c=new Array(n).fill(0);
      for(let y=0;y<th;y++){let p=(ty*th+y)*width+tx*tw;for(let x=0;x<tw;x++)c[idx[p++]]++;}
      counts.push(c);}
    return counts;
  }
  const colorName=(rgb,i,names=paletteNames)=>`${names[i]||`色${i+1}`} ${rgbLabel(rgb)}`;
  const totalsOf=(counts,n)=>{const t=new Array(n).fill(0);for(const c of counts)for(let i=0;i<n;i++)t[i]+=c[i];return t;};
  // サーバーに保存する「壁画の色ごとのピース数」(在庫ページの、折り紙の必要量の予測に使う)
  const colorTotalsPayload=(counts,pal,names)=>{const t=totalsOf(counts,pal.length);return pal.map((rgb,i)=>({name:String((names&&names[i])||`色${i+1}`).trim().slice(0,30)||`色${i+1}`,hex:"#"+rgb.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join(""),pieces:t[i]}));};
  const scaledCeil=(v,m)=>Math.ceil(Math.round(v*m*1e6)/1e6);
  const roundUpTo=(v,u)=>Math.ceil(v/u)*u;
  const colLetter=(c)=>{let s="";while(c>0){const m=(c-1)%26;s=String.fromCharCode(65+m)+s;c=Math.floor((c-1)/26);}return s;};
  const hex2=(rgb)=>"FF"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
  const textArgb=(rgb)=>(0.299*rgb[0]+0.587*rgb[1]+0.114*rgb[2])>140?"FF000000":"FFFFFFFF";

  function renderTotals(counts,pal,names){
    const box=$("wallart-totals"),totals=totalsOf(counts,pal.length),sum=totals.reduce((a,b)=>a+b,0);
    box.replaceChildren();
    const h=document.createElement("h3");h.textContent=`壁画全体の色別枚数（タイル${counts.length}枚）`;
    const table=document.createElement("table");table.className="totals-table";
    const head=table.createTHead().insertRow();["色","枚数","割合"].forEach(t=>{const th=document.createElement("th");th.textContent=t;head.append(th);});
    const body=table.createTBody();
    pal.forEach((rgb,i)=>{const r=body.insertRow(),cell=r.insertCell(),swatch=document.createElement("span");swatch.className="palette-swatch";swatch.style.backgroundColor=`rgb(${rgb.join(",")})`;swatch.setAttribute("aria-hidden","true");cell.append(swatch,document.createTextNode(" "+colorName(rgb,i,names)));r.insertCell().textContent=totals[i].toLocaleString();r.insertCell().textContent=sum?(totals[i]/sum*100).toFixed(1)+"%":"-";});
    const f=body.insertRow();f.insertCell().textContent="合計";f.insertCell().textContent=sum.toLocaleString();f.insertCell().textContent="100%";f.className="totals-sum";
    box.append(h,table);box.hidden=false;
  }

  async function buildColorWorkbook(counts,pal,names){
    if(!window.ExcelJS)throw new Error("ExcelJSを読み込めていません（オンライン接続を確認してください）");
    const n=pal.length,T=counts.length,totals=totalsOf(counts,n),wb=new ExcelJS.Workbook();
    const solid=(argb)=>({type:"pattern",pattern:"solid",fgColor:{argb}});
    const colorHead=(cell,rgb)=>{cell.fill=solid(hex2(rgb));cell.font={bold:true,color:{argb:textArgb(rgb)}};cell.alignment={horizontal:"center",vertical:"middle",wrapText:true};};
    const plainHead=(cell)=>{cell.fill=solid("FFEEEEEE");cell.font={bold:true};cell.alignment={horizontal:"center",vertical:"middle"};};

    // シート1: タイル別
    const ws1=wb.addWorksheet("タイル別",{views:[{state:"frozen",xSplit:2,ySplit:1}]});
    ws1.addRow(["タイル番号","ファイル名",...pal.map((rgb,i)=>colorName(rgb,i,names)),"合計"]);
    plainHead(ws1.getCell(1,1));plainHead(ws1.getCell(1,2));pal.forEach((rgb,i)=>colorHead(ws1.getCell(1,3+i),rgb));plainHead(ws1.getCell(1,3+n));
    const tileName=$("wallart-name").value||"tile";
    counts.forEach((c,t)=>{const row=t+2;ws1.addRow([t+1,`${tileName}${String(t+1).padStart(4,"0")}.png`,...c,{formula:`SUM(C${row}:${colLetter(2+n)}${row})`,result:c.reduce((a,b)=>a+b,0)}]);});
    ws1.getRow(1).height=34;ws1.getColumn(1).width=12;ws1.getColumn(2).width=16;for(let i=0;i<=n;i++)ws1.getColumn(3+i).width=16;

    // シート2: 全体合計（倍率別／概数）
    const ws2=wb.addWorksheet("全体合計"),M=MULTIPLIERS,mc=M.length;
    ws2.getCell("A1").value="色別の必要枚数（倍率ごと・小数点以下切り上げ）";ws2.getCell("A1").font={bold:true,size:12};
    ws2.getCell(2,1).value="色";ws2.getCell(2,2).value="合計";plainHead(ws2.getCell(2,1));plainHead(ws2.getCell(2,2));
    M.forEach((m,j)=>{const c=ws2.getCell(2,3+j);c.value=m;c.numFmt='0.0"倍"';plainHead(c);c.numFmt='0.0"倍"';});
    pal.forEach((rgb,i)=>{const r=3+i,L=colLetter(3+i);
      ws2.getCell(r,1).value=colorName(rgb,i,names);colorHead(ws2.getCell(r,1),rgb);ws2.getCell(r,1).alignment={horizontal:"left"};
      ws2.getCell(r,2).value={formula:`SUM('タイル別'!${L}2:${L}${T+1})`,result:totals[i]};
      M.forEach((m,j)=>{const cl=colLetter(3+j);ws2.getCell(r,3+j).value={formula:`ROUNDUP(ROUND($B${r}*${cl}$2,6),0)`,result:scaledCeil(totals[i],m)};});});
    const sr=3+n;ws2.getCell(sr,1).value="合計";
    for(let j=0;j<=mc;j++){const cl=colLetter(2+j);ws2.getCell(sr,2+j).value={formula:`SUM(${cl}3:${cl}${sr-1})`,result:j===0?totals.reduce((a,b)=>a+b,0):totals.reduce((a,v)=>a+scaledCeil(v,M[j-1]),0)};}
    for(let j=0;j<=mc+1;j++)ws2.getCell(sr,1+j).font={bold:true};

    const ut=sr+2,uu=ut+1,hr=uu+1;
    ws2.getCell(ut,1).value="概数表（丸め単位ごとに切り上げ）";ws2.getCell(ut,1).font={bold:true,size:12};
    ws2.getCell(uu,1).value="丸め単位(枚)";ws2.getCell(uu,2).value=ROUND_UNIT;ws2.getCell(uu,2).fill=solid("FFFFF2CC");
    ws2.getCell(hr,1).value="色";ws2.getCell(hr,2).value="合計";plainHead(ws2.getCell(hr,1));plainHead(ws2.getCell(hr,2));
    M.forEach((m,j)=>{const cl=colLetter(3+j),c=ws2.getCell(hr,3+j);c.value={formula:`${cl}$2`,result:m};plainHead(c);c.numFmt='0.0"倍"';});
    const U=`$B$${uu}`,rt=(v)=>roundUpTo(v,ROUND_UNIT);
    pal.forEach((rgb,i)=>{const r=hr+1+i,src=3+i;
      ws2.getCell(r,1).value=colorName(rgb,i,names);colorHead(ws2.getCell(r,1),rgb);ws2.getCell(r,1).alignment={horizontal:"left"};
      for(let j=0;j<=mc;j++){const cl=colLetter(2+j),v=j===0?totals[i]:scaledCeil(totals[i],M[j-1]);ws2.getCell(r,2+j).value={formula:`ROUNDUP(${cl}${src}/${U},0)*${U}`,result:rt(v)};}});
    const sr2=hr+1+n;ws2.getCell(sr2,1).value="合計";
    for(let j=0;j<=mc;j++){const cl=colLetter(2+j);ws2.getCell(sr2,2+j).value={formula:`SUM(${cl}${hr+1}:${cl}${sr2-1})`,result:totals.reduce((a,v)=>a+rt(j===0?v:scaledCeil(v,M[j-1])),0)};}
    for(let j=0;j<=mc+1;j++)ws2.getCell(sr2,1+j).font={bold:true};
    ws2.getColumn(1).width=26;for(let j=2;j<=2+mc;j++)ws2.getColumn(j).width=12;
    for(let r=3;r<=sr2;r++)for(let c=2;c<=2+mc;c++){const cell=ws2.getCell(r,c);if(!cell.numFmt)cell.numFmt="#,##0";}
    for(let j=0;j<mc;j++){ws2.getCell(2,3+j).numFmt='0.0"倍"';ws2.getCell(hr,3+j).numFmt='0.0"倍"';}

    const buf=await wb.xlsx.writeBuffer();
    return new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }

  // ---- サーバーへの保存(基準画像として。チーフ以上のみ) ----
  const SAVE_URL = `${API_BASE}/save_picture`;
  const UPLOAD_BATCH_SIZE = 30;   // 1回の通信にまとめる枚数
  const UPLOAD_CONCURRENCY = 4;   // 同時に送る通信の数
  // [名前の長さ(2byte)][データの長さ(4byte)][名前][データ] の繰り返しを1本にまとめる(サーバー側の function 7 と同じ形式)
  async function buildBatchPayload(tiles) {
    const encoder = new TextEncoder(), chunks = [];
    for (const { filename, blob } of tiles) {
      const nameBytes = encoder.encode(filename), dataBytes = new Uint8Array(await blob.arrayBuffer());
      const header = new Uint8Array(6), view = new DataView(header.buffer);
      view.setUint16(0, nameBytes.byteLength);
      view.setUint32(2, dataBytes.byteLength);
      chunks.push(header, nameBytes, dataBytes);
    }
    return new Blob(chunks, { type: "application/octet-stream" });
  }
  async function uploadBatch(batch) {
    const res = await authFetch(SAVE_URL, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: await buildBatchPayload(batch) });
    if (res.status === 403) throw new Error("保存にはチーフ以上の権限が必要です。");
    if (!res.ok) throw new Error(`アップロードに失敗しました(${batch.length}枚分): ${res.status}`);
  }
  async function uploadTiles(tiles, onProgress) {
    const batches = [];
    for (let i = 0; i < tiles.length; i += UPLOAD_BATCH_SIZE) batches.push(tiles.slice(i, i + UPLOAD_BATCH_SIZE));
    let next = 0, done = 0;
    async function worker() {
      while (next < batches.length) {
        const batch = batches[next++];
        await uploadBatch(batch);
        done += batch.length;
        onProgress(done);
      }
    }
    await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, batches.length) }, worker));
  }
  function cancelError(message) { const e = new Error(message); e.cancelled = true; return e; }

  // ---- 1つのボタンで「生成 → 保存 → 復元 → 保存 → Excel」まで行う(チーフ以上) ----
  const CHIEF_OK = typeof Auth !== "undefined" && Auth.can("chief");
  const REBUILT_NAME = "rebuilt_image.png";

  // タイル番号と位置の対応。壁画の番号は、すべて「上から下へ、次の列へ(左の列から右の列へ)」= column で固定。
  // (row=左から右へ、次の行へ、は壁画では使わない。古いデータを読むための名残です)
  function tileNumberIndex(tx, ty, divWid, divHei, order) { return order === "row" ? ty * divWid + tx : tx * divHei + ty; }
  function tilePosition(i, cols, rows, order) { return order === "row" ? { x: i % cols, y: Math.floor(i / cols) } : { x: Math.floor(i / rows), y: i % rows }; }
  const ORDER_LABEL = { column: "上から下へ、次の列へ", row: "左から右へ、次の行へ" };
  // 壁画のレイアウト(横・縦・並び順)を設定に記録する(生徒側の進捗マップなどが使う)
  async function saveLayout(cols, rows, order) {
    const res = await authFetch(`${API_BASE}/admin/mural_layout_save`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cols, rows, order }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `HTTP ${res.status}`); }
  }
  async function saveColorTotals(counts, pal, names) {
    const res = await authFetch(`${API_BASE}/admin/mural_colors_save`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ colors: colorTotalsPayload(counts, pal, names) }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `HTTP ${res.status}`); }
  }
  
  async function rebuildImage(files, cols, rows, prefix, start, onProgress, order = "column") {
    const paths = Array.from({ length: cols * rows }, (_, i) => findTile(files, prefix, start + i)), first = paths.find(Boolean);
    if (!first) throw new Error("復元に使うタイルが1枚も見つかりません。");
    const sample = await imageFromFile(first), tileW = sample.naturalWidth, tileH = sample.naturalHeight;
    if (!tileW || !tileH) throw new Error("基準タイルのサイズを取得できませんでした。");
    const canvas = document.createElement("canvas"); canvas.width = tileW * cols; canvas.height = tileH * rows;
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    let missing = 0;
    for (let i = 0; i < paths.length; i++) {
      const pos = tilePosition(i, cols, rows, order), x = pos.x * tileW, y = pos.y * tileH;
      if (!paths[i]) { ctx.fillStyle = "#ff00ff"; ctx.fillRect(x, y, tileW, tileH); missing++; }
      else {
        const img = paths[i] === first ? sample : await imageFromFile(paths[i]);
        if (img.naturalWidth === tileW && img.naturalHeight === tileH) ctx.drawImage(img, x, y);
        else ctx.drawImage(resizePillowRgb(img, tileW, tileH), x, y);
      }
      if ((i & 15) === 15 || i === paths.length - 1) onProgress(i + 1, paths.length);
    }
    return { blob: await canvasBlob(canvas), tileW, tileH, missing, width: canvas.width, height: canvas.height };
  }

  async function runPipeline() {
    const status = $("wallart-status"), progress = $("wallart-progress"), button = $("wallart-submit"), file = $("wallart-image").files[0];
    if (!file) { status.textContent = "画像を選択してください。"; return; }
    if (!CHIEF_OK) { status.textContent = "この操作にはチーフ以上の権限が必要です。従来の画面をお使いください。"; return; }
    const oneHeight = parseInt($("wallart-one-height").value, 10), oneWidth = parseInt($("wallart-one-width").value, 10), scale = parseInt($("wallart-scale").value, 10), prefix = $("wallart-name").value || "tile";
    if (!palette.length) { status.textContent = "エラー: パレットに1色以上追加してください"; return; }
    if (!Number.isInteger(oneHeight) || !Number.isInteger(oneWidth) || !Number.isInteger(scale) || oneHeight < 1 || oneWidth < 1 || scale < 1) { status.textContent = "エラー: タイル寸法と拡大倍率は1以上の整数にしてください。"; return; }

    // 実行前の確認(まだ何も生成・保存していない)
    let sample;
    try { sample = await imageFromFile(file); } catch (e) { status.textContent = "エラー: " + e.message; return; }
    const estCols = Math.floor(sample.naturalWidth / oneWidth), estRows = Math.floor(sample.naturalHeight / oneHeight);
    if (!estCols || !estRows) { status.textContent = "エラー: タイル寸法が画像より大きいため、生成できるタイルがありません。"; return; }
    const order = $("wallart-order").value;
    const warn = prefix !== "tile" ? "\n※ 接頭辞が「tile」ではないため、画像判定の基準画像としては使われません。\n" : "";
    const message = `次の処理を行います。\n\n元画像: ${file.name}\nタイル: ${estCols * estRows}枚(横${estCols}枚 × 縦${estRows}枚、接頭辞「${prefix}」)\n番号の並び: ${ORDER_LABEL[order]}\n${warn}\n① タイルを生成する\n② タイルをサーバーに保存し、壁画のレイアウト(横・縦・並び順)を設定に記録する(同じ番号の基準画像は上書きされます)\n③ タイルをZIPにして、この端末に保存する\n④ タイルから画像を復元する\n⑤ 復元した画像を、サーバーとこの端末に保存する\n⑥ 色ごとの枚数のExcelを、この端末に保存する(印刷用PDFも保存します)\n⑦ 色ごとのピース数を、サーバーに保存する(在庫ページの、折り紙の必要量の予測に使います)\n\n実行してよろしいですか?`;
    if (!confirm(message)) { status.textContent = "キャンセルしました。何も保存していません。"; return; }

    button.disabled = true; progress.style.display = "block"; progress.value = 0; status.textContent = "画像を処理しています...";
    const done = [];
    try {
      const { canvas, ctx, width, height } = await readImage(file), imageData = ctx.getImageData(0, 0, width, height);
      atkinsonDither(imageData.data, width, height);
      const colorIdx = quantizeToPalette(imageData.data, width, height, palette); ctx.putImageData(imageData, 0, 0);
      const trimmedWidth = width - width % oneWidth, trimmedHeight = height - height % oneHeight, divWid = Math.floor(trimmedWidth / oneWidth), divHei = Math.floor(trimmedHeight / oneHeight), total = divWid * divHei;
      if (!total) throw new Error("タイル寸法が画像より大きいため、生成できるタイルがありません。");
      const tiles = [];
      for (let ty = 0; ty < divHei; ty++) for (let tx = 0; tx < divWid; tx++) {
        const blob = await makeTile(canvas, tx * oneWidth, ty * oneHeight, oneWidth, oneHeight, scale), index = tileNumberIndex(tx, ty, divWid, divHei, order);
        tiles.push({ filename: `${prefix}${String(index + 1).padStart(4, "0")}.png`, blob, index, sx: tx * oneWidth, sy: ty * oneHeight });
        progress.value = (tiles.length / total) * 25; status.textContent = `① タイルを生成中... (${tiles.length}/${total})`;
      }
      const paletteSnap = palette.map(c => c.slice()), paletteNamesSnap = paletteNames.slice(), counts = countTileColors(colorIdx, width, divWid, divHei, oneWidth, oneHeight, paletteSnap.length);
      // 色の集計も、タイル番号の順に並べ替える(Excelの「タイル番号」と合わせるため)
      const rowMajor = counts.slice();
      for (let ty = 0; ty < divHei; ty++) for (let tx = 0; tx < divWid; tx++) counts[tileNumberIndex(tx, ty, divWid, divHei, order)] = rowMajor[ty * divWid + tx];
      tiles.sort((a, b) => a.index - b.index);
      renderTotals(counts, paletteSnap, paletteNamesSnap);
      const base = file.name.replace(/\.[^.]+$/, "") || "tiles";

      // ② タイルをサーバーに保存
      await uploadTiles(tiles, (n) => { progress.value = 25 + (n / tiles.length) * 25; status.textContent = `② タイルをサーバーに保存中... (${n}/${tiles.length})`; });
      done.push("タイルをサーバーに保存");
      let layoutNote = "";
      try { await saveLayout(divWid, divHei, order); done.push("壁画のレイアウトを設定に記録"); }
      catch (e) { layoutNote = `(壁画のレイアウトの記録に失敗しました: ${e.message})`; }
      // ③ ZIPを端末に保存
      status.textContent = "③ ZIPを作成しています..."; progress.value = 52;
      downloadBlob(await zipTiles(tiles), `${base}-tiles.zip`); done.push("タイルのZIPを端末に保存");
      // ④ タイルから画像を復元
      const files = tiles.map(t => new File([t.blob], t.filename, { type: "image/png" }));
      const rebuilt = await rebuildImage(files, divWid, divHei, prefix, 1, (i, n) => { progress.value = 55 + (i / n) * 25; status.textContent = `④ 画像を復元中... (${i}/${n})`; }, order);
      const preview = $("wallart-preview"); if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
      preview.dataset.url = URL.createObjectURL(rebuilt.blob); preview.src = preview.dataset.url; preview.style.display = "block";
      // ⑤ 復元画像をサーバーと端末に保存
      status.textContent = "⑤ 復元した画像をサーバーに保存しています..."; progress.value = 85;
      await uploadBatch([{ filename: REBUILT_NAME, blob: rebuilt.blob }]); done.push("復元画像をサーバーに保存");
      downloadBlob(rebuilt.blob, REBUILT_NAME); done.push("復元画像を端末に保存");
      // ⑥ 色集計のExcelを端末に保存(自動)
      status.textContent = "⑥ 色集計のExcelを作成しています..."; progress.value = 92;
      let excelNote = "";
      try { downloadBlob(await buildColorWorkbook(counts, paletteSnap, paletteNamesSnap), `${base}-colors.xlsx`); done.push("色集計のExcelを端末に保存"); }
      catch (e) { excelNote = "(色集計Excelの作成に失敗しました: " + e.message + ")"; }
      let pdfNote = "";
      try { downloadBlob(await buildTilesPdf({canvas,tiles:tiles.map((t,i)=>({label:String(i+1).padStart(4,"0"),sx:t.sx,sy:t.sy,counts:counts[i]})),tw:oneWidth,th:oneHeight,scale,onProgress:(a,b)=>{status.textContent=`PDFを作成中... (${a}/${b}ページ)`;}}), `${base}-tiles.pdf`); done.push("印刷用PDFを端末に保存"); }
      catch (e) { pdfNote = "(PDFの作成に失敗しました: " + e.message + ")"; }
      // ⑦ 色ごとのピース数をサーバーに保存(在庫ページの「必要量の予測」に使う)
      status.textContent = "⑦ 色ごとのピース数をサーバーに保存しています..."; progress.value = 97;
      let colorNote = "";
      try { await saveColorTotals(counts, paletteSnap, paletteNamesSnap); done.push("色ごとのピース数をサーバーに保存"); }
      catch (e) { colorNote = "(色ごとのピース数のサーバー保存に失敗しました: " + e.message + ")"; }
      progress.value = 100;
      status.textContent = `完了: ${total}枚のタイルについて、${done.join("、")}しました。` + (rebuilt.missing ? `欠番 ${rebuilt.missing}か所をマゼンタで埋めました。` : "") + layoutNote + excelNote + pdfNote + colorNote;
    } catch (error) {
      status.textContent = `エラー: ${error.message}` + (done.length ? `(ここまでに完了: ${done.join("、")})` : "");
    } finally { button.disabled = false; }
  }
  $("wallart-form").addEventListener("submit", event => { event.preventDefault(); runPipeline(); });
  if (!CHIEF_OK) { $("wallart-form").hidden = true; $("wallart-chief-note").hidden = false; }

  // Same-page version of wallart-output.js. The resize math, mode names,
  // defaults, preview, download naming, and use-in-generator action are kept.
  const resizeFile=$("wallart-output-image"),widthInput=$("wallart-output-width"),heightInput=$("wallart-output-height"),modeSelect=$("wallart-output-mode"),generateBtn=$("wallart-output-generate"),downloadBtn=$("wallart-output-download"),useBtn=$("wallart-output-use"),preview=$("wallart-output-preview"),resizeStatus=$("wallart-output-status");
  let previewUrl=null,generatedBlob=null,generatedFileName="converted-image.png";modeSelect.value="maximize";
  function createOutputCanvas(img,mode,targetWidth,targetHeight){const canvas=document.createElement("canvas");canvas.width=targetWidth;canvas.height=targetHeight;const ctx=canvas.getContext("2d");ctx.clearRect(0,0,targetWidth,targetHeight);if(mode==="stretch"){ctx.drawImage(img,0,0,targetWidth,targetHeight);return canvas;}let scale;if(mode==="maximize")scale=Math.max(targetWidth/img.width,targetHeight/img.height);else if(mode==="vertical")scale=Math.min(targetHeight/img.height,targetWidth/img.width);else scale=Math.min(targetWidth/img.width,targetHeight/img.height);const drawWidth=img.width*scale,drawHeight=img.height*scale;ctx.drawImage(img,(targetWidth-drawWidth)/2,(targetHeight-drawHeight)/2,drawWidth,drawHeight);return canvas;}
  function showResizeActions(){downloadBtn.classList.remove("is-hidden");useBtn.classList.remove("is-hidden");}
  function hideResizeActions(){downloadBtn.classList.add("is-hidden");useBtn.classList.add("is-hidden");}
  async function generateOutput(){const file=resizeFile.files[0];if(!file){resizeStatus.textContent="画像を選択してください。";hideResizeActions();return null;}const targetWidth=Math.max(1,parseInt(widthInput.value,10)||840),targetHeight=Math.max(1,parseInt(heightInput.value,10)||513);generateBtn.disabled=true;hideResizeActions();resizeStatus.textContent="生成中...";try{const {img}=await readImage(file),blob=await canvasBlob(createOutputCanvas(img,modeSelect.value,targetWidth,targetHeight));if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(blob);preview.src=previewUrl;preview.style.display="block";generatedBlob=blob;generatedFileName=`${file.name.replace(/\.[^.]+$/,"")}-${targetWidth}x${targetHeight}-${modeSelect.value}.png`;resizeStatus.textContent=`${generatedFileName} を生成しました。`;showResizeActions();return blob;}catch(error){resizeStatus.textContent=error.message;return null;}finally{generateBtn.disabled=false;}}
  generateBtn.addEventListener("click",generateOutput);
  downloadBtn.addEventListener("click",async()=>{if(!generatedBlob&&!await generateOutput())return;downloadBlob(generatedBlob,generatedFileName);resizeStatus.textContent=`${generatedFileName} をダウンロードしました。`;});
  useBtn.addEventListener("click",async()=>{if(!generatedBlob&&!await generateOutput())return;const file=new File([generatedBlob],generatedFileName,{type:"image/png"}),transfer=new DataTransfer();transfer.items.add(file);$("wallart-image").files=transfer.files;resizeStatus.textContent=`${generatedFileName} を壁画タイル生成に設定しました。`;document.getElementById("wallart-section").scrollIntoView({behavior:"smooth"});});

  // Port of reconstruction.py's numeric lookup order, tile order, RGB canvas,
  // magenta missing cells, first-valid-tile sizing, and resize-to-fit behavior.
  const padOrder=[4,3,5,2],extOrder=[".png",".jpg",".jpeg",".webp"];
  function findTile(files,prefix,number){for(const pad of padOrder)for(const ext of extOrder){const wanted=`${prefix}${String(number).padStart(pad,"0")}${ext}`.toLowerCase();const found=files.find(file=>file.name.toLowerCase()===wanted);if(found)return found;}return null;}
  function imageFromFile(file){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{URL.revokeObjectURL(url);resolve(img);};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error(`${file.name} を読み込めませんでした`));};img.src=url;});}
  function pillowBicubicWeights(sourceSize,destSize){
    const scale=sourceSize/destSize,filterScale=Math.max(scale,1),support=2*filterScale,coeffs=[];
    const cubic=(x)=>{x=Math.abs(x);if(x<1)return (1.5*x-2.5)*x*x+1;if(x<2)return ((-.5*x+2.5)*x-4)*x+2;return 0;};
    for(let out=0;out<destSize;out++){
      const center=(out+.5)*scale,first=Math.max(0,Math.floor(center-support+.5)),last=Math.min(sourceSize,Math.floor(center+support+.5)),weights=[];let sum=0;
      for(let i=first;i<last;i++){const w=cubic((i+.5-center)/filterScale);weights.push(w);sum+=w;}
      coeffs.push({first,weights:weights.map(w=>Math.round((w/sum)*4194304))});
    }
    return coeffs;
  }
  function resizePillowRgb(img,width,height){
    const src=document.createElement("canvas");src.width=img.naturalWidth;src.height=img.naturalHeight;const sctx=src.getContext("2d",{willReadFrequently:true});sctx.drawImage(img,0,0);const srcData=sctx.getImageData(0,0,src.width,src.height).data;
    const horizontal=new Uint8ClampedArray(width*src.height*3),wx=pillowBicubicWeights(src.width,width);
    for(let y=0;y<src.height;y++)for(let x=0;x<width;x++){const span=wx[x];for(let c=0;c<3;c++){let sum=0;for(let k=0;k<span.weights.length;k++)sum+=srcData[(y*src.width+span.first+k)*4+c]*span.weights[k];horizontal[(y*width+x)*3+c]=Math.max(0,Math.min(255,(sum+2097152)>>22));}}
    const outData=new Uint8ClampedArray(width*height*4),wy=pillowBicubicWeights(src.height,height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const span=wy[y];for(let c=0;c<3;c++){let sum=0;for(let k=0;k<span.weights.length;k++)sum+=horizontal[((span.first+k)*width+x)*3+c]*span.weights[k];outData[(y*width+x)*4+c]=Math.max(0,Math.min(255,(sum+2097152)>>22));}outData[(y*width+x)*4+3]=255;}
    const out=document.createElement("canvas");out.width=width;out.height=height;out.getContext("2d").putImageData(new ImageData(outData,width,height),0,0);return out;
  }
})();
