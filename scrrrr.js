// -----------------------------
// 設定（既存のまま）
const SHEET_ID = "1JG_vDvFlmQgbgQFSmhrktBrnBm-5b6nLQ8s0oTJBNqg";
const SHEET_NAMES = [
  "gashapon","benefice","Qualia","kitan","fukuya","SKjapan","ulcap",
  "bushicap","rainbow","yell","studioSota","toys","spirits",
  "naturetechnicolour","tarlin","peanutclub","yumeya","jdream",
  "amufun","hma","kcom","k2ste","kenelestore"
];
const ITEMS_PER_PAGE = 50;
let allData = [];
let filteredData = [];
let currentPage = 1;
// -----------------------------

// DOM 要素キャッシュ（index.html 側に #statusList を作るか、ここでなければ body に追加する）
function ensureStatusContainer(){
  let wrap = document.getElementById('statusList');
  if(!wrap){
    wrap = document.createElement('div');
    wrap.id = 'statusList';
    wrap.style.maxWidth = '1100px';
    wrap.style.margin = '8px auto';
    wrap.style.fontSize = '13px';
    document.body.insertBefore(wrap, document.getElementById('gallery'));
  }
  return wrap;
}

function setStatus(sheetName, message, ok = true){
  const wrap = ensureStatusContainer();
  let el = document.querySelector(`#status-${CSS.escape(sheetName)}`);
  if(!el){
    el = document.createElement('div');
    el.id = `status-${sheetName}`;
    el.style.padding = '6px 8px';
    el.style.borderBottom = '1px solid #eee';
    wrap.appendChild(el);
  }
  el.textContent = `${sheetName}: ${message}`;
  el.style.color = ok ? '#013220' : '#8b0000';
}

// show / hide global loader (assumes element with id="loading")
function showLoader(msg = '読み込み中…'){
  const L = document.getElementById('loading');
  if(L){ L.style.display = 'flex'; L.querySelector('p') && (L.querySelector('p').textContent = msg); }
}
function hideLoader(){ const L = document.getElementById('loading'); if(L) L.style.display = 'none'; }

// robust fetch+parse for gviz
async function fetchGviz(sheetName, attempt = 1){
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();

    // find first '{' and last '}' to extract JSON payload robustly
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if(first === -1 || last === -1 || last <= first) throw new Error('GViz JSON not found in response');

    const jsonText = text.slice(first, last+1);
    let data;
    try {
      data = JSON.parse(jsonText);
    } catch(parseErr){
      throw new Error('JSON parse error: ' + parseErr.message);
    }

    return data;
  } catch (err) {
    console.error(`fetchGviz failed for ${sheetName} (attempt ${attempt}):`, err);
    if(attempt < 3){
      // small delay then retry
      await new Promise(r => setTimeout(r, 600 * attempt));
      return fetchGviz(sheetName, attempt + 1);
    }
    throw err;
  }
}

// parse rows with header detection
function parseRowsFromGviz(data){
  if(!data || !data.table || !Array.isArray(data.table.cols)) return { headers: [], rows: [] };
  const headers = data.table.cols.map(c => (c.label || c.id || '').toString().trim());
  const rows = (data.table.rows || []).map(r => {
    const obj = {};
    (r.c || []).forEach((cell, i) => {
      obj[headers[i] || `col_${i}`] = cell && cell.v !== undefined ? cell.v : '';
    });
    return obj;
  });
  return { headers, rows };
}

// tentativa: normalized detect of title/image/link keys (lowercase compare)
function detectKeys(headers){
  const hLower = headers.map(h => h.toLowerCase());
  const find = (candidates) => {
    for(const cand of candidates){
      const found = hLower.findIndex(h => h.includes(cand));
      if(found >= 0) return headers[found];
    }
    return null;
  };
  return {
    titleKey: find(['タイトル','title','商品名','name','名称']),
    imageKey: find(['画像','image','img','photo','picture','画像url','imageurl','image url']),
    urlKey: find(['url','リンク','link','詳細','detail'])
  };
}

// fetch one sheet, return normalized items
async function fetchSheetNormalized(sheetName){
  setStatus(sheetName, '取得中…', true);
  const data = await fetchGviz(sheetName);
  const { headers, rows } = parseRowsFromGviz(data);
  if(!rows.length){ setStatus(sheetName, '空のシートまたは行がない', false); return []; }

  const { titleKey, imageKey, urlKey } = detectKeys(headers);
  // if none detected, still map everything with best-effort
  if(!titleKey && !imageKey && !urlKey){
    setStatus(sheetName, '列名（タイトル/画像/URL）が見つかりません。ヘッダー確認を。', false);
  }

  const items = rows.map(r => {
    return {
      maker: sheetName,
      title: titleKey ? (r[titleKey] || '').toString() : '',
      image: imageKey ? (r[imageKey] || '').toString() : '',
      link: urlKey ? (r[urlKey] || '').toString() : ''
    };
  }).filter(it => it.title || it.image || it.link);

  setStatus(sheetName, `完了: ${items.length} 件`, true);
  return items;
}

// sequential load all sheets with per-sheet status and retries
async function loadAllSheetsSequential(){
  showLoader('シートを順に読み込み中…');
  allData = [];
  const statuses = [];
  for(const name of SHEET_NAMES){
    try{
      const rows = await fetchSheetNormalized(name);
      allData.push(...rows);
    } catch(err){
      console.error('sheet error', name, err);
      setStatus(name, `読み込み失敗: ${err.message}`, false);
    }
  }
  // final
  hideLoader();
  // ensure we have DOM elements expected by existing renderer
  filteredData = allData;
  currentPage = 1;
  render(); // call existing render (assumes function render exists in your code)
}

// Replace or integrate with your existing render() / pagination functions.
// If using the previous code's render() and pagination logic, keep them intact.
// Example minimal render for compatibility (you likely already have this):

function render(){
  const gallery = document.getElementById('gallery');
  if(!gallery) return;
  const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  filteredData = allData.filter(item =>
    Object.values(item).some(v => v && v.toString().toLowerCase().includes(query))
  );
  const total = filteredData.length;
  document.getElementById('resultCount') && (document.getElementById('resultCount').textContent = `件数: ${total} 件`);
  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  const pageData = filteredData.slice(start, start + ITEMS_PER_PAGE);
  gallery.innerHTML = pageData.map(it=>{
    // render title + image; clicking either goes to link if exists
    const target = it.link ? `href="${it.link}" target="_blank" rel="noopener noreferrer"` : '';
    const imgHTML = it.image ? `<img src="${it.image}" alt="${escapeHtml(it.title||'')}" onerror="this.style.opacity=.4;this.alt='画像読み込み失敗'">` : `<div style="height:150px;display:flex;align-items:center;justify-content:center;color:#888">No Image</div>`;
    const titleHTML = it.title ? `<div class="card-title">${escapeHtml(it.title)}</div>` : '';
    if(it.link){
      return `<div class="card"><a ${target}>${imgHTML}${titleHTML}</a></div>`;
    } else {
      return `<div class="card">${imgHTML}${titleHTML}</div>`;
    }
  }).join('');
  // call your pagination renderer if exists
  if(typeof renderPagination === 'function') renderPagination(total);
}

function escapeHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// kick off
loadAllSheetsSequential();
