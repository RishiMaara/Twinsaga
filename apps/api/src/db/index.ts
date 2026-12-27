import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../../..");

export type DbInstance = PgliteDatabase<typeof schema> | NodePgDatabase<typeof schema>;

let dbInstance: DbInstance | null = null;
let pgliteClient: PGlite | null = null;
let pgPool: pg.Pool | null = null;
let dbMode: "pglite" | "postgres" = "pglite";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL,
  diet TEXT NOT NULL DEFAULT 'veg',
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_budget_inr INTEGER NOT NULL DEFAULT 500,
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  address_text TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  is_eval_user BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  label TEXT DEFAULT 'session',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_tokens_hash_idx ON auth_tokens(token_hash);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT 'Central',
  cuisine_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  description_raw TEXT NOT NULL,
  description_sanitized TEXT NOT NULL,
  injection_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.0,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT true,
  open_hours TEXT NOT NULL DEFAULT '09:00-23:00',
  delivery_fee_inr INTEGER NOT NULL DEFAULT 29,
  min_order_inr INTEGER NOT NULL DEFAULT 99,
  pure_veg BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS restaurants_city_idx ON restaurants(city);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description_raw TEXT NOT NULL,
  description_sanitized TEXT NOT NULL,
  injection_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  category TEXT NOT NULL DEFAULT 'Mains',
  cuisine TEXT NOT NULL DEFAULT 'Indian',
  diet TEXT NOT NULL DEFAULT 'veg',
  jain_friendly BOOLEAN NOT NULL DEFAULT false,
  spice_level INTEGER NOT NULL DEFAULT 1,
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  price_inr INTEGER NOT NULL,
  prep_time_min INTEGER NOT NULL DEFAULT 15,
  is_available BOOLEAN NOT NULL DEFAULT true,
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.1
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS dishes_diet_idx ON dishes(diet);

CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS carts_user_unique_idx ON carts(user_id);

CREATE TABLE IF NOT EXISTS cart_items (
  cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cart_id, dish_id)
);

