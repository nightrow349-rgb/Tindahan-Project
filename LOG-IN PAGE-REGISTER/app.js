/* ============================================================================
   TINDAHANPRO — RESPONSIVE STORE INVENTORY & POS ENGINE
============================================================================ */

const DB_KEY = 'tindahanpro_clean_db_v1';
const SESSION_KEY = 'tindahanpro_session_v1';
const COOKIE_KEY = 'tindahanpro_cookie_consent_v1';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function getEmptyDatabase() {
  return {
    settings: {
      storeName: 'My Store',
      address: '',
      contact: '',
      currency: '₱',
      taxRate: 12,
      taxEnabled: false,
      lowStockThreshold: 5,
      allowNegativeStock: false,
      receiptFooter: 'Thank you for shopping with us!',
      paymentMethods: ['Cash', 'GCash', 'Maya', 'Card'],
      ownerPin: '1234',
      privacyPreferences: {
        essentialStorage: true,
        functionalPreferences: true,
        localAnalytics: true
      }
    },
    users: [],
    pendingUsers: [],
    approvalHistory: [],
    registrationHistory: [],
    loginAttempts: {},
    securityAlerts: [],
    categories: [],
    suppliers: [],
    products: [],
    sales: [],
    stockMovements: [],
    purchases: [],
    expenses: [],
    notifications: [],
    auditLogs: []
  };
}

let db = loadDatabase();
let currentUser = null;
let activePage = 'dashboard';
let authMode = 'login';
let posCart = [];
let posDiscount = 0;
let posCategoryFilter = 'all';
let posSearchQuery = '';
let productFilters = { search: '', category: 'all' };

function updateLocalPresence() {
  if (!currentUser) return;
  const key = 'tindahanpro_presence_v1';
  let presence = {};
  try { presence = JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) {}
  presence[currentUser.id] = { lastSeen: Date.now(), name: currentUser.name, role: currentUser.role };
  localStorage.setItem(key, JSON.stringify(presence));
}
window.addEventListener('storage', (event) => { if (event.key === 'tindahanpro_presence_v1' && activePage === 'users') renderView(false); });
setInterval(updateLocalPresence, 15000);


function loadDatabase() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const empty = getEmptyDatabase();
      localStorage.setItem(DB_KEY, JSON.stringify(empty));
      return empty;
    }
    const parsed = JSON.parse(raw);
    return {
      ...getEmptyDatabase(),
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      pendingUsers: Array.isArray(parsed.pendingUsers) ? parsed.pendingUsers : [],
      approvalHistory: Array.isArray(parsed.approvalHistory) ? parsed.approvalHistory : [],
      registrationHistory: Array.isArray(parsed.registrationHistory) ? parsed.registrationHistory : [],
      loginAttempts: parsed.loginAttempts && typeof parsed.loginAttempts === 'object' ? parsed.loginAttempts : {},
      securityAlerts: Array.isArray(parsed.securityAlerts) ? parsed.securityAlerts : [],
      settings: { ...getEmptyDatabase().settings, ...(parsed.settings || {}) }
    };
  } catch (err) {
    return getEmptyDatabase();
  }
}

function saveDatabase() {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  updateNotificationBadge();
}

function logAudit(action, details) {
  if (!db.settings.privacyPreferences?.localAnalytics) return;
  db.auditLogs.unshift({
    id: 'al_' + Date.now() + Math.random().toString(36).slice(2, 5),
    user: currentUser ? currentUser.name : 'System',
    role: currentUser ? currentUser.role : 'guest',
    action,
    details,
    timestamp: new Date().toISOString()
  });
}

function addNotification(type, title, message) {
  db.notifications.unshift({
    id: 'n_' + Date.now() + Math.random().toString(36).slice(2, 5),
    type,
    title,
    message,
    date: new Date().toISOString(),
    read: false
  });
  updateNotificationBadge();
}

function fmtMoney(amount) {
  const num = Number(amount || 0);
  return `${escapeHtml(db.settings.currency)}${num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/* ============================================================================
   TRANSITION ENGINE
============================================================================ */
function runTopProgress() {
  const bar = document.getElementById('topLoaderBar');
  const wrap = document.getElementById('topLoader');
  if (!bar || !wrap) return;

  wrap.classList.remove('opacity-0');
  bar.style.width = '40%';
  setTimeout(() => { bar.style.width = '85%'; }, 80);
  setTimeout(() => {
    bar.style.width = '100%';
    setTimeout(() => {
      wrap.classList.add('opacity-0');
      setTimeout(() => { bar.style.width = '0%'; }, 200);
    }, 150);
  }, 200);
}

function showSmoothModal(title, htmlContent, widthClass = 'max-w-lg') {
  const backdrop = document.getElementById('modalBackdrop');
  const box = document.getElementById('modalBox');
  if (!backdrop || !box) return;

  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = htmlContent;

  box.className = `bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full ${widthClass} overflow-hidden my-auto modal-enter`;
  backdrop.classList.remove('hidden', 'opacity-0');
  renderIcons();
}

function hideSmoothModal() {
  const backdrop = document.getElementById('modalBackdrop');
  const box = document.getElementById('modalBox');
  if (!backdrop || !box || backdrop.classList.contains('hidden')) return;

  box.classList.remove('modal-enter');
  box.classList.add('modal-exit');
  backdrop.classList.add('opacity-0');

  setTimeout(() => {
    backdrop.classList.add('hidden');
    backdrop.classList.remove('opacity-0');
    box.classList.remove('modal-exit');
  }, 180);
}

function runNumberRollup() {
  document.querySelectorAll('[data-countup]').forEach(el => {
    const endVal = parseFloat(el.dataset.countup) || 0;
    const isMoney = el.dataset.money === 'true';
    const duration = 500;
    const start = performance.now();

    function frame(now) {
      const t = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const val = endVal * ease;
      el.textContent = isMoney ? fmtMoney(val) : Math.round(val).toLocaleString();
      if (t < 1) requestAnimationFrame(frame);
      else el.textContent = isMoney ? fmtMoney(endVal) : Math.round(endVal).toLocaleString();
    }
    requestAnimationFrame(frame);
  });
}

function switchPage(pageName) {
  if (!currentUser) { showLoginScreen(); return; }
  if (!canAccess(pageName)) { showToast(`Restricted for ${currentUser.role}.`, 'error'); return; }
  runTopProgress();
  activePage = pageName;
  toggleMobileSidebar(false);
  renderSidebar();
  renderView(true);
}

function navigate(pageName) {
  switchPage(pageName);
}

function renderView(withAnimation = true) {
  if (!currentUser) return;
  const main = document.getElementById('mainContent');
  if (!main) return;
  switch (activePage) {
    case 'dashboard': renderDashboard(main, withAnimation); break;
    case 'pos': renderPOS(main, withAnimation); break;
    case 'products': renderProducts(main, withAnimation); break;
    case 'categories': renderCategories(main, withAnimation); break;
    case 'inventory': renderInventory(main, withAnimation); break;
    case 'suppliers': renderSuppliers(main, withAnimation); break;
    case 'expenses': renderExpenses(main, withAnimation); break;
    case 'reports': renderReports(main, withAnimation); break;
    case 'notifications': renderNotifications(main, withAnimation); break;
    case 'users': renderUsers(main, withAnimation); break;
    case 'settings': renderSettings(main, withAnimation); break;
    default: renderDashboard(main, withAnimation);
  }
  renderIcons();
  if (withAnimation) runNumberRollup();
}

function showLoadingTransition(text = 'Loading workspace...', duration = 450, callback = null) {
  const overlay = document.getElementById('loadingOverlay');
  const label = document.getElementById('loadingOverlayText');
  if (!overlay || !label) {
    if (callback) callback();
    return;
  }
  label.textContent = text;
  overlay.classList.remove('hidden');
  renderIcons();
  setTimeout(() => {
    overlay.classList.add('hidden');
    if (callback) callback();
  }, duration);
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const styles = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    warning: 'bg-amber-500 text-slate-950',
    info: 'bg-indigo-600 text-white'
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-medium item-enter ${styles[type] || styles.info}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

/* ============================================================================
   LOGIN, SIGN-UP & AUTHENTICATION
============================================================================ */
function setAuthMode(mode) {
  authMode = mode === 'signup' ? 'signup' : 'login';

  const tabLogin = document.getElementById('tabLoginBtn');
  const tabSignup = document.getElementById('tabSignupBtn');
  const nameGroup = document.getElementById('signupNameGroup');
  const confirmGroup = document.getElementById('signupConfirmGroup');
  const roleGroup = document.getElementById('signupRoleGroup');
  const isFirstAccount = db.users.length === 0 && db.pendingUsers.length === 0;
  const submitBtn = document.getElementById('authSubmitBtn');
  const switchHint = document.getElementById('authSwitchHint');
  const errEl = document.getElementById('loginErrorMsg');

  if (errEl) errEl.classList.add('hidden');

  const activeCls = 'btn-press py-2 rounded-lg text-xs font-bold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm';
  const inactiveCls = 'btn-press py-2 rounded-lg text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200';

  if (authMode === 'signup') {
    if (tabSignup) tabSignup.className = activeCls;
    if (tabLogin) tabLogin.className = inactiveCls;
    if (nameGroup) nameGroup.classList.remove('hidden');
    if (confirmGroup) confirmGroup.classList.remove('hidden');
    if (roleGroup) roleGroup.classList.toggle('hidden', isFirstAccount);
    if (submitBtn) {
      submitBtn.innerHTML = db.users.length === 0 && db.pendingUsers.length === 0
        ? `<i data-lucide="user-plus" class="w-4 h-4"></i> Create Owner Account`
        : `<i data-lucide="user-plus" class="w-4 h-4"></i> Create Account`;
    }
    if (switchHint) {
      switchHint.innerHTML = `Already have an account? <button type="button" onclick="setAuthMode('login')" class="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Sign In</button>`;
    }
  } else {
    if (tabLogin) tabLogin.className = activeCls;
    if (tabSignup) tabSignup.className = inactiveCls;
    if (nameGroup) nameGroup.classList.add('hidden');
    if (confirmGroup) confirmGroup.classList.add('hidden');
    if (roleGroup) roleGroup.classList.add('hidden');
    if (submitBtn) submitBtn.innerHTML = `<i data-lucide="log-in" class="w-4 h-4"></i> Sign In`;
    if (switchHint) {
      switchHint.innerHTML = `Don't have an account? <button type="button" onclick="setAuthMode('signup')" class="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Create one</button>`;
    }
  }

  renderIcons();
}

function toggleLoginPasswordVisibility() {
  const input = document.getElementById('loginPass');
  const label = document.getElementById('loginEyeLabel');
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  if (label) label.textContent = isHidden ? 'Hide Password' : 'Show Password';
}

