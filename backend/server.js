const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

const db = new sqlite3.Database(path.join(__dirname, 'database.db'));

db.serialize(() => {
  // Таблица пользователей
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    password TEXT,
    fullname TEXT,
    role TEXT CHECK(role IN ('manager', 'dispatcher', 'director'))
  )`);

  // Таблица товаров
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    sku TEXT,
    price INTEGER,
    stock_moscow INTEGER,
    stock_spb INTEGER,
    stock_ekb INTEGER,
    stock_nsk INTEGER
  )`);

  // Таблица заказов
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT,
    client_name TEXT,
    client_phone TEXT,
    delivery_city TEXT,
    delivery_address TEXT,
    product_id INTEGER,
    quantity INTEGER,
    total INTEGER,
    status TEXT,
    created_at TEXT
  )`);

  // Таблица инженеров
  db.run(`CREATE TABLE IF NOT EXISTS engineers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fullname TEXT,
    phone TEXT,
    city TEXT,
    is_available INTEGER,
    current_lat REAL,
    current_lng REAL
  )`);

  // Таблица сервисных заявок
  db.run(`CREATE TABLE IF NOT EXISTS service_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_number TEXT,
    client_name TEXT,
    client_phone TEXT,
    client_address TEXT,
    equipment_model TEXT,
    problem_desc TEXT,
    engineer_id INTEGER,
    status TEXT,
    created_at TEXT,
    completed_at TEXT,
    FOREIGN KEY (engineer_id) REFERENCES engineers(id)
  )`);

  // Тестовые данные
  db.get("SELECT * FROM users LIMIT 1", (err, row) => {
    if (!row) {
      const users = [
        ['manager@tehno.ru', bcrypt.hashSync('123', 10), 'Иван Менеджеров', 'manager'],
        ['dispatcher@tehno.ru', bcrypt.hashSync('123', 10), 'Ольга Диспетчерова', 'dispatcher'],
        ['director@tehno.ru', bcrypt.hashSync('123', 10), 'Петр Директоров', 'director']
      ];
      users.forEach(u => {
        db.run("INSERT INTO users (email, password, fullname, role) VALUES (?, ?, ?, ?)", u);
      });

      const products = [
        ['Насос промышленный P-100', 'PUMP-001', 45000, 15, 8, 12, 5],
        ['Компрессор К-200', 'COMP-002', 78000, 10, 5, 7, 3],
        ['Контроллер температуры', 'CTRL-003', 12500, 30, 20, 25, 15],
        ['Сервопривод S-500', 'SERV-004', 23400, 8, 4, 6, 2],
        ['Частотный преобразователь', 'FREQ-005', 56700, 5, 3, 4, 1]
      ];
      products.forEach(p => {
        db.run("INSERT INTO products (name, sku, price, stock_moscow, stock_spb, stock_ekb, stock_nsk) VALUES (?, ?, ?, ?, ?, ?, ?)", p);
      });

      const engineers = [
        ['Алексей Смирнов', '+7(999)111-22-33', 'Москва', 1, 55.751244, 37.618423],
        ['Дмитрий Козлов', '+7(999)222-33-44', 'Москва', 1, 55.752345, 37.619534],
        ['Сергей Новиков', '+7(999)333-44-55', 'Москва', 0, 55.753456, 37.620645]
      ];
      engineers.forEach(e => {
        db.run("INSERT INTO engineers (fullname, phone, city, is_available, current_lat, current_lng) VALUES (?, ?, ?, ?, ?, ?)", e);
      });
    }
  });
});

// ============= АВТОРИЗАЦИЯ =============
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get("SELECT * FROM users WHERE email = ?", [email], (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Неверный email или пароль' });
    if (!bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: 'Неверный email или пароль' });
    res.json({ id: user.id, email: user.email, fullname: user.fullname, role: user.role });
  });
});

app.post('/api/register', (req, res) => {
  const { email, password, fullname, role } = req.body;
  const hash = bcrypt.hashSync(password, 10);
  db.run("INSERT INTO users (email, password, fullname, role) VALUES (?, ?, ?, ?)", [email, hash, fullname, role], (err) => {
    if (err) return res.status(400).json({ error: 'Email уже существует' });
    res.json({ message: 'Регистрация успешна' });
  });
});

// ============= ТОВАРЫ =============
app.get('/api/products', (req, res) => {
  db.all("SELECT * FROM products", [], (err, rows) => {
    res.json(rows);
  });
});

// ============= ЗАКАЗЫ =============
app.post('/api/check-stock', (req, res) => {
  const { productId, quantity, city } = req.body;
  let cityField = 'stock_moscow';
  if (city === 'СПб') cityField = 'stock_spb';
  if (city === 'Екб') cityField = 'stock_ekb';
  if (city === 'Новосибирск') cityField = 'stock_nsk';
  
  db.get(`SELECT *, ${cityField} as stock FROM products WHERE id = ?`, [productId], (err, product) => {
    if (!product) return res.status(404).json({ error: 'Товар не найден' });
    const available = product.stock >= quantity;
    const deliveryCost = { 'Москва': 500, 'СПб': 800, 'Екб': 1500, 'Новосибирск': 2500 }[city] || 1000;
    res.json({
      available: available,
      stock: product.stock,
      price: product.price,
      deliveryCost: deliveryCost,
      totalCost: available ? (product.price * quantity + deliveryCost) : null
    });
  });
});

app.post('/api/create-order', (req, res) => {
  const { client_name, client_phone, delivery_city, delivery_address, product_id, quantity, total } = req.body;
  const orderNumber = 'ORD-' + Date.now();
  const now = new Date().toISOString();
  
  db.run(`INSERT INTO orders (order_number, client_name, client_phone, delivery_city, delivery_address, product_id, quantity, total, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
    [orderNumber, client_name, client_phone, delivery_city, delivery_address, product_id, quantity, total, now],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ orderId: this.lastID, orderNumber: orderNumber });
    }
  );
});

