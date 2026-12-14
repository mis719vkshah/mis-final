import pg from 'pg';
import bcrypt from 'bcryptjs';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/mis_db',
});

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const depts = ['Management', 'Operations', 'Accounts', 'Sales'];
    const deptIds = {};
    for (const name of depts) {
      const res = await client.query(
        `INSERT INTO departments (name) VALUES ($1)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [name]
      );
      deptIds[name] = res.rows[0].id;
    }
    console.log('Departments seeded:', deptIds);

    const hash = await bcrypt.hash('admin123', 10);
    await client.query(
      `INSERT INTO users (emp_code, full_name, password_hash, department_id,
        can_view_my_tasks, can_complete_tasks, can_view_all_tasks,
        can_reassign_tasks, can_view_all_depts, can_manage_schedules, can_manage_users)
       VALUES ($1, $2, $3, $4, true, true, true, true, true, true, true)
       ON CONFLICT (emp_code) DO NOTHING`,
      ['ADMIN001', 'System Admin', hash, deptIds['Management']]
    );
    console.log('Admin user seeded: ADMIN001 / admin123');

    await client.query('COMMIT');
    console.log('Seed complete.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
