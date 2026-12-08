const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const rootEnv = path.resolve(__dirname, '../../../.env');
const localEnv = path.resolve(__dirname, '../.env');
dotenv.config({ path: rootEnv });
dotenv.config({ path: localEnv });

const rawArgs = process.argv.slice(2);
const ifNeeded = rawArgs.includes('--if-needed');
const args = rawArgs.filter((arg) => arg !== '--if-needed');

function isGeneratedClientUpToDate() {
  const sourceSchemaPath = path.resolve(__dirname, '../prisma/schema.prisma');
  if (!fs.existsSync(sourceSchemaPath)) {
    return false;
  }
  const sourceNormalized = fs.readFileSync(sourceSchemaPath, 'utf8').replace(/\s+/g, '');
  const candidateDirs = [
    path.resolve(__dirname, '../node_modules/.prisma/client'),
    path.resolve(__dirname, '../../../node_modules/.prisma/client'),
  ];
  return candidateDirs.some((clientDir) => {
    const indexPath = path.join(clientDir, 'index.d.ts');
    const defaultPath = path.join(clientDir, 'default.d.ts');
    const generatedSchemaPath = path.join(clientDir, 'schema.prisma');
    if (!fs.existsSync(indexPath) || !fs.existsSync(defaultPath) || !fs.existsSync(generatedSchemaPath)) {
      return false;
    }
    const indexContent = fs.readFileSync(indexPath, 'utf8');
    if (
      !indexContent.includes('InputJsonValue') ||
      !indexContent.includes('ChannelType') ||
      !indexContent.includes('WhatsAppAccount')
    ) {
      return false;
    }
    const generatedNormalized = fs.readFileSync(generatedSchemaPath, 'utf8').replace(/\s+/g, '');
    return generatedNormalized === sourceNormalized;
  });
}

if (args[0] === 'generate' && ifNeeded && isGeneratedClientUpToDate()) {
  console.log('[run-prisma] Prisma Client is up to date.');
  process.exit(0);
}

const prismaBin = require.resolve('prisma/build/index.js');
const env = { ...process.env, CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' };
if (args[0] === 'generate' && !env.DATABASE_URL) {
  // prisma generate only reads schema.prisma and does not connect to PostgreSQL
  env.DATABASE_URL = 'postgresql://placeholder:placeholder@localhost:5432/placeholder?schema=public';
}

const result = spawnSync(process.execPath, [prismaBin, ...args], {
  stdio: 'inherit',
  env,
});

process.exit(result.status ?? 1);
