import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const instant = (name: string) => timestamp(name, { withTimezone: true });

// --- Accounts (tables and fields required by Better Auth) ---

export const users = pgTable("users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  /** Unknown to Better Auth on purpose, so no account request can ever set it. See `npm run admin`. */
  isAdmin: boolean("is_admin").notNull().default(false),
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

// --- Sellers ---

export const sellerStatus = pgEnum("seller_status", [
  "pending", // applied, waiting for an admin
  "approved",
  "rejected", // may correct the application and apply again
  "suspended", // was approved, products are hidden
]);

/** What anyone may see about a shop, plus where it is in the approval process. */
export const sellers = pgTable(
  "sellers",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Null only for the Sureprise shop until its first admin exists. */
    ownerId: text("owner_id")
      .unique()
      .references(() => users.id),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(""),
    status: sellerStatus().notNull().default("pending"),
    /** Always equal to status = 'approved'. Products copy it through their foreign key. */
    approved: boolean().notNull().default(false),
    /** Shown to the seller when they are rejected or suspended. */
    statusReason: text("status_reason"),
    /** Goes up with each application, so an admin cannot approve a version they have not seen. */
    revision: integer().notNull().default(1),
    submittedAt: instant("submitted_at").notNull().defaultNow(),
    reviewedBy: text("reviewed_by").references(() => users.id),
    reviewedAt: instant("reviewed_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("sellers_id_approved_key").on(t.id, t.approved),
    uniqueIndex("sellers_name_idx").on(sql`lower(${t.name})`),
    index("sellers_status_idx").on(t.status, t.submittedAt),
    check("sellers_approved_matches_status", sql`${t.approved} = (${t.status} = 'approved')`),
  ],
);

/** Private business details. Only the owner and admins may read these, and only admins the document. */
export const sellerDetails = pgTable("seller_details", {
  sellerId: integer("seller_id")
    .primaryKey()
    .references(() => sellers.id, { onDelete: "cascade" }),
  legalName: text("legal_name").notNull(),
  /** Digits only. */
  tin: text().notNull(),
  phone: text().notNull(),
  addressLine: text("address_line").notNull(),
  city: text().notNull(),
  province: text().notNull(),
  /** BIR Certificate of Registration. */
  documentType: text("document_type").notNull(),
  document: bytea().notNull(),
});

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
    sellerId: integer("seller_id").notNull(),
    /** Follows sellers.approved. Postgres updates it when a seller is suspended, so their products disappear. */
    sellerApproved: boolean("seller_approved").notNull(),
    /** What the buyer pays now. During a sale this is the sale price. */
    priceCentavos: integer("price_centavos").notNull(),
    /** Regular price, set only while a sale is scheduled. It becomes the price again when the sale ends. */
    wasPriceCentavos: integer("was_price_centavos"),
    saleEndsAt: instant("sale_ends_at"),
    stock: integer().notNull().default(0),
    salesCount: integer("sales_count").notNull().default(0),
    /** The seller's own choice to offer the product. Buyers see it only while the seller is approved too. */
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
    const visible = sql`${t.active} and ${t.sellerApproved}`;
    return [
      foreignKey({
        name: "products_seller_fk",
        columns: [t.sellerId, t.sellerApproved],
        foreignColumns: [sellers.id, sellers.approved],
      }).onUpdate("cascade"),
      check("products_price_positive", sql`${t.priceCentavos} > 0`),
      // The database itself refuses to oversell, whatever the application does.
      check("products_stock_not_negative", sql`${t.stock} >= 0`),
      check(
        "products_sale_complete",
        sql`(${t.saleEndsAt} is null and ${t.wasPriceCentavos} is null) or (${t.saleEndsAt} is not null and ${t.wasPriceCentavos} > ${t.priceCentavos})`,
      ),
      // Every sort order, for everything, one category or one shop, is a short index range scan. Descending sorts read
      // these backwards. Do not use .desc() here: it adds NULLS LAST, which "ORDER BY x DESC" cannot use.
      // "Newest" across all categories uses the primary key.
      index("products_popular_idx").on(t.salesCount, t.id).where(visible),
      index("products_price_idx").on(t.priceCentavos, t.id).where(visible),
      index("products_category_newest_idx").on(t.categoryId, t.id).where(visible),
      index("products_category_popular_idx").on(t.categoryId, t.salesCount, t.id).where(visible),
      index("products_category_price_idx").on(t.categoryId, t.priceCentavos, t.id).where(visible),
      // Covers hidden products too: the seller's dashboard lists them, and suspending a seller updates them all.
      index("products_seller_newest_idx").on(t.sellerId, t.id),
      index("products_seller_popular_idx").on(t.sellerId, t.salesCount, t.id).where(visible),
      index("products_seller_price_idx").on(t.sellerId, t.priceCentavos, t.id).where(visible),
      index("products_sale_idx").on(t.saleEndsAt).where(sql`${t.saleEndsAt} is not null`),
      index("products_search_idx").using("gin", t.search),
      index("products_name_trgm_idx").using("gin", sql`lower(${t.name}) gin_trgm_ops`),
    ];
  },
);

