'use strict';
/* Client-side only: files never leave this tab. Libraries via CDN in index.html. */
const $=id=>document.getElementById(id);
const MAX_FILE=25*1024*1024, MAX_FILES=100, MAX_ZIP_TOTAL=200*1024*1024;
let candidates=JSON.parse(localStorage.getItem('rde-candidates')||'[]');
const themeSel=$('theme');
themeSel.value=localStorage.getItem('rde-theme')||'default';
applyTheme();
themeSel.onchange=()=>{localStorage.setItem('rde-theme',themeSel.value);applyTheme();};
function applyTheme(){document.documentElement.dataset.theme=themeSel.value;}
function status(t){$('status').textContent=t;}
function save(){localStorage.setItem('rde-candidates',JSON.stringify(candidates));}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

if(window.pdfjsLib)pdfjsLib.GlobalWorkerOptions.workerSrc=
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

async function pdfText(buf){
  if(!window.pdfjsLib)throw new Error('PDF library failed to load (check connection)');
  const pdf=await pdfjsLib.getDocument({data:buf}).promise;
  if(pdf.numPages>50)throw new Error('PDF over 50 pages');
  let out='';
  for(let i=1;i<=pdf.numPages;i++){
    const tc=await (await pdf.getPage(i)).getTextContent();
    let line='',lastY=null;
    for(const it of tc.items){
      const y=Math.round(it.transform[5]);
      if(lastY!==null&&Math.abs(y-lastY)>2){out+=line+'\n';line='';}
      line+=it.str+' ';lastY=y;
    }
    out+=line+'\n';
  }
  if(out.replace(/\s/g,'').length<20)throw new Error('No text in PDF — try JPG/PNG screenshot for OCR');
  return out;
}
async function ocr(blob){
  if(!window.Tesseract)throw new Error('OCR library failed to load (check connection)');
  status('OCR running in your browser…');
  const {data}=await Tesseract.recognize(blob,'eng');
  return data.text;
}
function rtfText(t){return t.replace(/\\par[d]?\b/g,'\n').replace(/\{\\[^{}]*\}/g,' ')
  .replace(/\\[a-z]+-?\d*\s?/gi,'').replace(/[{}]/g,'');}
