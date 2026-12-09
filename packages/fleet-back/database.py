import logging
import os
from typing import Any, Iterable, List, Optional
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import psycopg2
import psycopg2.extras

log = logging.getLogger(__name__)


# Accept several environment variable names for flexibility
DB_ENV_NAMES = ("SUPABASE_DATABASE_URL", "DATABASE_URL", "SUPABASE_DB_URL")
DATABASE_URL = None
for name in DB_ENV_NAMES:
    val = os.getenv(name)
    if val:
        DATABASE_URL = val
        log.info("Found database URL in env %s (masked len=%d)", name, len(val))
        break

if not DATABASE_URL:
    log.error("No database URL found in environment (tried %s)", ",".join(DB_ENV_NAMES))
    raise RuntimeError("DATABASE_URL (Supabase Postgres connection string) is not set")

# Ensure SSL mode is required for Supabase if not explicitly set in the URL query
try:
    parsed = urlparse(DATABASE_URL)
    qs = parse_qs(parsed.query)
    if "sslmode" not in qs:
        qs["sslmode"] = ["require"]
        new_query = urlencode({k: v[0] for k, v in qs.items()})
        DATABASE_URL = urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, new_query, parsed.fragment))
        log.debug("Added sslmode=require to DATABASE_URL")
except Exception:
    log.exception("Failed to parse/modify DATABASE_URL; will try to connect as-is")


class CursorWrapper:
    def __init__(self, cur: psycopg2.extensions.cursor):
        self._cur = cur

    def fetchone(self) -> Optional[dict]:
        row = self._cur.fetchone()
        return dict(row) if row is not None else None

    def fetchall(self) -> List[dict]:
        rows = self._cur.fetchall()
        return [dict(r) for r in rows]


class PGConnection:
    """Light wrapper to provide a sqlite3-like `connect()` object used by the app.

    It supports `with connect() as conn:` and `conn.execute(sql, params)` returning
    an object with `.fetchone()` / `.fetchall()` that yield dicts, and `conn.commit()`.
    """

    def __init__(self, conn: psycopg2.extensions.connection):
        self._conn = conn
        self._cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        try:
            if exc_type:
                self._conn.rollback()
            else:
                self._conn.commit()
        finally:
            try:
                self._cur.close()
            except Exception:
                pass
            try:
                self._conn.close()
            except Exception:
                pass

    def execute(self, sql: str, params: Optional[Iterable[Any]] = None) -> CursorWrapper:
        # translate sqlite '?' placeholders to psycopg2 '%s'
        if params is None:
            params = ()
        sql2 = sql.replace("%", "%%").replace("?", "%s")
        self._cur.execute(sql2, tuple(params))
        return CursorWrapper(self._cur)

    def commit(self):
        self._conn.commit()


def connect() -> PGConnection:
    conn = psycopg2.connect(DATABASE_URL)
    return PGConnection(conn)


