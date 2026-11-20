-- CreateEnum
CREATE TYPE "user_type" AS ENUM ('seller', 'admin');

-- CreateEnum
CREATE TYPE "admin_role_type" AS ENUM ('super_admin', 'manager', 'operator');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('active', 'locked');

-- CreateEnum
CREATE TYPE "store_status" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "member_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "media_type" AS ENUM ('image', 'video', 'file');

-- CreateEnum
CREATE TYPE "store_media_kind" AS ENUM ('logo', 'banner');

-- CreateEnum
CREATE TYPE "payment_method_type" AS ENUM ('cash', 'bank_transfer', 'card', 'e_wallet', 'cod', 'other');

-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('active', 'hidden');

-- CreateEnum
CREATE TYPE "order_channel" AS ENUM ('online', 'pos', 'manual');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('pending', 'confirmed', 'processing', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "stock_deduction_timing" AS ENUM ('created', 'confirmed');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('unpaid', 'partial', 'paid', 'refunded');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('issued', 'voided');

-- CreateEnum
CREATE TYPE "document_status" AS ENUM ('draft', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "shipment_status" AS ENUM ('pending', 'picked_up', 'in_transit', 'delivered', 'failed', 'returned');

-- CreateEnum
CREATE TYPE "stock_movement_type" AS ENUM ('purchase_in', 'sale_out', 'sales_return_in', 'purchase_return_out', 'damaged', 'adjustment', 'order_cancel_in', 'initial');

-- CreateEnum
CREATE TYPE "stock_reference_type" AS ENUM ('order', 'purchase_order', 'sales_return', 'purchase_return', 'stock_check');

-- CreateEnum
CREATE TYPE "cash_reference_type" AS ENUM ('order_payment', 'purchase_invoice', 'sales_return', 'purchase_return');

-- CreateEnum
CREATE TYPE "stock_check_status" AS ENUM ('draft', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('draft', 'ordered', 'received', 'cancelled');

-- CreateEnum
CREATE TYPE "cash_transaction_type" AS ENUM ('receipt', 'payment');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('open', 'in_progress', 'resolved', 'closed');

-- CreateEnum
CREATE TYPE "promotion_scope" AS ENUM ('order', 'product');

-- CreateEnum
CREATE TYPE "promotion_discount_type" AS ENUM ('percentage', 'fixed_amount');

-- CreateEnum
CREATE TYPE "promotion_status" AS ENUM ('draft', 'active', 'inactive');

-- CreateTable
CREATE TABLE "users" (
    "id" BIGSERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "type" "user_type" NOT NULL,
    "admin_role" "admin_role_type",
    "status" "user_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" BIGSERIAL NOT NULL,
    "owner_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "tax_code" TEXT,
    "status" "store_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_domains" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "domain" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_settings" (
    "store_id" BIGINT NOT NULL,
    "currency_code" TEXT NOT NULL DEFAULT 'VND',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "order_code_prefix" TEXT NOT NULL DEFAULT 'DH',
    "invoice_code_prefix" TEXT NOT NULL DEFAULT 'HD',
    "invoice_template" JSONB,
    "website_config" JSONB,
    "low_stock_threshold" INTEGER NOT NULL DEFAULT 5,
    "online_requires_confirmation" BOOLEAN NOT NULL DEFAULT true,
    "use_processing_step" BOOLEAN NOT NULL DEFAULT true,
    "deduct_stock_at" "stock_deduction_timing" NOT NULL DEFAULT 'confirmed',
    "shipping_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_settings_pkey" PRIMARY KEY ("store_id")
);

-- CreateTable
CREATE TABLE "media" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "url" TEXT NOT NULL,
    "type" "media_type" NOT NULL DEFAULT 'image',
    "mime_type" TEXT,
    "size_bytes" BIGINT,
    "alt_text" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_media" (
    "store_id" BIGINT NOT NULL,
    "media_id" BIGINT NOT NULL,
    "kind" "store_media_kind" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_media_pkey" PRIMARY KEY ("store_id","media_id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "payment_method_type" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" BIGSERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" BIGINT NOT NULL,
    "permission_id" BIGINT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "store_members" (
    "user_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,
    "role_id" BIGINT NOT NULL,
    "status" "member_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_members_pkey" PRIMARY KEY ("user_id","store_id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "category_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "specs" JSONB,
    "status" "product_status" NOT NULL DEFAULT 'active',
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "cost_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" "product_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant_units" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "unit_id" BIGINT NOT NULL,
    "conversion_rate" INTEGER NOT NULL DEFAULT 1,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "price" DECIMAL(15,2) NOT NULL,
    "barcode" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "variant_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attributes" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribute_values" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "attribute_id" BIGINT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant_attribute_values" (
    "variant_id" BIGINT NOT NULL,
    "attribute_id" BIGINT NOT NULL,
    "attribute_value_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,

    CONSTRAINT "variant_attribute_values_pkey" PRIMARY KEY ("variant_id","attribute_id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "product_id" BIGINT NOT NULL,
    "media_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("product_id","media_id")
);

-- CreateTable
CREATE TABLE "inventory_levels" (
    "variant_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_levels_pkey" PRIMARY KEY ("variant_id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "type" "stock_movement_type" NOT NULL,
    "quantity_change" INTEGER NOT NULL,
    "quantity_after" INTEGER NOT NULL,
    "reference_type" "stock_reference_type",
    "reference_id" BIGINT,
    "note" TEXT,
    "created_by" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_checks" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "stock_check_status" NOT NULL DEFAULT 'draft',
    "note" TEXT,
    "created_by" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "stock_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_check_items" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "stock_check_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "system_quantity" INTEGER NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "counted_quantity" INTEGER,
    "difference" INTEGER,
    "counted_at" TIMESTAMPTZ(6),
    "note" TEXT,

    CONSTRAINT "stock_check_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_groups" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "customer_group_id" BIGINT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "password" TEXT,
    "status" "user_status" NOT NULL DEFAULT 'active',
    "note" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "customer_id" BIGINT NOT NULL,
    "receiver_name" TEXT NOT NULL,
    "receiver_phone" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "ward" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carts" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "customer_id" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "cart_id" BIGINT NOT NULL,
    "variant_unit_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("cart_id","variant_unit_id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "customer_id" BIGINT NOT NULL,
    "created_by" BIGINT,
    "channel" "order_channel" NOT NULL,
    "status" "order_status" NOT NULL DEFAULT 'pending',
    "payment_status" "payment_status" NOT NULL DEFAULT 'unpaid',
    "subtotal" DECIMAL(15,2) NOT NULL,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "shipping_fee" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(15,2) NOT NULL,
    "receiver_name" TEXT,
    "receiver_phone" TEXT,
    "shipping_address" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "product_name" TEXT NOT NULL,
    "variant_name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "unit_name" TEXT NOT NULL,
    "conversion_rate" INTEGER NOT NULL DEFAULT 1,
    "quantity" INTEGER NOT NULL,
    "base_quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "unit_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_logs" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "status" "order_status" NOT NULL,
    "note" TEXT,
    "created_by" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "payment_method_id" BIGINT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "note" TEXT,
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'issued',
    "total_amount" DECIMAL(15,2) NOT NULL,
    "seller_name" TEXT NOT NULL,
    "seller_address" TEXT,
    "seller_phone" TEXT,
    "seller_tax_code" TEXT,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_returns" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'draft',
    "reason" TEXT,
    "refund_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_by" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_return_items" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "sales_return_id" BIGINT NOT NULL,
    "order_item_id" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "restock" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "sales_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_carriers" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "tracking_url_template" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipping_carriers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "order_id" BIGINT NOT NULL,
    "carrier_id" BIGINT NOT NULL,
    "tracking_code" TEXT,
    "status" "shipment_status" NOT NULL DEFAULT 'pending',
    "shipping_fee" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cod_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "shipped_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "shipment_id" BIGINT NOT NULL,
    "status" "shipment_status" NOT NULL,
    "note" TEXT,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "tax_code" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "supplier_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'draft',
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "created_by" BIGINT NOT NULL,
    "ordered_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "purchase_order_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "unit_name" TEXT NOT NULL,
    "conversion_rate" INTEGER NOT NULL DEFAULT 1,
    "quantity" INTEGER NOT NULL,
    "received_quantity" INTEGER NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(15,2) NOT NULL,
    "line_total" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoices" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "purchase_order_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "supplier_invoice_no" TEXT,
    "status" "payment_status" NOT NULL DEFAULT 'unpaid',
    "total_amount" DECIMAL(15,2) NOT NULL,
    "paid_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "supplier_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'draft',
    "reason" TEXT,
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_by" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "purchase_return_id" BIGINT NOT NULL,
    "variant_id" BIGINT NOT NULL,
    "unit_name" TEXT NOT NULL,
    "conversion_rate" INTEGER NOT NULL DEFAULT 1,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_categories" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_transactions" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "payment_method_id" BIGINT NOT NULL,
    "type" "cash_transaction_type" NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "reference_type" "cash_reference_type",
    "reference_id" BIGINT,
    "category_id" BIGINT,
    "note" TEXT,
    "created_by" BIGINT,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "admin_id" BIGINT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" BIGINT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" BIGSERIAL NOT NULL,
    "reporter_id" BIGINT NOT NULL,
    "store_id" BIGINT,
    "assigned_to" BIGINT,
    "subject" TEXT NOT NULL,
    "description" TEXT,
    "status" "ticket_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" "promotion_scope" NOT NULL,
    "discount_type" "promotion_discount_type" NOT NULL,
    "discount_value" DECIMAL(15,2) NOT NULL,
    "max_discount_amount" DECIMAL(15,2),
    "min_order_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "promotion_status" NOT NULL DEFAULT 'draft',
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_by" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_products" (
    "promotion_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "store_id" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("promotion_id","product_id")
);

-- CreateTable
CREATE TABLE "promotion_codes" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "promotion_id" BIGINT NOT NULL,
    "code" TEXT NOT NULL,
    "usage_limit" INTEGER,
    "usage_limit_per_customer" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_redemptions" (
    "id" BIGSERIAL NOT NULL,
    "store_id" BIGINT NOT NULL,
    "promotion_id" BIGINT NOT NULL,
    "promotion_code_id" BIGINT,
    "order_id" BIGINT NOT NULL,
    "customer_id" BIGINT NOT NULL,
    "discount_amount" DECIMAL(15,2) NOT NULL,
    "redeemed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_stores_owner" ON "stores"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "stores_slug_key" ON "stores"("slug");

-- CreateIndex
CREATE INDEX "idx_store_domains_store" ON "store_domains"("store_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_domains_domain_key" ON "store_domains"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "media_id_store_id_key" ON "media"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_id_store_id_key" ON "payment_methods"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "roles_id_store_id_key" ON "roles"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_store_id_code_key" ON "roles"("store_id", "code");

-- CreateIndex
CREATE INDEX "idx_store_members_store_role" ON "store_members"("store_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_id_store_id_key" ON "categories"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_products_store_category" ON "products"("store_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_id_store_id_key" ON "products"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_variants_product" ON "product_variants"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_id_store_id_key" ON "product_variants"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_store_id_sku_key" ON "product_variants"("store_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "units_id_store_id_key" ON "units"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_units_id_store_id_key" ON "variant_units"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_units_variant_id_unit_id_key" ON "variant_units"("variant_id", "unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_units_store_id_barcode_key" ON "variant_units"("store_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "attributes_id_store_id_key" ON "attributes"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_values_id_attribute_id_store_id_key" ON "attribute_values"("id", "attribute_id", "store_id");

-- CreateIndex
CREATE INDEX "idx_vav_attribute_value" ON "variant_attribute_values"("attribute_value_id");

-- CreateIndex
CREATE INDEX "idx_product_media_sort" ON "product_media"("product_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_inventory_levels_store" ON "inventory_levels"("store_id");

-- CreateIndex
CREATE INDEX "idx_stock_movements_variant_time" ON "stock_movements"("store_id", "variant_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_stock_movements_reference" ON "stock_movements"("reference_type", "reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_checks_id_store_id_key" ON "stock_checks"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_checks_store_id_code_key" ON "stock_checks"("store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_check_items_stock_check_id_variant_id_key" ON "stock_check_items"("stock_check_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_groups_id_store_id_key" ON "customer_groups"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_customers_store_phone" ON "customers"("store_id", "phone");

-- CreateIndex
CREATE INDEX "idx_customers_store_group" ON "customers"("store_id", "customer_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_id_store_id_key" ON "customers"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_customer_addresses_customer" ON "customer_addresses"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "carts_id_store_id_key" ON "carts"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "carts_customer_id_key" ON "carts"("customer_id");

-- CreateIndex
CREATE INDEX "idx_orders_store_created" ON "orders"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_orders_store_status" ON "orders"("store_id", "status");

-- CreateIndex
CREATE INDEX "idx_orders_store_customer" ON "orders"("store_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_id_store_id_key" ON "orders"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_store_id_code_key" ON "orders"("store_id", "code");

-- CreateIndex
CREATE INDEX "idx_order_items_order" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "idx_order_items_store_variant" ON "order_items"("store_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_id_store_id_key" ON "order_items"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_order_status_logs_order_time" ON "order_status_logs"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_payments_order" ON "payments"("order_id");

-- CreateIndex
CREATE INDEX "idx_payments_store_paid" ON "payments"("store_id", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_store_id_code_key" ON "sales_invoices"("store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_store_id_order_id_key" ON "sales_invoices"("store_id", "order_id");

-- CreateIndex
CREATE INDEX "idx_sales_returns_order" ON "sales_returns"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_id_store_id_key" ON "sales_returns"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_store_id_code_key" ON "sales_returns"("store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_return_items_sales_return_id_order_item_id_key" ON "sales_return_items"("sales_return_id", "order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipping_carriers_id_store_id_key" ON "shipping_carriers"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_shipments_order" ON "shipments"("order_id");

-- CreateIndex
CREATE INDEX "idx_shipments_store_status" ON "shipments"("store_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_id_store_id_key" ON "shipments"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_store_id_carrier_id_tracking_code_key" ON "shipments"("store_id", "carrier_id", "tracking_code");

-- CreateIndex
CREATE INDEX "idx_shipment_events_shipment" ON "shipment_events"("shipment_id", "occurred_at");

-- CreateIndex
CREATE INDEX "idx_suppliers_store_name" ON "suppliers"("store_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_id_store_id_key" ON "suppliers"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_purchase_orders_supplier" ON "purchase_orders"("store_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_id_store_id_key" ON "purchase_orders"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_store_id_code_key" ON "purchase_orders"("store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchase_order_id_variant_id_key" ON "purchase_order_items"("purchase_order_id", "variant_id");

-- CreateIndex
CREATE INDEX "idx_purchase_invoices_po" ON "purchase_invoices"("purchase_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_store_id_code_key" ON "purchase_invoices"("store_id", "code");

-- CreateIndex
CREATE INDEX "idx_purchase_returns_supplier" ON "purchase_returns"("store_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_id_store_id_key" ON "purchase_returns"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_store_id_code_key" ON "purchase_returns"("store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_return_items_purchase_return_id_variant_id_key" ON "purchase_return_items"("purchase_return_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_categories_id_store_id_key" ON "cash_categories"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_cash_transactions_time" ON "cash_transactions"("store_id", "occurred_at");

-- CreateIndex
CREATE INDEX "idx_cash_transactions_reference" ON "cash_transactions"("reference_type", "reference_id");

-- CreateIndex
CREATE INDEX "idx_cash_transactions_category" ON "cash_transactions"("store_id", "category_id");

-- CreateIndex
CREATE INDEX "idx_admin_audit_admin_time" ON "admin_audit_logs"("admin_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_admin_audit_target" ON "admin_audit_logs"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "idx_support_tickets_status" ON "support_tickets"("status", "created_at");

-- CreateIndex
CREATE INDEX "idx_support_tickets_reporter" ON "support_tickets"("reporter_id");

-- CreateIndex
CREATE INDEX "idx_promotions_active_period" ON "promotions"("store_id", "status", "starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "idx_promotions_public" ON "promotions"("store_id", "is_public");

-- CreateIndex
CREATE UNIQUE INDEX "promotions_id_store_id_key" ON "promotions"("id", "store_id");

-- CreateIndex
CREATE INDEX "idx_promotion_products_product" ON "promotion_products"("product_id");

-- CreateIndex
CREATE INDEX "idx_promotion_codes_promotion" ON "promotion_codes"("promotion_id");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_codes_id_store_id_key" ON "promotion_codes"("id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_codes_store_id_code_key" ON "promotion_codes"("store_id", "code");

-- CreateIndex
CREATE INDEX "idx_promotion_redemptions_promo" ON "promotion_redemptions"("promotion_id");

-- CreateIndex
CREATE INDEX "idx_promotion_redemptions_code" ON "promotion_redemptions"("promotion_code_id", "customer_id");

-- CreateIndex
CREATE INDEX "idx_promotion_redemptions_cust" ON "promotion_redemptions"("store_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_redemptions_order_id_promotion_id_key" ON "promotion_redemptions"("order_id", "promotion_id");

-- AddForeignKey
ALTER TABLE "store_media" ADD CONSTRAINT "store_media_media_id_store_id_fkey" FOREIGN KEY ("media_id", "store_id") REFERENCES "media"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_role_id_store_id_fkey" FOREIGN KEY ("role_id", "store_id") REFERENCES "roles"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_store_id_fkey" FOREIGN KEY ("category_id", "store_id") REFERENCES "categories"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_store_id_fkey" FOREIGN KEY ("product_id", "store_id") REFERENCES "products"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_units" ADD CONSTRAINT "variant_units_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_units" ADD CONSTRAINT "variant_units_unit_id_store_id_fkey" FOREIGN KEY ("unit_id", "store_id") REFERENCES "units"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_values" ADD CONSTRAINT "attribute_values_attribute_id_store_id_fkey" FOREIGN KEY ("attribute_id", "store_id") REFERENCES "attributes"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_attribute_values" ADD CONSTRAINT "variant_attribute_values_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_attribute_values" ADD CONSTRAINT "variant_attribute_values_attribute_value_id_attribute_id_s_fkey" FOREIGN KEY ("attribute_value_id", "attribute_id", "store_id") REFERENCES "attribute_values"("id", "attribute_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_store_id_fkey" FOREIGN KEY ("product_id", "store_id") REFERENCES "products"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_media_id_store_id_fkey" FOREIGN KEY ("media_id", "store_id") REFERENCES "media"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_checks" ADD CONSTRAINT "stock_checks_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_check_items" ADD CONSTRAINT "stock_check_items_stock_check_id_store_id_fkey" FOREIGN KEY ("stock_check_id", "store_id") REFERENCES "stock_checks"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_check_items" ADD CONSTRAINT "stock_check_items_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_customer_group_id_store_id_fkey" FOREIGN KEY ("customer_group_id", "store_id") REFERENCES "customer_groups"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_store_id_fkey" FOREIGN KEY ("customer_id", "store_id") REFERENCES "customers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_customer_id_store_id_fkey" FOREIGN KEY ("customer_id", "store_id") REFERENCES "customers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_store_id_fkey" FOREIGN KEY ("cart_id", "store_id") REFERENCES "carts"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_variant_unit_id_store_id_fkey" FOREIGN KEY ("variant_unit_id", "store_id") REFERENCES "variant_units"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_store_id_fkey" FOREIGN KEY ("customer_id", "store_id") REFERENCES "customers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_logs" ADD CONSTRAINT "order_status_logs_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_logs" ADD CONSTRAINT "order_status_logs_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_method_id_store_id_fkey" FOREIGN KEY ("payment_method_id", "store_id") REFERENCES "payment_methods"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_sales_return_id_store_id_fkey" FOREIGN KEY ("sales_return_id", "store_id") REFERENCES "sales_returns"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_order_item_id_store_id_fkey" FOREIGN KEY ("order_item_id", "store_id") REFERENCES "order_items"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_id_store_id_fkey" FOREIGN KEY ("carrier_id", "store_id") REFERENCES "shipping_carriers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_store_id_fkey" FOREIGN KEY ("shipment_id", "store_id") REFERENCES "shipments"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_store_id_fkey" FOREIGN KEY ("supplier_id", "store_id") REFERENCES "suppliers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_store_id_fkey" FOREIGN KEY ("purchase_order_id", "store_id") REFERENCES "purchase_orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_purchase_order_id_store_id_fkey" FOREIGN KEY ("purchase_order_id", "store_id") REFERENCES "purchase_orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_id_store_id_fkey" FOREIGN KEY ("supplier_id", "store_id") REFERENCES "suppliers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_return_id_store_id_fkey" FOREIGN KEY ("purchase_return_id", "store_id") REFERENCES "purchase_returns"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_variant_id_store_id_fkey" FOREIGN KEY ("variant_id", "store_id") REFERENCES "product_variants"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_payment_method_id_store_id_fkey" FOREIGN KEY ("payment_method_id", "store_id") REFERENCES "payment_methods"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_category_id_store_id_fkey" FOREIGN KEY ("category_id", "store_id") REFERENCES "cash_categories"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_created_by_store_id_fkey" FOREIGN KEY ("created_by", "store_id") REFERENCES "store_members"("user_id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_store_id_fkey" FOREIGN KEY ("promotion_id", "store_id") REFERENCES "promotions"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_store_id_fkey" FOREIGN KEY ("product_id", "store_id") REFERENCES "products"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_codes" ADD CONSTRAINT "promotion_codes_promotion_id_store_id_fkey" FOREIGN KEY ("promotion_id", "store_id") REFERENCES "promotions"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_promotion_id_store_id_fkey" FOREIGN KEY ("promotion_id", "store_id") REFERENCES "promotions"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_promotion_code_id_store_id_fkey" FOREIGN KEY ("promotion_code_id", "store_id") REFERENCES "promotion_codes"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_order_id_store_id_fkey" FOREIGN KEY ("order_id", "store_id") REFERENCES "orders"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_customer_id_store_id_fkey" FOREIGN KEY ("customer_id", "store_id") REFERENCES "customers"("id", "store_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =============================================================================
-- MANUAL POSTGRESQL CONSTRAINTS AND INDEXES (NOT REPRESENTED BY PRISMA SCHEMA)
-- =============================================================================

ALTER TABLE "users" ADD CONSTRAINT "chk_users_admin_role" CHECK (
    (type = 'admin' AND admin_role IS NOT NULL) OR (type <> 'admin' AND admin_role IS NULL)
  );

ALTER TABLE "product_variants" ADD CONSTRAINT "chk_variants_cost_price" CHECK (cost_price >= 0);

ALTER TABLE "variant_units" ADD CONSTRAINT "chk_variant_units_rate" CHECK (conversion_rate >= 1);

ALTER TABLE "variant_units" ADD CONSTRAINT "chk_variant_units_base_rate" CHECK (NOT is_base OR conversion_rate = 1);

ALTER TABLE "variant_units" ADD CONSTRAINT "chk_variant_units_price" CHECK (price >= 0);

ALTER TABLE "inventory_levels" ADD CONSTRAINT "chk_inventory_quantity" CHECK (quantity >= 0);

ALTER TABLE "stock_movements" ADD CONSTRAINT "chk_stock_movements_change" CHECK (quantity_change <> 0);

ALTER TABLE "stock_movements" ADD CONSTRAINT "chk_stock_movements_reference" CHECK (
    (reference_type IS NULL AND reference_id IS NULL) OR (reference_type IS NOT NULL AND reference_id IS NOT NULL)
  );

ALTER TABLE "stock_check_items" ADD CONSTRAINT "chk_stock_check_items_counted" CHECK (
    (counted_quantity IS NULL AND difference IS NULL AND counted_at IS NULL)
    OR (counted_quantity IS NOT NULL AND difference IS NOT NULL AND counted_at IS NOT NULL)
  );

ALTER TABLE "customers" ADD CONSTRAINT "chk_customers_account_email" CHECK (password IS NULL OR email IS NOT NULL);

ALTER TABLE "cart_items" ADD CONSTRAINT "chk_cart_items_quantity" CHECK (quantity > 0);

ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_amounts" CHECK (subtotal >= 0 AND discount_amount >= 0 AND shipping_fee >= 0 AND total_amount >= 0);

ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_total" CHECK (total_amount = subtotal - discount_amount + shipping_fee);

ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_pos_status" CHECK (channel <> 'pos' OR status IN ('completed', 'cancelled'));

ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_creator_by_channel" CHECK (
    (channel = 'online' AND created_by IS NULL) OR (channel <> 'online' AND created_by IS NOT NULL)
  );

ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_quantity" CHECK (quantity > 0);

ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_rate" CHECK (conversion_rate >= 1);

ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_base_quantity" CHECK (base_quantity = quantity * conversion_rate);

ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_amounts" CHECK (unit_price >= 0 AND unit_cost >= 0 AND discount_amount >= 0 AND line_total >= 0);

ALTER TABLE "payments" ADD CONSTRAINT "chk_payments_amount" CHECK (amount > 0);

ALTER TABLE "sales_return_items" ADD CONSTRAINT "chk_sales_return_items_quantity" CHECK (quantity > 0);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_quantity" CHECK (quantity > 0);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_received" CHECK (received_quantity >= 0 AND received_quantity <= quantity);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_cost" CHECK (unit_cost >= 0);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_rate" CHECK (conversion_rate >= 1);

ALTER TABLE "purchase_invoices" ADD CONSTRAINT "chk_purchase_invoices_paid" CHECK (paid_amount >= 0 AND paid_amount <= total_amount);

ALTER TABLE "purchase_return_items" ADD CONSTRAINT "chk_purchase_return_items_quantity" CHECK (quantity > 0);

ALTER TABLE "purchase_return_items" ADD CONSTRAINT "chk_purchase_return_items_rate" CHECK (conversion_rate >= 1);

ALTER TABLE "cash_transactions" ADD CONSTRAINT "chk_cash_transactions_amount" CHECK (amount > 0);

ALTER TABLE "cash_transactions" ADD CONSTRAINT "chk_cash_transactions_reference" CHECK (
    (reference_type IS NULL AND reference_id IS NULL) OR (reference_type IS NOT NULL AND reference_id IS NOT NULL)
  );

ALTER TABLE "cash_transactions" ADD CONSTRAINT "chk_cash_transactions_direction" CHECK (
    reference_type IS NULL
    OR (reference_type IN ('order_payment', 'purchase_return') AND type = 'receipt')
    OR (reference_type IN ('purchase_invoice', 'sales_return') AND type = 'payment')
  );

ALTER TABLE "cash_transactions" ADD CONSTRAINT "chk_cash_transactions_category" CHECK (category_id IS NULL OR reference_type IS NULL);

ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_value" CHECK (discount_value > 0);

ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_percentage" CHECK (discount_type <> 'percentage' OR discount_value <= 100);

ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_max_discount" CHECK (max_discount_amount IS NULL OR max_discount_amount > 0);

ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_min_order" CHECK (min_order_amount >= 0);

ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_period" CHECK (ends_at > starts_at);

ALTER TABLE "promotion_codes" ADD CONSTRAINT "chk_promotion_codes_limit" CHECK (usage_limit IS NULL OR usage_limit > 0);

ALTER TABLE "promotion_codes" ADD CONSTRAINT "chk_promotion_codes_limit_customer" CHECK (usage_limit_per_customer IS NULL OR usage_limit_per_customer > 0);

ALTER TABLE "promotion_codes" ADD CONSTRAINT "chk_promotion_codes_used" CHECK (used_count >= 0);

ALTER TABLE "promotion_codes" ADD CONSTRAINT "chk_promotion_codes_used_limit" CHECK (usage_limit IS NULL OR used_count <= usage_limit);

ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "chk_promotion_redemptions_amount" CHECK (discount_amount >= 0);


CREATE UNIQUE INDEX uq_payment_methods_store_name  ON payment_methods  (store_id, lower(name));

CREATE UNIQUE INDEX uq_roles_store_name            ON roles            (store_id, lower(name));

CREATE UNIQUE INDEX uq_categories_store_name       ON categories       (store_id, lower(name));

CREATE UNIQUE INDEX uq_units_store_name            ON units            (store_id, lower(name));

CREATE UNIQUE INDEX uq_attributes_store_name       ON attributes       (store_id, lower(name));

CREATE UNIQUE INDEX uq_attribute_values_attr_value ON attribute_values (attribute_id, lower(value));

CREATE UNIQUE INDEX uq_customer_groups_store_name  ON customer_groups  (store_id, lower(name));

CREATE UNIQUE INDEX uq_customers_store_email       ON customers        (store_id, lower(email));

CREATE UNIQUE INDEX uq_shipping_carriers_store_name ON shipping_carriers (store_id, lower(name));

CREATE UNIQUE INDEX uq_cash_categories_store_name  ON cash_categories  (store_id, lower(name));

CREATE UNIQUE INDEX uq_categories_one_default         ON categories         (store_id)    WHERE is_default;

CREATE UNIQUE INDEX uq_customer_groups_one_default    ON customer_groups    (store_id)    WHERE is_default;

CREATE UNIQUE INDEX uq_customers_one_default          ON customers          (store_id)    WHERE is_default;

CREATE UNIQUE INDEX uq_customer_addresses_one_default ON customer_addresses (customer_id) WHERE is_default;

CREATE UNIQUE INDEX uq_store_domains_one_primary      ON store_domains      (store_id)    WHERE is_primary;

CREATE UNIQUE INDEX uq_product_media_one_primary      ON product_media      (product_id)  WHERE is_primary;

CREATE UNIQUE INDEX uq_store_media_one_logo           ON store_media        (store_id)    WHERE kind = 'logo';

CREATE UNIQUE INDEX uq_variant_units_one_base         ON variant_units      (variant_id)  WHERE is_base;

CREATE UNIQUE INDEX uq_shipments_one_active_per_order
  ON shipments (order_id) WHERE status NOT IN ('failed', 'returned');

CREATE UNIQUE INDEX uq_cash_transactions_one_per_payment
  ON cash_transactions (store_id, reference_id) WHERE reference_type = 'order_payment';