function recordAuthAttempt(email, success) {
  const key = String(email || '').trim().toLowerCase();
  const now = Date.now();
  db.loginAttempts = db.loginAttempts || {};
  const entry = db.loginAttempts[key] || { email:key, count:0, lockedUntil:0, lastAttemptAt:null };
  if (success) {
    db.loginAttempts[key] = { email:key, count:0, lockedUntil:0, lastAttemptAt:new Date(now).toISOString() };
    return;
  }
  entry.count += 1; entry.lastAttemptAt = new Date(now).toISOString();
  if (entry.count >= 5) {
    entry.lockedUntil = now + 15 * 60 * 1000;
    db.securityAlerts = db.securityAlerts || [];
    db.securityAlerts.unshift({ id:'sec_'+now, severity:'high', message:`Account temporarily locked after ${entry.count} failed login attempts: ${key}`, meta:{email:key,lockedUntil:new Date(entry.lockedUntil).toISOString()}, resolved:false, timestamp:new Date(now).toISOString() });
    entry.count = 0;
  }
  db.loginAttempts[key] = entry;
  db.auditLogs.unshift({ id:'al_'+now, user:'System', role:'system', action:'Failed Login', details:`Failed login attempt for ${key}`, timestamp:new Date(now).toISOString() });
}

function triggerInvalidLoginFeedback(msg = 'Invalid email/username or password.') {
  const card = document.getElementById('loginCard');
  const passInput = document.getElementById('loginPass');
  const errEl = document.getElementById('loginErrorMsg');

  if (navigator.vibrate) navigator.vibrate([85, 45, 85]);

  if (errEl) {
    const span = errEl.querySelector('span');
    if (span) span.textContent = msg;
    errEl.classList.remove('hidden');
  }
  if (passInput) passInput.classList.add('border-rose-500', 'ring-2', 'ring-rose-500/30');

  if (card) {
    card.classList.remove('shake-error');
    void card.offsetWidth;
    card.classList.add('shake-error');
  }

  setTimeout(() => {
    if (passInput) passInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-500/30');
  }, 1800);
}

function showLoginScreen() {
  const shell = document.getElementById('appShell');
  const screen = document.getElementById('loginScreen');
  const storeName = document.getElementById('loginStoreName');
  if (shell) shell.classList.add('hidden');
  if (storeName) storeName.textContent = db.settings.storeName || 'TindahanPro Store';
  setAuthMode(db.users.length === 0 ? 'signup' : 'login');
  if (screen) screen.classList.remove('hidden');
  renderIcons();
}

