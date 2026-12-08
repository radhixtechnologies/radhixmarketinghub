import * as path from 'path';
import * as dotenv from 'dotenv';
import { Prisma, PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });
import * as bcrypt from 'bcryptjs';
import {
  PermissionAction,
  PermissionResource,
  ROLE_PERMISSION_DEFAULTS,
  RoleCode,
  buildPermissionKey,
} from '@radhix/shared-types';
import { READY_MADE_EMAIL_TEMPLATES } from '../src/email/default-email-templates';

const prisma = new PrismaClient();

const ROLE_DEFINITIONS: Array<{
  code: RoleCode;
  name: string;
  description: string;
}> = [
  {
    code: RoleCode.SUPER_ADMIN,
    name: 'Super Admin',
    description:
      'Full platform access including API integrations, team management, approvals, campaign dispatch, reports, and system settings.',
  },
  {
    code: RoleCode.MARKETING_MANAGER,
    name: 'Marketing Manager',
    description:
      'Manage contacts, imports, segments, templates, campaigns, automation rules, and analytics; request campaign approvals.',
  },
  {
    code: RoleCode.MARKETING_EXECUTIVE,
    name: 'Marketing Executive',
    description:
      'Manage assigned marketing activities, create draft campaigns, import authorized contacts, and view campaign reports.',
  },
  {
    code: RoleCode.SALES_EXECUTIVE,
    name: 'Sales Executive',
    description:
      'View assigned leads, update lead status, log notes, manage follow-up tasks, and inspect authorized communication history.',
  },
];

const INITIAL_CONTACT_TAGS: Array<{
  name: string;
  slug: string;
  color: string;
  description: string;
}> = [
  { name: 'Website Development', slug: 'website-development', color: '#2563eb', description: 'Inquiries for website design & web portals' },
  { name: 'Digital Marketing', slug: 'digital-marketing', color: '#7c3aed', description: 'SEO, SEM, social and performance marketing leads' },
  { name: 'Mobile App Development', slug: 'mobile-app-development', color: '#0891b2', description: 'iOS, Android and cross-platform app projects' },
  { name: 'CRM Software', slug: 'crm-software', color: '#059669', description: 'Custom CRM implementation prospects' },
  { name: 'ERP Software', slug: 'erp-software', color: '#d97706', description: 'Enterprise ERP solutions prospects' },
  { name: 'Existing Clients', slug: 'existing-clients', color: '#16a34a', description: 'Active and past Radhix Technologies clients' },
  { name: 'New Leads', slug: 'new-leads', color: '#4f46e5', description: 'Newly captured inbound or outbound leads' },
  { name: 'Delhi NCR', slug: 'delhi-ncr', color: '#dc2626', description: 'Regional business contacts in Delhi NCR' },
  { name: 'Follow-up Required', slug: 'follow-up-required', color: '#ea580c', description: 'Contacts awaiting follow-up outreach' },
  { name: 'Interested', slug: 'interested', color: '#0d9488', description: 'Qualified contacts showing active buying interest' },
  { name: 'Converted', slug: 'converted', color: '#15803d', description: 'Converted customers' },
];

