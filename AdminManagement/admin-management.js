/* ============================================================================
   TINDAHANPRO — ADMIN & STAFF ACCOUNT MANAGEMENT MODULE
============================================================================ */

const ADMIN_DB_KEY = 'tindahanpro_clean_db_v1';
const ADMIN_SESSION_KEY = 'tindahanpro_session_v1';

const DEFAULT_PERMISSIONS = {
  owner: {
    manageAdmins: true,
    manageCashiers: true,
    approveRequests: true,
    viewLogs: true,
    viewReports: true,
    manageSettings: true,
    viewAlerts: true,
    processSales: true,
    requestRefund: true,
    requestVoid: true
  },
  admin: {
    manageAdmins: false,
    manageCashiers: true,
    approveRequests: true,
    viewLogs: true,
    viewReports: true,
    manageSettings: false,
    viewAlerts: true,
    processSales: true,
    requestRefund: true,
    requestVoid: true
  },
  cashier: {
    manageAdmins: false,
    manageCashiers: false,
    approveRequests: false,
    viewLogs: false,
    viewReports: false,
    manageSettings: false,
    viewAlerts: false,
    processSales: true,
    requestRefund: true,
    requestVoid: true
  }
};

class AdminManagement {
  constructor({ dbKey = ADMIN_DB_KEY, sessionKey = ADMIN_SESSION_KEY, maxFailedAttempts = 5, lockoutMinutes = 15 } = {}) {
    this.dbKey = dbKey;
    this.sessionKey = sessionKey;
    this.maxFailedAttempts = maxFailedAttempts;
    this.lockoutMinutes = lockoutMinutes;
  }

  _loadDb() {
    let parsed = {};
    try {
      parsed = JSON.parse(localStorage.getItem(this.dbKey) || '{}');
    } catch {
      parsed = {};
    }

    return {
      settings: { storeName: 'My Store', ...(parsed.settings || {}) },
      users: Array.isArray(parsed.users) ? parsed.users : [],
      pendingUsers: Array.isArray(parsed.pendingUsers) ? parsed.pendingUsers : [],
      approvalHistory: Array.isArray(parsed.approvalHistory) ? parsed.approvalHistory : [],
      registrationHistory: Array.isArray(parsed.registrationHistory) ? parsed.registrationHistory : [],
      loginAttempts: parsed.loginAttempts && typeof parsed.loginAttempts === 'object' ? parsed.loginAttempts : {},
      securityAlerts: Array.isArray(parsed.securityAlerts) ? parsed.securityAlerts : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      __raw: parsed
    };
  }

  _saveDb(db) {
    const merged = {
      ...(db.__raw || {}),
      settings: db.settings,
      users: db.users,
      pendingUsers: db.pendingUsers,
      approvalHistory: db.approvalHistory,
      registrationHistory: db.registrationHistory,
      loginAttempts: db.loginAttempts,
      securityAlerts: db.securityAlerts,
      auditLogs: db.auditLogs,
      notifications: db.notifications
    };
    delete merged.__raw;
    localStorage.setItem(this.dbKey, JSON.stringify(merged));
  }

  _getActor(db) {
    const sessionId = sessionStorage.getItem(this.sessionKey);
    return db.users.find(u => u.id === sessionId && u.active) || null;
  }

  _assertRole(actor, allowedRoles, actionLabel) {
    if (!actor || !allowedRoles.includes(actor.role)) {
      throw new Error(`Unauthorized: ${actionLabel} requires ${allowedRoles.join(' or ')}.`);
    }
  }

  _recordAudit(db, actor, action, details, targetId = null) {
    db.auditLogs.unshift({
      id: 'al_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      user: actor ? actor.name : 'System',
      actorId: actor ? actor.id : null,
      role: actor ? actor.role : 'system',
      action,
      details,
      targetId,
      timestamp: new Date().toISOString()
    });
  }

  _raiseAlert(db, severity, message, meta = {}) {
    db.securityAlerts.unshift({
      id: 'sec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      severity,
      message,
      meta,
      resolved: false,
      timestamp: new Date().toISOString()
    });
  }

