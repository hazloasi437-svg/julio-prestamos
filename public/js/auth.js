const AUTH_STORAGE_KEY = 'julio_prestamos_web_auth_v1';
const SESSION_STORAGE_KEY = 'julio_prestamos_web_session_v1';

const SYSTEM_PERMISSIONS = [
  { key: 'dashboard.ver', module: 'Operaciones', label: 'Ver Resumen Financiero', description: 'Acceso a métricas generales y cobros próximos.' },
  { key: 'prestamos.ver', module: 'Préstamos', label: 'Ver Cronograma y Contratos', description: 'Consultar tablas de amortización y detalle de préstamos.' },
  { key: 'prestamos.crear', module: 'Préstamos', label: 'Crear Préstamos', description: 'Registrar préstamos nuevos o en curso.' },
  { key: 'prestamos.editar', module: 'Préstamos', label: 'Modificar y Eliminar Préstamos', description: 'Editar montos, tasas, plazos o borrar contratos.' },
  { key: 'cobros.registrar', module: 'Cobranza', label: 'Registrar Cobros', description: 'Recibir pagos, subir comprobantes y emitir recibos.' },
  { key: 'clientes.ver', module: 'Clientes', label: 'Ver Cartera de Clientes', description: 'Consultar datos de prestatarios y métodos de pago.' },
  { key: 'clientes.gestionar', module: 'Clientes', label: 'Gestionar Clientes y Métodos', description: 'Crear, eliminar clientes, métodos de pago y respaldos.' },
  { key: 'usuarios.gestionar', module: 'Seguridad', label: 'Gestión de Usuarios', description: 'Crear, editar, suspender y eliminar cuentas de usuario.' },
  { key: 'roles.gestionar', module: 'Seguridad', label: 'Gestión de Roles y Permisos', description: 'Crear roles y configurar permisos de acceso.' },
  { key: 'auditoria.ver', module: 'Seguridad', label: 'Ver Bitácora de Seguridad', description: 'Auditar inicios de sesión, cierres y accesos denegados.' }
];

function sha256Hex(message) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = message.length * 8;
  let hash = sha256Hex.h = sha256Hex.h || [];
  let k = sha256Hex.k = sha256Hex.k || [];
  let primeCounter = k.length;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  let msg = unescape(encodeURIComponent(message));
  msg += '\x80';
  while (msg.length % 64 - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = ((asciiBitLength / maxWord) | 0);
  words[words.length] = (asciiBitLength);
  const currentHash = hash.slice(0);
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, j += 16);
    const oldHash = currentHash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = currentHash[0];
      const e = currentHash[4];
      const temp1 = currentHash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & currentHash[5]) ^ ((~e) & currentHash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & currentHash[1]) ^ (a & currentHash[2]) ^ (currentHash[1] & currentHash[2]));
      currentHash.unshift((temp1 + temp2) | 0);
      currentHash[4] = (currentHash[4] + temp1) | 0;
      currentHash.pop();
    }
    for (let i = 0; i < 8; i++) {
      currentHash[i] = (currentHash[i] + oldHash[i]) | 0;
    }
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (currentHash[i] >> (j * 8)) & 255;
      result += ((b < 16) ? 0 : '') + b.toString(16);
    }
  }
  return result;
}

function hashPassword(plainText, salt = 'jp_web_salt_2026') {
  return sha256Hex(`${salt}:${plainText}`);
}