async function main() {
  console.log('Seeding Radhix Marketing Hub database...');

  // 1. Seed all granular permissions (resource x action)
  const permissionRecords = new Map<string, string>();
  for (const resource of Object.values(PermissionResource)) {
    for (const action of Object.values(PermissionAction)) {
      const key = buildPermissionKey(resource, action);
      const record = await prisma.permission.upsert({
        where: { key },
        update: {
          resource,
          action,
          description: `${action} permission on ${resource}`,
        },
        create: {
          resource,
          action,
          key,
          description: `${action} permission on ${resource}`,
        },
      });
      permissionRecords.set(key, record.id);
    }
  }

  // 2. Seed roles and map default permissions
  let superAdminRoleId = '';
  for (const roleDef of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { code: roleDef.code },
      update: {
        name: roleDef.name,
        description: roleDef.description,
        isSystem: true,
      },
      create: {
        code: roleDef.code,
        name: roleDef.name,
        description: roleDef.description,
        isSystem: true,
      },
    });

    if (roleDef.code === RoleCode.SUPER_ADMIN) {
      superAdminRoleId = role.id;
    }

    const defaultPermKeys = ROLE_PERMISSION_DEFAULTS[roleDef.code] ?? [];
    for (const permKey of defaultPermKeys) {
      const permissionId = permissionRecords.get(permKey);
      if (!permissionId) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId,
          },
        },
        update: {},
        create: {
          roleId: role.id,
          permissionId,
        },
      });
    }
  }

  // 3. Seed Global System Settings
  await prisma.systemSetting.upsert({
    where: { key: 'GLOBAL' },
    update: {},
    create: {
      key: 'GLOBAL',
      companyName: process.env.COMPANY_NAME || 'Radhix Technologies',
      applicationName: process.env.APP_NAME || 'Radhix Marketing Hub',
      tagline: process.env.APP_TAGLINE || 'The Next Technology Frontier',
      timezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata',
      currency: process.env.DEFAULT_CURRENCY || 'INR',
      defaultSenderName: process.env.SES_SENDER_NAME || 'Radhix Technologies',
      defaultSenderEmail: process.env.SES_SENDER_EMAIL || null,
      campaignApprovalRequired: true,
      monthlyCombinedTarget: Number(process.env.MONTHLY_COMBINED_TARGET || 20000),
      whatsappMonthlyTarget: 10000,
      emailMonthlyTarget: 10000,
      monthlyBudgetInr: 25000,
      whatsappDailyLimit: 1000,
      emailDailyLimit: 2000,
      warningThresholdPercent: 80,
      enableLiveDispatch: process.env.ENABLE_LIVE_DISPATCH === 'true',
    },
  });

  // 4. Seed Initial Contact Tags
  for (const tag of INITIAL_CONTACT_TAGS) {
    await prisma.tag.upsert({
      where: { slug: tag.slug },
      update: {
        name: tag.name,
        color: tag.color,
        description: tag.description,
        isSystem: true,
      },
      create: {
        name: tag.name,
        slug: tag.slug,
        color: tag.color,
        description: tag.description,
        isSystem: true,
      },
    });
  }

  // 5. Seed Initial Super Admin User (only if not already present)
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@radhix.com').trim().toLowerCase();
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    const rawPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe@Radhix2026!';
    const passwordHash = await bcrypt.hash(rawPassword, 12);

    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        firstName: process.env.SEED_ADMIN_FIRST_NAME || 'Radhix',
        lastName: process.env.SEED_ADMIN_LAST_NAME || 'SuperAdmin',
        jobTitle: 'Platform Administrator',
        roleId: superAdminRoleId,
        isActive: true,
      },
    });
    console.log(`Created initial Super Admin user: ${adminEmail}`);
  } else {
    console.log(`Super Admin user already exists: ${adminEmail}`);
  }

  // 6. Seed 10 Ready-Made Email Templates
  for (const tpl of READY_MADE_EMAIL_TEMPLATES) {
    await prisma.emailTemplate.upsert({
      where: { name: tpl.name },
      update: {
        category: tpl.category,
        subject: tpl.subject,
        previewText: tpl.previewText,
        builderJson: tpl.builderJson as unknown as Prisma.InputJsonValue,
        htmlContent: tpl.htmlContent,
        textContent: tpl.textContent,
        isSystem: true,
        isActive: true,
      },
      create: {
        name: tpl.name,
        category: tpl.category,
        subject: tpl.subject,
        previewText: tpl.previewText,
        builderJson: tpl.builderJson as unknown as Prisma.InputJsonValue,
        htmlContent: tpl.htmlContent,
        textContent: tpl.textContent,
        isSystem: true,
        isActive: true,
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