async function fileText(file){
  const name=file.name.toLowerCase();
  if(file.size>MAX_FILE)throw new Error('over 25 MB');
  if(name.endsWith('.pdf'))return pdfText(await file.arrayBuffer());
  if(name.endsWith('.docx')){
    if(!window.mammoth)throw new Error('DOCX library failed to load');
    return (await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()})).value;
  }
  if(/\.(jpe?g|png|webp)$/.test(name))return ocr(file);
  if(name.endsWith('.rtf'))return rtfText(await file.text());
  if(/\.(txt|md|csv)$/.test(name))return file.text();
  throw new Error('unsupported type (PDF/DOCX/TXT/RTF/JPG/PNG/WebP/ZIP)');
}
async function expand(file){
  if(!file.name.toLowerCase().endsWith('.zip'))return[file];
  if(!window.JSZip)throw new Error('ZIP library failed to load');
  const zip=await JSZip.loadAsync(await file.arrayBuffer());
  const out=[];let total=0;
  for(const e of Object.values(zip.files)){
    if(e.dir||out.length>=MAX_FILES)continue;
    if(/(^|\/)\.\.(\/|$)|^[a-z]:/i.test(e.name))continue; // traversal guard
    const blob=await e.async('blob'); total+=blob.size;
    if(total>MAX_ZIP_TOTAL)throw new Error('ZIP expands over 200 MB');
    out.push(new File([blob],e.name.split('/').pop()));
  }
  return out;
}
function addCandidate(c){
  const key=(c.email||c.phone||'').toLowerCase();
  const i=key?candidates.findIndex(x=>(x.email||x.phone||'').toLowerCase()===key):-1;
  if(i>=0)candidates[i]={...candidates[i],...Object.fromEntries(Object.entries(c).filter(([,v])=>v&&(!Array.isArray(v)||v.length)))};
  else candidates.push({id:Date.now()+Math.random(),...c});
}
async function handle(files){
  const list=[...files].slice(0,MAX_FILES);let ok=0,fail=[];
  for(const f of list){
    try{for(const inner of await expand(f)){
      status('Extracting '+inner.name+'…');
      addCandidate(ResumeParser.parseText(await fileText(inner),inner.name));ok++;
    }}catch(e){fail.push(f.name+': '+e.message);}
  }
  save();render();
  status(`Done: ${ok} CV(s) extracted locally.`+(fail.length?' Failed: '+fail.join('; '):''));
}
const drop=$('drop');
drop.onclick=()=>$('files').click();
drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')$('files').click();};
$('files').onchange=e=>handle(e.target.files);
['dragover','dragenter'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('over');}));
['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('over');}));
drop.addEventListener('drop',e=>handle(e.dataTransfer.files));
$('pasteBtn').onclick=()=>{const t=$('paste').value.trim();if(!t)return;
  addCandidate(ResumeParser.parseText(t,''));save();render();status('Extracted pasted CV locally.');};

function visible(){
  const q=$('search').value.toLowerCase(),b=$('bucketFilter').value;
  return candidates.filter(c=>(!b||c.bucket===b)&&
    (!q||JSON.stringify(c).toLowerCase().includes(q)));
}
function render(){
  const buckets=[...new Set(candidates.map(c=>c.bucket))].sort();
  const cur=$('bucketFilter').value;
  $('bucketFilter').innerHTML='<option value="">All buckets</option>'+
    buckets.map(b=>`<option ${b===cur?'selected':''}>${esc(b)}</option>`).join('');
  $('buckets').innerHTML=buckets.map(b=>
    `<button class="chip" data-b="${esc(b)}">${esc(b)} (${candidates.filter(c=>c.bucket===b).length})</button>`).join('');
  document.querySelectorAll('.chip').forEach(ch=>ch.onclick=()=>{$('bucketFilter').value=ch.dataset.b;render();});
  const rows=visible();
  $('rows').innerHTML=rows.map(c=>`<tr data-id="${c.id}">
    <td><input type="checkbox" class="sel"></td>
    ${['name','email','phone','applied_post','bucket'].map(f=>
      `<td><input data-f="${f}" value="${esc(c[f])}"></td>`).join('')}
    <td>${esc((c.skills||[]).join(', '))}</td><td>${esc(c.experience_years)}</td>
    <td>${esc(c.location)}</td><td>${esc(c.source_file)}</td>
    <td><button class="danger del">Delete</button></td></tr>`).join('');
  document.querySelectorAll('#rows input[data-f]').forEach(inp=>inp.onchange=()=>{
    const c=candidates.find(x=>String(x.id)===inp.closest('tr').dataset.id);
    c[inp.dataset.f]=inp.value;save();render();});
  document.querySelectorAll('.del').forEach(btn=>btn.onclick=()=>{
    candidates=candidates.filter(x=>String(x.id)!==btn.closest('tr').dataset.id);save();render();});
  $('count').textContent=`${rows.length} of ${candidates.length} candidate(s) — stored only in this browser.`;
}
$('search').oninput=render;$('bucketFilter').onchange=render;
$('all').onchange=e=>document.querySelectorAll('.sel').forEach(s=>s.checked=e.target.checked);
$('deleteSelBtn').onclick=()=>{
  const ids=new Set([...document.querySelectorAll('.sel:checked')].map(s=>s.closest('tr').dataset.id));
  if(!ids.size||!confirm(`Delete ${ids.size} candidate(s)?`))return;
  candidates=candidates.filter(c=>!ids.has(String(c.id)));save();render();};
$('clearBtn').onclick=()=>{if(confirm('Clear ALL candidates from this browser?')){
  candidates=[];save();render();status('Cleared.');}};
function exportRows(){return visible().map(c=>({Name:c.name,Email:c.email,Phone:c.phone,
  'Applied Post':c.applied_post,Bucket:c.bucket,Skills:(c.skills||[]).join(', '),
  'Experience (years)':c.experience_years,Location:c.location,LinkedIn:c.linkedin,File:c.source_file}));}
function download(blob,name){const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
$('csvBtn').onclick=()=>{
  const rows=exportRows();if(!rows.length)return status('Nothing to export.');
  const head=Object.keys(rows[0]);
  const csv=[head.join(',')].concat(rows.map(r=>head.map(h=>
    '"'+String(r[h]??'').replace(/"/g,'""')+'"').join(','))).join('\n');
  download(new Blob(['\ufeff'+csv],{type:'text/csv'}),'candidates.csv');};
$('xlsxBtn').onclick=()=>{
  const rows=exportRows();if(!rows.length)return status('Nothing to export.');
  if(!window.XLSX)return status('Excel library failed to load — use CSV.');
  const wb=XLSX.utils.book_new();
  for(const b of [...new Set(rows.map(r=>r.Bucket))])
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows.filter(r=>r.Bucket===b)),
      b.slice(0,31).replace(/[\\/?*[\]:]/g,' '));
  XLSX.writeFile(wb,'candidates.xlsx');};
render();
