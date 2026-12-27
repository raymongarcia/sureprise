import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const instant = (name: string) => timestamp(name, { withTimezone: true });

// --- Accounts (tables and fields required by Better Auth) ---

export const users = pgTable("users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: instant("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("accounts_user_idx").on(t.userId),
    uniqueIndex("accounts_provider_account_idx").on(t.providerId, t.accountId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier), index("verifications_expires_idx").on(t.expiresAt)],
);

// --- Catalog ---

export const categories = pgTable("categories", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  position: integer().notNull().default(0),
});

export const products = pgTable(
  "products",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(""),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    /** What the buyer pays now. During a sale this is the sale price. */
    priceCentavos: integer("price_centavos").notNull(),
    /** Regular price, set only while a sale is scheduled. It becomes the price again when the sale ends. */
    wasPriceCentavos: integer("was_price_centavos"),
    saleEndsAt: instant("sale_ends_at"),
    stock: integer().notNull().default(0),
    salesCount: integer("sales_count").notNull().default(0),
    active: boolean().notNull().default(true),
    imageUrl: text("image_url"),
    createdAt: instant("created_at").notNull().defaultNow(),
    search: tsvector()
      .notNull()
      .generatedAlwaysAs(
        sql`setweight(to_tsvector('english', name), 'A') || setweight(to_tsvector('english', description), 'B')`,
      ),
  },
  (t) => {
    const active = sql`${t.active}`;
    return [
      check("products_price_positive", sql`${t.priceCentavos} > 0`),
      // The database itself refuses to oversell, whatever the application does.
      check("products_stock_not_negative", sql`${t.stock} >= 0`),
      check(
        "products_sale_complete",
        sql`(${t.saleEndsAt} is null and ${t.wasPriceCentavos} is null) or (${t.saleEndsAt} is not null and ${t.wasPriceCentavos} > ${t.priceCentavos})`,
      ),
      // Every sort order, with and without a category, is a short index range scan. Descending sorts read
      // these backwards. Do not use .desc() here: it adds NULLS LAST, which "ORDER BY x DESC" cannot use.
      // "Newest" across all categories uses the primary key.
      index("products_popular_idx").on(t.salesCount, t.id).where(active),
      index("products_price_idx").on(t.priceCentavos, t.id).where(active),
      index("products_category_newest_idx").on(t.categoryId, t.id).where(active),
      index("products_category_popular_idx").on(t.categoryId, t.salesCount, t.id).where(active),
      index("products_category_price_idx").on(t.categoryId, t.priceCentavos, t.id).where(active),
      index("products_sale_idx").on(t.saleEndsAt).where(sql`${t.saleEndsAt} is not null`),
      index("products_search_idx").using("gin", t.search),
      index("products_name_trgm_idx").using("gin", sql`lower(${t.name}) gin_trgm_ops`),
    ];
  },
);

// --- Delivery ---

/** What delivery costs per area. The seller changes these with `npm run delivery`. */
export const deliveryZones = pgTable(
  "delivery_zones",
  {
    slug: text().primaryKey(),
    name: text().notNull(),
    feeCentavos: integer("fee_centavos").notNull(),
    /** Delivery is free when the products cost at least this much. Null means never. */
    freeOverCentavos: integer("free_over_centavos"),
    /** True until the seller sets a real price. The server warns about these when it starts. */
    isPlaceholder: boolean("is_placeholder").notNull().default(true),
  },
  (t) => [
    check("delivery_zones_fee_not_negative", sql`${t.feeCentavos} >= 0`),
    check("delivery_zones_free_over_positive", sql`${t.freeOverCentavos} > 0`),
  ],
);

// --- Orders ---

export const orderStatus = pgEnum("order_status", [
  "pending", // stock is held, waiting for payment
  "paid",
  "expired", // not paid in time, stock returned
  "needs_attention", // money arrived but does not match the order: a person must resolve it
]);

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    status: orderStatus().notNull().default("pending"),
    /** Products plus delivery: exactly what the buyer pays. */
    totalCentavos: integer("total_centavos").notNull(),
    deliveryFeeCentavos: integer("delivery_fee_centavos").notNull().default(0),
    /** Identifies one submission of the checkout form, so a double click cannot create two orders. */
    submissionKey: text("submission_key"),
    checkoutSessionId: text("checkout_session_id").unique(),
    checkoutUrl: text("checkout_url"),
    paymentId: text("payment_id"),
    paidCentavos: integer("paid_centavos"),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    addressLine: text("address_line").notNull(),
    city: text().notNull(),
    province: text().notNull(),
    giftMessage: text("gift_message"),
    /** When unpaid stock may be released. */
    expiresAt: instant("expires_at").notNull(),
    paidAt: instant("paid_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("orders_user_idx").on(t.userId, t.createdAt),
    index("orders_pending_expiry_idx").on(t.expiresAt).where(sql`${t.status} = 'pending'`),
    uniqueIndex("orders_submission_idx").on(t.userId, t.submissionKey),
  ],
);

/** Name and price are copied from the product so later catalog edits never rewrite past orders. */
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    name: text().notNull(),
    unitPriceCentavos: integer("unit_price_centavos").notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.productId] }),
    index("order_items_product_idx").on(t.productId),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);