  async _hashPassword(password, salt = null) {
    const usedSalt = salt || (crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()));
    if (crypto?.subtle) {
      const enc = new TextEncoder();
      const data = enc.encode(`${usedSalt}:${password}`);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      return { salt: usedSalt, hash: hex };
    }
    return { salt: usedSalt, hash: btoa(unescape(encodeURIComponent(`${usedSalt}:${password}`))) };
  }

  _countActiveOwners(db) {
    return db.users.filter(u => u.role === 'owner' && u.active).length;
  }

  async createAdminAccount({ name, email, password, permissions = {} }) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner'], 'creating Admin accounts');

    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!name || !normalizedEmail || String(password || '').length < 4) {
      throw new Error('Name, valid email, and password (min 4 chars) are required.');
    }
    if (db.users.some(u => String(u.email || '').toLowerCase() === normalizedEmail)) {
      throw new Error('An account with this email already exists.');
    }

    const cred = await this._hashPassword(password);
    const nowIso = new Date().toISOString();
    const adminUser = {
      id: 'u_' + Date.now(),
      name: name.trim(),
      email: normalizedEmail,
      password,
      passwordHash: cred.hash,
      passwordSalt: cred.salt,
      role: 'admin',
      active: true,
      permissions: { ...DEFAULT_PERMISSIONS.admin, ...permissions },
      createdAt: nowIso,
      createdBy: actor.id
    };

    db.users.push(adminUser);
    db.registrationHistory.unshift({
      id: 'reg_' + Date.now(),
      userId: adminUser.id,
      name: adminUser.name,
      email: adminUser.email,
      role: 'admin',
      source: 'owner_created',
      createdBy: actor.name,
      timestamp: nowIso
    });

    this._recordAudit(db, actor, 'Create Admin Account', `Created admin ${adminUser.email}`, adminUser.id);
    this._saveDb(db);
    return adminUser;
  }

  async reviewAdminRequest(requestId, decision, permissions = {}) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner'], 'approving or rejecting Admin requests');

    const idx = db.pendingUsers.findIndex(r => r.id === requestId);
    if (idx === -1) throw new Error('Pending request not found.');

    const req = db.pendingUsers[idx];
    const nowIso = new Date().toISOString();
    const status = decision === 'approve' ? 'approved' : 'denied';
    const normalizedEmail = String(req.email || '').trim().toLowerCase();

    let createdUser = null;
    if (decision === 'approve') {
      const existing = db.users.find(u => String(u.email || '').toLowerCase() === normalizedEmail);
      if (existing) {
        createdUser = existing;
      } else {
        const cred = await this._hashPassword(req.password || (crypto?.randomUUID ? crypto.randomUUID() : String(Date.now())));
        createdUser = {
          id: 'u_' + Date.now(),
          name: req.name,
          email: normalizedEmail,
          password: req.password,
          passwordHash: cred.hash,
          passwordSalt: cred.salt,
          role: 'admin',
          active: true,
          permissions: { ...DEFAULT_PERMISSIONS.admin, ...permissions },
          createdAt: nowIso,
          createdBy: actor.id
        };
        db.users.push(createdUser);
        db.registrationHistory.unshift({
          id: 'reg_' + Date.now(),
          userId: createdUser.id,
          name: createdUser.name,
          email: createdUser.email,
          role: 'admin',
          source: 'request_approved',
          createdBy: actor.name,
          timestamp: nowIso
        });
      }
    }

    db.approvalHistory.unshift({
      id: req.id,
      name: req.name,
      email: normalizedEmail,
      role: 'admin',
      status,
      reviewedBy: actor.name,
      reviewedAt: nowIso
    });
    db.pendingUsers.splice(idx, 1);

    this._recordAudit(db, actor, `Admin Request ${status.toUpperCase()}`, `${normalizedEmail}`, createdUser?.id || req.id);
    this._saveDb(db);
    return { status, user: createdUser };
  }

  setAccountActive(targetUserId, active) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'changing account status');

    const target = db.users.find(u => u.id === targetUserId);
    if (!target) throw new Error('Target account not found.');
    if (target.id === actor.id && !active) {
      throw new Error('You cannot deactivate your own active account.');
    }

    if (target.role === 'owner') {
      this._assertRole(actor, ['owner'], 'modifying Owner accounts');
      if (!active && this._countActiveOwners(db) <= 1) {
        throw new Error('Cannot deactivate the last active Owner account.');
      }
    } else if (target.role === 'admin' && actor.role !== 'owner') {
      throw new Error('Only an Owner can activate or deactivate Admin accounts.');
    }

    target.active = Boolean(active);
    this._recordAudit(
      db,
      actor,
      target.active ? 'Activate Account' : 'Deactivate Account',
      `${target.email} (${target.role}) -> ${target.active ? 'active' : 'inactive'}`,
      target.id
    );
    this._saveDb(db);
    return target;
  }

  deleteAccount(targetUserId) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'deleting accounts');

    const idx = db.users.findIndex(u => u.id === targetUserId);
    if (idx === -1) throw new Error('Account not found.');

    const target = db.users[idx];
    if (target.id === actor.id) {
      throw new Error('You cannot delete your own account while signed in.');
    }
    if (target.role === 'owner') {
      throw new Error('Owner accounts cannot be deleted.');
    }
    if (target.role === 'admin' && actor.role !== 'owner') {
      throw new Error('Admins are restricted from deleting other Admin accounts.');
    }

    db.users.splice(idx, 1);
    this._recordAudit(db, actor, 'Delete Account', `Deleted ${target.email} (${target.role})`, target.id);
    this._saveDb(db);
    return { deletedId: target.id, email: target.email };
  }

  async resetPassword(targetUserId, newPassword) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'resetting passwords');

    if (String(newPassword || '').length < 4) {
      throw new Error('New password must be at least 4 characters.');
    }

    const target = db.users.find(u => u.id === targetUserId);
    if (!target) throw new Error('Account not found.');
    if (target.role === 'owner' && actor.role !== 'owner') {
      throw new Error('Only an Owner can reset an Owner password.');
    }
    if (target.role === 'admin' && actor.role !== 'owner') {
      throw new Error('Only an Owner can reset an Admin password.');
    }

    const cred = await this._hashPassword(newPassword);
    target.password = newPassword;
    target.passwordHash = cred.hash;
    target.passwordSalt = cred.salt;
    target.passwordUpdatedAt = new Date().toISOString();

    this._recordAudit(db, actor, 'Reset Password', `Reset password for ${target.email} (${target.role})`, target.id);
    this._saveDb(db);
    return { id: target.id, email: target.email, passwordUpdatedAt: target.passwordUpdatedAt };
  }

  updatePermissions(targetUserId, overrides = {}) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'updating permissions');

    const target = db.users.find(u => u.id === targetUserId);
    if (!target) throw new Error('Account not found.');
    if (target.role === 'owner') {
      throw new Error('Owner permissions cannot be restricted.');
    }
    if (target.role === 'admin' && actor.role !== 'owner') {
      throw new Error('Only an Owner can modify Admin permissions.');
    }

    const base = DEFAULT_PERMISSIONS[target.role] || DEFAULT_PERMISSIONS.cashier;
    target.permissions = { ...base, ...(target.permissions || {}), ...overrides };

    this._recordAudit(db, actor, 'Update Permissions', `Updated permissions for ${target.email}`, target.id);
    this._saveDb(db);
    return target.permissions;
  }

  recordLoginAttempt(email, success) {
    const db = this._loadDb();
    const key = String(email || '').trim().toLowerCase();
    const now = Date.now();
    const entry = db.loginAttempts[key] || { email: key, count: 0, lockedUntil: 0, lastAttemptAt: null };

    if (success) {
      db.loginAttempts[key] = { email: key, count: 0, lockedUntil: 0, lastAttemptAt: new Date(now).toISOString() };
      this._saveDb(db);
      return { locked: false, attempts: 0 };
    }

    entry.count += 1;
    entry.lastAttemptAt = new Date(now).toISOString();

    let locked = false;
    if (entry.count >= this.maxFailedAttempts) {
      entry.lockedUntil = now + this.lockoutMinutes * 60 * 1000;
      locked = true;
      this._raiseAlert(
        db,
        'high',
        `Account temporarily locked due to ${entry.count} failed login attempts: ${key}`,
        { email: key, lockedUntil: new Date(entry.lockedUntil).toISOString() }
      );
    }

    db.loginAttempts[key] = entry;
    this._recordAudit(db, null, 'Failed Login', `Attempt #${entry.count} for ${key}`);
    this._saveDb(db);
    return { locked, attempts: entry.count, lockedUntil: entry.lockedUntil };
  }

  getActivityLogs({ role = null } = {}) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'viewing activity logs');
    return role ? db.auditLogs.filter(l => l.role === role) : db.auditLogs;
  }

  getSecurityAlerts({ includeResolved = false } = {}) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'viewing security alerts');
    return includeResolved ? db.securityAlerts : db.securityAlerts.filter(a => !a.resolved);
  }

  resolveSecurityAlert(alertId) {
    const db = this._loadDb();
    const actor = this._getActor(db);
    this._assertRole(actor, ['owner', 'admin'], 'resolving security alerts');

    const alert = db.securityAlerts.find(a => a.id === alertId);
    if (!alert) throw new Error('Security alert not found.');
    alert.resolved = true;
    alert.resolvedBy = actor.name;
    alert.resolvedAt = new Date().toISOString();

    this._recordAudit(db, actor, 'Resolve Security Alert', alert.message, alert.id);
    this._saveDb(db);
    return alert;
  }
}
window.AdminManagement = AdminManagement;
