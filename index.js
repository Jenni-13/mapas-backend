const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { Pool } = require('pg');
const socketIo = require('socket.io');
const http = require('http'); // Importa el módulo http

const app = express();
const PORT = 3000;

// 1. Primero crea el servidor HTTP
const server = http.createServer(app);

// 2. Luego inicializa Socket.IO con el servidor
const io = socketIo(server, {
  cors: {
    origin: "http://localhost:4200", // Ajusta según tu frontend
    methods: ["GET", "POST"]
  }
});

// Configuración de middlewares
app.use(cors());
app.use(bodyParser.json());


// Configura la conexión a PostgreSQL con la cadena de conexión
const pool = new Pool({
  connectionString: 'postgres://postgres.xzqctfwphnpvekpmtcmn:UJ.SK+3HR45xA!x@aws-0-us-east-1.pooler.supabase.com:6543/postgres'
});

// Ruta de login
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;

  try {
    const result = await pool.query('SELECT username, password, rol FROM usuarios WHERE username = $1', [username]);
    
    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }
    
    const user = result.rows[0];

    if (user.password !== password) {
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }

    res.json({ rol: user.rol });

  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});


// ================== ENDPOINTS PARA ADMIN ================== //
app.get('/api/deliveries', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT d.id, u.nombre, d.status, d.lat, d.lng 
      FROM deliveries d
      JOIN usuarios u ON d.usuario_id = u.id
      WHERE u.rol = 'delivery'
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/packages', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, direccion_entrega, status 
      FROM paquetes 
      WHERE delivery_id IS NULL
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/assign-package', async (req, res) => {
  const { deliveryId, packageId } = req.body;
  try {
    await pool.query(
      'UPDATE paquetes SET delivery_id = $1 WHERE id = $2',
      [deliveryId, packageId]
    );
    io.emit('delivery-update', { action: 'package-assigned' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================== ENDPOINTS PARA DELIVERY ================== //
app.get('/api/my-packages/:deliveryId', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, direccion_entrega, status
      FROM paquetes
      WHERE delivery_id = $1
    `, [req.params.deliveryId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/update-package-status/:packageId', async (req, res) => {
  const { newStatus } = req.body;
  try {
    await pool.query(
      'UPDATE paquetes SET status = $1 WHERE id = $2',
      [newStatus, req.params.packageId]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Socket.io para actualizaciones en tiempo real
// 3. Configura Socket.IO (después de crear el servidor)
io.on('connection', (socket) => {
  console.log('Cliente conectado');
  
  socket.on('position-update', (data) => {
    pool.query(
      'UPDATE deliveries SET lat = $1, lng = $2 WHERE id = $3',
      [data.lat, data.lng, data.deliveryId]
    )
    .then(() => {
      io.emit('delivery-update', data); // Emite a todos los clientes
    })
    .catch(err => {
      console.error('Error al actualizar posición:', err);
    });
  });
});


app.listen(PORT, () => {
  console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
});
