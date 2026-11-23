import 'dotenv/config';

import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../src/generated/prisma/client';

const permissions = [
  ['store:update_settings', 'Sửa thiết lập cửa hàng'],
  ['staff:manage', 'Quản lý nhân viên'],
  ['role:manage', 'Quản lý vai trò và phân quyền'],
  ['payment_method:manage', 'Quản lý phương thức thanh toán'],
  ['product:view', 'Xem sản phẩm'],
  ['product:create', 'Tạo sản phẩm'],
  ['product:update', 'Sửa sản phẩm'],
  ['product:delete', 'Xóa hoặc ẩn sản phẩm'],
  ['category:manage', 'Quản lý danh mục'],
  ['inventory:view', 'Xem tồn kho'],
  ['inventory:adjust', 'Hủy hàng, điều chỉnh tồn kho'],
  ['stock_check:manage', 'Kiểm kho'],
  ['supplier:manage', 'Quản lý nhà cung cấp'],
  ['purchase:view', 'Xem đơn nhập hàng'],
  ['purchase:create', 'Tạo và đặt đơn nhập hàng'],
  ['purchase:receive', 'Nhận hàng nhập kho'],
  ['purchase:pay', 'Thanh toán nhà cung cấp'],
  ['purchase_return:manage', 'Trả hàng nhà cung cấp'],
  ['order:view', 'Xem đơn hàng'],
  ['order:create', 'Tạo đơn hàng (POS, nhập tay)'],
  ['order:update_status', 'Đổi trạng thái đơn hàng'],
  ['order:cancel', 'Hủy đơn hàng'],
  ['payment:record', 'Ghi nhận thanh toán'],
  ['invoice:issue', 'Phát hành và hủy hóa đơn'],
  ['sales_return:manage', 'Xử lý trả hàng của khách'],
  ['customer:view', 'Xem khách hàng'],
  ['customer:manage', 'Quản lý khách hàng và nhóm khách'],
  ['shipping:manage', 'Quản lý đơn vị vận chuyển và vận đơn'],
  ['promotion:manage', 'Quản lý khuyến mãi và mã giảm giá'],
  ['cash:view', 'Xem sổ quỹ'],
  ['cash:manage', 'Ghi thu chi, quản lý khoản mục'],
  ['report:view', 'Xem báo cáo'],
  ['ticket:create', 'Gửi yêu cầu hỗ trợ lên nền tảng'],
] as const;

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be set before running the database seed.`);
  }

  return value;
}

async function main() {
  const databaseUrl = requiredEnvironmentValue('DATABASE_URL');
  const superAdminEmail = requiredEnvironmentValue('SUPERADMIN_EMAIL');
  const superAdminPassword = requiredEnvironmentValue('SUPERADMIN_PASSWORD');
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });
  const passwordHash = await argon2.hash(superAdminPassword);

  try {
    await prisma.$transaction(async (transaction) => {
      for (const [code, description] of permissions) {
        await transaction.permission.upsert({
          where: { code },
          create: { code, description },
          update: { description },
        });
      }

      await transaction.user.upsert({
        where: { email: superAdminEmail },
        create: {
          email: superAdminEmail,
          password: passwordHash,
          fullName: 'Super Administrator',
          type: 'admin',
          adminRole: 'super_admin',
          status: 'active',
        },
        update: {
          fullName: 'Super Administrator',
          type: 'admin',
          adminRole: 'super_admin',
          status: 'active',
        },
      });
    });

    console.log(`Seeded ${permissions.length} permissions and ${superAdminEmail}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Database seed failed:', error);
  process.exitCode = 1;
});
