-- Base de datos relacional para Julio Préstamos Web (PostgreSQL)
-- 12 tablas relacionadas con llaves primarias y foráneas

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT 'emerald',
  is_system BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS permissions (
  key TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id),
  status TEXT NOT NULL DEFAULT 'activo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  username TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_config (
  id INTEGER PRIMARY KEY DEFAULT 1,
  app_name TEXT NOT NULL DEFAULT 'Julio Préstamos',
  currency TEXT NOT NULL DEFAULT 'RD$',
  admin_name TEXT NOT NULL DEFAULT 'Julio',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  icon TEXT,
  details TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS borrowers (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  cedula TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  borrower_id TEXT NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
  principal_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  interest_rate NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_interest NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  frequency TEXT,
  term_count INTEGER NOT NULL DEFAULT 1,
  start_date DATE,
  status TEXT NOT NULL DEFAULT 'activo',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS installments (
  id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL,
  due_date DATE,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  late_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pendiente',
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payments_history (
  id TEXT PRIMARY KEY,
  loan_id TEXT REFERENCES loans(id) ON DELETE SET NULL,
  installment_id TEXT REFERENCES installments(id) ON DELETE SET NULL,
  borrower_id TEXT REFERENCES borrowers(id) ON DELETE SET NULL,
  payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  late_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  reference TEXT,
  notes TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DATOS INICIALES (SEED) REALISTAS
-- ============================================================================

INSERT INTO app_config (id, app_name, currency, admin_name)
VALUES (1, 'Julio Préstamos', 'RD$', 'Julio Administrador')
ON CONFLICT (id) DO NOTHING;

INSERT INTO roles (id, name, description, color, is_system) VALUES
  ('role_admin', 'Administrador General', 'Control total del sistema, cartera, usuarios, roles y auditoría.', 'emerald', TRUE),
  ('role_oficial', 'Oficial de Préstamos', 'Gestiona clientes, crea o modifica préstamos y registra cobros.', 'sky', TRUE),
  ('role_cobrador', 'Cobrador de Ruta', 'Consulta cobros pendientes, registra pagos y emite recibos.', 'amber', TRUE),
  ('role_auditor', 'Auditor / Consulta', 'Acceso de solo lectura a métricas, cronogramas y bitácora de seguridad.', 'indigo', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO permissions (key, module, label, description) VALUES
  ('dashboard.ver', 'Operaciones', 'Ver Resumen Financiero', 'Acceso a métricas generales y cobros próximos.'),
  ('prestamos.ver', 'Préstamos', 'Ver Cronograma y Contratos', 'Consultar tablas de amortización y detalle de préstamos.'),
  ('prestamos.crear', 'Préstamos', 'Crear Préstamos', 'Registrar préstamos nuevos o en curso.'),
  ('prestamos.editar', 'Préstamos', 'Modificar y Eliminar Préstamos', 'Editar montos, tasas, plazos o borrar contratos.'),
  ('cobros.registrar', 'Cobranza', 'Registrar Cobros', 'Recibir pagos, subir comprobantes y emitir recibos.'),
  ('clientes.ver', 'Clientes', 'Ver Cartera de Clientes', 'Consultar datos de prestatarios y métodos de pago.'),
  ('clientes.gestionar', 'Clientes', 'Gestionar Clientes y Métodos', 'Crear, eliminar clientes, métodos de pago y respaldos.'),
  ('usuarios.gestionar', 'Seguridad', 'Gestión de Usuarios', 'Crear, editar, suspender y eliminar cuentas de usuario.'),
  ('roles.gestionar', 'Seguridad', 'Gestión de Roles y Permisos', 'Crear roles y configurar permisos de acceso.'),
  ('auditoria.ver', 'Seguridad', 'Ver Bitácora de Seguridad', 'Auditar inicios de sesión, cierres y accesos denegados.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_key) VALUES
  ('role_admin', 'dashboard.ver'), ('role_admin', 'prestamos.ver'), ('role_admin', 'prestamos.crear'),
  ('role_admin', 'prestamos.editar'), ('role_admin', 'cobros.registrar'), ('role_admin', 'clientes.ver'),
  ('role_admin', 'clientes.gestionar'), ('role_admin', 'usuarios.gestionar'), ('role_admin', 'roles.gestionar'),
  ('role_admin', 'auditoria.ver'),
  ('role_oficial', 'dashboard.ver'), ('role_oficial', 'prestamos.ver'), ('role_oficial', 'prestamos.crear'),
  ('role_oficial', 'prestamos.editar'), ('role_oficial', 'cobros.registrar'), ('role_oficial', 'clientes.ver'),
  ('role_oficial', 'clientes.gestionar'),
  ('role_cobrador', 'dashboard.ver'), ('role_cobrador', 'prestamos.ver'), ('role_cobrador', 'cobros.registrar'),
  ('role_cobrador', 'clientes.ver'),
  ('role_auditor', 'dashboard.ver'), ('role_auditor', 'prestamos.ver'), ('role_auditor', 'clientes.ver'),
  ('role_auditor', 'auditoria.ver')
ON CONFLICT (role_id, permission_key) DO NOTHING;

INSERT INTO users (id, full_name, username, email, password_hash, role_id, status) VALUES
  ('USR-001', 'Julio Administrador', 'admin', 'admin@julioprestamos.do', '6d44d4c1f7b5be17e991c54c7d2672f04cde8398c5e9df2c35eeb7ab4fbe186b', 'role_admin', 'activo'),
  ('USR-002', 'Laura Oficial', 'oficial', 'oficial@julioprestamos.do', '5aad224676df6bbebb96915426fe8096769ad72e2971849f251bba49c0a91ba8', 'role_oficial', 'activo'),
  ('USR-003', 'Carlos Cobrador', 'cobrador', 'cobrador@julioprestamos.do', '83fb902895dac087a4c5f8e3e174a650461c37426d041bb7659084cf0d1f76d4', 'role_cobrador', 'activo')
ON CONFLICT (id) DO NOTHING;

INSERT INTO payment_methods (id, name, type, icon, details, is_default) VALUES
  ('pm_efectivo', 'Efectivo en Mano', 'efectivo', 'payments', 'Cobro directo / Ruta personal', TRUE),
  ('pm_banreservas', 'Transferencia Banreservas', 'transferencia', 'account_balance', 'Cuenta Banreservas', FALSE),
  ('pm_popular', 'Transferencia Banco Popular', 'transferencia', 'account_balance', 'Cuenta Banco Popular', FALSE),
  ('pm_bhd', 'Transferencia Banco BHD', 'transferencia', 'account_balance', 'Cuenta Banco BHD', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO borrowers (id, full_name, cedula, phone, email, address, notes) VALUES
  ('CLI-001', 'María Fernanda Pérez', '001-1234567-8', '809-555-0101', 'maria.perez@email.com', 'Av. 27 de Febrero #45, Santo Domingo', 'Cliente puntual'),
  ('CLI-002', 'José Luis Martínez', '031-9876543-2', '829-555-0202', 'jose.martinez@email.com', 'Calle El Sol #12, Santiago', 'Comerciante local'),
  ('CLI-003', 'Ana Sofía Rodríguez', '001-4567890-1', '849-555-0303', 'ana.rodriguez@email.com', 'Ensanche Naco #88, Santo Domingo', 'Referida por CLI-001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO loans (id, borrower_id, principal_amount, interest_rate, total_interest, total_amount, frequency, term_count, start_date, status, notes) VALUES
  ('PREST-001', 'CLI-001', 25000.00, 10.00, 2500.00, 27500.00, 'quincenal', 4, CURRENT_DATE - INTERVAL '30 days', 'activo', 'Préstamo personal quincenal'),
  ('PREST-002', 'CLI-002', 50000.00, 12.00, 6000.00, 56000.00, 'mensual', 4, CURRENT_DATE - INTERVAL '15 days', 'activo', 'Capital de trabajo')
ON CONFLICT (id) DO NOTHING;

INSERT INTO installments (id, loan_id, installment_number, due_date, amount, paid_amount, late_fee, status, paid_at) VALUES
  ('CUO-001-1', 'PREST-001', 1, CURRENT_DATE - INTERVAL '15 days', 6875.00, 6875.00, 0.00, 'pagado', NOW() - INTERVAL '15 days'),
  ('CUO-001-2', 'PREST-001', 2, CURRENT_DATE, 6875.00, 0.00, 0.00, 'pendiente', NULL),
  ('CUO-001-3', 'PREST-001', 3, CURRENT_DATE + INTERVAL '15 days', 6875.00, 0.00, 0.00, 'pendiente', NULL),
  ('CUO-001-4', 'PREST-001', 4, CURRENT_DATE + INTERVAL '30 days', 6875.00, 0.00, 0.00, 'pendiente', NULL),
  ('CUO-002-1', 'PREST-002', 1, CURRENT_DATE + INTERVAL '15 days', 14000.00, 0.00, 0.00, 'pendiente', NULL),
  ('CUO-002-2', 'PREST-002', 2, CURRENT_DATE + INTERVAL '45 days', 14000.00, 0.00, 0.00, 'pendiente', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO payments_history (id, loan_id, installment_id, borrower_id, payment_method_id, amount, late_fee, reference, notes, paid_at) VALUES
  ('PAG-001', 'PREST-001', 'CUO-001-1', 'CLI-001', 'pm_banreservas', 6875.00, 0.00, 'BR-998812', 'Pago de primera cuota a tiempo', NOW() - INTERVAL '15 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO audit_logs (id, user_id, username, action, details) VALUES
  ('LOG-001', 'USR-001', 'admin', 'sistema_inicializado', 'Base de datos inicializada con datos de ejemplo')
ON CONFLICT (id) DO NOTHING;
