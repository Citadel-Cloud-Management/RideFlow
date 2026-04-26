const bcrypt = require('bcrypt');
const { Client } = require('pg');

async function fixPasswords() {
  const client = new Client({
    connectionString: 'postgresql://postgres:postgres@localhost:5433/rideflow'
  });

  try {
    await client.connect();
    console.log('Connected to database');

    // Generate bcrypt hashes
    const testPassword = await bcrypt.hash('Test@123', 10);
    const adminPassword = await bcrypt.hash('Admin@123', 10);

    console.log('Test password hash:', testPassword);
    console.log('Admin password hash:', adminPassword);

    // Update rider and driver passwords
    const result1 = await client.query(
      `UPDATE users SET password_hash = $1 WHERE role IN ('rider', 'driver')`,
      [testPassword]
    );
    console.log(`Updated ${result1.rowCount} rider/driver passwords`);

    // Update admin password
    const result2 = await client.query(
      `UPDATE users SET password_hash = $1 WHERE role = 'admin'`,
      [adminPassword]
    );
    console.log(`Updated ${result2.rowCount} admin passwords`);

    // Verify the updates
    const verify = await client.query(
      `SELECT email, role, LEFT(password_hash, 20) as hash_preview FROM users`
    );
    console.log('\nUpdated users:');
    verify.rows.forEach(row => {
      console.log(`  ${row.email} (${row.role}): ${row.hash_preview}...`);
    });

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await client.end();
  }
}

fixPasswords();
