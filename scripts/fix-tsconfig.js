/**
 * Fix tsconfig.json files for RideFlow backend services
 *
 * This script ensures all test files are properly excluded from TypeScript compilation.
 * Run with: node fix-tsconfig.js
 */

const fs = require('fs');
const path = require('path');

const servicesDir = 'C:\\Users\\citad\\OneDrive\\Documents\\RideFlow\\Ride-Hailing-Platform\\rideflow\\backend\\services';

// Services that need tsconfig fixes
const servicesToFix = [
  'safety-service',
  'admin-service',
  'pricing-service',
  'ai-service',
  'maps-service'
];

// Required exclude patterns for test files
const requiredExcludes = ['**/*.test.ts', '**/*.spec.ts'];

console.log('RideFlow tsconfig.json Fix Script');
console.log('=================================');
console.log('');

servicesToFix.forEach(service => {
  const tsconfigPath = path.join(servicesDir, service, 'tsconfig.json');

  try {
    console.log(`Processing ${service}...`);

    if (!fs.existsSync(tsconfigPath)) {
      console.log(`  [SKIP] tsconfig.json not found`);
      return;
    }

    const content = fs.readFileSync(tsconfigPath, 'utf8');
    const config = JSON.parse(content);

    let updated = false;

    // Ensure exclude array exists
    if (!config.exclude) {
      config.exclude = [];
    }

    // Add required exclude patterns if missing
    requiredExcludes.forEach(pattern => {
      if (!config.exclude.includes(pattern)) {
        config.exclude.push(pattern);
        updated = true;
      }
    });

    if (updated) {
      fs.writeFileSync(tsconfigPath, JSON.stringify(config, null, 2) + '\n');
      console.log(`  [UPDATED] Added missing test file excludes`);
    } else {
      console.log(`  [OK] Already configured correctly`);
    }

  } catch (err) {
    console.error(`  [ERROR] ${err.message}`);
  }
});

console.log('');
console.log('Done!');