def init_db() -> None:
    # Create tables if they don't exist. Keep types similar to sqlite (TEXT, INTEGER, REAL)
    sql = """
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        image TEXT,
        created_by TEXT,
        last_login_at TEXT,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS user_roles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner','analyst','accountant','admin')),
        created_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        secret_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        created_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        license_plate TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT '',
        year INTEGER,
        renewal TEXT,
        renewal_date TEXT,
        load_capacity REAL,
        investment_mode TEXT NOT NULL DEFAULT 'full_amount' CHECK(investment_mode IN ('full_amount','full_loan','flexible')),
        total_price REAL,
        monthly_emi REAL,
        emi_start_date TEXT,
        emi_duration_months INTEGER,
        down_payment REAL,
        total_revenue REAL NOT NULL DEFAULT 0,
        color TEXT NOT NULL UNIQUE,
        total_expense REAL NOT NULL DEFAULT 0,
        created_by TEXT,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS expense_category (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL UNIQUE,
        impact TEXT NOT NULL DEFAULT 'company',
        created_by TEXT,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone_number TEXT NOT NULL,
        color TEXT NOT NULL UNIQUE,
        total_expense REAL NOT NULL DEFAULT 0,
        created_by TEXT,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL,
        driver_id TEXT,
        notes TEXT,
        created_by TEXT,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS journal_entry_items (
        id TEXT PRIMARY KEY,
        journal_entry_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        transaction_date TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('credit','debit')),
        amount REAL NOT NULL,
        voucher_id INTEGER UNIQUE,
        handler TEXT,
        next_renewal_date TEXT,
        expense_category_id TEXT,
        revenue_mode TEXT DEFAULT 'direct' CHECK(revenue_mode IN ('direct', 'calculated')),
        quantity REAL,
        per_item_rate REAL,
        value REAL,
        bata_percentage REAL,
        bata_value REAL,
        depo TEXT,
        delivery_location TEXT,
        product_name TEXT,
        bata_type TEXT DEFAULT 'percentage',
        fixed_bata_amount REAL,
        created_at TEXT DEFAULT now()::text
    );

    CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_user_id TEXT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        resource_type TEXT,
        resource_id TEXT,
        metadata TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT now()::text
    );


    CREATE TABLE IF NOT EXISTS notification_dismissals (
        type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (type, resource_id, message)
    );

    CREATE TABLE IF NOT EXISTS access_requests (
        id TEXT PRIMARY KEY,
        requester_user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','allowed','denied')),
        page_name TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        primary_label TEXT NOT NULL,
        requested_actions TEXT NOT NULL,
        notification_id TEXT,
        reviewed_by TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(requester_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY(notification_id) REFERENCES notifications(id) ON DELETE SET NULL,
        FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS access_grants (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        page_name TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('edit','delete')),
        granted_by TEXT,
        created_at TEXT DEFAULT now()::text
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_entry_items_voucher_id ON journal_entry_items(voucher_id) WHERE voucher_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_access_grants_unique ON access_grants(user_id, page_name, resource_type, resource_id, action);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_category_name_ci ON expense_category(LOWER(name));
    
     CREATE TABLE IF NOT EXISTS warehouse_records (
        id TEXT PRIMARY KEY,
        section TEXT NOT NULL DEFAULT 'JAS',
        record_date TEXT NOT NULL,
        workers_count REAL NOT NULL DEFAULT 0 CHECK(workers_count >= 0),
        union_count REAL NOT NULL DEFAULT 0 CHECK(union_count >= 0),
        rate_per_unload REAL NOT NULL DEFAULT 0 CHECK(rate_per_unload >= 0),
        total_unloads REAL NOT NULL DEFAULT 0 CHECK(total_unloads >= 0),
        firm_name TEXT,
        product_name TEXT,
        operation_type TEXT,
        union_sum REAL NOT NULL DEFAULT 0,
        own_staff_amount REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('paid', 'unpaid')),
        paid_by TEXT,
        paid_at TEXT,
        reason TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text,
        FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_warehouse_records_date ON warehouse_records(record_date);
    CREATE INDEX IF NOT EXISTS idx_warehouse_records_status ON warehouse_records(status);

    CREATE TABLE IF NOT EXISTS warehouse_products (
        id TEXT PRIMARY KEY,
        section TEXT NOT NULL DEFAULT 'JAS',
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT DEFAULT now()::text
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_warehouse_products_section_name ON warehouse_products(section, LOWER(name));

    CREATE TABLE IF NOT EXISTS bata (
        id TEXT PRIMARY KEY,
        journal_entry_id TEXT NOT NULL UNIQUE REFERENCES journal_entries(id) ON DELETE CASCADE,
        driver_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        bata_date TEXT,
        product_name TEXT,
        bata_amount REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'paid')),
        paid_by TEXT,
        paid_at TEXT,
        linked_expense_item_id TEXT REFERENCES journal_entry_items(id) ON DELETE SET NULL,
        created_by TEXT NOT NULL,
        created_at TEXT DEFAULT now()::text,
        updated_at TEXT DEFAULT now()::text
    );
    CREATE INDEX IF NOT EXISTS idx_bata_journal_entry_id ON bata(journal_entry_id);
    CREATE INDEX IF NOT EXISTS idx_bata_driver_id ON bata(driver_id);
    CREATE INDEX IF NOT EXISTS idx_bata_vehicle_id ON bata(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_bata_status ON bata(status);
    """

    with connect() as conn:
        conn.execute(sql)
        try:
            conn.execute("ALTER TABLE bata ADD COLUMN IF NOT EXISTS bata_date TEXT;")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_bata_date ON bata(bata_date);")
        except Exception:
            pass
        for col_name in ("section", "firm_name", "product_name", "operation_type", "union_sum", "own_staff_amount", "paid_by", "paid_at", "reason"):
            try:
                conn.execute(f"ALTER TABLE warehouse_records ADD COLUMN IF NOT EXISTS {col_name} TEXT;")
            except Exception:
                pass
        try:
            conn.execute("UPDATE warehouse_records SET section = 'JAS' WHERE section IS NULL OR section = '';")
        except Exception:
            pass
        try:
            conn.execute("CREATE INDEX IF NOT EXISTS idx_warehouse_records_section ON warehouse_records(section);")
        except Exception:
            pass
        try:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS warehouse_products (
                    id TEXT PRIMARY KEY,
                    section TEXT NOT NULL DEFAULT 'JAS',
                    name TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT DEFAULT now()::text
                );
            """)
            conn.execute("ALTER TABLE warehouse_products ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_warehouse_products_section_name ON warehouse_products(section, LOWER(name));")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_warehouse_products_status ON warehouse_products(status);")
            conn.execute("""
                INSERT INTO warehouse_products (id, section, name, status, created_at)
                SELECT gen_random_uuid()::text, COALESCE(section, 'JAS'), TRIM(product_name), 'active', now()::text
                FROM warehouse_records
                WHERE product_name IS NOT NULL AND TRIM(product_name) != ''
                ON CONFLICT (section, LOWER(name)) DO NOTHING;
            """)
        except Exception:
            pass
        for col_name in ("revenue_mode", "quantity", "per_item_rate", "value", "bata_percentage", "bata_value", "depo", "delivery_location", "product_name", "bata_type", "fixed_bata_amount"):
            try:
                conn.execute(f"ALTER TABLE journal_entry_items ADD COLUMN IF NOT EXISTS {col_name} TEXT;")
            except Exception:
                pass
        try:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS accounting_products (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT DEFAULT now()::text
                );
            """)
            conn.execute("ALTER TABLE accounting_products ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_accounting_products_name ON accounting_products(LOWER(name));")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_accounting_products_status ON accounting_products(status);")
            conn.execute("""
                INSERT INTO accounting_products (id, name, status, created_at)
                SELECT gen_random_uuid()::text, TRIM(product_name), 'active', now()::text
                FROM journal_entry_items
                WHERE product_name IS NOT NULL AND TRIM(product_name) != ''
                ON CONFLICT (LOWER(name)) DO NOTHING;
            """)
            conn.execute("""
                INSERT INTO accounting_products (id, name, status, created_at)
                SELECT gen_random_uuid()::text, TRIM(product_name), 'active', now()::text
                FROM bata
                WHERE product_name IS NOT NULL AND TRIM(product_name) != ''
                ON CONFLICT (LOWER(name)) DO NOTHING;
            """)
        except Exception:
            pass
        try:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS warehouses (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    code TEXT NOT NULL UNIQUE,
                    description TEXT,
                    color TEXT NOT NULL DEFAULT '#2563EB',
                    is_system INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT DEFAULT now()::text,
                    updated_at TEXT DEFAULT now()::text
                );
            """)
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_warehouses_code_ci ON warehouses(LOWER(code));")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_warehouses_status ON warehouses(status);")
            conn.execute("""
                INSERT INTO warehouses (id, name, code, description, color, is_system, status, created_at, updated_at)
                VALUES 
                    ('jas-system-warehouse-id', 'JAS Warehouse', 'JAS', 'Owner''s Business (Primary)', '#2563EB', 1, 'active', now()::text, now()::text)
                ON CONFLICT (code) DO NOTHING;
            """)
            conn.execute("""
                INSERT INTO warehouses (id, name, code, description, color, is_system, status, created_at, updated_at)
                VALUES 
                    ('jkm-system-warehouse-id', 'JKM Warehouse', 'JKM', 'Secondary Warehouse', '#7C3AED', 1, 'active', now()::text, now()::text)
                ON CONFLICT (code) DO NOTHING;
            """)
        except Exception:
            pass


        try:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS password_resets (
                    id TEXT PRIMARY KEY,
                    target_email TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    code_hash TEXT NOT NULL,
                    attempts INTEGER DEFAULT 0,
                    expires_at TEXT NOT NULL,
                    used_at TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets(target_email);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_password_resets_user_id ON password_resets(user_id);")
        except Exception:
            pass


def rows_to_dicts(rows: Iterable[dict]) -> List[dict[str, Any]]:
    return [dict(r) for r in rows]
