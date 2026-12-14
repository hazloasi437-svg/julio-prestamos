document.addEventListener('DOMContentLoaded', () => {
  let activeView = 'dashboard';
  let activeLoanId = null;
  let activeClientesTab = 'personas';
  let currentComprobanteFotoBase64 = null;
  let currentReceiptPayment = null;
  let simFrequency = 'Quincenal';
  let currentThemeSetting = localStorage.getItem('julio_theme_pref') || 'auto';

  const VIEW_PERMISSIONS = {
    dashboard: { perm: 'dashboard.ver', title: 'Resumen General', action: 'ver el resumen financiero' },
    detalle: { perm: 'prestamos.ver', title: 'Cronograma de Préstamos', action: 'ver el cronograma de préstamos' },
    simulador: { perm: 'prestamos.crear', title: 'Registrar Nuevo Préstamo', action: 'registrar nuevos préstamos' },
    cobro: { perm: 'cobros.registrar', title: 'Cobranza y Recibos', action: 'registrar cobros' },
    clientes: { perm: 'clientes.ver', title: 'Cartera de Clientes', action: 'consultar la cartera de clientes' },
    usuarios: { perm: 'usuarios.gestionar', title: 'Gestión de Usuarios', action: 'administrar usuarios' },
    roles: { perm: 'roles.gestionar', title: 'Roles y Permisos', action: 'administrar roles y permisos' },
    auditoria: { perm: 'auditoria.ver', title: 'Bitácora de Seguridad', action: 'ver la bitácora de seguridad' },
    perfil: { perm: null, title: 'Mi Perfil y Permisos', action: 'ver tu perfil' },
    'acceso-denegado': { perm: null, title: 'Acceso Denegado (403)', action: 'ver aviso' }
  };

  function init() {
    initTheme();
    setupLoginForm();
    setupNavigation();
    setupDetalle();
    setupCobro();
    setupSimulador();
    setupClientes();
    setupSecurityUI();

    if (window.authManager.isAuthenticated()) {
      enterAuthenticatedApp();
    } else {
      showLoginScreen();
    }
  }

  function showLoginScreen() {
    document.getElementById('screen-login')?.classList.remove('hidden');
    document.getElementById('screen-app')?.classList.add('hidden');
    document.getElementById('login-error-box')?.classList.add('hidden');
    const passEl = document.getElementById('login-password');
    if (passEl) passEl.value = '';
    document.getElementById('login-identifier')?.focus();
  }

  function enterAuthenticatedApp() {
    document.getElementById('screen-login')?.classList.add('hidden');
    document.getElementById('screen-app')?.classList.remove('hidden');

    syncUserChrome();
    applyRoleBasedUI();

    const loans = window.loanStore.state.loans || [];
    if (loans.length > 0) {
      activeLoanId = loans[0].id;
    }

    navigate(getFirstAllowedView());
    checkUpcomingLoanNotifications();
  }

  function getFirstAllowedView() {
    const order = ['dashboard', 'detalle', 'cobro', 'clientes', 'simulador', 'usuarios', 'roles', 'auditoria', 'perfil'];
    for (const v of order) {
      const cfg = VIEW_PERMISSIONS[v];
      if (!cfg.perm || window.authManager.hasPermission(cfg.perm)) {
        return v;
      }
    }
    return 'perfil';
  }

  window.appVolverInicioPermitido = function () {
    navigate(getFirstAllowedView());
  };

  function syncUserChrome() {
    const user = window.authManager.getCurrentUser();
    const role = window.authManager.getCurrentRole();
    if (!user) return;

    const initials = user.fullName
      .split(' ')
      .map(p => p[0])
      .filter(Boolean)
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'US';

    const roleName = role ? role.name : 'Sin Rol';

    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setEl('sidebar-user-initials', initials);
    setEl('sidebar-user-name', user.fullName);
    setEl('sidebar-user-role', roleName);
    setEl('header-user-name', user.username);
    setEl('header-user-role', roleName);
  }

  function applyRoleBasedUI() {
    document.querySelectorAll('#app-sidebar .nav-btn').forEach(btn => {
      const perm = btn.dataset.perm;
      const lockEl = btn.querySelector('.perm-lock');
      if (!perm || window.authManager.hasPermission(perm)) {
        btn.classList.remove('opacity-50');
        if (lockEl) lockEl.classList.add('hidden');
      } else {
        btn.classList.add('opacity-50');
        if (lockEl) lockEl.classList.remove('hidden');
      }
    });

    const toggleEl = (id, allowed) => {
      const el = document.getElementById(id);
      if (el) {
        if (allowed) el.classList.remove('hidden');
        else el.classList.add('hidden');
      }
    };

    toggleEl('dash-btn-nuevo-prestamo', window.authManager.hasPermission('prestamos.crear'));
    toggleEl('dash-btn-nuevo-cliente', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('detalle-btn-edit-loan', window.authManager.hasPermission('prestamos.editar'));
    toggleEl('detalle-btn-registrar-cobro', window.authManager.hasPermission('cobros.registrar'));
    toggleEl('clientes-btn-nueva-persona', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('clientes-btn-nuevo-metodo', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('clientes-acciones-respaldo', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('sim-btn-crear-cliente-banner', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('sim-btn-nuevo-cliente-inline', window.authManager.hasPermission('clientes.gestionar'));
    toggleEl('detalle-empty-btn-crear', window.authManager.hasPermission('prestamos.crear'));
    toggleEl('cobro-empty-btn-crear', window.authManager.hasPermission('prestamos.crear'));
  }

  function setupLoginForm() {
    const form = document.getElementById('form-login');
    const toggleBtn = document.getElementById('btn-toggle-login-pass');
    const passInput = document.getElementById('login-password');
    const toggleIcon = document.getElementById('icon-toggle-login-pass');

    if (toggleBtn && passInput) {
      toggleBtn.addEventListener('click', () => {
        const isPass = passInput.type === 'password';
        passInput.type = isPass ? 'text' : 'password';
        if (toggleIcon) toggleIcon.textContent = isPass ? 'visibility_off' : 'visibility';
      });
    }

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const identifier = document.getElementById('login-identifier').value;
        const password = document.getElementById('login-password').value;
        const remember = document.getElementById('login-remember').checked;

        const res = window.authManager.login(identifier, password, remember);
        const errBox = document.getElementById('login-error-box');
        const errText = document.getElementById('login-error-text');

        if (!res.ok) {
          if (errText) errText.textContent = res.error;
          if (errBox) errBox.classList.remove('hidden');
          return;
        }

        if (errBox) errBox.classList.add('hidden');
        enterAuthenticatedApp();
        showNotification(`Bienvenido, ${res.user.fullName}`);
      });
    }
  }

  window.appRellenarCredenciales = function (username, password) {
    const idEl = document.getElementById('login-identifier');
    const passEl = document.getElementById('login-password');
    const errBox = document.getElementById('login-error-box');
    if (idEl) idEl.value = username;
    if (passEl) passEl.value = password;
    if (errBox) errBox.classList.add('hidden');
  };

  window.appCerrarSesion = function () {
    window.authManager.logout();
    document.getElementById('dropdown-notificaciones')?.classList.add('hidden');
    window.appToggleSidebar(false);
    showLoginScreen();
    showNotification('Sesión cerrada correctamente.');
  };

  window.appToggleSidebar = function (open) {
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (!sidebar || !overlay) return;
    if (open) {
      sidebar.classList.remove('-translate-x-full');
      overlay.classList.remove('hidden');
    } else {
      sidebar.classList.add('-translate-x-full');
      overlay.classList.add('hidden');
    }
  };

  function navigate(viewName, params = {}) {
    if (!window.authManager.isAuthenticated()) {
      showLoginScreen();
      return;
    }

    const viewCfg = VIEW_PERMISSIONS[viewName] || VIEW_PERMISSIONS.dashboard;
    if (viewCfg.perm) {
      const check = window.authManager.authorize(viewCfg.perm, viewCfg.action);
      if (!check.allowed) {
        renderAccesoDenegado(check);
        return;
      }
    }

    activeView = viewName;

    const allViews = [
      'dashboard', 'detalle', 'simulador', 'cobro', 'clientes',
      'usuarios', 'roles', 'auditoria', 'perfil', 'acceso-denegado'
    ];
    allViews.forEach(v => {
      const el = document.getElementById('view-' + v);
      if (el) {
        if (v === viewName) el.classList.remove('hidden');
        else el.classList.add('hidden');
      }
    });

    const pageTitle = document.getElementById('header-page-title');
    if (pageTitle) pageTitle.textContent = viewCfg.title;

    document.querySelectorAll('#app-sidebar .nav-btn').forEach(btn => {
      if (btn.dataset.view === viewName) {
        btn.classList.add('text-primary', 'bg-primary/10');
        btn.classList.remove('text-on-surface-variant');
      } else {
        btn.classList.remove('text-primary', 'bg-primary/10');
        btn.classList.add('text-on-surface-variant');
      }
    });

    window.appToggleSidebar(false);

    if (viewName === 'dashboard') {
      renderDashboard();
      checkUpcomingLoanNotifications();
    } else if (viewName === 'detalle') {
      renderDetalle(params.loanId || activeLoanId);
    } else if (viewName === 'cobro') {
      renderCobro(params.loanId || activeLoanId, params.installmentNumber);
    } else if (viewName === 'simulador') {
      renderSimulador(params.borrowerId);
    } else if (viewName === 'clientes') {
      renderClientes();
    } else if (viewName === 'usuarios') {
      renderUsuarios();
    } else if (viewName === 'roles') {
      renderRoles();
    } else if (viewName === 'auditoria') {
      renderAuditoria();
    } else if (viewName === 'perfil') {
      renderPerfil();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  window.navigate = navigate;

  function renderAccesoDenegado(authResult) {
    activeView = 'acceso-denegado';
    const allViews = [
      'dashboard', 'detalle', 'simulador', 'cobro', 'clientes',
      'usuarios', 'roles', 'auditoria', 'perfil', 'acceso-denegado'
    ];
    allViews.forEach(v => {
      const el = document.getElementById('view-' + v);
      if (el) {
        if (v === 'acceso-denegado') el.classList.remove('hidden');
        else el.classList.add('hidden');
      }
    });

    const pageTitle = document.getElementById('header-page-title');
    if (pageTitle) pageTitle.textContent = 'Acceso Denegado (403)';

    const role = window.authManager.getCurrentRole();
    document.getElementById('acceso-denegado-msg').textContent = authResult.reason || 'No tienes autorización para acceder a esta sección.';
    document.getElementById('acceso-denegado-rol').textContent = role ? role.name : '--';
    document.getElementById('acceso-denegado-perm').textContent = authResult.requiredPermission || '--';

    window.appToggleSidebar(false);
    showNotification('Acceso denegado por falta de permisos.');
  }

  function setupNavigation() {
    document.querySelectorAll('#app-sidebar .nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.view;
        if (v) navigate(v);
      });
    });

    const notifBtn = document.getElementById('btn-header-notificaciones');
    const notifDropdown = document.getElementById('dropdown-notificaciones');
    if (notifBtn && notifDropdown) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifDropdown.classList.toggle('hidden');
      });
      document.addEventListener('click', () => {
        notifDropdown.classList.add('hidden');
      });
    }
  }

  function renderDashboard() {
    const metrics = window.loanStore.getMetrics();
    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setEl('dash-saldo-cobrar', formatCurrency(metrics.saldoPorCobrar));
    setEl('dash-texto-cobrado', formatCurrency(metrics.totalCobrado));
    setEl('dash-total-prestado', formatCurrency(metrics.totalPrestado));
    setEl('dash-ganancia-interes', formatCurrency(metrics.totalIntereses));
    setEl('dash-total-activos', String(metrics.activeLoansCount));

    const user = window.authManager.getCurrentUser();
    const role = window.authManager.getCurrentRole();
    const perms = window.authManager.getCurrentPermissions();
    const catalog = window.authManager.getPermissionsCatalog();

    setEl('dash-auth-username', user ? '@' + user.username : '--');
    setEl('dash-auth-rolename', role ? role.name : '--');
    setEl('dash-auth-perm-count', `${perms.length} de ${catalog.length}`);

    const pillsBox = document.getElementById('dash-auth-perm-pills');
    if (pillsBox) {
      pillsBox.innerHTML = catalog
        .filter(p => perms.includes(p.key))
        .map(p => `<span class="text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 font-semibold">${p.label}</span>`)
        .join('');
    }

    const upcoming = window.loanStore.getAllUpcomingInstallments();
    setEl('dash-cuotas-conteo', String(upcoming.length));

    const container = document.getElementById('dash-cuotas-container');
    if (!container) return;

    const canCreateLoan = window.authManager.hasPermission('prestamos.crear');
    const canCollect = window.authManager.hasPermission('cobros.registrar');

    if (upcoming.length === 0) {
      container.innerHTML = `
        <div class="p-8 text-center bg-surface-container rounded-xl border border-outline/30">
          <span class="material-symbols-outlined text-on-surface-variant text-[40px] block mb-2 opacity-50">account_balance_wallet</span>
          <h4 class="text-sm font-bold text-on-surface mb-1">No hay cobros pendientes</h4>
          <p class="text-xs text-on-surface-variant mb-4">Tu cartera está en cero o no tienes préstamos registrados.</p>
          ${canCreateLoan ? `
            <button type="button" onclick="window.navigate('simulador')" class="px-4 py-2 bg-primary hover:bg-emerald-500 text-black font-bold text-xs rounded-xl shadow-md transition-all inline-flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[18px]">add</span>
              Crear Primer Préstamo
            </button>
          ` : ''}
        </div>
      `;
      return;
    }

    container.innerHTML = upcoming.map(item => `
      <div class="p-3 bg-surface-container rounded-xl border border-outline/30 flex items-center justify-between gap-3 hover:border-primary/40 transition-colors">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-primary/20 text-primary font-bold flex items-center justify-center text-xs ring-1 ring-primary/30">
            ${item.borrowerInitials}
          </div>
          <div>
            <h5 class="font-bold text-xs text-on-surface">${item.borrowerName}</h5>
            <span class="text-[11px] text-on-surface-variant block font-mono">Cuota #${item.installmentNumber} de ${item.totalInstallments} • Vence: ${formatDate(item.dueDate, 'short')}</span>
          </div>
        </div>
        <div class="flex items-center gap-2.5">
          <div class="text-right">
            <span class="text-xs font-bold text-on-surface block">${formatCurrency(item.amount)}</span>
            <span class="text-[10px] ${item.category === 'atrasado' ? 'text-red-500 font-bold' : 'text-primary'}">${item.category === 'atrasado' ? 'Atrasada' : 'Pendiente'}</span>
          </div>
          ${canCollect ? `
            <button type="button" onclick="window.appNavigateToCobro('${item.loanId}', ${item.installmentNumber})" class="px-3 py-1.5 bg-primary hover:bg-emerald-500 text-black font-bold text-xs rounded-lg shadow-sm transition-all flex items-center gap-1">
              Cobrar
            </button>
          ` : ''}
        </div>
      </div>
    `).join('');
  }

  function setupDetalle() {
    const loanSelector = document.getElementById('detalle-select-loan');
    if (loanSelector) {
      loanSelector.addEventListener('change', (e) => {
        if (e.target.value) {
          activeLoanId = e.target.value;
          renderDetalle(activeLoanId);
        }
      });
    }

    const btnEdit = document.getElementById('detalle-btn-edit-loan');
    if (btnEdit) {
      btnEdit.addEventListener('click', () => {
        const check = window.authManager.authorize('prestamos.editar', 'editar préstamos');
        if (!check.allowed) {
          showNotification(check.reason);
          return;
        }
        if (activeLoanId) {
          window.appAbrirModalEditarPrestamo(activeLoanId);
        } else {
          showNotification('Selecciona o crea un préstamo primero.');
        }
      });
    }

    const btnCobrar = document.getElementById('detalle-btn-registrar-cobro');
    if (btnCobrar) {
      btnCobrar.addEventListener('click', () => {
        if (activeLoanId) {
          navigate('cobro', { loanId: activeLoanId });
        }
      });
    }
  }

  function renderDetalle(loanId) {
    const loans = window.loanStore.state.loans || [];
    const loan = window.loanStore.getLoanById(loanId) || loans[0];

    const loanSelector = document.getElementById('detalle-select-loan');
    if (loanSelector) {
      loanSelector.innerHTML = loans.map(l => `
        <option value="${l.id}" ${loan && l.id === loan.id ? 'selected' : ''}>
          ${l.borrowerName} (${formatCurrency(l.principalAmount, false)}) - #${l.contractNumber}
        </option>
      `).join('');
    }

    const mainContainer = document.getElementById('detalle-container-main');
    const emptyState = document.getElementById('detalle-empty-state');
    if (!loan) {
      activeLoanId = null;
      if (mainContainer) mainContainer.classList.add('hidden');
      if (emptyState) emptyState.classList.remove('hidden');
      return;
    }
    if (emptyState) emptyState.classList.add('hidden');
    if (mainContainer) mainContainer.classList.remove('hidden');

    activeLoanId = loan.id;
    document.getElementById('detalle-borrower-name').textContent = loan.borrowerName;
    document.getElementById('detalle-borrower-doc').textContent = 'Cédula: ' + (loan.borrowerDocument || '--');
    document.getElementById('detalle-borrower-initials').textContent = loan.borrowerInitials || loan.borrowerName.substring(0, 2).toUpperCase();

    const elRibbon = document.getElementById('detalle-status-ribbon');
    if (elRibbon) {
      if (loan.status === 'liquidado') {
        elRibbon.className = 'text-[10px] bg-emerald-950/60 text-emerald-400 font-bold px-2 py-0.5 rounded-full border border-emerald-700/50';
        elRibbon.textContent = 'Liquidado';
      } else {
        elRibbon.className = 'text-[10px] bg-primary/20 text-primary font-bold px-2 py-0.5 rounded-full border border-primary/40';
        elRibbon.textContent = 'Vigente';
      }
    }

    document.getElementById('detalle-monto-original').textContent = formatCurrency(loan.principalAmount);
    document.getElementById('detalle-tasa').textContent = loan.totalInterestRate + '%';
    document.getElementById('detalle-cuota-fija').textContent = formatCurrency(loan.installmentValue);
    document.getElementById('detalle-saldo-pendiente').textContent = formatCurrency(loan.remainingBalance !== undefined ? loan.remainingBalance : loan.totalPayable);
    document.getElementById('detalle-plazo-frecuencia').textContent = `${loan.termCount} cuotas (${loan.frequency})`;

    const paidCount = loan.installments.filter(i => i.status === 'pagado').length;
    document.getElementById('detalle-cuotas-pagadas-txt').textContent = `${paidCount} / ${loan.termCount}`;
    const nextInst = loan.installments.find(i => i.status !== 'pagado');
    document.getElementById('detalle-proximo-vencimiento').textContent = nextInst ? formatDate(nextInst.dueDate, 'medium') : 'Finalizado';
    document.getElementById('detalle-cronograma-conteo').textContent = `${loan.installments.length} cuotas pactadas`;

    const tbody = document.getElementById('detalle-cronograma-filas');
    if (!tbody) return;
    const canCollect = window.authManager.hasPermission('cobros.registrar');

    tbody.innerHTML = loan.installments.map(inst => {
      const isPaid = inst.status === 'pagado';
      const isPartial = inst.status === 'parcial';
      const paidAmt = Number(inst.paidAmount) || 0;
      const remAmt = Math.max(0, (Number(inst.amount) || 0) - paidAmt);
      let statusBadge = '';
      if (isPaid) {
        statusBadge = '<span class="px-2 py-0.5 bg-emerald-950/60 text-emerald-400 font-bold rounded-md border border-emerald-800/40 text-[10px]">Pagada</span>';
      } else if (isPartial) {
        statusBadge = `<span class="px-2 py-0.5 bg-amber-500/20 text-amber-500 font-bold rounded-md border border-amber-500/40 text-[10px]">Abono (${formatCurrency(remAmt, false)} rest.)</span>`;
      } else if (inst.status === 'proxima') {
        statusBadge = '<span class="px-2 py-0.5 bg-primary/20 text-primary font-bold rounded-md border border-primary/40 text-[10px]">Próxima</span>';
      } else if (inst.status === 'atrasado') {
        statusBadge = '<span class="px-2 py-0.5 bg-red-950/60 text-red-400 font-bold rounded-md border border-red-800/40 text-[10px]">Atrasada</span>';
      } else {
        statusBadge = '<span class="px-2 py-0.5 bg-surface-container text-on-surface-variant font-medium rounded-md text-[10px]">Pendiente</span>';
      }

      return `
        <tr class="hover:bg-surface-container/40 transition-colors">
          <td class="py-2.5 px-3 font-mono font-bold text-on-surface">${inst.number}</td>
          <td class="py-2.5 px-3 font-mono text-on-surface-variant">${formatDate(inst.dueDate, 'short')}</td>
          <td class="py-2.5 px-3 font-bold text-on-surface font-mono">${formatCurrency(inst.amount)}</td>
          <td class="py-2.5 px-3 text-on-surface-variant font-mono">${formatCurrency(inst.capital)}</td>
          <td class="py-2.5 px-3 text-emerald-500 font-mono">${formatCurrency(inst.interest)}</td>
          <td class="py-2.5 px-3">${statusBadge}</td>
          <td class="py-2.5 px-3 text-right">
            ${isPaid ? `
              <div class="inline-flex gap-1.5 items-center">
                <button type="button" onclick="window.appVerReciboCuota('${loan.id}', ${inst.number})" class="p-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface text-[10px] font-bold border border-outline/30" title="Ver / Imprimir Recibo">
                  <span class="material-symbols-outlined text-[14px]">receipt_long</span>
                </button>
                <button type="button" onclick="window.appCompartirWhatsAppCuota('${loan.id}', ${inst.number})" class="p-1 rounded bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] text-[10px] font-bold border border-[#25D366]/30" title="Enviar Recibo por WhatsApp">
                  <span class="material-symbols-outlined text-[14px]">chat</span>
                </button>
                ${inst.receiptImage ? `
                  <button type="button" onclick="window.appVerFotoAmpliada('${inst.receiptImage}')" class="p-1 rounded bg-primary/20 text-primary text-[10px] font-bold border border-primary/30" title="Foto Comprobante">
                    <span class="material-symbols-outlined text-[14px]">photo_camera</span>
                  </button>
                ` : ''}
              </div>
            ` : (canCollect ? `
              <button type="button" onclick="window.appNavigateToCobro('${loan.id}', ${inst.number})" class="px-2.5 py-1 bg-primary hover:bg-emerald-500 text-black font-bold text-[11px] rounded-lg shadow-sm transition-all">
                Cobrar
              </button>
            ` : `<span class="text-[10px] text-on-surface-variant">Solo lectura</span>`)}
          </td>
        </tr>
      `;
    }).join('');
  }

  function setupCobro() {
    const loanSelect = document.getElementById('cobro-select-loan');
    if (loanSelect) {
      loanSelect.addEventListener('change', (e) => {
        if (e.target.value) {
          activeLoanId = e.target.value;
          renderCobro(activeLoanId);
        }
      });
    }

    document.getElementById('cobro-btn-pago-total')?.addEventListener('click', () => {
      const loan = window.loanStore.getLoanById(activeLoanId);
      if (loan) {
        const next = loan.installments.find(i => i.status !== 'pagado');
        if (next) {
          const rem = Math.max(0, (Number(next.amount) || 0) - (Number(next.paidAmount) || 0));
          document.getElementById('cobro-received-amount').value = rem;
        }
      }
    });

    document.getElementById('cobro-btn-abono-parcial')?.addEventListener('click', () => {
      const el = document.getElementById('cobro-received-amount');
      if (el) {
        el.value = '';
        el.focus();
      }
    });
  }

  function renderCobro(loanId, targetInstNumber) {
    const loans = (window.loanStore.state.loans || []).filter(l => l.status !== 'liquidado');
    const loanSelect = document.getElementById('cobro-select-loan');
    if (loanSelect) {
      loanSelect.innerHTML = `
        <option value="">-- Selecciona el préstamo a cobrar --</option>
        ${loans.map(l => `
          <option value="${l.id}" ${loanId && l.id === loanId ? 'selected' : ''}>
            ${l.borrowerName} (${formatCurrency(l.installmentValue, false)} por cuota) - #${l.contractNumber}
          </option>
        `).join('')}
      `;
    }

    const loan = window.loanStore.getLoanById(loanId) || loans[0];
    const cobroEmpty = document.getElementById('cobro-empty-state');
    const cobroCard = document.getElementById('cobro-form-card');
    if (!loan) {
      if (cobroEmpty) cobroEmpty.classList.remove('hidden');
      if (cobroCard) cobroCard.classList.add('hidden');
      document.getElementById('cobro-cuota-progreso').textContent = '--';
      document.getElementById('cobro-valor-cuota-strip').textContent = 'RD$ 0.00';
      document.getElementById('cobro-venc-strip').textContent = '--';
      document.getElementById('cobro-deuda-pre-strip').textContent = 'RD$ 0.00';
      document.getElementById('cobro-received-amount').value = '';
      return;
    }
    if (cobroEmpty) cobroEmpty.classList.add('hidden');
    if (cobroCard) cobroCard.classList.remove('hidden');

    activeLoanId = loan.id;
    if (loanSelect) loanSelect.value = loan.id;

    let targetInst = null;
    if (targetInstNumber) {
      targetInst = loan.installments.find(i => i.number === parseInt(targetInstNumber, 10));
    }
    if (!targetInst || targetInst.status === 'pagado') {
      targetInst = loan.installments.find(i => i.status !== 'pagado') || loan.installments[0];
    }

    const instRemaining = Math.max(0, (Number(targetInst.amount) || 0) - (Number(targetInst.paidAmount) || 0));
    document.getElementById('cobro-cuota-progreso').textContent = `Cuota #${targetInst.number} de ${loan.termCount}`;
    document.getElementById('cobro-valor-cuota-strip').textContent = formatCurrency(instRemaining);
    document.getElementById('cobro-venc-strip').textContent = formatDate(targetInst.dueDate, 'short');
    document.getElementById('cobro-deuda-pre-strip').textContent = formatCurrency(loan.remainingBalance !== undefined ? loan.remainingBalance : loan.totalPayable);

    document.getElementById('cobro-received-amount').value = instRemaining;
    document.getElementById('cobro-payment-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('cobro-payment-time').value = new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit', hour12: false });
    document.getElementById('cobro-payment-reference').value = '';

    const methodsContainer = document.getElementById('cobro-methods-container');
    if (methodsContainer) {
      const methods = window.loanStore.state.paymentMethods || [];
      methodsContainer.innerHTML = methods.map((m, idx) => `
        <label class="p-2.5 rounded-xl border border-outline/30 bg-surface-container flex items-center gap-2 cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/10 transition-all">
          <input type="radio" name="cobro_payment_method" value="${m.name}" ${idx === 0 ? 'checked' : ''} class="text-primary focus:ring-0" />
          <div class="text-xs">
            <strong class="text-on-surface block text-[11px] leading-tight">${m.name}</strong>
            <span class="text-[9px] text-on-surface-variant block">${m.details || m.type}</span>
          </div>
        </label>
      `).join('');
    }
    setComprobanteFoto(null);
  }

  function compressImage(file, maxWidth = 900, maxHeight = 900, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Error al leer imagen'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Error al decodificar imagen'));
        img.onload = () => {
          let width = img.width;
          let height = img.height;
          if (width > maxWidth || height > maxHeight) {
            if (width > height) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function setComprobanteFoto(file) {
    if (!file) {
      currentComprobanteFotoBase64 = null;
      document.getElementById('preview-comprobante-container')?.classList.add('hidden');
      return;
    }
    try {
      showNotification('Optimizando foto del comprobante...');
      const base64 = await compressImage(file);
      currentComprobanteFotoBase64 = base64;
      const preview = document.getElementById('preview-comprobante-container');
      const thumb = document.getElementById('img-comprobante-thumb');
      const label = document.getElementById('label-comprobante-filename');
      if (preview && thumb) {
        thumb.src = base64;
        if (label) label.textContent = file.name || 'comprobante.jpg';
        preview.classList.remove('hidden');
      }
      showNotification('Comprobante listo para guardar.');
    } catch (err) {
      console.error(err);
      showNotification('Error al procesar la foto.');
    }
  }
  window.setComprobanteFoto = setComprobanteFoto;

  window.appQuitarFotoComprobante = function () {
    setComprobanteFoto(null);
    const input = document.getElementById('input-comprobante-file');
    if (input) input.value = '';
  };

  window.processCobroPayment = function () {
    const check = window.authManager.authorize('cobros.registrar', 'registrar cobros');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }

    const loan = window.loanStore.getLoanById(activeLoanId);
    if (!loan) {
      showNotification('Selecciona un préstamo primero.');
      return;
    }

    const amountVal = parseFloat(document.getElementById('cobro-received-amount').value) || 0;
    if (amountVal <= 0) {
      showNotification('Ingresa un monto válido mayor a RD$ 0.');
      return;
    }

    const nextInst = loan.installments.find(i => i.status !== 'pagado') || loan.installments[0];
    const selectedMethodRadio = document.querySelector('input[name="cobro_payment_method"]:checked');
    const methodName = selectedMethodRadio ? selectedMethodRadio.value : 'Efectivo en Mano';

    const dateVal = document.getElementById('cobro-payment-date').value || new Date().toISOString().split('T')[0];
    const timeVal = document.getElementById('cobro-payment-time').value || new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
    const refVal = document.getElementById('cobro-payment-reference').value || 'Cobro registrado';

    const result = window.loanStore.registerPayment({
      loanId: loan.id,
      installmentNumber: nextInst.number,
      amount: amountVal,
      method: methodName,
      date: dateVal,
      time: timeVal,
      reference: refVal,
      receiptImage: currentComprobanteFotoBase64
    });

    window.authManager.recordAudit('COBRO_REGISTRADO', 'ok', `Cobro ${result.paymentRecord.id} de ${formatCurrency(amountVal)} a ${loan.borrowerName}.`);
    currentReceiptPayment = result.paymentRecord;

    document.getElementById('toast-modal-cuota-num').textContent = String(nextInst.number);
    document.getElementById('toast-modal-amount').textContent = formatCurrency(amountVal);
    document.getElementById('toast-modal-borrower').textContent = loan.borrowerName;
    document.getElementById('toast-modal-ref').textContent = result.paymentRecord.id;
    document.getElementById('toast-modal-balance').textContent = formatCurrency(result.remainingBalance);

    const fotoBox = document.getElementById('toast-modal-foto-box');
    const fotoImg = document.getElementById('toast-modal-foto-img');
    if (currentComprobanteFotoBase64) {
      if (fotoBox) fotoBox.classList.remove('hidden');
      if (fotoImg) fotoImg.src = currentComprobanteFotoBase64;
    } else {
      if (fotoBox) fotoBox.classList.add('hidden');
    }

    setComprobanteFoto(null);
    checkUpcomingLoanNotifications();
    document.getElementById('cobro-toast-modal')?.classList.remove('hidden');
  };

  window.closeCobroToastModal = function (action = 'resumen') {
    document.getElementById('cobro-toast-modal')?.classList.add('hidden');
    if (action === 'detalle') {
      navigate('detalle', { loanId: activeLoanId });
    } else {
      navigate('dashboard');
    }
  };

  function setupSimulador() {
    const amountInput = document.getElementById('sim-amount-input');
    const termSlider = document.getElementById('sim-term-slider');
    const rateInput = document.getElementById('sim-rate-input');
    const firstDueInput = document.getElementById('sim-first-due-date');

    const updatePreview = () => {
      const p = parseFloat(amountInput.value) || 0;
      const r = parseFloat(rateInput.value) || 0;
      const terms = parseInt(termSlider.value, 10) || 1;

      document.getElementById('sim-term-display').textContent = `${terms} cuotas`;
      const interest = Math.round(p * (r / 100) * 100) / 100;
      const total = p + interest;
      const perInstallment = Math.round((total / terms) * 100) / 100;

      document.getElementById('sim-installment-display').textContent = formatCurrency(perInstallment);
      document.getElementById('sim-summary-principal').textContent = formatCurrency(p);
      document.getElementById('sim-summary-profit').textContent = formatCurrency(interest);
      document.getElementById('sim-summary-total').textContent = formatCurrency(total);

      const fDate = firstDueInput.value ? formatDate(firstDueInput.value, 'medium') : '--';
      document.getElementById('sim-summary-first-due').textContent = fDate;

      const tipoPrestamo = document.querySelector('input[name="sim_tipo_prestamo"]:checked')?.value;
      const boxPendiente = document.getElementById('sim-box-pendiente-preview');
      if (tipoPrestamo === 'en_curso') {
        const pagadas = parseInt(document.getElementById('sim-cuotas-pagadas').value, 10) || 0;
        let montPagado = parseFloat(document.getElementById('sim-monto-pagado').value);
        if (isNaN(montPagado) || montPagado === 0) {
          montPagado = pagadas * perInstallment;
          document.getElementById('sim-monto-pagado').value = montPagado;
        }
        const pendiente = Math.max(0, total - montPagado);
        if (boxPendiente) {
          boxPendiente.classList.remove('hidden');
          document.getElementById('sim-summary-pendiente').textContent = formatCurrency(pendiente);
        }
      } else {
        if (boxPendiente) boxPendiente.classList.add('hidden');
      }
    };

    [amountInput, termSlider, rateInput, firstDueInput].forEach(el => {
      if (el) {
        el.addEventListener('input', updatePreview);
        el.addEventListener('change', updatePreview);
      }
    });

    document.querySelectorAll('.sim-freq-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sim-freq-btn').forEach(b => {
          b.className = 'sim-freq-btn py-2 text-xs rounded-xl font-bold bg-surface-container border border-outline/40 text-on-surface-variant';
        });
        btn.className = 'sim-freq-btn py-2 text-xs rounded-xl font-bold bg-primary text-black border border-primary shadow-sm';
        simFrequency = btn.dataset.freq || 'Quincenal';
        const suffix = simFrequency === 'Diario' ? 'cada día' : (simFrequency === 'Semanal' ? 'cada semana' : (simFrequency === 'Quincenal' ? 'cada quincena' : 'cada mes'));
        document.getElementById('sim-installment-frequency-suffix').textContent = suffix;
        updatePreview();
      });
    });

    document.querySelectorAll('input[name="sim_tipo_prestamo"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        const sec = document.getElementById('sim-seccion-en-curso');
        if (e.target.value === 'en_curso') sec?.classList.remove('hidden');
        else sec?.classList.add('hidden');
        updatePreview();
      });
    });

    document.getElementById('sim-cuotas-pagadas')?.addEventListener('input', (e) => {
      const p = parseFloat(amountInput.value) || 0;
      const r = parseFloat(rateInput.value) || 0;
      const terms = parseInt(termSlider.value, 10) || 1;
      const total = p + (p * (r / 100));
      const perInst = total / terms;
      const cuotas = parseInt(e.target.value, 10) || 0;
      document.getElementById('sim-monto-pagado').value = Math.round(cuotas * perInst);
      updatePreview();
    });

    document.getElementById('sim-monto-pagado')?.addEventListener('input', updatePreview);
    document.getElementById('sim-btn-add-1000')?.addEventListener('click', () => { amountInput.value = (parseFloat(amountInput.value) || 0) + 1000; updatePreview(); });
    document.getElementById('sim-btn-add-5000')?.addEventListener('click', () => { amountInput.value = (parseFloat(amountInput.value) || 0) + 5000; updatePreview(); });
    document.getElementById('sim-btn-add-10000')?.addEventListener('click', () => { amountInput.value = (parseFloat(amountInput.value) || 0) + 10000; updatePreview(); });
    document.getElementById('sim-btn-create-loan')?.addEventListener('click', submitCreateLoan);
  }

  function renderSimulador(preselectedBorrowerId) {
    const borrowers = window.loanStore.state.borrowers || [];
    const select = document.getElementById('sim-select-borrower');
    const banner = document.getElementById('sim-banner-requiere-cliente');

    if (borrowers.length === 0) {
      if (banner) banner.classList.remove('hidden');
      if (select) {
        select.innerHTML = '<option value="">-- No tienes clientes creados aún --</option>';
        select.disabled = true;
      }
    } else {
      if (banner) banner.classList.add('hidden');
      if (select) {
        select.disabled = false;
        select.innerHTML = `
          <option value="">-- Selecciona el cliente --</option>
          ${borrowers.map(b => `<option value="${b.id}" ${preselectedBorrowerId === b.id ? 'selected' : ''}>${b.name} (${b.document || b.phone})</option>`).join('')}
        `;
      }
    }

    const firstDueInput = document.getElementById('sim-first-due-date');
    if (firstDueInput && !firstDueInput.value) {
      const d = new Date();
      d.setDate(d.getDate() + 15);
      firstDueInput.value = d.toISOString().split('T')[0];
    }

    const fechaOrigInput = document.getElementById('sim-fecha-inicio-original');
    if (fechaOrigInput && !fechaOrigInput.value) {
      fechaOrigInput.value = new Date().toISOString().split('T')[0];
    }

    document.getElementById('sim-term-slider')?.dispatchEvent(new Event('input'));
  }

  function submitCreateLoan() {
    const check = window.authManager.authorize('prestamos.crear', 'crear préstamos');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }

    const borrowerId = document.getElementById('sim-select-borrower').value;
    if (!borrowerId) {
      showNotification('Debes seleccionar un cliente primero.');
      return;
    }

    const principal = parseFloat(document.getElementById('sim-amount-input').value) || 0;
    if (principal <= 0) {
      showNotification('Ingresa un monto principal válido.');
      return;
    }

    const rate = parseFloat(document.getElementById('sim-rate-input').value) || 0;
    const terms = parseInt(document.getElementById('sim-term-slider').value, 10) || 1;
    const firstDueDate = document.getElementById('sim-first-due-date').value;
    const notes = document.getElementById('sim-notes-input').value;

    const tipo = document.querySelector('input[name="sim_tipo_prestamo"]:checked')?.value;
    const isRunning = tipo === 'en_curso';
    const cuotasPagadas = isRunning ? parseInt(document.getElementById('sim-cuotas-pagadas').value, 10) || 0 : 0;
    const montoPagado = isRunning ? parseFloat(document.getElementById('sim-monto-pagado').value) || 0 : 0;
    const fechaOriginal = isRunning ? document.getElementById('sim-fecha-inicio-original').value : null;

    try {
      const newLoan = window.loanStore.createLoan({
        borrowerId: borrowerId,
        principalAmount: principal,
        totalInterestRate: rate,
        termCount: terms,
        frequency: simFrequency,
        firstDueDate: firstDueDate,
        notes: notes,
        isAlreadyRunning: isRunning,
        alreadyPaidCount: cuotasPagadas,
        alreadyPaidAmount: montoPagado,
        originalStartDate: fechaOriginal
      });

      window.authManager.recordAudit('PRESTAMO_CREADO', 'ok', `Préstamo #${newLoan.contractNumber} creado por ${formatCurrency(principal)} para ${newLoan.borrowerName}.`);
      showNotification('Préstamo guardado exitosamente.');
      activeLoanId = newLoan.id;
      checkUpcomingLoanNotifications();
      navigate('detalle', { loanId: newLoan.id });
    } catch (err) {
      showNotification(err.message || 'Error al crear préstamo');
    }
  }

  function setupClientes() {
    document.getElementById('form-nueva-persona')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const check = window.authManager.authorize('clientes.gestionar', 'registrar clientes');
      if (!check.allowed) {
        showNotification(check.reason);
        return;
      }

      const personaId = document.getElementById('input-persona-id').value;
      const nombre = document.getElementById('input-nueva-persona-nombre').value.trim();
      const cedula = document.getElementById('input-nueva-persona-cedula').value.trim();
      const telefono = document.getElementById('input-nueva-persona-telefono').value.trim();
      const direccion = document.getElementById('input-nueva-persona-direccion').value.trim();
      const ocupacion = document.getElementById('input-nueva-persona-ocupacion').value.trim();

      if (!nombre) {
        showNotification('El nombre es requerido.');
        return;
      }

      let savedBorrower = null;
      if (personaId) {
        savedBorrower = window.loanStore.updateBorrower(personaId, {
          name: nombre,
          document: cedula,
          phone: telefono,
          address: direccion,
          occupation: ocupacion
        });
        window.authManager.recordAudit('CLIENTE_EDITADO', 'ok', `Datos actualizados para cliente "${savedBorrower.name}".`);
        showNotification(`Cliente ${savedBorrower.name} actualizado.`);
      } else {
        savedBorrower = window.loanStore.addBorrower({
          name: nombre,
          document: cedula,
          phone: telefono,
          address: direccion,
          occupation: ocupacion
        });
        window.authManager.recordAudit('CLIENTE_CREADO', 'ok', `Cliente "${savedBorrower.name}" agregado a la cartera.`);
        showNotification(`Cliente ${savedBorrower.name} guardado con éxito.`);
      }

      window.closeModalNuevaPersona();
      e.target.reset();
      document.getElementById('input-persona-id').value = '';

      if (activeView === 'simulador') renderSimulador(savedBorrower.id);
      else renderClientes();
    });

    document.getElementById('form-nuevo-metodo')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const check = window.authManager.authorize('clientes.gestionar', 'agregar métodos de cobro');
      if (!check.allowed) {
        showNotification(check.reason);
        return;
      }

      const nombre = document.getElementById('input-metodo-nombre').value.trim();
      const tipo = document.getElementById('select-metodo-tipo').value;
      const detalles = document.getElementById('input-metodo-detalles').value.trim();
      if (!nombre) return;

      window.loanStore.addPaymentMethod({ name: nombre, type: tipo, details: detalles });
      window.closeModalNuevoMetodo();
      showNotification('Método de pago guardado.');
      e.target.reset();
      renderClientes();
    });
  }

  function renderClientes() {
    const borrowers = window.loanStore.state.borrowers || [];
    const containerPersonas = document.getElementById('clientes-personas-lista');
    const canManageClients = window.authManager.hasPermission('clientes.gestionar');
    const canCreateLoan = window.authManager.hasPermission('prestamos.crear');

    if (containerPersonas) {
      if (borrowers.length === 0) {
        containerPersonas.innerHTML = `
          <div class="col-span-full p-8 text-center bg-surface-container rounded-2xl border border-outline/30">
            <span class="material-symbols-outlined text-on-surface-variant text-[44px] block mb-2 opacity-50">person_off</span>
            <h4 class="text-sm font-bold text-on-surface mb-1">Sin clientes registrados</h4>
            <p class="text-xs text-on-surface-variant mb-4">Comienza registrando tu primer cliente para emitir préstamos.</p>
            ${canManageClients ? `
              <button type="button" onclick="window.appAbrirModalNuevaPersona()" class="px-4 py-2 bg-primary hover:bg-emerald-500 text-black font-bold text-xs rounded-xl shadow-md inline-flex items-center gap-1.5">
                <span class="material-symbols-outlined text-[18px]">person_add</span>
                Registrar Nuevo Cliente
              </button>
            ` : ''}
          </div>
        `;
      } else {
        containerPersonas.innerHTML = borrowers.map(b => {
          const clientLoans = (window.loanStore.state.loans || []).filter(l => l.borrowerId === b.id);
          const activeLoans = clientLoans.filter(l => l.status !== 'liquidado');
          const cleanPhone = (b.phone || '').replace(/[^0-9]/g, '');

          return `
            <div class="p-4 bg-surface-container-lowest border border-outline/30 rounded-2xl flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <div class="flex items-center gap-2.5">
                    <div class="w-10 h-10 rounded-xl bg-primary/20 text-primary font-bold flex items-center justify-center text-xs ring-1 ring-primary/30">${b.initials}</div>
                    <div>
                      <h4 class="font-bold text-xs text-on-surface leading-tight">${b.name}</h4>
                      <span class="text-[10px] text-on-surface-variant font-mono">Cédula: ${b.document || '--'}</span>
                    </div>
                  </div>
                  <span class="text-[10px] ${activeLoans.length > 0 ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/40' : 'bg-surface-container text-on-surface-variant'} font-bold px-2 py-0.5 rounded-full">
                    ${activeLoans.length} activo${activeLoans.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div class="space-y-1 text-[11px] text-on-surface-variant bg-surface-container/60 p-2.5 rounded-xl border border-outline/20">
                  <div class="flex justify-between"><span>Teléfono:</span><strong class="text-on-surface font-mono">${b.phone || '--'}</strong></div>
                  <div class="flex justify-between"><span>Dirección:</span><span class="text-on-surface truncate max-w-[150px]">${b.address || '--'}</span></div>
                  <div class="flex justify-between"><span>Ocupación:</span><span class="text-on-surface">${b.occupation || '--'}</span></div>
                </div>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-outline/20">
                <div class="flex items-center gap-1.5">
                  ${cleanPhone ? `
                    <a href="https://wa.me/${cleanPhone.length === 10 ? '1' + cleanPhone : cleanPhone}" target="_blank" class="w-8 h-8 rounded-lg bg-[#25D366]/20 text-[#25D366] flex items-center justify-center border border-[#25D366]/30 hover:bg-[#25D366]/30" title="Escribir por WhatsApp">
                      <span class="material-symbols-outlined text-[16px]">chat</span>
                    </a>
                  ` : ''}
                  ${canManageClients ? `
                    <button type="button" onclick="window.appAbrirModalEditarPersona('${b.id}')" class="w-8 h-8 rounded-lg bg-surface-container text-on-surface flex items-center justify-center border border-outline/40 hover:bg-surface-container-high" title="Editar Cliente">
                      <span class="material-symbols-outlined text-[16px]">edit</span>
                    </button>
                    <button type="button" onclick="window.appEliminarCliente('${b.id}')" class="w-8 h-8 rounded-lg bg-red-950/20 text-red-500 flex items-center justify-center border border-red-500/30 hover:bg-red-950/40" title="Eliminar Cliente">
                      <span class="material-symbols-outlined text-[16px]">delete</span>
                    </button>
                  ` : ''}
                </div>
                ${canCreateLoan ? `
                  <button type="button" onclick="window.appCrearPrestamoParaCliente('${b.id}')" class="px-3 py-1.5 bg-primary hover:bg-emerald-500 text-black font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1">
                    <span class="material-symbols-outlined text-[16px]">add</span>
                    Préstamo
                  </button>
                ` : ''}
              </div>
            </div>
          `;
        }).join('');
      }
    }

    const methods = window.loanStore.state.paymentMethods || [];
    const containerMetodos = document.getElementById('clientes-metodos-lista');
    if (containerMetodos) {
      containerMetodos.innerHTML = methods.map(m => `
        <div class="p-3.5 bg-surface-container-lowest border border-outline/30 rounded-2xl flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-primary/20 text-primary flex items-center justify-center">
              <span class="material-symbols-outlined text-[20px]">${m.icon}</span>
            </div>
            <div>
              <strong class="text-xs text-on-surface block">${m.name}</strong>
              <span class="text-[10px] text-on-surface-variant font-mono">${m.details || m.type}</span>
            </div>
          </div>
          ${canManageClients ? `
            <button type="button" onclick="window.appEliminarMetodoPago('${m.id}')" class="p-1.5 text-on-surface-variant hover:text-red-500 rounded-lg">
              <span class="material-symbols-outlined text-[16px]">delete</span>
            </button>
          ` : ''}
        </div>
      `).join('');
    }
  }

  window.switchClientesTab = function (tab) {
    activeClientesTab = tab;
    const btnP = document.getElementById('tab-btn-personas');
    const btnM = document.getElementById('tab-btn-metodos');
    const secP = document.getElementById('sec-clientes-personas');
    const secM = document.getElementById('sec-clientes-metodos');

    if (tab === 'personas') {
      btnP?.classList.add('text-primary', 'bg-primary/10');
      btnP?.classList.remove('text-on-surface-variant');
      btnM?.classList.remove('text-primary', 'bg-primary/10');
      btnM?.classList.add('text-on-surface-variant');
      secP?.classList.remove('hidden');
      secM?.classList.add('hidden');
    } else {
      btnM?.classList.add('text-primary', 'bg-primary/10');
      btnM?.classList.remove('text-on-surface-variant');
      btnP?.classList.remove('text-primary', 'bg-primary/10');
      btnP?.classList.add('text-on-surface-variant');
      secM?.classList.remove('hidden');
      secP?.classList.add('hidden');
    }
  };

  window.appCrearPrestamoParaCliente = function (borrowerId) {
    navigate('simulador', { borrowerId: borrowerId });
  };

  window.appEliminarCliente = function (borrowerId) {
    const check = window.authManager.authorize('clientes.gestionar', 'eliminar clientes');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const b = window.loanStore.getBorrowerById(borrowerId);
    if (!b) return;
    if (confirm(`¿Estás seguro de eliminar al cliente ${b.name} y todos sus préstamos asociados?`)) {
      window.loanStore.deleteBorrower(borrowerId);
      window.authManager.recordAudit('CLIENTE_ELIMINADO', 'ok', `Cliente "${b.name}" eliminado.`);
      showNotification('Cliente eliminado.');
      renderClientes();
    }
  };

  window.appEliminarMetodoPago = function (id) {
    const check = window.authManager.authorize('clientes.gestionar', 'eliminar métodos de cobro');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    window.loanStore.deletePaymentMethod(id);
    showNotification('Método de cobro eliminado.');
    renderClientes();
  };

  window.appAbrirModalEditarPrestamo = function (loanId) {
    const check = window.authManager.authorize('prestamos.editar', 'editar préstamos');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const loan = window.loanStore.getLoanById(loanId);
    if (!loan) return;

    document.getElementById('edit-loan-id').value = loan.id;
    document.getElementById('edit-loan-borrower').value = loan.borrowerName;
    document.getElementById('edit-loan-principal').value = loan.principalAmount;
    document.getElementById('edit-loan-rate').value = loan.totalInterestRate;
    document.getElementById('edit-loan-freq').value = loan.frequency;
    document.getElementById('edit-loan-terms').value = loan.termCount;
    document.getElementById('edit-loan-status').value = loan.status;
    document.getElementById('edit-loan-notes').value = loan.notes || '';
    document.getElementById('modal-editar-prestamo')?.classList.remove('hidden');
  };

  window.closeModalEditarPrestamo = function () {
    document.getElementById('modal-editar-prestamo')?.classList.add('hidden');
  };

  window.appGuardarEdicionPrestamo = function (event) {
    event.preventDefault();
    const check = window.authManager.authorize('prestamos.editar', 'guardar cambios en préstamos');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const loanId = document.getElementById('edit-loan-id').value;
    try {
      window.loanStore.updateLoan(loanId, {
        principalAmount: document.getElementById('edit-loan-principal').value,
        totalInterestRate: document.getElementById('edit-loan-rate').value,
        frequency: document.getElementById('edit-loan-freq').value,
        termCount: document.getElementById('edit-loan-terms').value,
        status: document.getElementById('edit-loan-status').value,
        notes: document.getElementById('edit-loan-notes').value
      });
      window.authManager.recordAudit('PRESTAMO_EDITADO', 'ok', `Préstamo #${loanId} actualizado.`);
      window.closeModalEditarPrestamo();
      showNotification('Préstamo actualizado en tiempo real.');
      checkUpcomingLoanNotifications();
      renderDetalle(loanId);
    } catch (err) {
      showNotification(err.message || 'Error al actualizar préstamo');
    }
  };

  window.appEliminarPrestamoActual = function () {
    const check = window.authManager.authorize('prestamos.editar', 'eliminar préstamos');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const loanId = document.getElementById('edit-loan-id').value;
    if (!loanId) return;
    if (confirm('¿Deseas eliminar definitivamente este préstamo?')) {
      window.loanStore.deleteLoan(loanId);
      window.authManager.recordAudit('PRESTAMO_ELIMINADO', 'ok', `Préstamo #${loanId} eliminado.`);
      window.closeModalEditarPrestamo();
      showNotification('Préstamo eliminado.');
      checkUpcomingLoanNotifications();
      navigate('dashboard');
    }
  };

  window.appAbrirModalNuevaPersona = function () {
    const check = window.authManager.authorize('clientes.gestionar', 'crear clientes');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const form = document.getElementById('form-nueva-persona');
    if (form) form.reset();
    document.getElementById('input-persona-id').value = '';
    const title = document.getElementById('modal-persona-titulo');
    if (title) title.textContent = 'Registrar Nueva Persona / Cliente';
    document.getElementById('modal-nueva-persona')?.classList.remove('hidden');
    document.getElementById('input-nueva-persona-nombre')?.focus();
  };

  window.appAbrirModalEditarPersona = function (borrowerId) {
    const check = window.authManager.authorize('clientes.gestionar', 'editar clientes');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const b = window.loanStore.getBorrowerById(borrowerId);
    if (!b) return;
    document.getElementById('input-persona-id').value = b.id;
    document.getElementById('input-nueva-persona-nombre').value = b.name || '';
    document.getElementById('input-nueva-persona-cedula').value = b.document || '';
    document.getElementById('input-nueva-persona-telefono').value = b.phone || '';
    document.getElementById('input-nueva-persona-direccion').value = b.address || '';
    document.getElementById('input-nueva-persona-ocupacion').value = b.occupation || '';
    const title = document.getElementById('modal-persona-titulo');
    if (title) title.textContent = `Editar Cliente: ${b.name}`;
    document.getElementById('modal-nueva-persona')?.classList.remove('hidden');
  };

  window.closeModalNuevaPersona = function () {
    document.getElementById('modal-nueva-persona')?.classList.add('hidden');
  };

  window.appAbrirModalNuevoMetodo = function () {
    const check = window.authManager.authorize('clientes.gestionar', 'agregar métodos de cobro');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    document.getElementById('modal-nuevo-metodo')?.classList.remove('hidden');
  };

  window.closeModalNuevoMetodo = function () {
    document.getElementById('modal-nuevo-metodo')?.classList.add('hidden');
  };

  function setupSecurityUI() {
    document.getElementById('usr-search-input')?.addEventListener('input', renderUsuarios);
    document.getElementById('usr-filter-role')?.addEventListener('change', renderUsuarios);
    document.getElementById('usr-filter-status')?.addEventListener('change', renderUsuarios);
    document.getElementById('auditoria-filter-status')?.addEventListener('change', renderAuditoria);

    document.getElementById('form-usuario')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const userId = document.getElementById('usr-form-id').value;
      const fullName = document.getElementById('usr-form-fullname').value;
      const username = document.getElementById('usr-form-username').value;
      const email = document.getElementById('usr-form-email').value;
      const roleId = document.getElementById('usr-form-role').value;
      const status = document.getElementById('usr-form-status').value;
      const password = document.getElementById('usr-form-password').value;

      try {
        if (userId) {
          window.authManager.updateUser(userId, { fullName, email, roleId, status, password });
          showNotification('Usuario actualizado correctamente.');
        } else {
          window.authManager.createUser({ fullName, username, email, roleId, status, password });
          showNotification('Nuevo usuario registrado.');
        }
        window.closeModalUsuario();
        syncUserChrome();
        applyRoleBasedUI();
        renderUsuarios();
      } catch (err) {
        showNotification(err.message || 'Error al guardar usuario');
      }
    });

    document.getElementById('form-rol')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const roleId = document.getElementById('rol-form-id').value;
      const name = document.getElementById('rol-form-name').value;
      const description = document.getElementById('rol-form-desc').value;
      const color = document.getElementById('rol-form-color').value;
      const checked = Array.from(document.querySelectorAll('input[name="rol_perm_checkbox"]:checked')).map(c => c.value);

      try {
        if (roleId) {
          window.authManager.updateRole(roleId, { name, description, color, permissions: checked });
          showNotification('Rol y permisos actualizados.');
        } else {
          window.authManager.createRole({ name, description, color, permissions: checked });
          showNotification('Nuevo rol creado con éxito.');
        }
        window.closeModalRol();
        syncUserChrome();
        applyRoleBasedUI();
        renderRoles();
      } catch (err) {
        showNotification(err.message || 'Error al guardar rol');
      }
    });

    document.getElementById('form-cambiar-mi-clave')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const actual = document.getElementById('perfil-pass-actual').value;
      const nueva = document.getElementById('perfil-pass-nueva').value;
      try {
        window.authManager.changeOwnPassword(actual, nueva);
        e.target.reset();
        showNotification('Tu contraseña ha sido actualizada.');
      } catch (err) {
        showNotification(err.message || 'No se pudo cambiar la contraseña');
      }
    });
  }

  function getRoleBadgeHtml(role) {
    if (!role) return '<span class="px-2 py-0.5 rounded-full text-[10px] bg-surface-container text-on-surface-variant">Sin rol</span>';
    const colors = {
      emerald: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
      sky: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
      amber: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
      indigo: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
    };
    const cls = colors[role.color] || colors.emerald;
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${cls}">${role.name}</span>`;
  }

  function renderUsuarios() {
    const users = window.authManager.getUsers();
    const roles = window.authManager.getRoles();
    const currentUser = window.authManager.getCurrentUser();

    const filterRoleEl = document.getElementById('usr-filter-role');
    if (filterRoleEl) {
      const prevVal = filterRoleEl.value;
      filterRoleEl.innerHTML = `<option value="">Todos los roles</option>` + roles.map(r => `<option value="${r.id}">${r.name}</option>`).join('');
      filterRoleEl.value = prevVal;
    }

    document.getElementById('usr-stat-total').textContent = String(users.length);
    document.getElementById('usr-stat-activos').textContent = String(users.filter(u => u.status === 'activo').length);
    document.getElementById('usr-stat-inactivos').textContent = String(users.filter(u => u.status !== 'activo').length);
    document.getElementById('usr-stat-admins').textContent = String(users.filter(u => u.roleId === 'role_admin' && u.status === 'activo').length);

    const search = (document.getElementById('usr-search-input')?.value || '').trim().toLowerCase();
    const roleFilter = document.getElementById('usr-filter-role')?.value || '';
    const statusFilter = document.getElementById('usr-filter-status')?.value || '';

    const filtered = users.filter(u => {
      const matchSearch = !search ||
        u.fullName.toLowerCase().includes(search) ||
        u.username.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search);
      const matchRole = !roleFilter || u.roleId === roleFilter;
      const matchStatus = !statusFilter || u.status === statusFilter;
      return matchSearch && matchRole && matchStatus;
    });

    const tbody = document.getElementById('usuarios-tabla-filas');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-on-surface-variant">No se encontraron usuarios con esos filtros.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(u => {
      const role = window.authManager.getRoleById(u.roleId);
      const isSelf = currentUser && currentUser.id === u.id;
      const initials = u.fullName.split(' ').map(p => p[0]).filter(Boolean).join('').substring(0, 2).toUpperCase() || 'US';
      const lastLoginText = u.lastLogin ? new Date(u.lastLogin).toLocaleString('es-DO') : 'Nunca';

      return `
        <tr class="hover:bg-surface-container/40 transition-colors">
          <td class="py-3 px-3">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-primary/15 text-primary font-bold flex items-center justify-center text-[11px]">${initials}</div>
              <div>
                <strong class="text-on-surface block leading-tight">${u.fullName} ${isSelf ? '<span class="text-[10px] text-primary">(Tú)</span>' : ''}</strong>
                <span class="text-[11px] text-on-surface-variant font-mono">@${u.username}</span>
              </div>
            </div>
          </td>
          <td class="py-3 px-3 font-mono text-on-surface-variant">${u.email}</td>
          <td class="py-3 px-3">${getRoleBadgeHtml(role)}</td>
          <td class="py-3 px-3">
            ${u.status === 'activo'
              ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">Activo</span>'
              : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-500 border border-red-500/30">Suspendido</span>'}
          </td>
          <td class="py-3 px-3 text-[11px] text-on-surface-variant font-mono">${lastLoginText}</td>
          <td class="py-3 px-3 text-right">
            <div class="inline-flex items-center gap-1.5">
              <button type="button" onclick="window.appAbrirModalUsuario('${u.id}')" class="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline/30" title="Editar usuario">
                <span class="material-symbols-outlined text-[15px]">edit</span>
              </button>
              ${!isSelf ? `
                <button type="button" onclick="window.appAlternarEstadoUsuario('${u.id}')" class="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-amber-500 border border-outline/30" title="${u.status === 'activo' ? 'Suspender cuenta' : 'Activar cuenta'}">
                  <span class="material-symbols-outlined text-[15px]">${u.status === 'activo' ? 'block' : 'check_circle'}</span>
                </button>
                <button type="button" onclick="window.appEliminarUsuario('${u.id}')" class="p-1.5 rounded-lg bg-red-950/20 hover:bg-red-950/40 text-red-500 border border-red-500/30" title="Eliminar usuario">
                  <span class="material-symbols-outlined text-[15px]">delete</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  window.appAbrirModalUsuario = function (userId = null) {
    const roles = window.authManager.getRoles();
    const roleSelect = document.getElementById('usr-form-role');
    if (roleSelect) {
      roleSelect.innerHTML = roles.map(r => `<option value="${r.id}">${r.name}</option>`).join('');
    }

    const titleEl = document.getElementById('modal-usuario-titulo');
    const passLabel = document.getElementById('usr-form-pass-label');
    const passInput = document.getElementById('usr-form-password');
    const usernameInput = document.getElementById('usr-form-username');

    if (userId) {
      const u = window.authManager.getUserById(userId);
      if (!u) return;
      if (titleEl) titleEl.textContent = `Editar Usuario: @${u.username}`;
      document.getElementById('usr-form-id').value = u.id;
      document.getElementById('usr-form-fullname').value = u.fullName;
      usernameInput.value = u.username;
      usernameInput.disabled = true;
      document.getElementById('usr-form-email').value = u.email;
      document.getElementById('usr-form-role').value = u.roleId;
      document.getElementById('usr-form-status').value = u.status;
      passInput.value = '';
      passInput.required = false;
      if (passLabel) passLabel.textContent = 'Nueva Contraseña (dejar vacío para no cambiar)';
    } else {
      if (titleEl) titleEl.textContent = 'Crear Nuevo Usuario';
      document.getElementById('form-usuario')?.reset();
      document.getElementById('usr-form-id').value = '';
      usernameInput.disabled = false;
      passInput.required = true;
      if (passLabel) passLabel.textContent = 'Contraseña * (mín. 6 caracteres)';
    }

    document.getElementById('modal-usuario')?.classList.remove('hidden');
  };

  window.closeModalUsuario = function () {
    document.getElementById('modal-usuario')?.classList.add('hidden');
  };

  window.appAlternarEstadoUsuario = function (userId) {
    try {
      const updated = window.authManager.toggleUserStatus(userId);
      showNotification(`Usuario @${updated.username} ahora está ${updated.status}.`);
      renderUsuarios();
    } catch (err) {
      showNotification(err.message);
    }
  };

  window.appEliminarUsuario = function (userId) {
    const u = window.authManager.getUserById(userId);
    if (!u) return;
    if (confirm(`¿Seguro que deseas eliminar al usuario @${u.username}?`)) {
      try {
        window.authManager.deleteUser(userId);
        showNotification('Usuario eliminado.');
        renderUsuarios();
      } catch (err) {
        showNotification(err.message);
      }
    }
  };

  function renderRoles() {
    const roles = window.authManager.getRoles();
    const users = window.authManager.getUsers();
    const catalog = window.authManager.getPermissionsCatalog();
    const container = document.getElementById('roles-cards-container');
    if (!container) return;

    container.innerHTML = roles.map(role => {
      const assignedCount = users.filter(u => u.roleId === role.id).length;
      const permLabels = catalog
        .filter(p => (role.permissions || []).includes(p.key))
        .map(p => `<span class="text-[10px] px-2 py-0.5 rounded-md bg-surface-container text-on-surface border border-outline/30 font-medium">${p.label}</span>`)
        .join('');

      return `
        <div class="bg-surface-container-lowest border border-outline/30 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-start justify-between gap-2 mb-2">
              <div>
                ${getRoleBadgeHtml(role)}
                <p class="text-xs text-on-surface-variant mt-2">${role.description || 'Sin descripción'}</p>
              </div>
              <span class="text-[11px] font-mono text-on-surface-variant shrink-0">${assignedCount} usuario(s)</span>
            </div>
            <div class="mt-3 pt-3 border-t border-outline/20">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block mb-2">Permisos (${(role.permissions || []).length}/${catalog.length})</span>
              <div class="flex flex-wrap gap-1.5">
                ${permLabels || '<span class="text-xs text-red-500">Sin permisos asignados</span>'}
              </div>
            </div>
          </div>
          <div class="flex items-center justify-end gap-2 pt-3 border-t border-outline/20">
            ${role.id !== 'role_admin' ? `
              <button type="button" onclick="window.appEliminarRol('${role.id}')" class="px-3 py-1.5 rounded-xl bg-red-950/20 hover:bg-red-950/40 text-red-500 border border-red-500/30 text-xs font-semibold flex items-center gap-1">
                <span class="material-symbols-outlined text-[15px]">delete</span> Eliminar
              </button>
            ` : '<span class="text-[10px] text-on-surface-variant mr-auto">Rol principal protegido</span>'}
            <button type="button" onclick="window.appAbrirModalRol('${role.id}')" class="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline/40 text-on-surface text-xs font-bold flex items-center gap-1">
              <span class="material-symbols-outlined text-[15px]">tune</span> Configurar Permisos
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.appAbrirModalRol = function (roleId = null) {
    const catalog = window.authManager.getPermissionsCatalog();
    const listEl = document.getElementById('rol-form-permissions-list');
    const role = roleId ? window.authManager.getRoleById(roleId) : null;

    document.getElementById('modal-rol-titulo').textContent = role ? `Editar Rol: ${role.name}` : 'Crear Nuevo Rol';
    document.getElementById('rol-form-id').value = role ? role.id : '';
    document.getElementById('rol-form-name').value = role ? role.name : '';
    document.getElementById('rol-form-desc').value = role ? (role.description || '') : '';
    document.getElementById('rol-form-color').value = role ? (role.color || 'emerald') : 'emerald';

    const selectedSet = new Set(role ? (role.permissions || []) : ['dashboard.ver']);
    if (listEl) {
      listEl.innerHTML = catalog.map(p => `
        <label class="p-2.5 rounded-xl bg-surface-container border border-outline/30 flex items-start gap-2 cursor-pointer hover:border-primary/40">
          <input type="checkbox" name="rol_perm_checkbox" value="${p.key}" ${selectedSet.has(p.key) ? 'checked' : ''} class="mt-0.5 rounded text-primary focus:ring-primary" />
          <div class="text-[11px]">
            <strong class="text-on-surface block">${p.label}</strong>
            <span class="text-[10px] text-on-surface-variant block">${p.module} • ${p.description}</span>
          </div>
        </label>
      `).join('');
    }

    document.getElementById('modal-rol')?.classList.remove('hidden');
  };

  window.closeModalRol = function () {
    document.getElementById('modal-rol')?.classList.add('hidden');
  };

  window.appMarcarTodosPermisos = function (checked) {
    document.querySelectorAll('input[name="rol_perm_checkbox"]').forEach(cb => {
      cb.checked = checked;
    });
  };

  window.appEliminarRol = function (roleId) {
    const role = window.authManager.getRoleById(roleId);
    if (!role) return;
    if (confirm(`¿Deseas eliminar el rol "${role.name}"?`)) {
      try {
        window.authManager.deleteRole(roleId);
        showNotification('Rol eliminado.');
        renderRoles();
      } catch (err) {
        showNotification(err.message);
      }
    }
  };

  function renderAuditoria() {
    const logs = window.authManager.getAuditLogs();
    const filter = document.getElementById('auditoria-filter-status')?.value || '';
    const filtered = logs.filter(l => !filter || l.status === filter);
    const tbody = document.getElementById('auditoria-tabla-filas');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-on-surface-variant">Sin eventos registrados.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(log => `
      <tr class="hover:bg-surface-container/40 transition-colors">
        <td class="py-2.5 px-3 font-mono text-[11px] text-on-surface-variant">${new Date(log.timestamp).toLocaleString('es-DO')}</td>
        <td class="py-2.5 px-3">
          <strong class="text-on-surface block text-xs">${log.actorName}</strong>
          <span class="text-[10px] text-on-surface-variant font-mono">@${log.actorUsername}</span>
        </td>
        <td class="py-2.5 px-3 font-mono text-[11px] font-bold text-on-surface">${log.event}</td>
        <td class="py-2.5 px-3">
          ${log.status === 'ok'
            ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">Autorizado</span>'
            : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-500 border border-red-500/30">Bloqueado / Error</span>'}
        </td>
        <td class="py-2.5 px-3 text-on-surface-variant">${log.detail}</td>
      </tr>
    `).join('');
  }

  function renderPerfil() {
    const user = window.authManager.getCurrentUser();
    const role = window.authManager.getCurrentRole();
    const session = window.authManager.session;
    if (!user) return;

    const initials = user.fullName.split(' ').map(p => p[0]).filter(Boolean).join('').substring(0, 2).toUpperCase() || 'US';
    document.getElementById('perfil-initials').textContent = initials;
    document.getElementById('perfil-fullname').textContent = user.fullName;
    document.getElementById('perfil-email').textContent = user.email;
    document.getElementById('perfil-rolename').textContent = role ? role.name : 'Sin rol';
    document.getElementById('perfil-username').textContent = '@' + user.username;
    document.getElementById('perfil-login-time').textContent = session ? new Date(session.loginAt).toLocaleString('es-DO') : '--';
    document.getElementById('perfil-session-mode').textContent = session && session.rememberMe ? 'Persistente (LocalStorage)' : 'Temporal (SessionStorage)';
    document.getElementById('perfil-role-desc').textContent = role ? role.description : '--';

    const catalog = window.authManager.getPermissionsCatalog();
    const perms = window.authManager.getCurrentPermissions();
    document.getElementById('perfil-perm-summary').textContent = `${perms.length} / ${catalog.length} habilitados`;

    const grid = document.getElementById('perfil-permisos-grid');
    if (grid) {
      grid.innerHTML = catalog.map(p => {
        const has = perms.includes(p.key);
        return `
          <div class="p-3 rounded-xl border ${has ? 'bg-primary/10 border-primary/30' : 'bg-surface-container border-outline/30 opacity-65'} flex items-start gap-2.5">
            <span class="material-symbols-outlined text-[18px] ${has ? 'text-primary' : 'text-red-500'}">${has ? 'check_circle' : 'lock'}</span>
            <div class="text-xs">
              <strong class="text-on-surface block">${p.label}</strong>
              <span class="text-[10px] text-on-surface-variant block">${p.description}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  window.appVerFotoAmpliada = function (base64Url) {
    const modal = document.getElementById('modal-visor-foto');
    const img = document.getElementById('visor-foto-img');
    const download = document.getElementById('visor-foto-descargar');
    if (modal && img) {
      img.src = base64Url;
      if (download) download.href = base64Url;
      modal.classList.remove('hidden');
    }
  };

  window.closeModalVisorFoto = function () {
    document.getElementById('modal-visor-foto')?.classList.add('hidden');
  };

  window.appVerFotoToastModal = function () {
    if (currentComprobanteFotoBase64) window.appVerFotoAmpliada(currentComprobanteFotoBase64);
  };

  function generateReceiptHTML(payment) {
    return `
      <div style="font-family:'Courier New',Courier,monospace;background:#0d131a;color:#f1f5f9;padding:16px;border-radius:12px;border:1px dashed #334155;max-width:320px;margin:auto;">
        <div style="text-align:center;border-bottom:1px dashed #334155;padding-bottom:10px;margin-bottom:12px;">
          <h2 style="margin:0;font-size:18px;font-weight:900;color:#10b981;letter-spacing:1px;">JULIO PRÉSTAMOS</h2>
          <p style="margin:3px 0 0;font-size:10px;color:#94a3b8;letter-spacing:0.5px;">COMPROBANTE DE PAGO</p>
          <p style="margin:4px 0 0;font-size:11px;font-weight:bold;color:#cbd5e1;">${payment.id}</p>
          <p style="margin:2px 0 0;font-size:10px;color:#64748b;">${payment.date} • ${payment.time || ''}</p>
        </div>
        <div style="font-size:11px;line-height:1.5;margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;"><span style="color:#94a3b8;">Cliente:</span><strong style="color:#ffffff;">${payment.borrowerName}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span style="color:#94a3b8;">Préstamo:</span><span style="color:#cbd5e1;">#${payment.contractNumber || payment.loanId}</span></div>
          <div style="display:flex;justify-content:space-between;"><span style="color:#94a3b8;">Concepto:</span><span style="color:#cbd5e1;">Cuota #${payment.installmentNumber} de ${payment.totalInstallments}</span></div>
          <div style="display:flex;justify-content:space-between;"><span style="color:#94a3b8;">Vía de Pago:</span><span style="color:#cbd5e1;">${payment.method}</span></div>
        </div>
        <div style="background:#151e2b;border:1px solid #334155;border-radius:8px;padding:10px;text-align:center;margin-bottom:12px;">
          <span style="font-size:10px;color:#94a3b8;display:block;">MONTO COBRADO</span>
          <span style="font-size:22px;font-weight:900;color:#10b981;">${formatCurrency(payment.amount)}</span>
        </div>
        <div style="border-top:1px dashed #334155;padding-top:10px;font-size:10px;line-height:1.5;margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;"><span style="color:#94a3b8;">Saldo Restante:</span><strong style="color:#f59e0b;">${formatCurrency(payment.remainingBalance)}</strong></div>
        </div>
        <div style="text-align:center;border-top:1px solid #1e293b;padding-top:8px;color:#64748b;font-size:9px;">
          <p style="margin:0;">Comprobante emitido por Julio Préstamos</p>
        </div>
      </div>
    `;
  }

  window.appAbrirReciboModal = function (payment) {
    currentReceiptPayment = payment;
    const container = document.getElementById('modal-recibo-contenido');
    if (container) container.innerHTML = generateReceiptHTML(payment);
    document.getElementById('modal-recibo-pago')?.classList.remove('hidden');
  };

  window.closeModalReciboPago = function () {
    document.getElementById('modal-recibo-pago')?.classList.add('hidden');
  };

  window.appImprimirReciboActual = function () {
    if (currentReceiptPayment) window.appAbrirReciboModal(currentReceiptPayment);
  };

  window.appVerReciboCuota = function (loanId, instNumber) {
    const loan = window.loanStore.getLoanById(loanId);
    if (!loan) return;
    const inst = loan.installments.find(i => i.number === instNumber);
    if (!inst) return;
    window.appAbrirReciboModal({
      id: inst.receiptCode || ('REC-' + loan.id + '-' + inst.number),
      loanId: loan.id,
      contractNumber: loan.contractNumber,
      borrowerName: loan.borrowerName,
      installmentNumber: inst.number,
      totalInstallments: loan.termCount,
      amount: inst.amount,
      method: inst.paymentMethod || 'Efectivo en Mano',
      date: inst.paidDate || new Date().toISOString().split('T')[0],
      remainingBalance: loan.remainingBalance || 0
    });
  };

  window.appEjecutarImpresionRecibo = function () {
    if (!currentReceiptPayment) return;
    const html = generateReceiptHTML(currentReceiptPayment);
    const win = window.open('', '_blank', 'width=420,height=600');
    if (win) {
      win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Recibo</title><style>body{margin:10px;display:flex;justify-content:center;background:white;color:black;}@media print{body{margin:0;}div{background:white!important;color:black!important;border-color:#000!important;}h2{color:#004328!important;}span,strong,p{color:black!important;}}</style></head><body>${html}<script>window.onload=function(){window.print();}</script></body></html>`);
      win.document.close();
    }
  };

  function formatWhatsAppReceiptText(payment) {
    return [
      `*JULIO PRÉSTAMOS - COMPROBANTE DE PAGO*`,
      `──────────────────────────`,
      `*Recibo:* ${payment.id}`,
      `*Fecha:* ${payment.date}`,
      `*Cliente:* ${payment.borrowerName}`,
      `*Concepto:* Cuota #${payment.installmentNumber} de ${payment.totalInstallments}`,
      `*MONTO PAGADO:* ${formatCurrency(payment.amount)}`,
      `*Vía:* ${payment.method}`,
      `*Saldo Restante:* ${formatCurrency(payment.remainingBalance)}`,
      `──────────────────────────`,
      `_¡Gracias por su puntualidad!_`
    ].join('\n');
  }

  window.appCompartirWhatsAppActual = function () {
    if (currentReceiptPayment) window.appCompartirWhatsAppPayment(currentReceiptPayment);
  };

  window.appEjecutarWhatsAppRecibo = function () {
    if (currentReceiptPayment) window.appCompartirWhatsAppPayment(currentReceiptPayment);
  };

  window.appCompartirWhatsAppCuota = function (loanId, instNumber) {
    const loan = window.loanStore.getLoanById(loanId);
    if (!loan) return;
    const inst = loan.installments.find(i => i.number === instNumber);
    if (!inst) return;
    window.appCompartirWhatsAppPayment({
      id: inst.receiptCode || ('REC-' + loan.id + '-' + inst.number),
      loanId: loan.id,
      borrowerId: loan.borrowerId,
      borrowerName: loan.borrowerName,
      installmentNumber: inst.number,
      totalInstallments: loan.termCount,
      amount: inst.amount,
      method: inst.paymentMethod || 'Efectivo en Mano',
      date: inst.paidDate || new Date().toISOString().split('T')[0],
      remainingBalance: loan.remainingBalance || 0
    });
  };

  window.appCompartirWhatsAppPayment = function (payment) {
    const textMsg = formatWhatsAppReceiptText(payment);
    const loan = window.loanStore.getLoanById(payment.loanId);
    const borrower = window.loanStore.getBorrowerById(payment.borrowerId || (loan ? loan.borrowerId : null));
    let cleanPhone = '';
    if (borrower && borrower.phone) {
      cleanPhone = borrower.phone.replace(/[^0-9]/g, '');
      if (cleanPhone.length === 10) cleanPhone = '1' + cleanPhone;
    }
    const encoded = encodeURIComponent(textMsg);
    const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank');
  };

  window.appExportarBackupJSON = function () {
    const check = window.authManager.authorize('clientes.gestionar', 'exportar copias de respaldo');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    const jsonStr = window.loanStore.exportBackupJSON();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `julio_prestamos_web_respaldo_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification('Copia de respaldo descargada.');
  };

  window.appImportarBackupJSON = function (input) {
    const check = window.authManager.authorize('clientes.gestionar', 'restaurar copias de respaldo');
    if (!check.allowed) {
      showNotification(check.reason);
      input.value = '';
      return;
    }
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const ok = window.loanStore.importBackupJSON(e.target.result);
      if (ok) {
        showNotification('Copia de seguridad restaurada con éxito.');
        navigate('dashboard');
      } else {
        showNotification('Archivo de respaldo no válido.');
      }
    };
    reader.readAsText(file);
    input.value = '';
  };

  window.appFormatearApp = function () {
    const check = window.authManager.authorize('clientes.gestionar', 'formatear la cartera');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    document.getElementById('modal-formatear-confirmacion')?.classList.remove('hidden');
  };

  window.closeModalFormatear = function () {
    document.getElementById('modal-formatear-confirmacion')?.classList.add('hidden');
  };

  window.appConfirmarFormateo = function () {
    const check = window.authManager.authorize('clientes.gestionar', 'confirmar formateo de cartera');
    if (!check.allowed) {
      showNotification(check.reason);
      return;
    }
    window.loanStore.resetToDefaults();
    window.authManager.recordAudit('CARTERA_FORMATEADA', 'ok', 'Cartera de clientes y préstamos reiniciada a cero.');
    window.closeModalFormatear();
    showNotification('Cartera formateada a cero.');
    navigate('dashboard');
  };

  window.appNavigateToSimulador = function () {
    navigate('simulador');
  };

  window.appNavigateToCobro = function (loanId, instNumber) {
    navigate('cobro', { loanId: loanId, installmentNumber: instNumber });
  };

  function initTheme() {
    applyTheme(currentThemeSetting);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (currentThemeSetting === 'auto') applyTheme('auto');
    });
  }

  function applyTheme(pref) {
    currentThemeSetting = pref;
    localStorage.setItem('julio_theme_pref', pref);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = pref === 'dark' || (pref === 'auto' && prefersDark);
    const icon = document.getElementById('icon-header-theme');
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      if (icon) icon.textContent = pref === 'auto' ? 'brightness_auto' : 'dark_mode';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      if (icon) icon.textContent = pref === 'auto' ? 'brightness_auto' : 'light_mode';
    }
  }

  window.appAlternarTema = function () {
    if (currentThemeSetting === 'auto') {
      applyTheme('dark');
      showNotification('Modo Oscuro activado');
    } else if (currentThemeSetting === 'dark') {
      applyTheme('light');
      showNotification('Modo Claro activado');
    } else {
      applyTheme('auto');
      showNotification('Tema automático (sigue tu sistema)');
    }
  };

  function checkUpcomingLoanNotifications() {
    const list = window.loanStore.getAllUpcomingInstallments();
    const todayStr = getRelativeDate(0);
    const in3DaysStr = getRelativeDate(3);

    const dueAlerts = list.filter(item => item.dueDate <= in3DaysStr || item.category === 'atrasado' || item.category === 'hoy');
    const notifBtn = document.getElementById('btn-header-notificaciones');
    const dropdown = document.getElementById('dropdown-notificaciones');
    if (!dropdown) return;

    if (dueAlerts.length > 0) {
      if (notifBtn) {
        notifBtn.innerHTML = `
          <span class="material-symbols-outlined text-[20px]">notifications_active</span>
          <span class="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white font-mono text-[9px] font-bold flex items-center justify-center ring-2 ring-surface">
            ${dueAlerts.length}
          </span>
        `;
      }
      const canCollect = window.authManager.hasPermission('cobros.registrar');
      dropdown.innerHTML = `
        <div class="flex items-center justify-between pb-2 border-b border-outline/30 mb-2">
          <span class="text-xs font-bold text-on-surface">Cobros Próximos</span>
          <span class="text-[10px] text-red-500 font-bold">${dueAlerts.length} alerta(s)</span>
        </div>
        <div class="space-y-2 max-h-60 overflow-y-auto">
          ${dueAlerts.map(a => `
            <div class="p-2 rounded-xl bg-surface-container border border-outline/30 flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <strong class="text-xs text-on-surface">${a.borrowerName}</strong>
                <span class="text-[10px] font-bold text-primary">${formatCurrency(a.amount)}</span>
              </div>
              <div class="flex items-center justify-between text-[11px] text-on-surface-variant">
                <span>Cuota #${a.installmentNumber}</span>
                <span>${a.dueDate === todayStr ? 'Vence hoy' : formatDate(a.dueDate, 'short')}</span>
              </div>
              <div class="flex justify-end gap-1.5 pt-1">
                <button type="button" onclick="window.appEnviarRecordatorioWhatsApp('${a.loanId}', ${a.installmentNumber})" class="px-2 py-1 bg-[#25D366]/20 text-[#25D366] text-[10px] font-bold rounded-lg border border-[#25D366]/30 flex items-center gap-1">
                  <span class="material-symbols-outlined text-[12px]">chat</span> Recordar
                </button>
                ${canCollect ? `
                  <button type="button" onclick="window.appNavigateToCobro('${a.loanId}', ${a.installmentNumber})" class="px-2.5 py-1 bg-primary text-black text-[10px] font-bold rounded-lg">Cobrar</button>
                ` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      if (notifBtn) notifBtn.innerHTML = '<span class="material-symbols-outlined text-[20px]">notifications</span>';
      dropdown.innerHTML = `
        <div class="flex items-center justify-between pb-2 border-b border-outline/30 mb-2">
          <span class="text-xs font-bold text-on-surface">Notificaciones</span>
          <span class="text-[10px] text-primary">Al día</span>
        </div>
        <div class="p-3 rounded-lg bg-surface-container text-xs text-on-surface-variant text-center">
          No tienes cobros próximos o vencidos.
        </div>
      `;
    }
  }

  window.appEnviarRecordatorioWhatsApp = function (loanId, instNumber) {
    const loan = window.loanStore.getLoanById(loanId);
    if (!loan) return;
    const borrower = window.loanStore.getBorrowerById(loan.borrowerId);
    const inst = loan.installments.find(i => i.number === instNumber);
    if (!inst) return;

    let phone = borrower && borrower.phone ? borrower.phone.replace(/[^0-9]/g, '') : '';
    if (phone.length === 10) phone = '1' + phone;

    const rem = Math.max(0, (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0));
    const msg = [
      `*JULIO PRÉSTAMOS - RECORDATORIO DE PAGO*`,
      `──────────────────────────`,
      `Estimado(a) *${loan.borrowerName}*,`,
      `Le recordamos que su cuota *#${inst.number} de ${loan.termCount}* por un monto de *${formatCurrency(rem)}* vence el *${formatDate(inst.dueDate, 'long')}*.`,
      `──────────────────────────`,
      `_Favor coordinar su pago puntual. ¡Gracias!_`
    ].join('\n');

    const encoded = encodeURIComponent(msg);
    const url = phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank');
  };

  function showNotification(text) {
    const toast = document.getElementById('toast-notificacion');
    const toastText = document.getElementById('toast-notificacion-texto');
    if (toast && toastText) {
      toastText.textContent = text;
      toast.classList.remove('hidden');
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => {
        toast.classList.add('hidden');
      }, 3500);
    }
  }

  init();
});