function getInitialAuthData() {
  const roles = [
    {
      id: 'role_admin',
      name: 'Administrador General',
      description: 'Control total del sistema, cartera, usuarios, roles y auditoría.',
      color: 'emerald',
      isSystem: true,
      permissions: SYSTEM_PERMISSIONS.map(p => p.key)
    },
    {
      id: 'role_oficial',
      name: 'Oficial de Préstamos',
      description: 'Gestiona clientes, crea o modifica préstamos y registra cobros.',
      color: 'sky',
      isSystem: true,
      permissions: ['dashboard.ver', 'prestamos.ver', 'prestamos.crear', 'prestamos.editar', 'cobros.registrar', 'clientes.ver', 'clientes.gestionar']
    },
    {
      id: 'role_cobrador',
      name: 'Cobrador de Ruta',
      description: 'Consulta cobros pendientes, registra pagos y emite recibos.',
      color: 'amber',
      isSystem: true,
      permissions: ['dashboard.ver', 'prestamos.ver', 'cobros.registrar', 'clientes.ver']
    },
    {
      id: 'role_auditor',
      name: 'Auditor / Consulta',
      description: 'Acceso de solo lectura a métricas, cronogramas y bitácora de seguridad.',
      color: 'indigo',
      isSystem: true,
      permissions: ['dashboard.ver', 'prestamos.ver', 'clientes.ver', 'auditoria.ver']
    }
  ];

  const users = [
    {
      id: 'USR-001',
      fullName: 'Julio Administrador',
      username: 'admin',
      email: 'admin@julioprestamos.do',
      passwordHash: hashPassword('Admin123*'),
      roleId: 'role_admin',
      status: 'activo',
      createdAt: new Date().toISOString(),
      lastLogin: null
    },
    {
      id: 'USR-002',
      fullName: 'Laura Oficial',
      username: 'oficial',
      email: 'oficial@julioprestamos.do',
      passwordHash: hashPassword('Oficial123*'),
      roleId: 'role_oficial',
      status: 'activo',
      createdAt: new Date().toISOString(),
      lastLogin: null
    },
    {
      id: 'USR-003',
      fullName: 'Marcos Cobrador',
      username: 'cobrador',
      email: 'cobrador@julioprestamos.do',
      passwordHash: hashPassword('Cobrador123*'),
      roleId: 'role_cobrador',
      status: 'activo',
      createdAt: new Date().toISOString(),
      lastLogin: null
    },
    {
      id: 'USR-004',
      fullName: 'Sofía Auditora',
      username: 'auditor',
      email: 'auditor@julioprestamos.do',
      passwordHash: hashPassword('Auditor123*'),
      roleId: 'role_auditor',
      status: 'activo',
      createdAt: new Date().toISOString(),
      lastLogin: null
    }
  ];

  return {
    roles: roles,
    users: users,
    auditLogs: [
      {
        id: 'LOG-' + Date.now(),
        timestamp: new Date().toISOString(),
        actorUsername: 'sistema',
        actorName: 'Sistema',
        event: 'INICIALIZACION',
        status: 'ok',
        detail: 'Módulo de autenticación, roles y permisos inicializado.'
      }
    ],
    failedAttempts: {}
  };
}

class AuthManager {
  constructor() {
    this.authState = this.loadAuthState();
    this.session = this.loadSession();
  }

