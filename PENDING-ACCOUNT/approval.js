(() => {
  'use strict';
  const KEY = 'tindahanpro_clean_db_v1';
  const SESSION = 'tindahanpro_session_v1';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = v => v ? new Date(v).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'}) : '—';
  function read() {
    let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
    return { ...d, users:Array.isArray(d.users)?d.users:[], pendingUsers:Array.isArray(d.pendingUsers)?d.pendingUsers:[], approvalHistory:Array.isArray(d.approvalHistory)?d.approvalHistory:[], auditLogs:Array.isArray(d.auditLogs)?d.auditLogs:[], notifications:Array.isArray(d.notifications)?d.notifications:[] };
  }
  let db = read();
  const actorId = sessionStorage.getItem(SESSION);
  const actor = db.users.find(u => u.id === actorId && u.active);
  const canReview = actor && ['owner','admin','manager'].includes(actor.role);
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function toast(message, type='success') {
    const box=$('toastContainer'); if(!box) return;
    const el=document.createElement('div'); el.className=`px-4 py-3 rounded-xl shadow text-xs font-semibold text-white ${type==='error'?'bg-rose-600':'bg-emerald-600'}`; el.textContent=message; box.appendChild(el); setTimeout(()=>el.remove(),3200);
  }
  function render() {
    db=read();
    $('storeSubtitle').textContent = canReview ? `Signed in as ${actor.name} (${actor.role})` : 'Sign in as an Owner or Admin to review requests.';
    $('gateNotice').classList.toggle('hidden', !!canReview);
    $('pendingCount').textContent = db.pendingUsers.length;
    $('pendingList').innerHTML = db.pendingUsers.length ? db.pendingUsers.map(r=>`
      <article class="approval-request-row">
        <div class="min-w-0"><div class="font-bold text-sm">${esc(r.name)}</div><div class="text-xs text-slate-500">${esc(r.email)} · ${esc(r.role||'cashier')}</div><div class="text-[11px] text-slate-400">${date(r.createdAt)}</div></div>
        <div class="flex gap-2 shrink-0">${canReview?`<button class="approval-btn approval-btn--approve" onclick="window.approvalCenter.review('${esc(r.id)}','approve')">Approve</button><button class="approval-btn approval-btn--deny" onclick="window.approvalCenter.review('${esc(r.id)}','deny')">Deny</button>`:'<span class="status-pill status-pill--pending">Awaiting reviewer</span>'}</div>
      </article>`).join('') : '<div class="approval-empty">No pending account requests.</div>';
    $('historyList').innerHTML = db.approvalHistory.length ? db.approvalHistory.slice(0,30).map(h=>`<div class="py-3 flex flex-wrap justify-between gap-2"><div><strong>${esc(h.name)}</strong><div class="text-slate-500">${esc(h.email)} · Reviewed by ${esc(h.reviewedBy)}</div></div><div class="text-right"><span class="status-pill status-pill--${h.status==='approved'?'approved':'denied'}">${esc(h.status)}</span><div class="text-slate-400 mt-1">${date(h.reviewedAt)}</div></div></div>`).join('') : '<div class="approval-empty">No decisions recorded yet.</div>';
  }
  function review(id, decision) {
    db=read();
    const reviewer=db.users.find(u=>u.id===sessionStorage.getItem(SESSION)&&u.active);
    if(!reviewer || !['owner','admin','manager'].includes(reviewer.role)) return toast('Owner/Admin access is required.','error');
    const i=db.pendingUsers.findIndex(r=>r.id===id); if(i<0) return toast('Request no longer exists.','error');
    const req=db.pendingUsers[i];
    if(decision==='approve') {
      if(db.users.some(u=>String(u.email).toLowerCase()===String(req.email).toLowerCase())) return toast('Email already belongs to an account.','error');
      const role=req.role==='admin'?'admin':'cashier';
      db.users.push({id:'u_'+Date.now(),name:req.name,email:req.email,password:req.password,role,active:true,createdAt:new Date().toISOString(),createdBy:reviewer.id});
    }
    const status=decision==='approve'?'approved':'denied';
    db.approvalHistory.unshift({id:req.id,name:req.name,email:req.email,role:req.role||'cashier',status,reviewedBy:reviewer.name,reviewedAt:new Date().toISOString()});
    db.pendingUsers.splice(i,1);
    db.auditLogs.unshift({id:'al_'+Date.now(),user:reviewer.name,actorId:reviewer.id,role:reviewer.role,action:`Account Request ${status.toUpperCase()}`,details:req.email,timestamp:new Date().toISOString()});
    db.notifications.unshift({id:'n_'+Date.now(),type:'approval',title:`Account request ${status}`,message:`${req.email} was ${status} by ${reviewer.name}.`,date:new Date().toISOString(),read:false});
    save(); toast(`Request ${status}.`); render();
  }
  function exportQueue() {
    const blob=new Blob([JSON.stringify({pendingUsers:db.pendingUsers,approvalHistory:db.approvalHistory},null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='tindahanpro-approval-queue.json';a.click();URL.revokeObjectURL(a.href);
  }
  async function importQueue(file) {
    if(!file)return;
    try { const x=JSON.parse(await file.text()); if(!Array.isArray(x.pendingUsers))throw new Error('Invalid file: pendingUsers array is required.');
      db=read(); const known=new Set(db.pendingUsers.map(r=>r.id)); db.pendingUsers.push(...x.pendingUsers.filter(r=>r&&r.id&&!known.has(r.id))); if(Array.isArray(x.approvalHistory))db.approvalHistory=x.approvalHistory.concat(db.approvalHistory);save();render();toast('Approval queue imported.');
    } catch(e){toast(e.message||'Could not import JSON.','error');}
  }
  window.approvalCenter={review,exportQueue,importQueue};
  window.exportApprovalRequests=exportQueue;
  window.importApprovalRequestsFile=importQueue;
  render();
})();
