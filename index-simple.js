const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const cors = require('cors');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 8080;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

console.log('🔑 API Key:', process.env.GEMINI_API_KEY ? 'CONFIGURADA' : 'NO CONFIGURADA');

// ✅ SISTEMA DE LÍMITES BÁSICO
const pricingPlans = {
  free: {
    name: 'Gratuito',
    maxRecordsPerFile: 100,
    maxFileSize: 100000, // 100KB
    features: ['Análisis básico', 'Hasta 100 registros']
  },
  autonomo: {
    name: 'Autónomo', 
    maxRecordsPerFile: 500,
    maxFileSize: 500000, // 500KB
    features: ['Análisis completo', 'Hasta 500 registros', 'Export Excel']
  },
  pyme: {
    name: 'PYME',
    maxRecordsPerFile: 2000,
    maxFileSize: 2000000, // 2MB
    features: ['Análisis avanzado', 'Hasta 2,000 registros', 'API básica']
  }
};

// ✅ MIDDLEWARE de límites
const validateLimits = (req, res, next) => {
  const { fileContent, plan = 'free' } = req.body;
  
  const userPlan = pricingPlans[plan] || pricingPlans.free;
  
  // Calcular registros aproximados
  const recordCount = fileContent ? fileContent.split('\n').length - 1 : 0;
  
  console.log(`📊 Validando límites: Plan ${userPlan.name}, Registros: ${recordCount}`);
  
  if (recordCount > userPlan.maxRecordsPerFile) {
    return res.status(402).json({
      error: 'Límite de plan excedido',
      message: `Plan ${userPlan.name} permite máximo ${userPlan.maxRecordsPerFile} registros`,
      currentRecords: recordCount,
      maxRecords: userPlan.maxRecordsPerFile,
      upgradeRequired: true,
      availablePlans: {
        autonomo: pricingPlans.autonomo,
        pyme: pricingPlans.pyme
      }
    });
  }
  
  if (fileContent && fileContent.length > userPlan.maxFileSize) {
    return res.status(402).json({
      error: 'Archivo demasiado grande',
      message: `Plan ${userPlan.name} permite máximo ${userPlan.maxFileSize / 1000}KB`,
      currentSize: fileContent.length,
      maxSize: userPlan.maxFileSize
    });
  }
  
  req.userPlan = userPlan;
  next();
};

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Servidor funcionando',
    hasApiKey: !!process.env.GEMINI_API_KEY,
    plans: Object.keys(pricingPlans)
  });
});

// ✅ Endpoint MEJORADO con límites
app.post('/api/analyze', validateLimits, async (req, res) => {
  console.log('📨 Petición RECIBIDA en /api/analyze');
  console.log('📁 Archivo:', req.body.fileName);
  console.log('💼 Plan:', req.userPlan.name);
  
  try {
    const { fileContent, fileName } = req.body;

    if (!fileContent) {
      return res.status(400).json({ error: 'No hay contenido' });
    }

    console.log('🔍 Contenido recibido, longitud:', fileContent.length, 'caracteres');
    console.log('📊 Registros aproximados:', fileContent.split('\n').length - 1);
    
    // ✅ OPTIMIZAR: Limitar contenido según plan
    let optimizedContent = fileContent;
    if (req.userPlan.name === 'Gratuito') {
      // Para free, limitar a primeros 5000 caracteres
      optimizedContent = fileContent.substring(0, 5000);
      console.log('🔄 Contenido optimizado para plan gratuito');
    }

    console.log('🤖 INICIANDO GEMINI AI...');
    
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.0-flash",
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      }
    });

    const prompt = `Eres un analista de datos. Procesa este archivo CSV y extrae: fecha (YYYY-MM-DD), descripcion_material, proveedor, precio_unitario (solo número), cantidad (número).

INSTRUCCIONES:
- IGNORA filas vacías, totales, encabezados repetidos
- Si no encuentras datos, usa valores por defecto
- Fechas en YYYY-MM-DD, precios solo números

CONTENIDO:
${optimizedContent}

Devuelve SOLO JSON array:
[{"fecha":"2024-01-15","descripcion_material":"Ejemplo","proveedor":"Proveedor","precio_unitario":100,"cantidad":1}]`;

    console.log('📤 Enviando a Gemini...');
    const startTime = Date.now();
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    const endTime = Date.now();
    
    console.log(`✅ Gemini respondió en ${endTime - startTime}ms`);
    
    const cleanedText = text.replace(/```json\n?|\n?```/g, '').trim();
    const parsedData = JSON.parse(cleanedText);
    
    console.log(`🎉 ${parsedData.length} registros procesados (Plan: ${req.userPlan.name})`);
    
    // ✅ INCLUIR INFO DEL PLAN en la respuesta
    res.json({
      data: parsedData,
      planInfo: {
        name: req.userPlan.name,
        maxRecords: req.userPlan.maxRecordsPerFile,
        currentRecords: parsedData.length,
        upgradeRequired: parsedData.length >= req.userPlan.maxRecordsPerFile * 0.8 // 80% del límite
      }
    });
    
  } catch (error) {
    console.error('💥 ERROR:', error.message);
    res.status(500).json({ 
      error: 'Error en el análisis',
      details: error.message
    });
  }
});

// ✅ Nuevo endpoint para obtener planes
app.get('/api/plans', (req, res) => {
  res.json({
    plans: pricingPlans,
    message: 'Planes disponibles'
  });
});

app.listen(port, () => {
  console.log('='.repeat(60));
  console.log('🚀 Servidor con LÍMITES en http://localhost:' + port);
  console.log('🔧 Health:  http://localhost:' + port + '/health');
  console.log('📊 Plans:   http://localhost:' + port + '/api/plans');
  console.log('💼 Planes configurados:', Object.keys(pricingPlans));
  console.log('='.repeat(60));
});