  loadAuthState() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.roles)) {
          if (!parsed.failedAttempts) parsed.failedAttempts = {};
          if (!parsed.auditLogs) parsed.auditLogs = [];
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Error loading auth state:', e);
    }
    const initial = getInitialAuthData();
    this.saveAuthState(initial);
    return initial;
  }

  saveAuthState(stateObj) {
    const s = stateObj || this.authState;
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(s));
    } catch (e) {
      console.error('Error saving auth state:', e);
    }
  }

  loadSession() {
    try {
      const rawLocal = localStorage.getItem(SESSION_STORAGE_KEY);
      const rawSession = sessionStorage.getItem(SESSION_STORAGE_KEY);
      const raw = rawSession || rawLocal;
      if (!raw) return null;
      const sess = JSON.parse(raw);
      if (!sess || !sess.userId || !sess.token) return null;
      const user = this.authState.users.find(u => u.id === sess.userId);
      if (!user || user.status !== 'activo') {
        this.clearSessionStorage();
        return null;
      }
      return sess;
    } catch (e) {
      return null;
    }
  }

  clearSessionStorage() {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }

  recordAudit(event, status, detail, actorOverride = null) {
    const current = this.getCurrentUser();
    const actorUsername = actorOverride ? actorOverride.username : (current ? current.username : 'invitado');
    const actorName = actorOverride ? actorOverride.fullName : (current ? current.fullName : 'Visitante');

    this.authState.auditLogs.unshift({
      id: 'LOG-' + Date.now() + '-' + Math.floor(100 + Math.random() * 899),
      timestamp: new Date().toISOString(),
      actorUsername: actorUsername,
      actorName: actorName,
      event: event,
      status: status,
      detail: detail
    });

    if (this.authState.auditLogs.length > 250) {
      this.authState.auditLogs = this.authState.auditLogs.slice(0, 250);
    }
    this.saveAuthState();
  }

  getPermissionsCatalog() {
    return SYSTEM_PERMISSIONS;
  }

  getRoles() {
    return this.authState.roles || [];
  }

  getRoleById(roleId) {
    return (this.authState.roles || []).find(r => r.id === roleId) || null;
  }

  getUsers() {
    return this.authState.users || [];
  }

  getUserById(userId) {
    return (this.authState.users || []).find(u => u.id === userId) || null;
  }

  getAuditLogs() {
    return this.authState.auditLogs || [];
  }

  isAuthenticated() {
    return Boolean(this.session && this.getCurrentUser());
  }

  getCurrentUser() {
    if (!this.session) return null;
    const u = this.getUserById(this.session.userId);
    if (!u || u.status !== 'activo') return null;
    return u;
  }

  getCurrentRole() {
    const user = this.getCurrentUser();
    if (!user) return null;
    return this.getRoleById(user.roleId);
  }

  getCurrentPermissions() {
    const role = this.getCurrentRole();
    return role ? (role.permissions || []) : [];
  }

  hasPermission(permissionKey) {
    if (!this.isAuthenticated()) return false;
    const perms = this.getCurrentPermissions();
    return perms.includes(permissionKey);
  }

  hasAnyPermission(permissionKeys = []) {
    return permissionKeys.some(k => this.hasPermission(k));
  }

  authorize(permissionKey, actionLabel = 'realizar esta acción') {
    if (!this.isAuthenticated()) {
      return { allowed: false, reason: 'Sesión no iniciada.' };
    }
    if (this.hasPermission(permissionKey)) {
      return { allowed: true };
    }
    const permMeta = SYSTEM_PERMISSIONS.find(p => p.key === permissionKey);
    const permLabel = permMeta ? permMeta.label : permissionKey;
    this.recordAudit(
      'ACCESO_DENEGADO',
      'error',
      `Intento bloqueado al ${actionLabel} (requiere permiso: ${permLabel}).`
    );
    return {
      allowed: false,
      reason: `No tienes autorización para ${actionLabel}. Permiso requerido: "${permLabel}".`,
      requiredPermission: permissionKey
    };
  }

  login(identifier, password, rememberMe = true) {
    const idNorm = (identifier || '').trim().toLowerCase();
    const passStr = password || '';

    if (!idNorm || !passStr) {
      return { ok: false, error: 'Debes ingresar usuario o correo y contraseña.' };
    }

    const user = this.authState.users.find(
      u => u.username.toLowerCase() === idNorm || u.email.toLowerCase() === idNorm
    );

    if (!user) {
      this.recordAudit('LOGIN_FALLIDO', 'error', `Usuario inexistente: "${idNorm}".`, { username: idNorm, fullName: 'Desconocido' });
      return { ok: false, error: 'Usuario o contraseña incorrectos.' };
    }

    if (user.status !== 'activo') {
      this.recordAudit('LOGIN_SUSPENDIDO', 'error', `Intento de ingreso con cuenta inactiva (${user.username}).`, user);
      return { ok: false, error: 'Esta cuenta está desactivada o suspendida. Contacta al Administrador.' };
    }

    const candidateHash = hashPassword(passStr);
    if (candidateHash !== user.passwordHash) {
      this.recordAudit('LOGIN_FALLIDO', 'error', `Contraseña incorrecta para ${user.username}.`, user);
      return { ok: false, error: 'Usuario o contraseña incorrectos.' };
    }

    user.lastLogin = new Date().toISOString();

    const token = sha256Hex(`${user.id}:${Date.now()}:${Math.random()}`);
    const sessionObj = {
      userId: user.id,
      username: user.username,
      token: token,
      loginAt: new Date().toISOString(),
      rememberMe: Boolean(rememberMe)
    };

    this.session = sessionObj;
    this.clearSessionStorage();
    if (rememberMe) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
    } else {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
    }

    const role = this.getRoleById(user.roleId);
    this.recordAudit('INICIO_SESION', 'ok', `Inicio de sesión exitoso con rol "${role ? role.name : user.roleId}".`, user);
    this.saveAuthState();

    return { ok: true, user: user, role: role, session: sessionObj };
  }

  logout() {
    const user = this.getCurrentUser();
    if (user) {
      this.recordAudit('CIERRE_SESION', 'ok', `El usuario ${user.username} cerró sesión correctamente.`, user);
    }
    this.session = null;
    this.clearSessionStorage();
    return true;
  }

  createUser(data) {
    const authCheck = this.authorize('usuarios.gestionar', 'crear usuarios');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const username = (data.username || '').trim().toLowerCase();
    const email = (data.email || '').trim().toLowerCase();
    const fullName = (data.fullName || '').trim();
    const password = data.password || '';
    const roleId = data.roleId;

    if (!fullName || !username || !password || !roleId) {
      throw new Error('Todos los campos obligatorios deben completarse.');
    }
    if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
      throw new Error('El nombre de usuario debe tener entre 3 y 24 caracteres sin espacios.');
    }
    if (password.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }
    const exists = this.authState.users.some(
      u => u.username.toLowerCase() === username || (email && u.email.toLowerCase() === email)
    );
    if (exists) {
      throw new Error('Ya existe un usuario registrado con ese nombre de usuario o correo.');
    }
    const role = this.getRoleById(roleId);
    if (!role) {
      throw new Error('El rol seleccionado no existe.');
    }

    const newUser = {
      id: 'USR-' + Math.floor(100 + Math.random() * 899) + '-' + Date.now().toString().slice(-3),
      fullName: fullName,
      username: username,
      email: email || `${username}@julioprestamos.do`,
      passwordHash: hashPassword(password),
      roleId: roleId,
      status: data.status === 'inactivo' ? 'inactivo' : 'activo',
      createdAt: new Date().toISOString(),
      lastLogin: null
    };

    this.authState.users.unshift(newUser);
    this.recordAudit('USUARIO_CREADO', 'ok', `Usuario "${newUser.username}" creado con rol "${role.name}".`);
    this.saveAuthState();
    return newUser;
  }

  updateUser(userId, data) {
    const authCheck = this.authorize('usuarios.gestionar', 'editar usuarios');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const user = this.getUserById(userId);
    if (!user) throw new Error('Usuario no encontrado.');

    const currentUser = this.getCurrentUser();
    if (currentUser && currentUser.id === user.id && data.status === 'inactivo') {
      throw new Error('No puedes desactivar tu propia cuenta mientras tienes sesión iniciada.');
    }

    if (user.roleId === 'role_admin' && (data.roleId !== 'role_admin' || data.status === 'inactivo')) {
      const otherAdmins = this.authState.users.filter(
        u => u.id !== user.id && u.roleId === 'role_admin' && u.status === 'activo'
      );
      if (otherAdmins.length === 0) {
        throw new Error('Debe permanecer al menos un Administrador activo en el sistema.');
      }
    }

    if (data.fullName) user.fullName = data.fullName.trim();
    if (data.email !== undefined) {
      const emailNorm = data.email.trim().toLowerCase();
      const dup = this.authState.users.some(u => u.id !== user.id && emailNorm && u.email.toLowerCase() === emailNorm);
      if (dup) throw new Error('El correo ya pertenece a otro usuario.');
      user.email = emailNorm || user.email;
    }
    if (data.roleId) {
      const role = this.getRoleById(data.roleId);
      if (!role) throw new Error('Rol inválido.');
      user.roleId = data.roleId;
    }
    if (data.status) {
      user.status = data.status === 'inactivo' ? 'inactivo' : 'activo';
    }
    if (data.password && data.password.trim().length > 0) {
      if (data.password.trim().length < 6) {
        throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
      }
      user.passwordHash = hashPassword(data.password.trim());
    }

    this.recordAudit('USUARIO_ACTUALIZADO', 'ok', `Datos o rol actualizados para "${user.username}".`);
    this.saveAuthState();
    return user;
  }

  toggleUserStatus(userId) {
    const user = this.getUserById(userId);
    if (!user) throw new Error('Usuario no encontrado.');
    const nextStatus = user.status === 'activo' ? 'inactivo' : 'activo';
    return this.updateUser(userId, { status: nextStatus, roleId: user.roleId });
  }

  deleteUser(userId) {
    const authCheck = this.authorize('usuarios.gestionar', 'eliminar usuarios');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const user = this.getUserById(userId);
    if (!user) throw new Error('Usuario no encontrado.');

    const currentUser = this.getCurrentUser();
    if (currentUser && currentUser.id === user.id) {
      throw new Error('No puedes eliminar el usuario con el que iniciaste sesión.');
    }

    if (user.roleId === 'role_admin') {
      const otherAdmins = this.authState.users.filter(
        u => u.id !== user.id && u.roleId === 'role_admin' && u.status === 'activo'
      );
      if (otherAdmins.length === 0) {
        throw new Error('No se puede eliminar al único Administrador activo.');
      }
    }

    this.authState.users = this.authState.users.filter(u => u.id !== userId);
    this.recordAudit('USUARIO_ELIMINADO', 'ok', `Usuario "${user.username}" eliminado del sistema.`);
    this.saveAuthState();
    return true;
  }

  changeOwnPassword(currentPassword, newPassword) {
    const user = this.getCurrentUser();
    if (!user) throw new Error('No hay sesión activa.');
    if (hashPassword(currentPassword) !== user.passwordHash) {
      throw new Error('La contraseña actual no es correcta.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
    }
    user.passwordHash = hashPassword(newPassword);
    this.recordAudit('CLAVE_CAMBIADA', 'ok', `El usuario "${user.username}" actualizó su contraseña.`);
    this.saveAuthState();
    return true;
  }

  createRole(data) {
    const authCheck = this.authorize('roles.gestionar', 'crear roles');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const name = (data.name || '').trim();
    const description = (data.description || '').trim();
    const permissions = Array.isArray(data.permissions) ? data.permissions : [];
    const color = data.color || 'emerald';

    if (!name) throw new Error('El nombre del rol es obligatorio.');
    if (this.authState.roles.some(r => r.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Ya existe un rol con ese nombre.');
    }

    const newRole = {
      id: 'role_' + Date.now(),
      name: name,
      description: description || 'Rol personalizado',
      color: color,
      isSystem: false,
      permissions: permissions
    };

    this.authState.roles.push(newRole);
    this.recordAudit('ROL_CREADO', 'ok', `Rol "${newRole.name}" creado con ${permissions.length} permiso(s).`);
    this.saveAuthState();
    return newRole;
  }

  updateRole(roleId, data) {
    const authCheck = this.authorize('roles.gestionar', 'modificar roles y permisos');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const role = this.getRoleById(roleId);
    if (!role) throw new Error('Rol no encontrado.');

    if (data.name && data.name.trim()) {
      role.name = data.name.trim();
    }
    if (data.description !== undefined) {
      role.description = data.description.trim();
    }
    if (data.color) {
      role.color = data.color;
    }
    if (Array.isArray(data.permissions)) {
      if (role.id === 'role_admin') {
        const mustHave = new Set(data.permissions);
        mustHave.add('usuarios.gestionar');
        mustHave.add('roles.gestionar');
        role.permissions = Array.from(mustHave);
      } else {
        role.permissions = data.permissions;
      }
    }

    this.recordAudit('ROL_ACTUALIZADO', 'ok', `Permisos modificados en rol "${role.name}" (${role.permissions.length} activos).`);
    this.saveAuthState();
    return role;
  }

  deleteRole(roleId) {
    const authCheck = this.authorize('roles.gestionar', 'eliminar roles');
    if (!authCheck.allowed) throw new Error(authCheck.reason);

    const role = this.getRoleById(roleId);
    if (!role) throw new Error('Rol no encontrado.');
    if (role.id === 'role_admin') {
      throw new Error('El rol Administrador General está protegido y no puede eliminarse.');
    }
    const assignedUsers = this.authState.users.filter(u => u.roleId === roleId);
    if (assignedUsers.length > 0) {
      throw new Error(`No puedes eliminar el rol "${role.name}" porque tiene ${assignedUsers.length} usuario(s) asignado(s).`);
    }

    this.authState.roles = this.authState.roles.filter(r => r.id !== roleId);
    this.recordAudit('ROL_ELIMINADO', 'ok', `Rol "${role.name}" eliminado.`);
    this.saveAuthState();
    return true;
  }
}

window.authManager = new AuthManager();