app.get('/api/orders', (req, res) => {
  db.all(`SELECT o.*, p.name as product_name FROM orders o LEFT JOIN products p ON o.product_id = p.id ORDER BY o.id DESC`, [], (err, rows) => {
    res.json(rows);
  });
});

// ============= СЕРВИС =============
app.post('/api/create-service-request', (req, res) => {
  const { client_name, client_phone, client_address, equipment_model, problem_desc } = req.body;
  const requestNumber = 'SRV-' + Date.now();
  const now = new Date().toISOString();
  
  db.run(`INSERT INTO service_requests (request_number, client_name, client_phone, client_address, equipment_model, problem_desc, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`,
    [requestNumber, client_name, client_phone, client_address, equipment_model, problem_desc, now],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ requestId: this.lastID, requestNumber: requestNumber });
    }
  );
});

app.get('/api/service-requests', (req, res) => {
  db.all(`SELECT sr.*, e.fullname as engineer_name 
          FROM service_requests sr 
          LEFT JOIN engineers e ON sr.engineer_id = e.id 
          ORDER BY sr.id DESC`, [], (err, rows) => {
    res.json(rows);
  });
});

app.get('/api/engineers', (req, res) => {
  db.all("SELECT * FROM engineers", [], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/assign-engineer', (req, res) => {
  const { requestId, engineerId } = req.body;
  db.run("UPDATE service_requests SET engineer_id = ?, status = 'assigned' WHERE id = ?", [engineerId, requestId], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run("UPDATE engineers SET is_available = 0 WHERE id = ?", [engineerId]);
    res.json({ message: 'Назначен' });
  });
});

app.post('/api/complete-request', (req, res) => {
  const { requestId } = req.body;
  const now = new Date().toISOString();
  db.run("UPDATE service_requests SET status = 'completed', completed_at = ? WHERE id = ?", [now, requestId], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run("UPDATE engineers SET is_available = 1 WHERE id = (SELECT engineer_id FROM service_requests WHERE id = ?)", [requestId]);
    res.json({ message: 'Заявка завершена' });
  });
});

// ============= ОТЧЁТЫ ДЛЯ ДИРЕКТОРА =============
app.get('/api/sales-report', (req, res) => {
  db.all(`SELECT 
            DATE(created_at) as date,
            COUNT(*) as orders_count,
            SUM(total) as revenue
          FROM orders 
          GROUP BY DATE(created_at) 
          ORDER BY date DESC 
          LIMIT 30`, [], (err, rows) => {
    res.json(rows);
  });
});

app.get('/api/service-report', (req, res) => {
  db.all(`SELECT 
            status,
            COUNT(*) as count
          FROM service_requests 
          GROUP BY status`, [], (err, rows) => {
    res.json(rows);
  });
});

app.get('/api/top-products', (req, res) => {
  db.all(`SELECT p.name, SUM(o.quantity) as total_sold
          FROM orders o
          JOIN products p ON o.product_id = p.id
          GROUP BY o.product_id
          ORDER BY total_sold DESC
          LIMIT 5`, [], (err, rows) => {
    res.json(rows);
  });
});

app.listen(3000, () => {
  console.log('Сервер на http://localhost:3000');
  console.log('Логины: manager@tehno.ru / 123 | dispatcher@tehno.ru / 123 | director@tehno.ru / 123');
});