// --- Delivery ---

/** Standard delivery fees per area, for sellers who have not set their own. Changed with `npm run delivery`. */
export const deliveryZones = pgTable(
  "delivery_zones",
  {
    slug: text().primaryKey(),
    name: text().notNull(),
    feeCentavos: integer("fee_centavos").notNull(),
    /** Delivery is free when the products cost at least this much. Null means never. */
    freeOverCentavos: integer("free_over_centavos"),
    /** True until a real price is set. The server warns about these when it starts. */
    isPlaceholder: boolean("is_placeholder").notNull().default(true),
  },
  (t) => [
    check("delivery_zones_fee_not_negative", sql`${t.feeCentavos} >= 0`),
    check("delivery_zones_free_over_positive", sql`${t.freeOverCentavos} > 0`),
  ],
);

/** A seller's own fees. They have either no rows, and the standard fees apply, or one row per area. */
export const sellerDeliveryFees = pgTable(
  "seller_delivery_fees",
  {
    sellerId: integer("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    zoneSlug: text("zone_slug")
      .notNull()
      .references(() => deliveryZones.slug),
    /** Null means the seller does not deliver there. */
    feeCentavos: integer("fee_centavos"),
    freeOverCentavos: integer("free_over_centavos"),
  },
  (t) => [
    primaryKey({ columns: [t.sellerId, t.zoneSlug] }),
    check("seller_delivery_fee_not_negative", sql`${t.feeCentavos} >= 0`),
    check("seller_delivery_free_over_positive", sql`${t.freeOverCentavos} > 0`),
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
    /** Products plus delivery from every seller: exactly what the buyer pays. */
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

export const fulfilmentStatus = pgEnum("fulfilment_status", [
  "unpaid", // the seller cannot see it yet
  "to_ship",
  "shipped",
  "received", // the buyer said so
]);

/** One seller's part of an order. The buyer pays once, and each seller ships their own part. */
export const sellerOrders = pgTable(
  "seller_orders",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    sellerId: integer("seller_id")
      .notNull()
      .references(() => sellers.id),
    status: fulfilmentStatus().notNull().default("unpaid"),
    productsCentavos: integer("products_centavos").notNull(),
    deliveryFeeCentavos: integer("delivery_fee_centavos").notNull(),
    /** Courier and tracking number, in the seller's words. The buyer sees it. */
    trackingNote: text("tracking_note"),
    paidAt: instant("paid_at"),
    shippedAt: instant("shipped_at"),
    receivedAt: instant("received_at"),
    /** When the seller was emailed about it. */
    notifiedAt: instant("notified_at"),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.sellerId] }),
    index("seller_orders_seller_idx").on(t.sellerId, t.status, t.paidAt),
    index("seller_orders_not_notified_idx").on(t.paidAt).where(sql`${t.status} = 'to_ship' and ${t.notifiedAt} is null`),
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
    sellerId: integer("seller_id").notNull(),
    name: text().notNull(),
    unitPriceCentavos: integer("unit_price_centavos").notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.productId] }),
    foreignKey({
      name: "order_items_seller_order_fk",
      columns: [t.orderId, t.sellerId],
      foreignColumns: [sellerOrders.orderId, sellerOrders.sellerId],
    }).onDelete("cascade"),
    index("order_items_product_idx").on(t.productId),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);
