// ===== Imports (Firebase v12.x via CDN) =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, getDoc, getDocs, onSnapshot,
  enableIndexedDbPersistence, writeBatch, query, orderBy
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";

// ===== Helpers =====
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const fmt = n => (Number(n||0)).toLocaleString('en-US');
const toNum = v => { if (v === '' || v === null || v === undefined) return 0; const n = Number(String(v).replace(/[^0-9.-]/g,'')); return isNaN(n) ? 0 : n; };
const qs = (sel, el=document)=>el.querySelector(sel);
const qsa = (sel, el=document)=>Array.from(el.querySelectorAll(sel));
function fillMonthSelect(sel){ if(!sel || sel._filled) return; MONTHS.forEach((m,i)=>{ const o=document.createElement('option'); o.value=i; o.textContent=m; sel.appendChild(o); }); sel._filled=true; }

// Uppercase guards
function enforceUppercase(el){
  if(!el || el.readOnly || el.type !== 'text') return;
  const pos = el.selectionStart; const up  = el.value.toUpperCase();
  if (el.value !== up){ el.value = up; if(typeof pos === 'number') el.setSelectionRange(pos, pos); }
}
document.addEventListener('beforeinput', (e)=>{
  const t = e.target;
  if(!(t instanceof HTMLInputElement)) return;
  if(t.type !== 'text' || t.readOnly) return;
  if(e.data && /[a-z]/.test(e.data)) e.preventDefault();
});
document.addEventListener('input', (e)=>{
  const t = e.target;
  if(t instanceof HTMLInputElement && t.type === 'text' && !t.readOnly){ enforceUppercase(t); }
});
document.addEventListener('paste', (e)=>{
  const t = e.target;
  if(!(t instanceof HTMLInputElement) || t.type !== 'text' || t.readOnly) return;
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData('text').toUpperCase();
  const start = t.selectionStart, end = t.selectionEnd; const v = t.value;
  t.value = v.slice(0,start) + text + v.slice(end); const caret = start + text.length;
  t.setSelectionRange(caret, caret); t.dispatchEvent(new Event('input', {bubbles:true}));
});

// ===== Immediate UI =====
const tbody = qs('#tbody');
const totalsCells = [...qsa('[data-total]')];
const currentMonthSel = qs('#currentMonth'); fillMonthSelect(currentMonthSel);
qsa('[data-sum$="-month"]').forEach(fillMonthSelect); setTimeout(()=> qsa('[data-sum$="-month"]').forEach(fillMonthSelect), 150);

function defaultMember(i){ const months={}; MONTHS.forEach((_,idx)=> months[idx]=0 ); return { sn:i+1, name:'', phone:'', months, fine:0, debt:0 }; }
let members = Array.from({length:100}, (_,i)=> defaultMember(i));
let currentMonthIndex = 0;

