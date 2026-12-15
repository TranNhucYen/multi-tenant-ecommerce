import { Injectable } from '@nestjs/common';
import { cashTransferPrefix } from '../cash-ledger/cash-ledger.constants';
import {
  Prisma,
  type CashReferenceType,
  type OrderChannel,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ReportRangeDto } from './dto/report-range.dto';

type SalesRow = {
  channel: OrderChannel;
  orderCount: bigint;
  revenue: Prisma.Decimal;
  cost: Prisma.Decimal;
};

type CashRow = {
  categoryId: bigint | null;
  category: string | null;
  referenceType: CashReferenceType | null;
  receipts: Prisma.Decimal;
  payments: Prisma.Decimal;
};

type SupplierRow = {
  supplierId: bigint;
  supplier: string;
  invoiceCount: bigint;
  invoiced: Prisma.Decimal;
  paid: Prisma.Decimal;
};

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async read(storeId: bigint, { from, to }: ReportRangeDto) {
    const [sales, cash, suppliers, settings] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<SalesRow[]>`
          WITH completed_orders AS (
            SELECT o.id, o.store_id, o.channel, o.subtotal - o.discount_amount AS revenue
            FROM orders o
            LEFT JOIN LATERAL (
              SELECT l.created_at
              FROM order_status_logs l
              WHERE l.store_id = o.store_id AND l.order_id = o.id AND l.status = 'completed'
              ORDER BY l.created_at
              LIMIT 1
            ) completion ON true
            WHERE o.store_id = ${storeId} AND o.status = 'completed' AND o.created_at < ${to}
              AND COALESCE(completion.created_at, o.created_at) >= ${from}
              AND COALESCE(completion.created_at, o.created_at) < ${to}
          )
          SELECT o.channel, COUNT(*) AS "orderCount", SUM(o.revenue) AS revenue,
            COALESCE(SUM(items.cost), 0) AS cost
          FROM completed_orders o
          LEFT JOIN LATERAL (
            SELECT SUM(i.unit_cost * i.quantity) AS cost
            FROM order_items i
            WHERE i.store_id = o.store_id AND i.order_id = o.id
          ) items ON true
          GROUP BY o.channel
          ORDER BY o.channel
        `,
        this.prisma.$queryRaw<CashRow[]>`
          SELECT c.id AS "categoryId", c.name AS category,
            CASE WHEN c.id IS NULL THEN t.reference_type END AS "referenceType",
            COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'receipt'), 0) AS receipts,
            COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'payment'), 0) AS payments
          FROM cash_transactions t
          LEFT JOIN cash_categories c ON c.store_id = t.store_id AND c.id = t.category_id
          WHERE t.store_id = ${storeId} AND t.occurred_at >= ${from} AND t.occurred_at < ${to}
            AND NOT (
              t.reference_type IS NULL AND t.reference_id IS NULL AND t.category_id IS NULL
              AND COALESCE(t.note LIKE ${cashTransferPrefix + '%'}, false)
            )
          GROUP BY 1, 2, 3
          ORDER BY c.name NULLS LAST, c.id, "referenceType"
        `,
        this.prisma.$queryRaw<SupplierRow[]>`
          SELECT s.id AS "supplierId", s.name AS supplier, COUNT(*) AS "invoiceCount",
            SUM(i.total_amount) AS invoiced, SUM(i.paid_amount) AS paid
          FROM purchase_invoices i
          JOIN purchase_orders o ON o.store_id = i.store_id AND o.id = i.purchase_order_id
          JOIN suppliers s ON s.store_id = o.store_id AND s.id = o.supplier_id
          WHERE i.store_id = ${storeId} AND i.status IN ('unpaid', 'partial')
            AND i.total_amount > i.paid_amount
          GROUP BY s.id, s.name
          ORDER BY SUM(i.total_amount - i.paid_amount) DESC, s.id
        `,
        this.prisma.storeSetting.findUniqueOrThrow({
          where: { storeId },
          select: { currencyCode: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const revenue = sum(sales, 'revenue');
    const cost = sum(sales, 'cost');
    const receipts = sum(cash, 'receipts');
    const payments = sum(cash, 'payments');
    const invoiced = sum(suppliers, 'invoiced');
    const paid = sum(suppliers, 'paid');

    return {
      currencyCode: settings.currencyCode,
      sales: {
        orderCount: sales
          .reduce((total, row) => total + row.orderCount, 0n)
          .toString(),
        revenue: revenue.toString(),
        cost: cost.toString(),
        grossProfit: revenue.sub(cost).toString(),
        channels: sales.map((row) => ({
          channel: row.channel,
          orderCount: row.orderCount.toString(),
          revenue: row.revenue.toString(),
          cost: row.cost.toString(),
          grossProfit: row.revenue.sub(row.cost).toString(),
        })),
      },
      cash: {
        receipts: receipts.toString(),
        payments: payments.toString(),
        net: receipts.sub(payments).toString(),
        categories: cash.map((row) => ({
          categoryId: row.categoryId?.toString() ?? null,
          category: row.category,
          referenceType: row.referenceType,
          receipts: row.receipts.toString(),
          payments: row.payments.toString(),
          net: row.receipts.sub(row.payments).toString(),
        })),
      },
      payables: {
        outstanding: invoiced.sub(paid).toString(),
        invoiceCount: suppliers
          .reduce((total, row) => total + row.invoiceCount, 0n)
          .toString(),
        suppliers: suppliers.map((row) => ({
          supplierId: row.supplierId.toString(),
          supplier: row.supplier,
          invoiceCount: row.invoiceCount.toString(),
          invoiced: row.invoiced.toString(),
          paid: row.paid.toString(),
          outstanding: row.invoiced.sub(row.paid).toString(),
        })),
      },
    };
  }
}

function sum<Key extends string>(
  rows: Record<Key, Prisma.Decimal>[],
  key: Key,
) {
  return rows.reduce(
    (total, row) => total.add(row[key]),
    new Prisma.Decimal(0),
  );
}
