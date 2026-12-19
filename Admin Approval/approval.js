const DB_KEY = 'tindahanpro_clean_db_v1';
const SESSION_KEY = 'tindahanpro_session_v1';

// Utilities: XSS escaping, date formatting, cookies & toasts
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const styles = {
    success: 'bg-emerald-600 text-white', error: 'bg-rose-600 text-white',
    warning: 'bg-amber-500 text-slate-950', info: 'bg-indigo-600 text-white'
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-medium ${styles[type] || styles.info}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0'; el.style.transform = 'translateY(-6px)'; el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

// Storage bridge: reads/writes shared TindahanPro localStorage without clobbering other keys
function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      settings: { storeName: 'My Store', ...(parsed.settings || {}) },
      users: Array.isArray(parsed.users) ? parsed.users : [],
      pendingUsers: Array.isArray(parsed.pendingUsers) ? parsed.pendingUsers : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      __raw: parsed
    };
  } catch {
    return { settings: { storeName: 'My Store' }, users: [], pendingUsers: [], notifications: [], auditLogs: [], __raw: {} };
  }
}

let approvalDb = loadDb();
const sessionId = sessionStorage.getItem(SESSION_KEY);
const currentReviewer = approvalDb.users.find(u => u.id === sessionId && u.active) || null;

function saveDb() {
  const merged = {
    ...(approvalDb.__raw || {}),
    settings: approvalDb.settings, users: approvalDb.users,
    pendingUsers: approvalDb.pendingUsers, notifications: approvalDb.notifications,
    auditLogs: approvalDb.auditLogs
  };
  delete merged.__raw;
  localStorage.setItem(DB_KEY, JSON.stringify(merged))}