function buildRow(i){
  const m = members[i]; const tr = document.createElement('tr');
  tr.innerHTML = `
    <td>${m.sn}</td>
    <td class="name"><input type="text" value="${m.name}" data-i="${i}" data-k="name" placeholder="JINA LA MWANACHAMA" /></td>
    <td class="phone"><input type="text" value="${m.phone}" data-i="${i}" data-k="phone" placeholder="SIMU" /></td>
    ${MONTHS.map((_,idx)=>`<td><input class="mon" type="number" min="0" step="1" value="${toNum(m.months[idx])}" data-i="${i}" data-month="${idx}" placeholder="TSH" /></td>`).join('')}
    <td data-fine="${i}">0</td>
    <td data-debt="${i}">0</td>
    <td class="status" data-status="${i}">-</td>`;
  tbody.appendChild(tr);
}
function calcRow(i){
  const m = members[i]; const paidCur = toNum(m.months[currentMonthIndex]);
  m.fine = paidCur>0 ? 0 : 10000; m.debt = m.fine;
}
function refreshRow(i){
  calcRow(i);
  const fineTd = qs(`[data-fine="${i}"]`); const debtTd = qs(`[data-debt="${i}"]`); const statTd = qs(`[data-status="${i}"]`);
  if(fineTd) fineTd.textContent = fmt(members[i].fine); if(debtTd) debtTd.textContent = fmt(members[i].debt);
  if(statTd){ const status = toNum(members[i].months[currentMonthIndex])>0 ? 'THANKS' : 'UNADAIWA'; statTd.textContent = status + (status==='THANKS' ? ' 💙❤️' : ''); statTd.className = 'status ' + (status==='THANKS'?'thanks':'owed'); }
}
function refreshTotals(){
  const totals = new Array(12).fill(0);
  members.forEach(m=>{ MONTHS.forEach((_,idx)=> totals[idx] += toNum(m.months[idx])); });
  totalsCells.forEach(td=>{ const i = Number(td.getAttribute('data-total')); td.textContent = fmt(totals[i]); });
}
function renderTable(){ tbody.innerHTML=''; members.forEach((_,i)=> buildRow(i)); members.forEach((_,i)=> refreshRow(i)); refreshTotals(); }
renderTable();

// ===== SUMMARY AUTO-CALC =====
const sumEls = {};
function wireSummary(){
  qsa('[data-sum]').forEach(el=> sumEls[el.dataset.sum]=el);
  qsa('[data-sum]').forEach(el=>{
    el.addEventListener('input', computeSummary, {passive:true});
    el.addEventListener('change', computeSummary, {passive:true});
  });
  computeSummary();
}
function computeSummary(){
  const walio = toNum(sumEls['walio-count']?.value);
  const wasio = toNum(sumEls['wasio-count']?.value);
  const kiingilio = toNum(sumEls['kiingilio-tsh']?.value);
  const nyuma = toNum(sumEls['nyuma-tsh']?.value);
  const adhabu = toNum(sumEls['adhabu-tsh']?.value);
  const kiasi = walio * 5000;
  const fedha = wasio * 5000;
  const full = kiasi + kiingilio + nyuma + adhabu;
  if(sumEls['kiasi-tsh']) sumEls['kiasi-tsh'].value = fmt(kiasi);
  if(sumEls['fedha-tsh']) sumEls['fedha-tsh'].value = fmt(fedha);
  if(sumEls['full-tsh']) sumEls['full-tsh'].value = fmt(full);
}
wireSummary();

// Inputs
tbody.addEventListener('input', (e)=>{
  const t = e.target;
  if(t.matches('input[data-k]')){ const i = Number(t.dataset.i); const k = t.dataset.k; members[i][k] = (t.value||'').toUpperCase(); }
  if(t.matches('input[data-month]')){ const i = Number(t.dataset.i); const m = Number(t.dataset.month); members[i].months[m] = toNum(t.value); }
  refreshRow(Number(t.dataset.i||0)); refreshTotals();
});
currentMonthSel.addEventListener('change', ()=>{ currentMonthIndex = Number(currentMonthSel.value||0); members.forEach((_,i)=> refreshRow(i)); });

// ===== Firebase attach =====
const firebaseConfig = {
  apiKey: "AIzaSyBChLyTrCfnmzXiQB9rkhf0A-XP6RIqLDc",
  authDomain: "sawida-family-fund-manag-f1c3c.firebaseapp.com",
  projectId: "sawida-family-fund-manag-f1c3c",
  storageBucket: "sawida-family-fund-manag-f1c3c.firebasestorage.app",
  messagingSenderId: "985120964119",
  appId: "1:985120964119:web:e538e8531ba722fd5b2652",
  measurementId: "G-M72WLD2Z24"
};

const params = new URLSearchParams(location.search);
const groupKey = (params.get('group') || 'SAWIDA_DEFAULT').toUpperCase();
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
enableIndexedDbPersistence(db).catch(()=>{});

