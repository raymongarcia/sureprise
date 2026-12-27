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

/** The marketplace's own rules, changed at /admin/settings. Always exactly one row. */
export const marketplaceSettings = pgTable(
  "marketplace_settings",
  {
    id: boolean().primaryKey().default(true),
    /** Share of product sales, in hundredths of a percent: 1000 is 10%. Orders keep the rate they were placed with. */
    commissionBps: integer("commission_bps").notNull().default(1000),
    /** Days after shipping when a seller is paid although the buyer never confirmed. */
    payoutAfterDays: integer("payout_after_days").notNull().default(14),
    /** Tax withheld from payouts, in hundredths of a percent. Zero until an accountant confirms the rate. */
    withholdingBps: integer("withholding_bps").notNull().default(0),
  },
  (t) => [
    check("marketplace_settings_one_row", sql`${t.id}`),
    check("marketplace_settings_commission", sql`${t.commissionBps} between 0 and 5000`),
    check("marketplace_settings_days", sql`${t.payoutAfterDays} between 1 and 60`),
    check("marketplace_settings_withholding", sql`${t.withholdingBps} between 0 and 2000`),
  ],
);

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
    /** Overrides the marketplace's commission for this seller. */
    commissionBps: integer("commission_bps"),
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
    check("sellers_commission", sql`${t.commissionBps} between 0 and 5000`),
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

/** Where to send a seller's money. Private: only the owner and admins may read it. */
export const payoutAccounts = pgTable("payout_accounts", {
  sellerId: integer("seller_id")
    .primaryKey()
    .references(() => sellers.id, { onDelete: "cascade" }),
  /** GCash, Maya or the name of a bank. */
  provider: text().notNull(),
  accountName: text("account_name").notNull(),
  accountNumber: text("account_number").notNull(),
  /** Shown to admins, because someone who breaks into an account changes this first. */
  changedAt: instant("changed_at").notNull().defaultNow(),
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
  "refunded", // the whole payment was given back
]);