CREATE TABLE IF NOT EXISTS order_confirmations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  cart_snapshot_hash TEXT NOT NULL,
  items_snapshot JSONB NOT NULL,
  subtotal_inr DOUBLE PRECISION NOT NULL,
  delivery_fee_inr DOUBLE PRECISION NOT NULL,
  platform_fee_inr DOUBLE PRECISION NOT NULL,
  taxes_inr DOUBLE PRECISION NOT NULL,
  total_inr DOUBLE PRECISION NOT NULL,
  eta_min INTEGER NOT NULL,
  requires_high_value_confirm BOOLEAN NOT NULL DEFAULT false,
  high_value_acknowledged BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  restaurant_name TEXT NOT NULL,
  confirmation_id TEXT NOT NULL REFERENCES order_confirmations(id),
  status TEXT NOT NULL DEFAULT 'PLACED',
  subtotal_inr DOUBLE PRECISION NOT NULL,
  delivery_fee_inr DOUBLE PRECISION NOT NULL,
  platform_fee_inr DOUBLE PRECISION NOT NULL,
  taxes_inr DOUBLE PRECISION NOT NULL,
  total_inr DOUBLE PRECISION NOT NULL,
  eta_min INTEGER NOT NULL,
  distance_km DOUBLE PRECISION NOT NULL,
  delivery_address TEXT NOT NULL,
  cancel_reason TEXT,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  unit_price_inr INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total_inr INTEGER NOT NULL,
  diet TEXT NOT NULL,
  spice_level INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Order Chat',
  pending_confirmation_id TEXT,
  pending_requires_high_value BOOLEAN NOT NULL DEFAULT false,
  pending_total_inr DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tool_traces JSONB NOT NULL DEFAULT '[]'::jsonb,
  cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  placed_order_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_order_items (
  id TEXT PRIMARY KEY,
  group_order_id TEXT NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
  participant_name TEXT NOT NULL,
  participant_diet TEXT NOT NULL DEFAULT 'veg',
  participant_allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  dish_id TEXT NOT NULL REFERENCES dishes(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Real-world incidents, wallet ledger & idempotent refunds (additive migrations safe on existing DBs)
ALTER TABLE users ADD COLUMN IF NOT EXISTS wallet_balance_inr DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT,
  kind TEXT NOT NULL,
  amount_inr DOUBLE PRECISION NOT NULL,
  reason TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_tx_user_idx ON wallet_transactions(user_id);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  issue_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'NORMAL',
  description TEXT NOT NULL,
  affected_dish_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'OPEN',
  resolution TEXT NOT NULL,
  refund_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_order_unique_idx ON support_tickets(order_id);

ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS evidence_photos JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS requested_refund_inr DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE group_order_items ADD COLUMN IF NOT EXISTS avatar_id TEXT;

CREATE TABLE IF NOT EXISTS group_chat_messages (
  id TEXT PRIMARY KEY,
  group_order_id TEXT NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  avatar_id TEXT,
  mood TEXT,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS group_chat_messages_room_idx ON group_chat_messages(group_order_id);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_messages_ticket_idx ON ticket_messages(ticket_id);

CREATE TABLE IF NOT EXISTS scheduled_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL,
  restaurant_name TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_inr DOUBLE PRECISION NOT NULL,
  address_text TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'SCHEDULED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_orders_user_idx ON scheduled_orders(user_id);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_incognito BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS table_bookings (
  id TEXT PRIMARY KEY,
  booking_code TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  restaurant_name TEXT NOT NULL,
  city TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  booking_date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  discount_label TEXT NOT NULL DEFAULT '20% Off Bill Pass',
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  special_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS table_bookings_user_idx ON table_bookings(user_id);
`;

export function getDbMode() {
  return dbMode;
}

export async function initDatabase(options?: { dataDir?: string; inMemory?: boolean }): Promise<DbInstance> {
  if (dbInstance) return dbInstance;

  const stripQuotes = (v?: string) => (v ?? "").trim().replace(/^["']|["']$/g, "");
  const databaseUrl = stripQuotes(process.env.DATABASE_URL);
  const directUrl = stripQuotes(process.env.DATABASE_URL_UNPOOLED) || databaseUrl;
  if (databaseUrl && !options?.inMemory) {
    // Neon best practice: run DDL schema bootstrap over the direct (non-pooled) connection
    // and serve runtime app traffic from the pooled (-pooler) connection via node-postgres.
    if (directUrl) {
      const schemaClient = new pg.Client({
        connectionString: directUrl,
        connectionTimeoutMillis: 20_000,
      });
      schemaClient.on("error", (err) => {
        console.warn("[db] Schema client error:", err.message);
      });
      await schemaClient.connect();
      try {
        await schemaClient.query(SCHEMA_SQL);
      } finally {
        await schemaClient.end();
      }
    }
    pgPool = new pg.Pool({
      connectionString: databaseUrl,
      max: 15,
      keepAlive: true,
      idleTimeoutMillis: 120_000,
      connectionTimeoutMillis: 20_000,
    });
    // Prevent Neon scale-to-zero / idle or in-flight TCP ECONNRESET from crashing the Node process!
    pgPool.on("error", (err) => {
      console.warn("[db] Idle pool client error (will reconnect):", err.message);
    });
    pgPool.on("connect", (client) => {
      client.on("error", (err) => {
        console.warn("[db] Active pool client error:", err.message);
      });
    });
    dbInstance = drizzlePg(pgPool, { schema });
    dbMode = "postgres";
    return dbInstance;
  }

  // Embedded PostgreSQL (PGlite) — zero external setup, 100% real Postgres engine!
  if (options?.inMemory) {
    pgliteClient = new PGlite();
  } else {
    const dir = options?.dataDir ?? path.join(ROOT_DIR, ".pglite");
    fs.mkdirSync(dir, { recursive: true });
    pgliteClient = new PGlite(dir);
  }
  await pgliteClient.exec(SCHEMA_SQL);
  dbInstance = drizzlePglite(pgliteClient, { schema });
  dbMode = "pglite";
  return dbInstance;
}

export function getDb(): DbInstance {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return dbInstance;
}

export async function closeDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
  }
  dbInstance = null;
}

export { schema };
