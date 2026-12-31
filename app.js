// 文件快传 — 普通 Node.js 版，可直接部署到 Simafri
// 入口 app.js；监听 process.env.PORT，数据库读 DATABASE_URL (Postgres)。
const http = require('http');
const crypto = require('crypto');
const { Pool } = require('pg');

const MAX_FILE = 10 * 1024 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
const ABC = '23456789abcdefghjkmnpqrstuvwxyz';
let pool, schemaReady;

function db() {
  if (!pool) {
    const u = process.env.DATABASE_URL;
    if (!u) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
      connectionString: u.replace('sslmode=require', 'sslmode=disable'),
      ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : false,
    });
  }
  return pool;
}
function ensure() {
  if (!schemaReady) schemaReady = db().query(
    'CREATE TABLE IF NOT EXISTS file_share_files(' +
    'id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, ' +
    'mime TEXT NOT NULL, size BIGINT NOT NULL, data BYTEA NOT NULL, ' +
    'created_at TIMESTAMPTZ NOT NULL DEFAULT now(), downloads INT NOT NULL DEFAULT 0)');
  return schemaReady;
}
function makeCode() {
  return Array.from(crypto.randomBytes(6), (b) => ABC[b % ABC.length]).join('');
}
function json(res, s, o) {
  res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(o));
}
function html(res, s, b) {
  res.writeHead(s, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(b);
}
function readBody(req, limit) {
  return new Promise((ok, no) => {
    const chunks = []; let total = 0;
    req.on('data', (d) => {
      total += d.length;
      if (total > limit) { no(new Error('too large')); req.destroy(); }
      else chunks.push(d);
    });
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', no);
  });
}

const HOME = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>文件快传</title><style>
body{font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;background:#f6f7f4;color:#1d241f;margin:0;padding:40px 16px 60px}
.wrap{max-width:720px;margin:0 auto}h1{font-size:28px;margin:0 0 6px}.sub{color:#5a665e;margin:0 0 24px}
.drop{border:2px dashed #b9c4bb;border-radius:16px;background:#fff;padding:36px 20px;text-align:center;cursor:pointer;transition:.15s}
.drop:hover,.drop.over{border-color:#3f7d4e;background:#f0f6f0}.drop b{font-size:17px}.drop p{color:#7a857d;margin:8px 0 0;font-size:13px}
#msg{margin:14px 2px;font-size:14px;min-height:20px}.err{color:#b3261e}.ok{color:#2e6b3e}
.card{background:#fff;border:1px solid #e3e8e2;border-radius:14px;padding:14px 16px;margin:10px 0;display:flex;gap:12px;align-items:center}
.info{flex:1;min-width:0}.name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{color:#7a857d;font-size:12px;margin-top:3px}.code{font-family:ui-monospace,monospace;background:#eef3ee;border-radius:6px;padding:2px 7px}
button{border:1px solid #cfd8cf;background:#fff;border-radius:9px;padding:7px 13px;cursor:pointer;font-size:13px}
button:hover{background:#f0f6f0}.del{color:#b3261e}.empty{color:#98a29a;text-align:center;padding:28px 0}
a{color:#2e6b3e}
</style></head><body><div class="wrap">
<h1>文件快传</h1><p class="sub">上传文件，拿到取件码；凭码即可下载。单文件上限 10 MB。</p>
<div class="drop" id="drop"><b>点击选择文件，或拖到这里</b><p>上传后生成 6 位取件码，分享链接即可下载</p></div>
<input type="file" id="file" hidden multiple>
<div id="msg"></div><div id="list"></div>
</div><script>
const $=id=>document.getElementById(id),msg=$('msg');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
async function load(){
  const r=await fetch('/api/files');const d=await r.json();
  $('list').innerHTML=d.files.length?d.files.map(f=>'<div class="card"><div class="info"><div class="name">'+esc(f.name)+'</div><div class="meta">'+fmt(+f.size)+' · '+new Date(f.created_at).toLocaleString()+' · 下载 '+f.downloads+' 次 · 取件码 <span class="code">'+f.code+'</span></div></div><button onclick="copy(\''+f.code+'\')">复制链接</button><a href="/f/'+f.code+'"><button>下载</button></a><button class="del" onclick="del(\''+f.code+'\')">删除</button></div>').join(''):'<div class="empty">还没有文件</div>';
}
async function copy(code){await navigator.clipboard.writeText(location.origin+'/f/'+code);msg.className='ok';msg.textContent='链接已复制';}
async function del(code){if(!confirm('删除这个文件？'))return;await fetch('/api/files/'+code,{method:'DELETE'});load();}
async function upload(file){
  if(file.size>10*1024*1024){msg.className='err';msg.textContent=file.name+' 超过 10 MB';return;}
  msg.className='';msg.textContent='正在上传 '+file.name+' …';
  const r=await fetch('/api/upload',{method:'POST',headers:{'x-file-name':encodeURIComponent(file.name),'content-type':file.type||'application/octet-stream'},body:file});
  const d=await r.json().catch(()=>({}));
  if(!r.ok){msg.className='err';msg.textContent=d.error||'上传失败';return;}
  msg.className='ok';msg.textContent='上传成功，取件码 '+d.code;
}
async function uploadAll(files){for(const f of files)await upload(f);load();}
$('drop').onclick=()=>$('file').click();
$('file').onchange=e=>uploadAll(e.target.files);
for(const ev of ['dragover','dragenter'])addEventListener(ev,e=>{e.preventDefault();$('drop').classList.add('over');});
for(const ev of ['dragleave','drop'])addEventListener(ev,e=>{e.preventDefault();$('drop').classList.remove('over');});
addEventListener('drop',e=>uploadAll(e.dataTransfer.files));
load().catch(()=>{msg.className='err';msg.textContent='加载失败';});
</scr` + `ipt></body></html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    if (req.method === 'GET' && path === '/') return html(res, 200, HOME);
    if (req.method === 'GET' && path === '/api/files') {
      await ensure();
      const r = await db().query('SELECT code,name,mime,size,created_at,downloads FROM file_share_files ORDER BY created_at DESC');
      return json(res, 200, { files: r.rows });
    }
    if (req.method === 'POST' && path === '/api/upload') {
      const name = decodeURIComponent(req.headers['x-file-name'] || 'file');
      const mime = req.headers['content-type'] || 'application/octet-stream';
      let data;
      try { data = await readBody(req, MAX_FILE); }
      catch { return json(res, 413, { error: '文件超过 10 MB 上限' }); }
      if (!data.length) return json(res, 400, { error: '空文件' });
      await ensure();
      const total = await db().query('SELECT COALESCE(SUM(size),0) AS s FROM file_share_files');
      if (Number(total.rows[0].s) + data.length > MAX_TOTAL)
        return json(res, 507, { error: '总容量已满' });
      for (let i = 0; i < 5; i++) {
        const code = makeCode();
        try {
          await db().query(
            'INSERT INTO file_share_files(id,code,name,mime,size,data) VALUES($1,$2,$3,$4,$5,$6)',
            [crypto.randomUUID(), code, name, mime, data.length, data]);
          return json(res, 200, { code });
        } catch (e) { if (e.code !== '23505') throw e; }
      }
      return json(res, 500, { error: '取件码生成失败，请重试' });
    }
    const dl = path.match(/^\/f\/([a-z0-9]+)$/);
    if (req.method === 'GET' && dl) {
      await ensure();
      const r = await db().query('SELECT name,mime,data FROM file_share_files WHERE code=$1', [dl[1]]);
      if (!r.rows.length) return html(res, 404, '<!doctype html><meta charset="utf-8"><p>文件不存在或已被删除。</p>');
      const f = r.rows[0];
      await db().query('UPDATE file_share_files SET downloads=downloads+1 WHERE code=$1', [dl[1]]);
      res.writeHead(200, {
        'content-type': f.mime,
        'content-length': f.data.length,
        'content-disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
      });
      return res.end(f.data);
    }
    const del = path.match(/^\/api\/files\/([a-z0-9]+)$/);
    if (req.method === 'DELETE' && del) {
      await ensure();
      await db().query('DELETE FROM file_share_files WHERE code=$1', [del[1]]);
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    return json(res, 500, { error: String(e && e.message || e) });
  }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log('fileshare listening on ' + port));
