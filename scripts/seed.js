import pg from 'pg';
import bcrypt from 'bcryptjs';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Run with: npm run seed (it reads .env.local)');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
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
      `INSERT INTO users (email, full_name, password_hash, department_id,
        can_view_my_tasks, can_complete_tasks, can_view_all_tasks,
        can_reassign_tasks, can_mark_done_others, can_view_all_depts, can_manage_schedules, can_manage_users, can_view_completed_log, can_add_comments, can_manage_holidays,
        can_delete_tasks, can_reopen_tasks, can_view_own_kra, can_view_team_kra)
       VALUES ($1, $2, $3, $4, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true)
       ON CONFLICT (email) DO NOTHING`,
      ['admin@vkshah.com', 'System Admin', hash, deptIds['Management']]
    );
    console.log('Admin user seeded: admin@vkshah.com / admin123');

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