const colGroups = collection(db, 'sawida_groups');
const docGroup = doc(colGroups, groupKey);
const colMembers = collection(docGroup, 'members');
const docSummary = doc(docGroup, 'summary', 'v1');

async function saveAll(){
  const batch = writeBatch(db);
  batch.set(docGroup, { currentMonth: currentMonthIndex }, { merge:true });
  for(const m of members){
    batch.set(doc(colMembers, String(m.sn).padStart(3,'0')), m, { merge:true });
  }
  const sum = {}; Object.keys(sumEls).forEach(k => sum[k] = sumEls[k].value);
  // Recompute numerics on write
  const walio = toNum(sum['walio-count']); const wasio = toNum(sum['wasio-count']);
  const kiingilio = toNum(sum['kiingilio-tsh']); const nyuma = toNum(sum['nyuma-tsh']); const adhabu = toNum(sum['adhabu-tsh']);
  sum['kiasi-tsh'] = String(fmt(walio*5000));
  sum['fedha-tsh'] = String(fmt(wasio*5000));
  sum['full-tsh'] = String(fmt((walio*5000)+kiingilio+nyuma+adhabu));
  batch.set(docSummary, sum, { merge:true });
  await batch.commit();
}
qs('#saveAll').addEventListener('click', async ()=>{
  const btn = qs('#saveAll');
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = 'SAVING...';
  try{
    await saveAll();
    btn.textContent = 'DATA SAVED — THANKS';
  }catch(e){
    alert('Imeshindikana kuandika Firestore: ' + (e && e.message ? e.message : e));
    btn.textContent = old;
  }finally{
    setTimeout(()=>{ btn.disabled=false; btn.textContent = old; }, 1800);
  }
});

// Auth + load + live sync
signInAnonymously(auth).catch(()=>{});
onAuthStateChanged(auth, async (user)=>{
  if(!user) return;
  try{
    const g = await getDoc(docGroup);
    if(!g.exists()){
      const batch = writeBatch(db);
      batch.set(docGroup, { currentMonth: 0, createdAt: Date.now(), title: 'SAWIDA GROUP' });
      for(let i=1;i<=100;i++){
        batch.set(doc(colMembers, String(i).padStart(3,'0')), {
          sn:i, name:'', phone:'',
          months:Object.fromEntries(MONTHS.map((_,idx)=>[idx,0])),
          fine:0, debt:0
        });
      }
      batch.set(docSummary, {});
      await batch.commit();
    }
    const gs = await getDoc(docGroup);
    if(gs.exists()){ currentMonthIndex = Number(gs.data().currentMonth||0); currentMonthSel.value = currentMonthIndex; members.forEach((_,i)=> refreshRow(i)); }

    const ms = await getDocs(query(colMembers, orderBy('sn')));
    const arr=[]; ms.forEach(d=>arr.push(d.data())); if(arr.length>0){ members = arr; renderTable(); }

    const ds = await getDoc(docSummary);
    if(ds.exists()){ const data=ds.data(); Object.keys(sumEls).forEach(k=>{ if(data[k]!==undefined) sumEls[k].value = data[k]; }); computeSummary(); }

    onSnapshot(docGroup, (g)=>{ if(g.exists()){ const cm = Number(g.data().currentMonth||0); if(cm!==currentMonthIndex){ currentMonthIndex = cm; currentMonthSel.value = cm; members.forEach((_,i)=> refreshRow(i)); } } });
    onSnapshot(colMembers, ()=>{ getDocs(query(colMembers, orderBy('sn'))).then(s=>{ const a=[]; s.forEach(d=>a.push(d.data())); members=a; renderTable(); }); });
    onSnapshot(docSummary, (d)=>{ if(d.exists()){ const data=d.data(); Object.keys(sumEls).forEach(k=>{ if(data[k]!==undefined) sumEls[k].value = data[k]; }); computeSummary(); } });
  }catch(e){ console.warn('Firestore load error:', e); }
});
