/** A small owner page at /admin. It asks for the admin token and keeps it only in this browser tab. */
export const ADMIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gohar AI · Owner</title>
<style>
:root{--ink:#1b1f24;--muted:#5b6470;--line:#e6e8eb;--bg:#fff;--soft:#f6f7f8;--accent:#0E6B4F}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
header{padding:16px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center;flex-wrap:wrap}
h1{font-size:18px;margin:0 12px 0 0}nav button{background:none;border:0;padding:10px 12px;border-radius:8px;cursor:pointer;font:inherit;color:var(--muted)}
nav button.on{background:var(--soft);color:var(--ink);font-weight:600}main{padding:16px;max-width:1100px;margin:auto}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}
th{font-weight:600;color:var(--muted);font-size:13px}.card{border:1px solid var(--line);border-radius:12px;padding:16px;margin:0 0 16px}
.big{font-size:28px;font-weight:700}.muted{color:var(--muted)}button.act{border:1px solid var(--line);background:#fff;border-radius:8px;padding:6px 10px;cursor:pointer;margin:2px}
button.primary{background:var(--accent);color:#fff;border:0;border-radius:8px;padding:10px 14px;cursor:pointer}
input,select,textarea{font:inherit;padding:8px;border:1px solid var(--line);border-radius:8px}textarea{width:100%;min-height:80px}
.ans{white-space:pre-wrap;max-height:160px;overflow:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
</style></head><body>
<header><h1>Gohar AI · Owner</h1>
<nav id="nav"></nav>
<span style="flex:1"></span><input id="tok" type="password" placeholder="Admin token" size="18"><button class="act" onclick="saveTok()">Use</button></header>
<main id="main"><p class="muted">Enter the admin token to start.</p></main>
<script>
const tabs={today:'Today',answers:'Saved answers',reports:'Reports',arl:'ARL check',books:'Books',codes:'Teacher codes',settings:'Settings'};
let tab='today';const $=s=>document.querySelector(s);
const tok=()=>sessionStorage.getItem('t')||'';function saveTok(){sessionStorage.setItem('t',$('#tok').value);$('#tok').value='';show(tab)}
async function api(p,o={}){const r=await fetch(p,{...o,headers:{'authorization':'Bearer '+tok(),'content-type':'application/json'}});if(!r.ok)throw new Error((await r.text()).slice(0,200));return r.json()}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function nav(){$('#nav').innerHTML=Object.entries(tabs).map(([k,v])=>'<button class="'+(k===tab?'on':'')+'" onclick="show(\\''+k+'\\')">'+v+'</button>').join('')}
async function show(t){tab=t;nav();const m=$('#main');m.innerHTML='<p class="muted">Loading…</p>';try{m.innerHTML=await views[t]()}catch(e){m.innerHTML='<p>Could not load: '+esc(e.message)+'</p>'}}
const views={
async today(){const s=await api('/admin/stats?days=14');const days=Object.entries(s.days).sort((a,b)=>b[0].localeCompare(a[0]));
const t=days[0]?.[1]||{free:0,paid:0,steps:{},usd:0};
return '<div class="grid"><div class="card"><div class="muted">Spent today</div><div class="big">$'+s.today_spent_usd.toFixed(3)+'</div><div class="muted">limit $'+s.daily_cap_usd+'</div></div>'+
'<div class="card"><div class="muted">Free answers today</div><div class="big">'+t.free+'</div></div><div class="card"><div class="muted">AI answers today</div><div class="big">'+t.paid+'</div></div>'+
'<div class="card"><div class="muted">ARL mode</div><div class="big">'+esc(s.arl_mode)+'</div></div></div>'+
'<div class="card"><b>Messages by step (last 14 days)</b><table><tr><th>Day</th><th>Small talk</th><th>Page/question</th><th>Saved memory</th><th>Not in book</th><th>Blocked</th><th>AI</th><th>AI follow-up</th><th>Limit</th><th>Spent</th></tr>'+
days.map(([d,v])=>'<tr><td>'+d+'</td>'+['smalltalk','page_question','memory','not_in_book','blocked','model','model_followup','limit_reached'].map(k=>'<td>'+(v.steps[k]||0)+'</td>').join('')+'<td>$'+v.usd.toFixed(3)+'</td></tr>').join('')+'</table></div>'},
async answers(){const r=await api('/admin/answers/top?limit=100');return '<p class="muted">Most-used saved answers. Ask Gohar teachers to check these first.</p><table><tr><th>Uses</th><th>Book</th><th>Question</th><th>Answer</th><th>Status</th><th></th></tr>'+
r.answers.map(a=>'<tr><td>'+a.hits+'</td><td>'+esc(a.book_id)+'<br><span class="muted">'+a.lang+' · '+a.kind+(a.printed_page?' · p'+a.printed_page+' q'+esc(a.question_no):'')+'</span></td><td>'+esc(a.question)+'</td><td class="ans">'+esc(a.answer)+'</td><td>'+a.status+'</td><td>'+btns(a.id)+'</td></tr>').join('')+'</table>'},
async reports(){const r=await api('/admin/reports');if(!r.reports.length)return '<p>No open reports.</p>';return '<table><tr><th>When</th><th>Book</th><th>Question</th><th>Answer</th><th>Reason</th><th></th></tr>'+
r.reports.map(x=>'<tr><td>'+new Date(x.created_at).toLocaleString()+'</td><td>'+esc(x.book_id)+'</td><td>'+esc(x.question)+'</td><td class="ans">'+esc(x.answer)+'</td><td>'+esc(x.reason)+'</td><td>'+(x.answer_id?btns(x.answer_id):'')+'<button class="act" onclick="closeRep('+x.id+')">Close</button></td></tr>').join('')+'</table>'},
async arl(){const s=await api('/admin/stats?days=14');const p=await api('/admin/shadow?limit=30');
return '<div class="card"><b>Measured saving</b><p class="muted">Only calls where both token counts were measured are counted.</p><table><tr><th>Day</th><th>Calls</th><th>OK</th><th>Fallbacks</th><th>Tokens before</th><th>Tokens sent</th><th>Tokens saved</th><th>$ saved</th></tr>'+
s.arl.map(r=>'<tr><td>'+r.day+'</td><td>'+r.calls+'</td><td>'+r.ok+'</td><td>'+r.fallbacks+'</td><td>'+r.original_input_tokens+'</td><td>'+r.sent_input_tokens+'</td><td>'+r.measured_tokens_saved+'</td><td>$'+r.measured_usd_saved.toFixed(4)+'</td></tr>').join('')+'</table></div>'+
'<div class="card"><b>Answer check (shadow mode)</b><p class="muted">Compare: if ARL answers are as good, switch ARL to active in Settings.</p><table><tr><th>Question</th><th>Direct answer</th><th>Through ARL</th></tr>'+
p.pairs.map(x=>'<tr><td>'+esc(x.question)+'</td><td class="ans">'+esc(x.direct_answer)+'</td><td class="ans">'+esc(x.arl_answer)+'</td></tr>').join('')+'</table></div>'},
async books(){const r=await api('/admin/books');return '<table><tr><th>Book</th><th>Pages</th><th>Questions</th><th>Answers made</th><th>Passages (not searchable yet)</th><th>Saved chat answers</th><th></th></tr>'+
r.books.map(b=>'<tr><td><b>'+esc(b.id)+'</b><br><span class="muted">'+esc(b.title_en)+' · v'+b.text_version+'</span></td><td>'+b.pages+'</td><td>'+b.questions+'</td><td>'+b.exercise_answers+'</td><td>'+b.passages+' ('+b.passages_not_embedded+')</td><td>'+b.saved_chat_answers+'</td><td><button class="act" onclick="clearMem(\\''+esc(b.id)+'\\')">Clear saved chat answers</button></td></tr>').join('')+'</table>'},
async codes(){const r=await api('/admin/teacher-codes');return '<div class="card"><b>Add a teacher code</b><p><input id="code" placeholder="Code (6+ letters/numbers)"> <input id="label" placeholder="Label, e.g. Lahore schools"> <input id="exp" type="date"> <button class="primary" onclick="addCode()">Add</button></p><p class="muted">Codes are stored only as a hash. Write the code down; it cannot be shown again.</p></div>'+
'<table><tr><th>Label</th><th>Active</th><th>Ends</th><th>Used</th></tr>'+r.codes.map(c=>'<tr><td>'+esc(c.label)+'</td><td>'+(c.active?'yes':'no')+'</td><td>'+(c.expires_at?new Date(c.expires_at).toLocaleDateString():'-')+'</td><td>'+c.uses+'</td></tr>').join('')+'</table>'+
'<div class="card"><b>Switch off a code</b><p><input id="dcode" placeholder="Code"> <button class="act" onclick="disCode()">Switch off</button></p></div>'},
async settings(){const s=await api('/admin/stats?days=1');return '<div class="card"><b>Daily AI limit (USD)</b><p><input id="cap" type="number" step="0.05" min="0" max="2.95" value="'+s.daily_cap_usd+'"> <button class="primary" onclick="setCfg(\\'daily_cap_usd\\',Number($(\\'#cap\\').value))">Save</button></p><p class="muted">Cannot be set above $2.95.</p></div>'+
'<div class="card"><b>ARL mode</b><p><select id="arl"><option>off</option><option>shadow</option><option>active</option></select> <button class="primary" onclick="setCfg(\\'arl_mode\\',$(\\'#arl\\').value)">Save</button></p></div>'}
};
function btns(id){return '<button class="act" onclick="rev('+id+',\\'approve\\')">Approve</button><button class="act" onclick="rev('+id+',\\'remove\\')">Remove</button>'}
async function rev(id,a){await api('/admin/answers/'+id,{method:'POST',body:JSON.stringify({action:a})});show(tab)}
async function closeRep(id){await api('/admin/reports/'+id+'/close',{method:'POST',body:'{}'});show(tab)}
async function clearMem(id){if(confirm('Clear saved chat answers for '+id+'?')){await api('/admin/books/'+id+'/clear-memory',{method:'POST',body:'{}'});show(tab)}}
async function addCode(){await api('/admin/teacher-codes',{method:'POST',body:JSON.stringify({code:$('#code').value,label:$('#label').value,expiresAt:$('#exp').value||undefined})});show(tab)}
async function disCode(){await api('/admin/teacher-codes/disable',{method:'POST',body:JSON.stringify({code:$('#dcode').value})});show(tab)}
async function setCfg(k,v){await api('/admin/config',{method:'POST',body:JSON.stringify({key:k,value:v})});alert('Saved');show(tab)}
nav();if(tok())show('today');
</script></body></html>`;
