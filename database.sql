CREATE DATABASE IF NOT EXISTS smart_panchayat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smart_panchayat;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','citizen','worker') NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) UNIQUE,
  phone VARCHAR(30),
  address VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(30),
  department VARCHAR(100) NOT NULL,
  lat DECIMAL(10,7) NULL,
  lng DECIMAL(10,7) NULL,
  available TINYINT(1) NOT NULL DEFAULT 1,
  last_seen DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS complaints (
  id INT AUTO_INCREMENT PRIMARY KEY,
  complaint_id VARCHAR(40) NOT NULL UNIQUE,
  client_ref VARCHAR(64) NULL UNIQUE,
  citizen_id INT NOT NULL,
  description TEXT NOT NULL,
  department VARCHAR(100) NOT NULL,
  address VARCHAR(255),
  lat DECIMAL(10,7) NULL,
  lng DECIMAL(10,7) NULL,
  image VARCHAR(255),
  image_hash VARCHAR(16) NULL,
  worker_id INT NULL,
  status ENUM('Pending','Assigned','Resolved') NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  proof_image VARCHAR(255) NULL,
  FOREIGN KEY (citizen_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE SET NULL,
  INDEX idx_complaint_citizen (citizen_id),
  INDEX idx_complaint_worker (worker_id),
  INDEX idx_complaint_dept_status (department,status)
);


CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  keywords TEXT NULL,
  default_username VARCHAR(80) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- (custom departments added from the admin dashboard are stored here; built-in ones are in app.py)

-- Admin user is created automatically by app.py on first startup.