export const attentionReason = pgEnum("attention_reason", [
  "late", // paid after the stock had been released
  "wrong_amount",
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
    /** PayMongo's name for it, such as card, gcash or qrph. Decides how and how long a refund is possible. */
    paymentMethod: text("payment_method"),
    attentionReason: attentionReason("attention_reason"),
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
  "cancelled", // fully refunded before it was shipped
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
    /** The commission agreed when the order was placed. Later changes do not touch it. */
    commissionBps: integer("commission_bps").notNull(),
    /** Refunds that were made or are on their way. */
    refundedProductsCentavos: integer("refunded_products_centavos").notNull().default(0),
    refundedDeliveryCentavos: integer("refunded_delivery_centavos").notNull().default(0),
    /**
     * What the seller earns: products minus commission, plus delivery, all without what was refunded. Postgres works it
     * out, so every page and payout uses the same figure.
     */
    earnedCentavos: integer("earned_centavos")
      .notNull()
      .generatedAlwaysAs(
        sql`(products_centavos - refunded_products_centavos) - round((products_centavos - refunded_products_centavos)::numeric * commission_bps / 10000)::integer + (delivery_fee_centavos - refunded_delivery_centavos)`,
      ),
    /** How much of it is already in a payout. More than earned after a late refund, which the next payout takes back. */
    paidOutCentavos: integer("paid_out_centavos").notNull().default(0),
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
    index("seller_orders_owed_idx").on(t.sellerId).where(sql`${t.status} <> 'unpaid' and ${t.earnedCentavos} <> ${t.paidOutCentavos}`),
    check("seller_orders_refunded_products", sql`${t.refundedProductsCentavos} between 0 and ${t.productsCentavos}`),
    check("seller_orders_refunded_delivery", sql`${t.refundedDeliveryCentavos} between 0 and ${t.deliveryFeeCentavos}`),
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

// --- Problems, refunds and payouts ---

export const problemReason = pgEnum("problem_reason", [
  "cancel",
  "not_arrived",
  "damaged",
  "wrong_or_missing",
  "other",
  "cannot_ship", // reported by the seller
  "refund_failed", // reported by the site
]);

/** Something wrong with one seller's part. While it is open, the part is not paid out. */
export const orderProblems = pgTable(
  "order_problems",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    sellerId: integer("seller_id").notNull(),
    reason: problemReason().notNull(),
    message: text().notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    /** Null while it is open. */
    resolvedAt: instant("resolved_at"),
    resolvedBy: text("resolved_by").references(() => users.id),
    /** Shown to the buyer and the seller. */
    resolution: text(),
  },
  (t) => [
    foreignKey({
      name: "order_problems_part_fk",
      columns: [t.orderId, t.sellerId],
      foreignColumns: [sellerOrders.orderId, sellerOrders.sellerId],
    }).onDelete("cascade"),
    index("order_problems_part_idx").on(t.orderId, t.sellerId),
    uniqueIndex("order_problems_one_open_idx").on(t.orderId, t.sellerId).where(sql`${t.resolvedAt} is null`),
  ],
);

export const refundStatus = pgEnum("refund_status", [
  "sending", // PayMongo was asked, and the answer is not known
  "manual", // an admin has to make it in PayMongo's dashboard
  "pending", // PayMongo accepted it
  "succeeded",
  "failed",
]);

/** Money given back. Written before PayMongo is asked, so a lost answer never hides a refund. */
export const refunds = pgTable(
  "refunds",
  {
    /** Also sent to PayMongo as the idempotency key, so asking again cannot refund twice. */
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** Null when the whole payment of an order that needed attention is given back. */
    sellerId: integer("seller_id").references(() => sellers.id),
    problemId: uuid("problem_id").references(() => orderProblems.id),
    productsCentavos: integer("products_centavos").notNull(),
    deliveryCentavos: integer("delivery_centavos").notNull(),
    /** Shown to the buyer and the seller. */
    message: text().notNull(),
    status: refundStatus().notNull().default("sending"),
    providerId: text("provider_id").unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: instant("created_at").notNull().defaultNow(),
    finishedAt: instant("finished_at"),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    index("refunds_unfinished_idx").on(t.createdAt).where(sql`${t.status} in ('sending', 'manual', 'pending')`),
    check("refunds_amounts", sql`${t.productsCentavos} >= 0 and ${t.deliveryCentavos} >= 0 and ${t.productsCentavos} + ${t.deliveryCentavos} > 0`),
  ],
);

/** Money sent to a seller. Preparing one fixes the amount, so it cannot change while an admin makes the transfer. */
export const payouts = pgTable(
  "payouts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    sellerId: integer("seller_id")
      .notNull()
      .references(() => sellers.id),
    earnedCentavos: integer("earned_centavos").notNull(),
    withheldCentavos: integer("withheld_centavos").notNull(),
    /** What to send: earned minus withheld. */
    amountCentavos: integer("amount_centavos").notNull(),
    // The account as it was when the payout was prepared.
    provider: text().notNull(),
    accountName: text("account_name").notNull(),
    accountNumber: text("account_number").notNull(),
    preparedAt: instant("prepared_at").notNull().defaultNow(),
    /** Null until an admin has sent the money. */
    sentAt: instant("sent_at"),
    sentBy: text("sent_by").references(() => users.id),
    /** The bank's reference number. */
    reference: text(),
  },
  (t) => [
    index("payouts_seller_idx").on(t.sellerId, t.id),
    uniqueIndex("payouts_one_prepared_idx").on(t.sellerId).where(sql`${t.sentAt} is null`),
    check("payouts_amount", sql`${t.amountCentavos} > 0 and ${t.amountCentavos} = ${t.earnedCentavos} - ${t.withheldCentavos}`),
  ],
);

/** What each part of an order added to a payout, or took away after a late refund. */
export const payoutItems = pgTable(
  "payout_items",
  {
    payoutId: integer("payout_id")
      .notNull()
      .references(() => payouts.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    sellerId: integer("seller_id").notNull(),
    amountCentavos: integer("amount_centavos").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.payoutId, t.orderId] }),
    foreignKey({
      name: "payout_items_part_fk",
      columns: [t.orderId, t.sellerId],
      foreignColumns: [sellerOrders.orderId, sellerOrders.sellerId],
    }),
    index("payout_items_part_idx").on(t.orderId, t.sellerId),
  ],
);