const loginFormEl = document.getElementById('loginForm');
if (loginFormEl) {
  loginFormEl.addEventListener('submit', function(e) {
    e.preventDefault();
    const userInput = document.getElementById('loginUser').value.trim();
    const passInput = document.getElementById('loginPass').value;

    if (!userInput || !passInput) {
      triggerInvalidLoginFeedback('Please enter both username/email and password.');
      return;
    }

    if (authMode === 'signup') {
      const fullName = document.getElementById('signupName').value.trim();
      const confirmPass = document.getElementById('signupConfirmPass').value;

      if (passInput.length < 4) {
        triggerInvalidLoginFeedback('Password must be at least 4 characters.');
        return;
      }
      if (passInput !== confirmPass) {
        triggerInvalidLoginFeedback('Passwords do not match.');
        return;
      }
      const duplicate = db.users.some(
        u => u.email.toLowerCase() === userInput.toLowerCase() || u.name.toLowerCase() === userInput.toLowerCase()
      );
      if (duplicate) {
        triggerInvalidLoginFeedback('An account with that email/username already exists.');
        return;
      }

      const isFirstUser = db.users.length === 0 && db.pendingUsers.length === 0;
      const applicantName = fullName || (userInput.includes('@') ? userInput.split('@')[0] : userInput);
      if (!isFirstUser) {
        if (db.pendingUsers.some(u => String(u.email).toLowerCase() === userInput.toLowerCase())) {
          triggerInvalidLoginFeedback('A request for this email is already pending.');
          return;
        }
        db.pendingUsers.unshift({
          id: 'req_' + Date.now(),
          name: applicantName,
          email: userInput.toLowerCase(),
          password: passInput,
          role: document.getElementById('signupRole')?.value === 'admin' ? 'admin' : 'cashier',
          createdAt: new Date().toISOString(),
          status: 'pending'
        });
        db.notifications.unshift({ id: 'n_' + Date.now(), type: 'approval', title: 'New account request', message: `${applicantName} requested an ${document.getElementById('signupRole')?.value === 'admin' ? 'admin' : 'cashier'} account.`, date: new Date().toISOString(), read: false });
        saveDatabase();
        document.getElementById('loginForm').reset();
        setAuthMode('login');
        triggerInvalidLoginFeedback('Request submitted. An Owner/Admin must approve your account before sign-in.');
        return;
      }
      const newUser = {
        id: 'u_' + Date.now(),
        name: applicantName,
        email: userInput.toLowerCase(),
        password: passInput,
        role: 'owner',
        active: true,
        permissions: { manageAdmins:true, manageCashiers:true, approveRequests:true, viewLogs:true, viewReports:true, manageSettings:true, viewAlerts:true, processSales:true }
      };
      db.users.push(newUser);
      db.settings.ownerPin = passInput;
      currentUser = newUser;
      sessionStorage.setItem(SESSION_KEY, newUser.id);
      logAudit('Account Created', `Registered owner: ${newUser.email}`);
      saveDatabase();
      document.getElementById('loginScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      activePage = 'dashboard';
      showLoadingTransition('Setting up your store...', 450, () => {
        renderSidebar();
        renderView(true);
        showToast('Owner account created! Welcome.');
      });
      return;
    }

    const lockEntry = db.loginAttempts?.[String(userInput).trim().toLowerCase()];
    if (lockEntry?.lockedUntil && lockEntry.lockedUntil > Date.now()) {
      triggerInvalidLoginFeedback('Too many failed attempts. Account temporarily locked for 15 minutes.');
      return;
    }
    const found = db.users.find(u =>
      u.active &&
      (u.email.toLowerCase() === userInput.toLowerCase() || u.name.toLowerCase() === userInput.toLowerCase()) &&
      u.password === passInput
    );

    if (!found) {
      recordAuthAttempt(userInput, false);
      saveDatabase();
      const attempt = db.loginAttempts[String(userInput).trim().toLowerCase()];
      if (attempt?.lockedUntil && attempt.lockedUntil > Date.now()) {
        triggerInvalidLoginFeedback('Too many failed attempts. Account temporarily locked for 15 minutes.');
      } else {
        triggerInvalidLoginFeedback('Invalid email/username or password. Try again.');
      }
      return;
    }
    recordAuthAttempt(userInput, true);
    currentUser = found;
    updateLocalPresence();
    sessionStorage.setItem(SESSION_KEY, found.id);
    logAudit('User Login', `Signed in as ${found.name} (${found.role})`);
    saveDatabase();
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    activePage = currentUser.role === 'cashier' ? 'pos' : 'dashboard';

    showLoadingTransition(`Welcome back, ${found.name}...`, 400, () => {
      renderSidebar();
      renderView(true);
    });
  });
}

function logoutUser() {
  if (currentUser) { try { const p=JSON.parse(localStorage.getItem('tindahanpro_presence_v1')||'{}'); delete p[currentUser.id]; localStorage.setItem('tindahanpro_presence_v1',JSON.stringify(p)); } catch (_) {} }
  currentUser = null;
  sessionStorage.removeItem(SESSION_KEY);
  document.getElementById('loginUser').value = '';
  document.getElementById('loginPass').value = '';
  const confirmEl = document.getElementById('signupConfirmPass');
  const nameEl = document.getElementById('signupName');
  if (confirmEl) confirmEl.value = '';
  if (nameEl) nameEl.value = '';
  document.getElementById('loginPass').type = 'password';
  const eyeLabel = document.getElementById('loginEyeLabel');
  if (eyeLabel) eyeLabel.textContent = 'Show Password';
  showLoginScreen();
}

/* ============================================================================
   PRIVACY POLICY & COOKIES
============================================================================ */
function setCookie(name, value, days = 365) {
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  const secureAttr = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax${secureAttr}`;
}

function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}

function initCookieBanner() {
  const consent = getCookie(COOKIE_KEY) || localStorage.getItem(COOKIE_KEY);
  const banner = document.getElementById('cookieBanner');
  if (!consent && banner) banner.classList.remove('hidden');
}

function setCookieConsent(mode) {
  setCookie(COOKIE_KEY, mode, 365);
  localStorage.setItem(COOKIE_KEY, mode);
  db.settings.privacyPreferences = {
    essentialStorage: true,
    functionalPreferences: true,
    localAnalytics: mode === 'all'
  };
  saveDatabase();
  document.getElementById('cookieBanner').classList.add('hidden');
  showToast(mode === 'all' ? 'All cookie preferences saved.' : 'Essential cookies only enabled.');
}

function openPrivacyModal(tab = 'privacy') {
  const prefs = db.settings.privacyPreferences || { essentialStorage: true, functionalPreferences: true, localAnalytics: true };
  showSmoothModal('Privacy, Cookies & Terms', `
    <div class="space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
      <div class="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button onclick="openPrivacyModal('privacy')" class="btn-press px-3 py-1.5 rounded-lg font-bold ${tab === 'privacy' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Privacy Policy</button>
        <button onclick="openPrivacyModal('cookies')" class="btn-press px-3 py-1.5 rounded-lg font-bold ${tab === 'cookies' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Cookie Settings</button>
        <button onclick="openPrivacyModal('terms')" class="btn-press px-3 py-1.5 rounded-lg font-bold ${tab === 'terms' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">Terms</button>
      </div>
      ${tab === 'privacy' ? `
        <h4 class="font-bold text-sm text-slate-900 dark:text-white">Store Data Privacy Notice</h4>
        <p>Your products, prices, sales receipts, suppliers, expenses, and staff accounts are stored locally in your device browser storage so you maintain direct ownership of your store records.</p>
      ` : tab === 'cookies' ? `
        <h4 class="font-bold text-sm text-slate-900 dark:text-white">Cookie & Storage Controls</h4>
        <label class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
          <span><strong>Strictly Essential</strong> — Keeps login session & consent active</span>
          <input type="checkbox" checked disabled class="w-4 h-4">
        </label>
        <label class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 cursor-pointer">
          <span><strong>Functional</strong> — Remembers theme and currency display</span>
          <input type="checkbox" id="prefFunc" ${prefs.functionalPreferences ? 'checked' : ''} class="w-4 h-4">
        </label>
        <label class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 cursor-pointer">
          <span><strong>Usage & Audit Analytics</strong> — Tracks activity logs inside your store</span>
          <input type="checkbox" id="prefAudit" ${prefs.localAnalytics ? 'checked' : ''} class="w-4 h-4">
        </label>
        <div class="flex justify-end pt-2">
          <button onclick="savePrivacyPrefsFromModal()" class="btn-press px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Preferences</button>
        </div>
      ` : `
        <h4 class="font-bold text-sm text-slate-900 dark:text-white">Terms of Store Operation</h4>
        <p>Authorized store owners and staff are responsible for verifying item pricing, stock counts, and receipts.</p>
      `}
    </div>
  `);
}

function savePrivacyPrefsFromModal() {
  const funcChecked = document.getElementById('prefFunc')?.checked ?? true;
  const auditChecked = document.getElementById('prefAudit')?.checked ?? true;
  db.settings.privacyPreferences = { essentialStorage: true, functionalPreferences: funcChecked, localAnalytics: auditChecked };
  setCookie(COOKIE_KEY, auditChecked ? 'all' : 'essential', 365);
  localStorage.setItem(COOKIE_KEY, auditChecked ? 'all' : 'essential');
  saveDatabase();
  hideSmoothModal();
  showToast('Privacy & cookie settings updated.');
}

/* ============================================================================
   RESPONSIVE NAVIGATION & SEARCH
============================================================================ */
const ROLE_PERMISSIONS = {
  owner: ['dashboard', 'pos', 'products', 'categories', 'inventory', 'suppliers', 'expenses', 'reports', 'notifications', 'users', 'settings'],
  admin: ['dashboard', 'pos', 'products', 'categories', 'inventory', 'suppliers', 'expenses', 'reports', 'notifications'],
  manager: ['dashboard', 'pos', 'products', 'categories', 'inventory', 'suppliers', 'expenses', 'reports', 'notifications'],
  cashier: ['pos', 'products', 'inventory', 'notifications']
};

function canAccess(page) {
  if (!currentUser) return false;
  return (ROLE_PERMISSIONS[currentUser.role] || []).includes(page);
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
  { id: 'pos', label: 'POS Checkout', icon: 'shopping-cart' },
  { id: 'products', label: 'Products', icon: 'package' },
  { id: 'categories', label: 'Categories', icon: 'folder-tree' },
  { id: 'inventory', label: 'Inventory Logs', icon: 'arrow-left-right' },
  { id: 'suppliers', label: 'Suppliers', icon: 'building-2' },
  { id: 'expenses', label: 'Expenses', icon: 'receipt' },
  { id: 'reports', label: 'Analytics & P&L', icon: 'bar-chart-3' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'users', label: 'Users & Staff', icon: 'users' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
];

function renderSidebar() {
  document.getElementById('sidebarStoreName').textContent = db.settings.storeName || 'My Store';
  document.getElementById('activeUserName').textContent = currentUser ? currentUser.name : 'Guest';
  document.getElementById('activeUserRole').textContent = currentUser ? currentUser.role : 'logged out';

  const nav = document.getElementById('sidebarNav');
  if (!nav) return;
  nav.innerHTML = NAV_ITEMS.filter(item => canAccess(item.id)).map(item => {
    const active = activePage === item.id;
    const unread = item.id === 'notifications' ? db.notifications.filter(n => !n.read).length : 0;
    return `
      <button onclick="switchPage('${item.id}')" class="btn-press w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium ${
        active ? 'tab-active' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
      }">
        <span class="flex items-center gap-3">
          <i data-lucide="${item.icon}" class="w-4 h-4"></i>
          <span>${escapeHtml(item.label)}</span>
        </span>
        ${unread > 0 ? `<span class="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">${unread}</span>` : ''}
      </button>
    `;
  }).join('');

  if (currentUser && currentUser.role === 'owner') {
    nav.insertAdjacentHTML('beforeend', `
      <div class="px-3.5 pt-5 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Administration</div>
      <a href="adminManagement.html" class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"><i data-lucide="shield-check" class="w-4 h-4"></i><span>Admin Management</span></a>
      <a href="cashierManagement.html" class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"><i data-lucide="users" class="w-4 h-4"></i><span>Cashier Management</span></a>
      <a href="activityLogs.html" class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"><i data-lucide="clipboard-list" class="w-4 h-4"></i><span>Activity Logs</span></a>
      <a href="permissions.html" class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"><i data-lucide="key-round" class="w-4 h-4"></i><span>Permissions</span></a>
      <a href="securityAlerts.html" class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"><i data-lucide="shield-alert" class="w-4 h-4"></i><span>Security Alerts</span></a>
    `);
  }

  document.querySelectorAll('.bnav-btn').forEach(btn => {
    if (btn.getAttribute('data-bnav') === activePage) btn.classList.add('bnav-active');
    else btn.classList.remove('bnav-active');
  });

  renderIcons();
}

function toggleMobileSidebar(open) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (!sidebar || !backdrop) return;
  if (open) {
    sidebar.classList.remove('-translate-x-full');
    backdrop.classList.remove('hidden');
  } else {
    sidebar.classList.add('-translate-x-full');
    backdrop.classList.add('hidden');
  }
}

function toggleTheme() {
  document.documentElement.classList.toggle('dark');
  const isDark = document.documentElement.classList.contains('dark');
  localStorage.setItem('tindahan_theme', isDark ? 'dark' : 'light');
  setCookie('tindahan_theme', isDark ? 'dark' : 'light', 365);
}

function updateNotificationBadge() {
  const unread = db.notifications.filter(n => !n.read).length;
  const badge = document.getElementById('notifBadge');
  if (!badge) return;
  if (unread > 0) {
    badge.textContent = unread > 99 ? '99+' : unread;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

const globalSearchInput = document.getElementById('globalSearchInput');
const globalSearchDropdown = document.getElementById('globalSearchDropdown');

if (globalSearchInput && globalSearchDropdown) {
  globalSearchInput.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q || !currentUser) { globalSearchDropdown.classList.add('hidden'); return; }

    const prods = db.products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q))).slice(0, 5);
    const sups = db.suppliers.filter(s => s.name.toLowerCase().includes(q)).slice(0, 3);
    const sales = db.sales.filter(s => s.receiptNo.toLowerCase().includes(q)).slice(0, 3);

    if (prods.length === 0 && sups.length === 0 && sales.length === 0) {
      globalSearchDropdown.innerHTML = `<div class="p-4 text-xs text-slate-400 text-center">No results for "${escapeHtml(e.target.value)}"</div>`;
    } else {
      globalSearchDropdown.innerHTML = `
        ${prods.map(p => `
          <button onclick="globalSearchDropdown.classList.add('hidden'); globalSearchInput.value=''; openProductModal('${escapeHtml(p.id)}')" class="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between">
            <div><div class="text-xs font-bold">${escapeHtml(p.name)}</div><div class="text-[11px] font-mono text-slate-400">${escapeHtml(p.sku)} • Stock: ${p.stock} ${escapeHtml(p.unit)}</div></div>
            <span class="text-xs font-bold text-indigo-600 dark:text-indigo-400">${fmtMoney(p.sellingPrice)}</span>
          </button>
        `).join('')}
        ${sups.map(s => `
          <button onclick="globalSearchDropdown.classList.add('hidden'); globalSearchInput.value=''; switchPage('suppliers')" class="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between">
            <div class="text-xs font-semibold">Supplier: ${escapeHtml(s.name)}</div>
            <span class="text-[11px] text-slate-400">${escapeHtml(s.phone || '')}</span>
          </button>
        `).join('')}
        ${sales.map(s => `
          <button onclick="globalSearchDropdown.classList.add('hidden'); globalSearchInput.value=''; viewReceiptModal('${escapeHtml(s.id)}')" class="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between">
            <div class="text-xs font-mono font-bold">${escapeHtml(s.receiptNo)}</div>
            <span class="text-xs font-bold text-emerald-600">${fmtMoney(s.total)}</span>
          </button>
        `).join('')}
      `;
    }
    globalSearchDropdown.classList.remove('hidden');
  });
}

/* ============================================================================
   VIEWS
============================================================================ */
function renderDashboard(container, withAnimation = true) {
  if (currentUser?.role === 'admin') {
    const today = new Date().toISOString().slice(0, 10);
    const pending = currentUser.role === 'owner' ? db.pendingUsers.length : 0;
    const lowStockCount = db.products.filter(p => Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStock)).length;
    const outCount = db.products.filter(p => Number(p.stock) === 0).length;
    const salesTodayCount = db.sales.filter(s => String(s.date || '').startsWith(today)).length;
    container.innerHTML = `
      <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
        <div><p class="text-xs font-bold uppercase tracking-wider text-indigo-600">Administration</p><h1 class="text-2xl font-extrabold tracking-tight mt-1">Admin Control Center</h1><p class="text-sm text-slate-500 mt-1">Welcome, ${escapeHtml(currentUser.name)}. Manage daily store operations and staff activity.</p></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><p class="text-xs text-slate-500">Pending approvals</p><p class="text-3xl font-extrabold mt-2">${pending}</p><button onclick="switchPage('dashboard'); document.getElementById('adminApprovalPanel')?.scrollIntoView({behavior:'smooth'})" class="text-xs text-indigo-600 font-semibold mt-2">Review requests</button></div>
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><p class="text-xs text-slate-500">Products</p><p class="text-3xl font-extrabold mt-2">${db.products.length}</p></div>
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><p class="text-xs text-slate-500">Low stock items</p><p class="text-3xl font-extrabold mt-2">${lowStockCount}</p><p class="text-xs text-rose-500 mt-1">${outCount} out of stock</p></div>
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><p class="text-xs text-slate-500">Sales transactions today</p><p class="text-3xl font-extrabold mt-2">${salesTodayCount}</p></div>
        </div>
        <section id="adminApprovalPanel" class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><div class="flex items-center justify-between gap-3 mb-3"><div><h2 class="font-bold">Account approvals</h2><p class="text-xs text-slate-500">Review new Admin and Cashier account requests.</p></div><span class="text-xs font-bold rounded-lg bg-amber-100 text-amber-800 px-2.5 py-1">${pending} pending</span></div>
          ${pending ? db.pendingUsers.slice(0,6).map(r => `<div class="flex items-center justify-between gap-3 py-3 border-t border-slate-100 dark:border-slate-800"><div class="min-w-0"><p class="text-sm font-semibold truncate">${escapeHtml(r.name)}</p><p class="text-xs text-slate-500">${escapeHtml(r.email)} · ${escapeHtml(r.role || 'cashier')}</p></div><div class="flex gap-2"><button onclick="reviewSignupRequest('${escapeHtml(r.id)}','approve')" class="text-xs font-bold text-emerald-600">Approve</button><button onclick="reviewSignupRequest('${escapeHtml(r.id)}','deny')" class="text-xs font-bold text-rose-600">Deny</button></div></div>`).join('') : '<p class="text-xs text-slate-400 py-4">No pending account requests.</p>'}
        </section>
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          
          <a href="activityLogs.html" class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400"><p class="font-bold text-sm">Activity Logs</p><p class="text-xs text-slate-500 mt-1">Monitor recent staff activity.</p></a>
          <a href="permissions.html" class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400"><p class="font-bold text-sm">Permissions</p><p class="text-xs text-slate-500 mt-1">Review role access.</p></a>
          <a href="securityAlerts.html" class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400"><p class="font-bold text-sm">Security Alerts</p><p class="text-xs text-slate-500 mt-1">Review security notifications.</p></a>
          <button onclick="switchPage('reports')" class="text-left bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400"><p class="font-bold text-sm">Analytics</p><p class="text-xs text-slate-500 mt-1">View store performance reports.</p></button>
        </section>
      </div>`;
    return;
  }
  const todayStr = new Date().toISOString().split('T')[0];
  const monthStr = todayStr.slice(0, 7);

  const totalProducts = db.products.length;
  const totalQty = db.products.reduce((s, p) => s + Number(p.stock), 0);
  const invCost = db.products.reduce((s, p) => s + (Number(p.stock) * Number(p.costPrice)), 0);
  const invRetail = db.products.reduce((s, p) => s + (Number(p.stock) * Number(p.sellingPrice)), 0);

  const salesToday = db.sales.filter(s => s.date.startsWith(todayStr)).reduce((sum, s) => sum + s.total, 0);
  const salesMonth = db.sales.filter(s => s.date.startsWith(monthStr)).reduce((sum, s) => sum + s.total, 0);
  const revenue = db.sales.reduce((sum, s) => sum + s.total, 0);
  const cogs = db.sales.reduce((sum, s) => sum + (s.cogs || 0), 0);
  const expenses = db.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const netProfit = (revenue - cogs) - expenses;

  const lowStock = db.products.filter(p => p.stock > 0 && p.stock <= p.minStock);
  const outOfStock = db.products.filter(p => p.stock === 0);

  const maxFin = Math.max(revenue, cogs, expenses, invCost, 1);
  const revPct = Math.round((revenue / maxFin) * 100);
  const cogsPct = Math.round((cogs / maxFin) * 100);
  const expPct = Math.round((expenses / maxFin) * 100);
  const invPct = Math.round((invCost / maxFin) * 100);

  container.innerHTML = `
    <div class="space-y-5 sm:space-y-6 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">${escapeHtml(db.settings.storeName || 'Store Dashboard')}</h1>
          <p class="text-xs sm:text-sm text-slate-500">Auto-adapts to Mobile, Tablet & Desktop • Currency: <strong>${escapeHtml(db.settings.currency)}</strong></p>
        </div>
        <div class="grid grid-cols-3 sm:flex gap-2">
          <button onclick="openCategoryModal()" class="btn-press px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold">+ Category</button>
          <button onclick="openProductModal()" class="btn-press px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">+ Product</button>
          <button onclick="switchPage('pos')" class="btn-press px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Open POS</button>
        </div>
      </div>

      ${['owner','admin'].includes(currentUser?.role) ? `
      <section class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div><h2 class="font-bold text-sm sm:text-base">Account Approval Requests</h2><p class="text-xs text-slate-500">Review new staff/admin registrations before they can sign in.</p></div>
          <span class="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">${db.pendingUsers.length} Pending</span>
        </div>
        ${db.pendingUsers.length ? `<div class="space-y-2">${db.pendingUsers.slice(0,5).map(r => `
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
            <div><div class="text-sm font-bold">${escapeHtml(r.name || 'Unnamed applicant')}</div><div class="text-xs text-slate-500">${escapeHtml(r.email || '')} · Requested ${escapeHtml(r.role || 'cashier')}</div><div class="text-[11px] text-slate-400">${fmtDateTime(r.createdAt)}</div></div>
            <div class="flex gap-2"><button onclick="reviewSignupRequest('${escapeHtml(r.id)}','approve')" class="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold">Approve</button><button onclick="reviewSignupRequest('${escapeHtml(r.id)}','deny')" class="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold">Deny</button></div>
          </div>`).join('')}</div>` : `<div class="approval-empty text-center py-5 text-xs text-slate-400">No pending account requests.</div>`}
      </section>
      <section class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div><h2 class="font-bold text-sm">Administration & Security</h2><p class="text-xs text-slate-500">Manage accounts, permissions, activity and security alerts.</p></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <a href="adminManagement.html" class="p-3 rounded-xl border hover:border-indigo-400 text-xs font-semibold">Admin Management</a>
          <a href="cashierManagement.html" class="p-3 rounded-xl border hover:border-indigo-400 text-xs font-semibold">Cashier Management</a>
          <a href="activityLogs.html" class="p-3 rounded-xl border hover:border-indigo-400 text-xs font-semibold">Activity Logs</a>
          <a href="permissions.html" class="p-3 rounded-xl border hover:border-indigo-400 text-xs font-semibold">Role Permissions</a>
          <a href="securityAlerts.html" class="p-3 rounded-xl border hover:border-indigo-400 text-xs font-semibold">Security Alerts</a>
        </div>
      </section>` : ''}

      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 transition-all hover:shadow-md">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sales Today</span>
          <div class="text-2xl font-extrabold mt-1.5" data-countup="${salesToday}" data-money="true">${fmtMoney(0)}</div>
          <div class="text-xs text-slate-500 mt-1">This Month: <strong>${fmtMoney(salesMonth)}</strong></div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 transition-all hover:shadow-md">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Revenue & Net Profit</span>
          <div class="text-2xl font-extrabold mt-1.5" data-countup="${revenue}" data-money="true">${fmtMoney(0)}</div>
          <div class="text-xs mt-1 ${netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'} font-semibold">Net Profit: ${fmtMoney(netProfit)}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 transition-all hover:shadow-md">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Inventory Asset Value</span>
          <div class="text-2xl font-extrabold mt-1.5" data-countup="${invCost}" data-money="true">${fmtMoney(0)}</div>
          <div class="text-xs text-slate-500 mt-1">Retail Value: <strong>${fmtMoney(invRetail)}</strong></div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 transition-all hover:shadow-md">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Catalog & Usage</span>
          <div class="text-2xl font-extrabold mt-1.5"><span data-countup="${totalProducts}">0</span> <span class="text-xs font-normal text-slate-400">SKUs (<span data-countup="${totalQty}">0</span> units)</span></div>
          <div class="text-xs mt-1 flex gap-3">
            <span class="text-amber-600 font-semibold">${lowStock.length} Low</span>
            <span class="text-rose-600 font-semibold">${outOfStock.length} Out</span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-bold text-sm sm:text-base">Financial & Currency Analytics</h2>
              <p class="text-xs text-slate-500">Live comparison of Revenue, COGS, Expenses & Stock Capital</p>
            </div>
            <span class="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 text-xs font-bold">${escapeHtml(db.settings.currency)}</span>
          </div>
          <div class="space-y-3 text-xs">
            <div>
              <div class="flex justify-between font-semibold mb-1"><span>Gross Sales Revenue</span><span>${fmtMoney(revenue)}</span></div>
              <div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div style="width:${revPct}%" class="h-full bg-indigo-600 rounded-full smooth-bar"></div></div>
            </div>
            <div>
              <div class="flex justify-between font-semibold mb-1"><span>Cost of Goods Sold (COGS)</span><span>${fmtMoney(cogs)}</span></div>
              <div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div style="width:${cogsPct}%" class="h-full bg-amber-500 rounded-full smooth-bar"></div></div>
            </div>
            <div>
              <div class="flex justify-between font-semibold mb-1"><span>Operating Expenses</span><span>${fmtMoney(expenses)}</span></div>
              <div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div style="width:${expPct}%" class="h-full bg-rose-500 rounded-full smooth-bar"></div></div>
            </div>
            <div>
              <div class="flex justify-between font-semibold mb-1"><span>Inventory Stock Value</span><span>${fmtMoney(invCost)}</span></div>
              <div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div style="width:${invPct}%" class="h-full bg-emerald-500 rounded-full smooth-bar"></div></div>
            </div>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-bold text-sm sm:text-base">System Usage & Activity Summary</h2>
              <p class="text-xs text-slate-500">Database records & operational activity counts</p>
            </div>
            <button onclick="switchPage('reports')" class="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Full P&L →</button>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Completed Sales</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.sales.length}">0</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Stock Movements</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.stockMovements.length}">0</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Categories</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.categories.length}">0</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Suppliers</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.suppliers.length}">0</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Expense Logs</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.expenses.length}">0</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div class="text-slate-400">Staff Accounts</div>
              <div class="text-lg font-extrabold mt-0.5" data-countup="${db.users.length}">0</div>
            </div>
          </div>
        </div>
      </div>

      ${totalProducts === 0 ? `
        <div class="bg-white dark:bg-slate-900 p-8 sm:p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
          <i data-lucide="package-plus" class="w-10 h-10 text-indigo-500 mx-auto"></i>
          <h2 class="font-bold text-base">Your store is clean and ready for input</h2>
          <p class="text-xs text-slate-500 max-w-md mx-auto">Add categories and products first—all numbers, charts, and POS items will automatically update across phone, tablet, and desktop.</p>
          <div class="pt-2 flex flex-wrap justify-center gap-2.5">
            <button onclick="openCategoryModal()" class="btn-press px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold">1. Create Category</button>
            <button onclick="openProductModal()" class="btn-press px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">2. Add First Product</button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function reviewSignupRequest(requestId, decision) {
  if (!currentUser || currentUser.role !== 'owner') {
    showToast('Only the Owner can review account requests.', 'error'); return;
  }
  const idx = db.pendingUsers.findIndex(r => r.id === requestId);
  if (idx < 0) { showToast('Request not found. Refreshing list.', 'warning'); renderView(false); return; }
  const req = db.pendingUsers[idx];
  if (decision === 'approve') {
    const exists = db.users.some(u => String(u.email).toLowerCase() === String(req.email).toLowerCase());
    if (exists) { showToast('An account with this email already exists.', 'error'); return; }
    db.users.push({
      id: 'u_' + Date.now(), name: req.name, email: req.email, password: req.password,
      role: req.role === 'admin' ? 'admin' : 'cashier', active: true,
      permissions: defaultRolePermissions(req.role === 'admin' ? 'admin' : 'cashier'),
      createdAt: new Date().toISOString(), createdBy: currentUser.id
    });
  }
  db.approvalHistory.unshift({
    id: req.id, name: req.name, email: req.email, role: req.role || 'cashier',
    status: decision === 'approve' ? 'approved' : 'denied',
    reviewedBy: currentUser.name, reviewedAt: new Date().toISOString()
  });
  db.pendingUsers.splice(idx, 1);
  db.auditLogs.unshift({
    id: 'al_' + Date.now(), user: currentUser.name, role: currentUser.role,
    action: decision === 'approve' ? 'Approve Account Request' : 'Deny Account Request',
    details: `${req.email}`, timestamp: new Date().toISOString()
  });
  db.notifications.unshift({
    id: 'n_' + Date.now(), type: 'approval', title: `Account request ${decision === 'approve' ? 'approved' : 'denied'}`,
    message: `${req.email} was ${decision === 'approve' ? 'approved' : 'denied'} by ${currentUser.name}.`,
    date: new Date().toISOString(), read: false
  });
  saveDatabase(); renderView(false);
  showToast(`Account request ${decision === 'approve' ? 'approved' : 'denied'}.`);
}

function defaultRolePermissions(role) {
  const all = {
    dashboard: role !== 'cashier', pos: true, products: true, categories: role !== 'cashier',
    inventory: true, suppliers: role !== 'cashier', expenses: role === 'owner' || role === 'admin',
    reports: role === 'owner' || role === 'admin', notifications: true, users: role === 'owner' || role === 'admin',
    settings: role === 'owner'
  };
  return all;
}

function renderPOS(container, withAnimation = true) {
  const filtered = db.products.filter(p => {
    const matchCat = posCategoryFilter === 'all' || p.categoryId === posCategoryFilter;
    const q = posSearchQuery.toLowerCase();
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q));
    return matchCat && matchQ;
  });

  const subtotal = posCart.reduce((s, i) => s + (i.price * i.qty), 0);
  const disc = Math.max(0, Math.min(Number(posDiscount || 0), subtotal));
  const taxable = Math.max(0, subtotal - disc);
  const tax = db.settings.taxEnabled ? taxable * (Number(db.settings.taxRate || 0) / 100) : 0;
  const total = taxable + tax;

  container.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="lg:col-span-7 xl:col-span-8 space-y-4">
        <div class="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <input id="posSearchInput" type="text" value="${escapeHtml(posSearchQuery)}" oninput="posSearchQuery=this.value; renderView(false)" onkeydown="if(event.key==='Enter'){quickAddBarcode()}" placeholder="Search product, SKU, or scan barcode..." class="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none">
          <div class="flex gap-2 overflow-x-auto pb-1">
            <button onclick="posCategoryFilter='all'; renderView(false)" class="btn-press px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${posCategoryFilter==='all'?'bg-indigo-600 text-white':'bg-slate-100 dark:bg-slate-800'}">All (${db.products.length})</button>
            ${db.categories.map(c => `<button onclick="posCategoryFilter='${escapeHtml(c.id)}'; renderView(false)" class="btn-press px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${posCategoryFilter===c.id?'bg-indigo-600 text-white':'bg-slate-100 dark:bg-slate-800'}">${escapeHtml(c.name)}</button>`).join('')}
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
          ${filtered.length === 0 ? `<div class="col-span-full bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">No products available yet.</div>` : filtered.map(p => {
            const disabled = p.stock <= 0 && !db.settings.allowNegativeStock;
            return `
              <button onclick="addToCart('${escapeHtml(p.id)}')" ${disabled ? 'disabled' : ''} class="btn-press text-left p-3 sm:p-3.5 rounded-2xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-500 disabled:opacity-45 flex flex-col justify-between">
                <div>
                  <div class="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                    <span>${escapeHtml(p.sku)}</span>
                    <span>${p.stock} ${escapeHtml(p.unit)}</span>
                  </div>
                  <div class="font-bold text-xs sm:text-sm line-clamp-2">${escapeHtml(p.name)}</div>
                </div>
                <div class="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 font-extrabold text-sm text-indigo-600 dark:text-indigo-400">${fmtMoney(p.sellingPrice)}</div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="lg:col-span-5 xl:col-span-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 lg:sticky lg:top-20">
          <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 class="font-bold text-base">Cart (${posCart.reduce((a,b)=>a+b.qty,0)})</h2>
            ${posCart.length > 0 ? `<button onclick="posCart=[]; posDiscount=0; renderView(false)" class="text-xs text-rose-600 font-semibold">Clear</button>` : ''}
          </div>
          <div class="space-y-2 max-h-60 overflow-y-auto">
            ${posCart.length === 0 ? `<p class="text-xs text-slate-400 py-8 text-center">Tap products to add to cart</p>` : posCart.map(item => `
              <div class="item-enter flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs">
                <div class="min-w-0 pr-2">
                  <div class="font-bold truncate">${escapeHtml(item.name)}</div>
                  <div class="text-slate-500">${fmtMoney(item.price)} × ${item.qty}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button onclick="changeCartQty('${escapeHtml(item.productId)}', -1)" class="btn-press w-7 h-7 rounded-lg bg-white dark:bg-slate-700 border font-bold">-</button>
                  <span class="w-6 text-center font-bold">${item.qty}</span>
                  <button onclick="changeCartQty('${escapeHtml(item.productId)}', 1)" class="btn-press w-7 h-7 rounded-lg bg-white dark:bg-slate-700 border font-bold">+</button>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2 text-xs">
            <div class="flex justify-between"><span>Subtotal</span><span class="font-semibold">${fmtMoney(subtotal)}</span></div>
            <div class="flex justify-between items-center">
              <span>Discount</span>
              <input type="number" min="0" value="${disc}" onchange="posDiscount=Math.max(0, Number(this.value||0)); renderView(false)" class="w-24 px-2 py-1 rounded-lg border bg-slate-50 dark:bg-slate-800 text-right font-semibold">
            </div>
            ${db.settings.taxEnabled ? `<div class="flex justify-between"><span>Tax (${db.settings.taxRate}%)</span><span>${fmtMoney(tax)}</span></div>` : ''}
            <div class="flex justify-between text-base font-extrabold pt-2 border-t border-slate-200 dark:border-slate-700">
              <span>Total</span><span class="text-indigo-600 dark:text-indigo-400">${fmtMoney(total)}</span>
            </div>
          </div>

          <button onclick="checkoutSale(${total}, ${subtotal}, ${disc}, ${tax})" ${posCart.length===0?'disabled':''} class="btn-press w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm">
            Complete Sale
          </button>
        </div>
      </div>
    </div>
  `;
  const el = document.getElementById('posSearchInput');
  if (el && posSearchQuery) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

function quickAddBarcode() {
  const q = posSearchQuery.trim().toLowerCase();
  const match = db.products.find(p => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q);
  if (match) { addToCart(match.id); posSearchQuery = ''; renderView(false); }
}

function addToCart(prodId) {
  const p = db.products.find(x => x.id === prodId);
  if (!p) return;
  const ex = posCart.find(c => c.productId === prodId);
  const nextQty = (ex ? ex.qty : 0) + 1;
  if (!db.settings.allowNegativeStock && nextQty > p.stock) { showToast(`Only ${p.stock} ${p.unit} left.`, 'error'); return; }
  if (ex) ex.qty = nextQty;
  else posCart.push({ productId: p.id, name: p.name, sku: p.sku, costPrice: p.costPrice, price: p.sellingPrice, qty: 1 });
  renderView(false);
}

function changeCartQty(prodId, delta) {
  const item = posCart.find(c => c.productId === prodId);
  const p = db.products.find(x => x.id === prodId);
  if (!item || !p) return;
  const nq = item.qty + delta;
  if (nq <= 0) posCart = posCart.filter(c => c.productId !== prodId);
  else if (!db.settings.allowNegativeStock && nq > p.stock) showToast(`Max available: ${p.stock}`, 'warning');
  else item.qty = nq;
  renderView(false);
}

function checkoutSale(total, subtotal, discount, tax) {
  if (!posCart.length) return;
  const tenderedStr = prompt(`Total Due: ${fmtMoney(total)}\nEnter payment received:`, total.toFixed(2));
  if (tenderedStr === null) return;
  const tendered = Number(tenderedStr);
  if (!Number.isFinite(tendered) || tendered < total) { showToast('Insufficient payment received.', 'error'); return; }
  const methods = db.settings.paymentMethods?.length ? db.settings.paymentMethods : ['Cash'];
  const methodInput = prompt(`Payment method (${methods.join(', ')}):`, methods[0]);
  const method = methods.includes(methodInput) ? methodInput : methods[0];
  const nowIso = new Date().toISOString();
  const receiptNo = `OR-${nowIso.slice(0,10).replace(/-/g,'')}-${String(db.sales.length + 1).padStart(3,'0')}`;

  let totalCogs = 0;
  const items = [];
  for (const c of posCart) {
    const p = db.products.find(x => x.id === c.productId);
    if (!p) { showToast(`Product "${c.name}" no longer exists.`, 'error'); return; }
    if (!db.settings.allowNegativeStock && p.stock < c.qty) {
      showToast(`Insufficient stock for ${p.name}.`, 'error');
      return;
    }
    const prev = p.stock;
    p.stock -= c.qty;
    totalCogs += Number(p.costPrice || 0) * c.qty;
    db.stockMovements.unshift({
      id: 'sm_' + Date.now() + Math.random().toString(36).slice(2,5),
      productId: p.id, productName: p.name, type: 'Sale',
      qtyChange: -c.qty, previousStock: prev, newStock: p.stock,
      reason: receiptNo, user: currentUser.name, date: nowIso
    });
    items.push({ ...c, subtotal: c.price * c.qty });
  }

  const sale = {
    id: 'sal_' + Date.now(), receiptNo, date: nowIso,
    cashierName: currentUser.name, items,
    subtotal, discount, tax, total, cogs: totalCogs,
    paymentMethod: method, amountTendered: tendered, change: tendered - total
  };
  db.sales.unshift(sale);
  addNotification('sale', 'Sale Completed', `${receiptNo} — ${fmtMoney(total)}`);
  logAudit('POS Sale', `${receiptNo} for ${fmtMoney(total)}`);
  saveDatabase();
  posCart = [];
  posDiscount = 0;
  renderSidebar();
  renderView(true);
  showToast(`Sale ${receiptNo} complete! Change: ${fmtMoney(sale.change)}`);
}

function viewReceiptModal(saleId) {
  const s = db.sales.find(x => x.id === saleId);
  if (!s) return;
  showSmoothModal(`Receipt ${s.receiptNo}`, `
    <div id="printableReceiptCard" class="font-mono text-xs space-y-2 max-w-xs mx-auto bg-white text-slate-900 p-5 rounded-xl border">
      <div class="text-center font-bold border-b pb-2">${escapeHtml(db.settings.storeName)}<br><span class="font-normal text-[11px]">${escapeHtml(s.receiptNo)}</span></div>
      ${s.items.map(i => `<div class="flex justify-between"><span>${i.qty}× ${escapeHtml(i.name)}</span><span>${fmtMoney(i.subtotal)}</span></div>`).join('')}
      <div class="border-t pt-2 font-bold flex justify-between text-sm"><span>TOTAL</span><span>${fmtMoney(s.total)}</span></div>
      <div class="flex justify-between"><span>Paid (${escapeHtml(s.paymentMethod || 'Cash')})</span><span>${fmtMoney(s.amountTendered)}</span></div>
      <div class="flex justify-between"><span>Change</span><span>${fmtMoney(s.change)}</span></div>
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button onclick="document.getElementById('printReceiptArea').innerHTML=document.getElementById('printableReceiptCard').innerHTML; window.print()" class="btn-press px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Print Receipt</button>
    </div>
  `, 'max-w-sm');
}

function renderProducts(container, withAnimation = true) {
  const filtered = db.products.filter(p => {
    const q = productFilters.search.toLowerCase();
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q));
    const matchCat = productFilters.category === 'all' || p.categoryId === productFilters.category;
    return matchQ && matchCat;
  });

  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-xl sm:text-2xl font-extrabold">Products</h1>
          <p class="text-xs text-slate-500">Responsive cards on phone, full table on tablet & desktop.</p>
        </div>
        <button onclick="openProductModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold self-start sm:self-auto">+ Add Product</button>
      </div>

      <div class="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
        <input id="prodSearchInput" type="text" value="${escapeHtml(productFilters.search)}" oninput="productFilters.search=this.value; renderView(false)" placeholder="Search product name, SKU, or barcode..." class="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none">
        <select onchange="productFilters.category=this.value; renderView(false)" class="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none">
          <option value="all">All Categories</option>
          ${db.categories.map(c => `<option value="${escapeHtml(c.id)}" ${productFilters.category===c.id?'selected':''}>${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </div>

      <div class="grid grid-cols-1 sm:hidden gap-3">
        ${filtered.length === 0 ? `<div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border text-center text-xs text-slate-400">No products yet.</div>` : filtered.map(p => `
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div class="flex justify-between items-start">
              <div>
                <div class="font-bold text-sm">${escapeHtml(p.name)}</div>
                <div class="text-[11px] font-mono text-slate-400">${escapeHtml(p.sku)}</div>
              </div>
              <span class="font-extrabold text-sm text-indigo-600">${fmtMoney(p.sellingPrice)}</span>
            </div>
            <div class="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span>Stock: <strong>${p.stock} ${escapeHtml(p.unit)}</strong></span>
              <div class="space-x-3">
                <button onclick="openProductModal('${escapeHtml(p.id)}')" class="text-indigo-600 font-semibold">Edit</button>
                <button onclick="deleteProduct('${escapeHtml(p.id)}')" class="text-rose-600 font-semibold">Delete</button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="hidden sm:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
            <tr><th class="px-5 py-3">Product</th><th class="px-5 py-3">SKU</th><th class="px-5 py-3 text-right">Cost</th><th class="px-5 py-3 text-right">Price</th><th class="px-5 py-3 text-right">Stock</th><th class="px-5 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${filtered.length === 0 ? `<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No products yet. Click "+ Add Product" to begin.</td></tr>` : filtered.map(p => `
              <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td class="px-5 py-3 font-bold">${escapeHtml(p.name)}</td>
                <td class="px-5 py-3 font-mono text-slate-500">${escapeHtml(p.sku)}</td>
                <td class="px-5 py-3 text-right">${fmtMoney(p.costPrice)}</td>
                <td class="px-5 py-3 text-right font-bold text-indigo-600">${fmtMoney(p.sellingPrice)}</td>
                <td class="px-5 py-3 text-right font-bold">${p.stock} ${escapeHtml(p.unit)}</td>
                <td class="px-5 py-3 text-right space-x-2">
                  <button onclick="openProductModal('${escapeHtml(p.id)}')" class="text-indigo-600 font-semibold">Edit</button>
                  <button onclick="deleteProduct('${escapeHtml(p.id)}')" class="text-rose-600 font-semibold">Delete</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  const el = document.getElementById('prodSearchInput');
  if (el && productFilters.search) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

function openProductModal(id = null) {
  const p = id ? db.products.find(x => x.id === id) : null;
  showSmoothModal(p ? 'Edit Product' : 'Add Product', `
    <form id="prodForm" class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div class="sm:col-span-2"><label class="block text-xs font-semibold mb-1">Product Name *</label><input id="pName" required value="${p ? escapeHtml(p.name) : ''}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        <div><label class="block text-xs font-semibold mb-1">SKU / Code *</label><input id="pSku" required value="${p ? escapeHtml(p.sku) : 'SKU-' + (db.products.length + 1001)}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm font-mono"></div>
        <div><label class="block text-xs font-semibold mb-1">Barcode</label><input id="pBarcode" value="${p ? escapeHtml(p.barcode || '') : ''}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm font-mono"></div>
        <div><label class="block text-xs font-semibold mb-1">Category</label><select id="pCat" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"><option value="">Uncategorized</option>${db.categories.map(c => `<option value="${escapeHtml(c.id)}" ${p && p.categoryId===c.id?'selected':''}>${escapeHtml(c.name)}</option>`).join('')}</select></div>
        <div><label class="block text-xs font-semibold mb-1">Unit</label><input id="pUnit" value="${p ? escapeHtml(p.unit) : 'pc'}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        <div><label class="block text-xs font-semibold mb-1">Cost Price (${escapeHtml(db.settings.currency)}) *</label><input type="number" step="0.01" min="0" id="pCost" required value="${p ? p.costPrice : 0}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        <div><label class="block text-xs font-semibold mb-1">Selling Price (${escapeHtml(db.settings.currency)}) *</label><input type="number" step="0.01" min="0" id="pPrice" required value="${p ? p.sellingPrice : 0}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        <div><label class="block text-xs font-semibold mb-1">Stock Quantity *</label><input type="number" min="0" id="pStock" required value="${p ? p.stock : 0}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        <div><label class="block text-xs font-semibold mb-1">Min Stock Alert</label><input type="number" min="0" id="pMin" value="${p ? p.minStock : db.settings.lowStockThreshold}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
        <button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save Product</button>
      </div>
    </form>
  `);
  document.getElementById('prodForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      name: document.getElementById('pName').value.trim(),
      sku: document.getElementById('pSku').value.trim(),
      barcode: document.getElementById('pBarcode').value.trim(),
      categoryId: document.getElementById('pCat').value,
      unit: document.getElementById('pUnit').value.trim() || 'pc',
      costPrice: Number(document.getElementById('pCost').value) || 0,
      sellingPrice: Number(document.getElementById('pPrice').value) || 0,
      stock: parseInt(document.getElementById('pStock').value, 10) || 0,
      minStock: parseInt(document.getElementById('pMin').value, 10) || 0
    };
    if (p) { Object.assign(p, data); showToast('Product updated.'); }
    else { db.products.unshift({ id: 'p_' + Date.now(), ...data }); showToast('Product added.'); }
    saveDatabase(); hideSmoothModal(); renderView(true);
  });
}

function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  db.products = db.products.filter(p => p.id !== id);
  saveDatabase(); renderView(true); showToast('Product deleted.');
}

function renderCategories(container, withAnimation = true) {
  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex items-center justify-between"><h1 class="text-xl sm:text-2xl font-extrabold">Categories</h1><button onclick="openCategoryModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Category</button></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${db.categories.length === 0 ? `<div class="col-span-full bg-white dark:bg-slate-900 p-10 rounded-2xl border text-center text-xs text-slate-400">No categories yet.</div>` : db.categories.map(c => `
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div><div class="font-bold text-sm">${escapeHtml(c.name)}</div><div class="text-xs text-slate-500 mt-0.5">${escapeHtml(c.description || '')}</div></div>
            <button onclick="deleteCategory('${escapeHtml(c.id)}')" class="text-xs text-rose-600 font-semibold">Delete</button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function openCategoryModal() {
  showSmoothModal('New Category', `
    <form id="catForm" class="space-y-4">
      <div><label class="block text-xs font-semibold mb-1">Category Name *</label><input id="cName" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Description</label><input id="cDesc" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div class="flex justify-end gap-2"><button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs">Cancel</button><button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save</button></div>
    </form>
  `, 'max-w-md');
  document.getElementById('catForm').addEventListener('submit', (e) => {
    e.preventDefault();
    db.categories.push({ id: 'cat_' + Date.now(), name: document.getElementById('cName').value.trim(), description: document.getElementById('cDesc').value.trim() });
    saveDatabase(); hideSmoothModal(); renderView(true); showToast('Category added.');
  });
}

function deleteCategory(id) {
  if (db.products.some(p => p.categoryId === id)) { showToast('Category has products assigned.', 'error'); return; }
  db.categories = db.categories.filter(c => c.id !== id);
  saveDatabase(); renderView(true); showToast('Category deleted.');
}

function renderInventory(container, withAnimation = true) {
  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex items-center justify-between"><h1 class="text-xl sm:text-2xl font-extrabold">Inventory Logs</h1><button onclick="openStockModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Adjust Stock</button></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <h2 class="font-bold text-sm mb-3">Last 7 Days Sales</h2>
          ${(() => {
            const days = Array.from({length:7}, (_,i) => { const d = new Date(); d.setDate(d.getDate() - (6-i)); const key = d.toISOString().slice(0,10); return { key, label: d.toLocaleDateString('en-PH',{weekday:'short'}), total: db.sales.filter(s => String(s.date || '').slice(0,10) === key).reduce((sum,s)=>sum+Number(s.total||0),0) }; });
            const max = Math.max(1, ...days.map(d=>d.total));
            return `<div class="space-y-3">${days.map(d=>`<div class="grid grid-cols-[2.5rem_1fr_auto] gap-2 items-center text-xs"><span class="text-slate-500">${d.label}</span><div class="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-indigo-600 rounded-full" style="width:${Math.round(d.total/max*100)}%"></div></div><strong>${fmtMoney(d.total)}</strong></div>`).join('')}</div>`;
          })()}
        </section>
        <section class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <h2 class="font-bold text-sm mb-3">Sales & Margin Summary</h2>
          <div class="space-y-3 text-xs">
            <div class="flex justify-between"><span>Transactions</span><strong>${db.sales.length}</strong></div>
            <div class="flex justify-between"><span>Average transaction</span><strong>${fmtMoney(db.sales.length ? revenue/db.sales.length : 0)}</strong></div>
            <div class="flex justify-between"><span>Gross margin</span><strong>${revenue ? ((revenue-cogs)/revenue*100).toFixed(1) : '0.0'}%</strong></div>
            <div class="flex justify-between"><span>Net margin</span><strong>${revenue ? (net/revenue*100).toFixed(1) : '0.0'}%</strong></div>
            <div class="flex justify-between"><span>Products in catalog</span><strong>${db.products.length}</strong></div>
            <div class="flex justify-between"><span>Low / out of stock</span><strong>${db.products.filter(x=>Number(x.stock)>0 && Number(x.stock)<=Number(x.minStock||0)).length} / ${db.products.filter(x=>Number(x.stock)<=0).length}</strong></div>
          </div>
        </section>
      </div>

      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500"><tr><th class="px-4 py-3">Date</th><th class="px-4 py-3">Product</th><th class="px-4 py-3">Type</th><th class="px-4 py-3 text-right">Qty</th><th class="px-4 py-3">Reason</th></tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${db.stockMovements.length === 0 ? `<tr><td colspan="5" class="px-5 py-10 text-center text-slate-400">No inventory movements yet.</td></tr>` : db.stockMovements.map(m => `
              <tr><td class="px-4 py-3 text-slate-500 whitespace-nowrap">${fmtDateTime(m.date)}</td><td class="px-4 py-3 font-bold">${escapeHtml(m.productName)}</td><td class="px-4 py-3">${escapeHtml(m.type)}</td><td class="px-4 py-3 text-right font-mono font-bold">${m.qtyChange > 0 ? '+' : ''}${m.qtyChange}</td><td class="px-4 py-3">${escapeHtml(m.reason)}</td></tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function openStockModal() {
  if (db.products.length === 0) { showToast('Add a product first.', 'warning'); return; }
  showSmoothModal('Stock In / Out Adjustment', `
    <form id="stkForm" class="space-y-4">
      <div><label class="block text-xs font-semibold mb-1">Product</label><select id="sProd" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm">${db.products.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${p.stock})</option>`).join('')}</select></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="block text-xs font-semibold mb-1">Type</label><select id="sType" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"><option value="Stock In">Stock In (+)</option><option value="Stock Out">Stock Out (-)</option></select></div>
        <div><label class="block text-xs font-semibold mb-1">Quantity</label><input type="number" min="1" id="sQty" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      </div>
      <div><label class="block text-xs font-semibold mb-1">Reason</label><input id="sReason" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div class="flex justify-end gap-2"><button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs">Cancel</button><button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Apply</button></div>
    </form>
  `, 'max-w-md');
  document.getElementById('stkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = db.products.find(x => x.id === document.getElementById('sProd').value);
    if (!p) return;
    const type = document.getElementById('sType').value;
    const qty = parseInt(document.getElementById('sQty').value, 10);
    const delta = type === 'Stock In' ? qty : -qty;
    if (!db.settings.allowNegativeStock && p.stock + delta < 0) { showToast('Insufficient stock.', 'error'); return; }
    const prev = p.stock;
    p.stock += delta;
    db.stockMovements.unshift({ id: 'sm_' + Date.now(), productId: p.id, productName: p.name, type, qtyChange: delta, previousStock: prev, newStock: p.stock, reason: document.getElementById('sReason').value.trim(), user: currentUser.name, date: new Date().toISOString() });
    saveDatabase(); hideSmoothModal(); renderView(true); showToast('Stock updated.');
  });
}

function renderSuppliers(container, withAnimation = true) {
  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex items-center justify-between"><h1 class="text-xl sm:text-2xl font-extrabold">Suppliers</h1><button onclick="openSupplierModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Supplier</button></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${db.suppliers.length === 0 ? `<div class="col-span-full bg-white dark:bg-slate-900 p-10 rounded-2xl border text-center text-xs text-slate-400">No suppliers added yet.</div>` : db.suppliers.map(s => `
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800"><div class="font-bold text-sm">${escapeHtml(s.name)}</div><div class="text-xs text-slate-500 mt-1">${escapeHtml(s.phone || '')} • ${escapeHtml(s.email || '')}</div></div>
        `).join('')}
      </div>
    </div>
  `;
}

function openSupplierModal() {
  showSmoothModal('Add Supplier', `
    <form id="supForm" class="space-y-3">
      <div><label class="block text-xs font-semibold mb-1">Supplier Name *</label><input id="suName" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Phone</label><input id="suPhone" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Email</label><input id="suEmail" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div class="flex justify-end gap-2 pt-2"><button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs">Cancel</button><button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save</button></div>
    </form>
  `, 'max-w-md');
  document.getElementById('supForm').addEventListener('submit', (e) => {
    e.preventDefault();
    db.suppliers.push({ id: 'sup_' + Date.now(), name: document.getElementById('suName').value.trim(), phone: document.getElementById('suPhone').value.trim(), email: document.getElementById('suEmail').value.trim() });
    saveDatabase(); hideSmoothModal(); renderView(true); showToast('Supplier saved.');
  });
}

function renderExpenses(container, withAnimation = true) {
  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div class="flex items-center justify-between"><h1 class="text-xl sm:text-2xl font-extrabold">Expenses</h1><button onclick="openExpenseModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Expense</button></div>
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500"><tr><th class="px-4 py-3">Date</th><th class="px-4 py-3">Category</th><th class="px-4 py-3">Description</th><th class="px-4 py-3 text-right">Amount</th></tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${db.expenses.length === 0 ? `<tr><td colspan="4" class="px-5 py-10 text-center text-slate-400">No expenses recorded yet.</td></tr>` : db.expenses.map(e => `<tr><td class="px-4 py-3">${escapeHtml(e.date)}</td><td class="px-4 py-3 font-semibold">${escapeHtml(e.category)}</td><td class="px-4 py-3">${escapeHtml(e.description)}</td><td class="px-4 py-3 text-right font-bold text-rose-600">${fmtMoney(e.amount)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function openExpenseModal() {
  showSmoothModal('Add Expense', `
    <form id="expForm" class="space-y-3">
      <div><label class="block text-xs font-semibold mb-1">Category</label><input id="eCat" required placeholder="e.g. Electricity, Rent" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Amount (${escapeHtml(db.settings.currency)}) *</label><input type="number" step="0.01" min="0.01" id="eAmt" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Description *</label><input id="eDesc" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div class="flex justify-end gap-2 pt-2"><button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs">Cancel</button><button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save</button></div>
    </form>
  `, 'max-w-md');
  document.getElementById('expForm').addEventListener('submit', (e) => {
    e.preventDefault();
    db.expenses.unshift({ id: 'exp_' + Date.now(), date: new Date().toISOString().slice(0,10), category: document.getElementById('eCat').value.trim(), amount: Number(document.getElementById('eAmt').value), description: document.getElementById('eDesc').value.trim() });
    saveDatabase(); hideSmoothModal(); renderView(true); showToast('Expense saved.');
  });
}

function renderReports(container, withAnimation = true) {
  const rev = db.sales.reduce((s, x) => s + x.total, 0);
  const cogs = db.sales.reduce((s, x) => s + (x.cogs || 0), 0);
  const gross = rev - cogs;
  const exp = db.expenses.reduce((s, x) => s + Number(x.amount), 0);
  const net = gross - exp;

  container.innerHTML = `
    <div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
      <div>
        <h1 class="text-xl sm:text-2xl font-extrabold">Analytics & Profit / Loss (${escapeHtml(db.settings.currency)})</h1>
        <p class="text-xs text-slate-500">Live accounting breakdown and transaction history.</p>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border"><div class="text-xs text-slate-400">1. Revenue</div><div class="text-xl font-extrabold mt-1" data-countup="${rev}" data-money="true">${fmtMoney(0)}</div></div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border"><div class="text-xs text-slate-400">2. COGS</div><div class="text-xl font-extrabold text-amber-600 mt-1" data-countup="${cogs}" data-money="true">${fmtMoney(0)}</div></div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border"><div class="text-xs text-slate-400">3. Gross Profit</div><div class="text-xl font-extrabold text-indigo-600 mt-1" data-countup="${gross}" data-money="true">${fmtMoney(0)}</div></div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border"><div class="text-xs text-slate-400">4. Expenses</div><div class="text-xl font-extrabold text-rose-600 mt-1" data-countup="${exp}" data-money="true">${fmtMoney(0)}</div></div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border-2 border-emerald-500/40"><div class="text-xs text-slate-400">5. Net Profit</div><div class="text-xl font-extrabold text-emerald-600 mt-1" data-countup="${net}" data-money="true">${fmtMoney(0)}</div></div>
      </div>

      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500"><tr><th class="px-4 py-3">Receipt</th><th class="px-4 py-3">Date</th><th class="px-4 py-3 text-right">Total</th><th class="px-4 py-3 text-right">Receipt</th></tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${db.sales.length === 0 ? `<tr><td colspan="4" class="px-5 py-8 text-center text-slate-400">No sales recorded yet.</td></tr>` : db.sales.map(s => `
              <tr>
                <td class="px-4 py-3 font-mono font-bold text-indigo-600">${escapeHtml(s.receiptNo)}</td>
                <td class="px-4 py-3 text-slate-500">${fmtDateTime(s.date)}</td>
                <td class="px-4 py-3 text-right font-bold">${fmtMoney(s.total)}</td>
                <td class="px-4 py-3 text-right"><button onclick="viewReceiptModal('${escapeHtml(s.id)}')" class="text-indigo-600 font-semibold">View</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderNotifications(container, withAnimation = true) {
  container.innerHTML = `
    <div class="space-y-4 max-w-3xl ${withAnimation ? 'transition-page' : ''}">
      <div class="flex items-center justify-between">
        <h1 class="text-xl sm:text-2xl font-extrabold">Notifications</h1>
        <button onclick="db.notifications.forEach(n=>n.read=true); saveDatabase(); renderView(false)" class="btn-press px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Mark All Read</button>
      </div>
      <div class="bg-white dark:bg-slate-900 rounded-2xl border divide-y divide-slate-100 dark:divide-slate-800">
        ${db.notifications.length === 0 ? `<div class="p-8 text-center text-xs text-slate-400">No notifications yet.</div>` : db.notifications.map(n => `<div class="p-4 text-xs"><div class="font-bold">${escapeHtml(n.title)}</div><div class="text-slate-500 mt-0.5">${escapeHtml(n.message)}</div></div>`).join('')}
      </div>
    </div>
  `;
}

function renderUsers(container, withAnimation = true) {
  if (currentUser?.role !== 'owner') { container.innerHTML = '<p class="text-sm text-rose-600">Owner access required.</p>'; return; }
  let presence = {}; try { presence = JSON.parse(localStorage.getItem('tindahanpro_presence_v1') || '{}'); } catch (_) {}
  const groups = [
    ['Owner', db.users.filter(u => u.role === 'owner')],
    ['Admins', db.users.filter(u => u.role === 'admin')],
    ['Cashiers', db.users.filter(u => u.role === 'cashier')],
    ['Disabled Accounts', db.users.filter(u => u.active === false)]
  ];
  container.innerHTML = `<div class="space-y-5 ${withAnimation ? 'transition-page' : ''}">
    <div class="flex flex-wrap items-center justify-between gap-3"><div><h1 class="text-xl sm:text-2xl font-extrabold">Staff & Account Management</h1><p class="text-xs text-slate-500 mt-1">Owner-only account controls. Staff peers do not see private account details.</p></div><button onclick="openAddStaffModal()" class="btn-press px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Staff</button></div>
    <div class="bg-white dark:bg-slate-900 rounded-2xl border p-4"><div class="font-bold text-sm">Your profile picture</div><p class="text-xs text-slate-500 mt-1">Staff can update their own picture from their profile. The picture is visible to store staff.</p><label class="inline-flex mt-3 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">Change my photo<input type="file" accept="image/*" class="hidden" onchange="updateOwnAvatar(this)"></label></div>
    ${groups.map(([title, users]) => `<section class="space-y-3"><div class="flex items-center justify-between"><h2 class="font-bold text-base">${title}</h2><span class="text-xs text-slate-500">${users.length} account(s)</span></div><div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">${users.length ? users.map(u => { const online = !!(presence[u.id] && Date.now()-presence[u.id].lastSeen < 45000); const active = u.active !== false; return `<article class="bg-white dark:bg-slate-900 p-4 rounded-2xl border"><div class="flex items-center gap-3"><div class="relative w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center overflow-hidden">${u.avatar ? `<img src="${u.avatar}" class="w-full h-full object-cover" alt="Profile">` : `<span class="font-bold">${escapeHtml((u.name||'?').slice(0,1).toUpperCase())}</span>`}<span class="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${online?'bg-emerald-500':'bg-slate-400'}"></span></div><div class="min-w-0 flex-1"><div class="font-bold text-sm">${escapeHtml(u.name)}</div><div class="text-xs text-slate-500">${escapeHtml(u.role)} · ${online?'Online':'Offline'}</div></div><span class="text-[10px] font-bold ${active?'text-emerald-600':'text-rose-600'}">${active?'ACTIVE':'DISABLED'}</span></div><div class="text-xs text-slate-500 mt-3">Email: ${escapeHtml(u.email||'—')}</div><div class="flex flex-wrap gap-2 mt-3">${u.id !== currentUser.id ? `<button onclick="ownerSetAccountStatus('${escapeHtml(u.id)}',${!active})" class="px-3 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white">${active?'Disable':'Enable'}</button><button onclick="ownerDeleteAccount('${escapeHtml(u.id)}')" class="px-3 py-2 rounded-lg text-xs font-bold border border-rose-300 text-rose-600">Delete</button>` : '<span class="text-xs text-slate-400">Current account · protected</span>'}</div></article>`; }).join('') : '<p class="text-xs text-slate-400">No accounts in this category.</p>'}</div></section>`).join('')}
    <p class="text-xs text-slate-500">Online indicators currently use a same-browser heartbeat. For accurate status across different computers, connect a shared Node.js backend and Socket.IO.</p>
  </div>`;
}

function updateOwnAvatar(input) {
  const file = input.files?.[0]; if (!file || !currentUser) return;
  if (!file.type.startsWith('image/') || file.size > 1024*1024) { showToast('Choose an image under 1 MB.', 'error'); input.value=''; return; }
  const reader = new FileReader(); reader.onload = () => { const user=db.users.find(u=>u.id===currentUser.id); if(!user)return; user.avatar=reader.result; logAudit('Profile Photo Updated', `Updated own profile photo (${user.role})`); saveDatabase(); renderView(false); showToast('Profile photo updated.'); }; reader.readAsDataURL(file);
}

function ownerSetAccountStatus(id, active) {
  if (currentUser?.role !== 'owner') { showToast('Only the Owner can change account status.', 'error'); return; }
  try { const manager=new AdminManagement(); manager.setAccountActive(id, active); db=loadDatabase(); currentUser=db.users.find(u=>u.id===currentUser.id); renderView(false); showToast(`Account ${active?'enabled':'disabled'}.`); } catch(e) { showToast(e.message,'error'); }
}
function ownerDeleteAccount(id) {
  if (currentUser?.role !== 'owner') { showToast('Only the Owner can delete accounts.', 'error'); return; }
  if (!confirm('Permanently delete this account? Historical sales and audit records will be retained.')) return;
  try { const manager=new AdminManagement(); manager.deleteAccount(id); db=loadDatabase(); currentUser=db.users.find(u=>u.id===currentUser.id); renderView(false); showToast('Account deleted.'); } catch(e) { showToast(e.message,'error'); }
}

function openAddStaffModal() {
  showSmoothModal('Add Staff Account', `
    <form id="staffForm" class="space-y-4">
      <div><label class="block text-xs font-semibold mb-1">Full Name *</label><input id="stName" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Email *</label><input type="email" id="stEmail" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
      <div><label class="block text-xs font-semibold mb-1">Role</label><select id="stRole" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"><option value="cashier">Cashier</option><option value="admin">Admin</option></select></div>
      <div>
        <div class="flex justify-between mb-1">
          <label class="block text-xs font-semibold">Password *</label>
          <button type="button" id="stPassToggle" onclick="const i=document.getElementById('stPass'); i.type=i.type==='password'?'text':'password'; this.textContent=i.type==='password'?'Show':'Hide';" class="text-xs text-indigo-600 font-semibold">Show</button>
        </div>
        <input type="password" id="stPass" required class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm">
      </div>
      <div class="flex justify-end gap-2"><button type="button" onclick="hideSmoothModal()" class="btn-press px-4 py-2 rounded-xl border text-xs">Cancel</button><button type="submit" class="btn-press px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Create</button></div>
    </form>
  `, 'max-w-md');
  document.getElementById('staffForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('stEmail').value.trim().toLowerCase();
    if (db.users.some(u => String(u.email).toLowerCase() === email) || db.pendingUsers.some(u => String(u.email).toLowerCase() === email)) {
      showToast('That email already exists or is pending.', 'error'); return;
    }
    const role = document.getElementById('stRole').value;
    if (role === 'admin' && currentUser?.role !== 'owner') { showToast('Only the Owner can create Admin accounts.', 'error'); return; }
    db.users.push({ id: 'u_' + Date.now(), name: document.getElementById('stName').value.trim(), email, role, password: document.getElementById('stPass').value, active: true, permissions: defaultRolePermissions(role), createdAt: new Date().toISOString() });
    db.auditLogs.unshift({ id:'al_'+Date.now(), user:currentUser.name, role:currentUser.role, action:'Create Staff Account', details:`Created ${role}: ${email}`, timestamp:new Date().toISOString() });
    saveDatabase(); hideSmoothModal(); renderView(true); showToast('Staff account created.');
  });
}

function renderSettings(container, withAnimation = true) {
  const s = db.settings;
  container.innerHTML = `
    <div class="space-y-6 max-w-3xl ${withAnimation ? 'transition-page' : ''}">
      <h1 class="text-xl sm:text-2xl font-extrabold">Settings, Currency & Privacy</h1>
      <form id="setForm" class="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label class="block text-xs font-semibold mb-1">Store Name</label><input id="cfgName" value="${escapeHtml(s.storeName)}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
          <div>
            <label class="block text-xs font-semibold mb-1">Currency Symbol</label>
            <select id="cfgCurr" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm">
              ${['₱', '$', '€', '£', '¥', 'SGD ', 'AED '].map(c => `<option value="${escapeHtml(c)}" ${s.currency===c?'selected':''}>${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-2"><label class="block text-xs font-semibold mb-1">Store Address</label><input id="cfgAddr" value="${escapeHtml(s.address)}" class="w-full px-3.5 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-sm"></div>
        </div>
        <button type="submit" class="btn-press px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save Settings</button>
      </form>

      <div class="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
        <button onclick="openPrivacyModal('privacy')" class="btn-press px-4 py-2 rounded-xl border text-xs font-bold">Privacy Policy</button>
        <button onclick="openPrivacyModal('cookies')" class="btn-press px-4 py-2 rounded-xl border text-xs font-bold">Cookie Preferences</button>
        <button onclick="wipeAllStoreData()" class="btn-press px-4 py-2 rounded-xl border border-rose-300 text-rose-600 text-xs font-bold">Wipe Store Data</button>
      </div>
    </div>
  `;
  document.getElementById('setForm').addEventListener('submit', (e) => {
    e.preventDefault();
    db.settings.storeName = document.getElementById('cfgName').value.trim() || 'My Store';
    db.settings.currency = document.getElementById('cfgCurr').value || '₱';
    db.settings.address = document.getElementById('cfgAddr').value.trim();
    saveDatabase(); renderSidebar(); showToast('Settings saved.');
  });
}

function wipeAllStoreData() {
  if (!confirm('Erase all store products, sales, categories, suppliers, and expenses?')) return;
  const usersCopy = db.users;
  const settingsCopy = db.settings;
  db = getEmptyDatabase();
  db.users = usersCopy;
  db.settings = settingsCopy;
  saveDatabase(); renderView(true); showToast('All store records cleared.');
}

/* ============================================================================
   BOOT
============================================================================ */
(function init() {
  const savedTheme = getCookie('tindahan_theme') || localStorage.getItem('tindahan_theme');
  if (savedTheme === 'dark') document.documentElement.classList.add('dark');

  updateNotificationBadge();
  initCookieBanner();

  const savedSessionUserId = sessionStorage.getItem(SESSION_KEY);
  const sessionUser = db.users.find(u => u.id === savedSessionUserId && u.active);
  if (sessionUser) {
    currentUser = sessionUser;
    const screen = document.getElementById('loginScreen');
    const shell = document.getElementById('appShell');
    if (screen) screen.classList.add('hidden');
    if (shell) shell.classList.remove('hidden');
    activePage = currentUser.role === 'cashier' ? 'pos' : 'dashboard';
    renderSidebar();
    renderView(true);
  } else {
    showLoginScreen();
  }
})();
