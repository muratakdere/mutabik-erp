import { PrismaClient, RoleKey } from '@prisma/client';
import { PasswordService } from '../src/auth/password.service';

const prisma = new PrismaClient();
const passwordService = new PasswordService();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seed cannot run in production.');
  }

  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'strong-password';
  const ownerEmail = 'seed-owner@mutabik.test';
  const viewerEmail = 'seed-viewer@mutabik.test';

  const organization = await prisma.organization.upsert({
    where: { slug: 'mutabik-demo' },
    update: { name: 'Mutabık Demo İşletmesi' },
    create: {
      name: 'Mutabık Demo İşletmesi',
      slug: 'mutabik-demo',
    },
  });

  const passwordHash = await passwordService.hash(demoPassword);
  const owner = await prisma.user.upsert({
    where: { email: ownerEmail },
    update: { firstName: 'Demo', lastName: 'Owner', passwordHash, emailVerifiedAt: new Date() },
    create: {
      email: ownerEmail,
      passwordHash,
      firstName: 'Demo',
      lastName: 'Owner',
      emailVerifiedAt: new Date(),
    },
  });
  const viewer = await prisma.user.upsert({
    where: { email: viewerEmail },
    update: { firstName: 'Demo', lastName: 'Viewer', passwordHash, emailVerifiedAt: new Date() },
    create: {
      email: viewerEmail,
      passwordHash,
      firstName: 'Demo',
      lastName: 'Viewer',
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.membership.upsert({
    where: {
      organizationId_userId: { organizationId: organization.id, userId: owner.id },
    },
    update: { role: RoleKey.OWNER, status: 'ACTIVE' },
    create: {
      organizationId: organization.id,
      userId: owner.id,
      role: RoleKey.OWNER,
      status: 'ACTIVE',
    },
  });
  await prisma.membership.upsert({
    where: {
      organizationId_userId: { organizationId: organization.id, userId: viewer.id },
    },
    update: { role: RoleKey.VIEWER, status: 'ACTIVE' },
    create: {
      organizationId: organization.id,
      userId: viewer.id,
      role: RoleKey.VIEWER,
      status: 'ACTIVE',
    },
  });

  await prisma.product.upsert({
    where: {
      organizationId_sku: { organizationId: organization.id, sku: 'DEMO-MOUSE' },
    },
    update: {
      name: 'Demo Kablosuz Mouse',
      purchasePrice: 300,
      salePrice: 450,
      reorderPoint: 20,
      isActive: true,
    },
    create: {
      organizationId: organization.id,
      sku: 'DEMO-MOUSE',
      name: 'Demo Kablosuz Mouse',
      description: 'Seed ile oluşturulan demo ürün',
      category: 'Elektronik',
      unit: 'ADET',
      purchasePrice: 300,
      salePrice: 450,
      reorderPoint: 20,
      taxRate: 20,
    },
  });

  await prisma.warehouse.upsert({
    where: {
      organizationId_code: { organizationId: organization.id, code: 'DEMO-IST' },
    },
    update: { name: 'Demo İstanbul Deposu', isActive: true },
    create: {
      organizationId: organization.id,
      code: 'DEMO-IST',
      name: 'Demo İstanbul Deposu',
      description: 'Seed ile oluşturulan demo depo',
    },
  });

  await prisma.warehouse.upsert({
    where: {
      organizationId_code: { organizationId: organization.id, code: 'DEMO-ANK' },
    },
    update: { name: 'Demo Ankara Deposu', isActive: true },
    create: {
      organizationId: organization.id,
      code: 'DEMO-ANK',
      name: 'Demo Ankara Deposu',
      description: 'Transfer denemeleri için demo depo',
    },
  });

  await prisma.customer.upsert({
    where: {
      organizationId_code: { organizationId: organization.id, code: 'DEMO-CUST' },
    },
    update: { name: 'Demo Müşteri A.Ş.', status: 'ACTIVE' },
    create: {
      organizationId: organization.id,
      code: 'DEMO-CUST',
      name: 'Demo Müşteri A.Ş.',
      email: 'demo-customer@mutabik.test',
      status: 'ACTIVE',
    },
  });

  await prisma.supplier.upsert({
    where: {
      organizationId_code: { organizationId: organization.id, code: 'DEMO-SUP' },
    },
    update: { name: 'Demo Tedarikçi Ltd.', status: 'ACTIVE' },
    create: {
      organizationId: organization.id,
      code: 'DEMO-SUP',
      name: 'Demo Tedarikçi Ltd.',
      email: 'demo-supplier@mutabik.test',
      status: 'ACTIVE',
    },
  });

  console.log(`Seed completed for organization: ${organization.slug}`);
  console.log(`Owner: ${ownerEmail}`);
  console.log(`Viewer: ${viewerEmail}`);
  console.log(`Demo password: ${demoPassword}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
