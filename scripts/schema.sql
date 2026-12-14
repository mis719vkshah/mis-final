-- OrgMIS Database Schema
-- Run: psql -U postgres -f scripts/schema.sql

CREATE DATABASE mis_db;
\c mis_db;

SET timezone = 'Asia/Kolkata';

-- ==========================================================
-- 1. ORGANIZATION HIERARCHY
-- ==========================================================

CREATE TABLE departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE groups (
  id SERIAL PRIMARY KEY,
  department_id INT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(department_id, name)
);

-- ==========================================================
-- 2. USERS & PER-USER MENU / ACTION PERMISSIONS
-- ==========================================================

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  emp_code VARCHAR(50) UNIQUE NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  password_hash TEXT NOT NULL,
  department_id INT REFERENCES departments(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,

  can_view_my_tasks BOOLEAN NOT NULL DEFAULT true,
  can_complete_tasks BOOLEAN NOT NULL DEFAULT true,
  can_view_all_tasks BOOLEAN NOT NULL DEFAULT false,
  can_reassign_tasks BOOLEAN NOT NULL DEFAULT false,
  can_view_all_depts BOOLEAN NOT NULL DEFAULT false,
  can_manage_schedules BOOLEAN NOT NULL DEFAULT false,
  can_manage_users BOOLEAN NOT NULL DEFAULT false,

  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE user_groups (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, group_id)
);

-- ==========================================================
-- 3. RECURRING TASK TEMPLATES
-- ==========================================================

CREATE TABLE task_templates (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),

  start_date DATE,
  days_of_week INT[],
  day_of_month INT CHECK (day_of_month BETWEEN 1 AND 31),
  month_of_year INT CHECK (month_of_year BETWEEN 1 AND 12),
  due_time TIME NOT NULL DEFAULT '18:00:00',

  department_id INT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  assigned_group_id INT REFERENCES groups(id) ON DELETE SET NULL,

  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- ==========================================================
-- 4. 90-DAY TASK INSTANCES
-- ==========================================================

CREATE TABLE task_instances (
  id SERIAL PRIMARY KEY,
  template_id INT NOT NULL REFERENCES task_templates(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE')),

  department_id INT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_user_id INT REFERENCES users(id) ON DELETE SET NULL,
  assigned_group_id INT REFERENCES groups(id) ON DELETE SET NULL,

  completed_by INT REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMP,
  remarks TEXT,
  reassigned_by INT REFERENCES users(id) ON DELETE SET NULL,
  reassigned_at TIMESTAMP,

  UNIQUE(template_id, due_date)
);

CREATE INDEX idx_instances_filter ON task_instances (due_date, department_id, status);
CREATE INDEX idx_instances_user ON task_instances (assigned_user_id, due_date);
CREATE INDEX idx_instances_group ON task_instances (assigned_group_id, due_date);
