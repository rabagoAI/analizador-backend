const express = require('express');
const cors = require('cors');
const app = express();
const port = 8080;

app.use(cors());
app.use(express.json());

// Datos de prueba simulando la respuesta de Gemini
const mockData = [
  {
    "fecha": "2024-01-15",
    "descripcion_material": "Acero Inoxidable 304",
    "proveedor": "Metales S.A.",
    "precio_unitario": 150.50,
    "cantidad": 100
  },
  {
    "fecha": "2024-01-20",
    "descripcion_material": "Aluminio 6061",
    "proveedor": "AluCorp",
    "precio_unitario": 89.75,
    "cantidad": 200
  },
  {
    "fecha": "2024-02-05",
    "descripcion_material": "Cobre Electrolítico",
    "proveedor": "Minerales Norte",
    "precio_unitario": 320.00,
    "cantidad": 50
  },
  {
    "fecha": "2024-02-12",
    "descripcion_material": "Plástico ABS",
    "proveedor": "Polímeros Tech",
    "precio_unitario": 45.30,
    "cantidad": 300
  },
  {
    "fecha": "2024-03-01",
    "descripcion_material": "Tornillería Acero",
    "proveedor": "Fijaciones Rápidas",
    "precio_unitario": 12.80,
    "cantidad": 500
  }
];

app.post('/api/analyze', (req, res) => {
  console.log('📨 Archivo recibido (modo simulación)');
  console.log('Nombre del archivo:', req.body.fileName);
  console.log('Tipo:', req.body.fileType);
  
  // Simular procesamiento con delay
  setTimeout(() => {
    res.json(mockData);
  }, 2000);
});

app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    mode: 'MOCK',
    message: 'Backend simulado funcionando'
  });
});

app.listen(port, () => {
  console.log(`🚀 Backend SIMULADO en http://localhost:${port}`);
  console.log(`📊 Health: http://localhost:${port}/health`);
});