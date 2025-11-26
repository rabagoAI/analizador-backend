const functions = require('@google-cloud/functions-framework');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const cors = require('cors');
require('dotenv').config();

// Configurar CORS
const corsMiddleware = cors({
  origin: true,
  methods: ['POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
});

// Inicializar Gemini AI con diagnóstico
console.log('🔧 Inicializando Gemini AI...');
console.log('🔑 API Key presente:', !!process.env.GEMINI_API_KEY);
console.log('🔑 Key inicia con:', process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.substring(0, 10) + '...' : 'NO HAY KEY');

let genAI;
try {
  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  console.log('✅ Gemini AI inicializado correctamente');
} catch (error) {
  console.error('❌ Error inicializando Gemini:', error.message);
  genAI = null;
}

// Registrar la función HTTP
functions.http('analyzeFile', async (req, res) => {
  console.log('📨 Petición HTTP recibida');
  
  corsMiddleware(req, res, async () => {
    if (req.method === 'OPTIONS') {
      console.log('🔧 Respondiendo a preflight OPTIONS');
      return res.status(204).send('');
    }

    if (req.method !== 'POST') {
      console.log('❌ Método no permitido:', req.method);
      return res.status(405).json({ error: 'Método no permitido' });
    }

    try {
      const { fileContent, fileName, fileType } = req.body;
      console.log('📁 Datos recibidos:', {
        fileName: fileName,
        fileType: fileType,
        contentLength: fileContent ? fileContent.length : 0,
        hasContent: !!fileContent
      });

      if (!fileContent) {
        console.log('❌ No se proporcionó contenido del archivo');
        return res.status(400).json({ error: 'No se proporcionó contenido del archivo' });
      }

      if (!genAI) {
        console.log('❌ Gemini AI no está inicializado');
        return res.status(500).json({ error: 'Error de configuración del servidor' });
      }

      console.log('🔄 Iniciando análisis con Gemini...');
      const analysisResult = await analyzeWithGemini(fileContent);
      console.log('✅ Análisis completado. Registros:', analysisResult.length);
      
      res.status(200).json(analysisResult);
      
    } catch (error) {
      console.error('💥 ERROR en el análisis:', error.message);
      console.error('📋 Stack:', error.stack);
      res.status(500).json({ 
        error: 'Error interno del servidor',
        details: error.message,
        stage: 'analysis_failed'
      });
    }
  });
});

async function analyzeWithGemini(fileContent) {
  console.log('🔍 Iniciando analyzeWithGemini...');
  
  if (!genAI) {
    throw new Error('Gemini AI no está inicializado');
  }

  try {
    console.log('🤖 Probando modelos disponibles...');
    
    // Probar diferentes modelos
    const modelsToTry = [
      'gemini-2.0-flash',
      'gemini-1.5-flash', 
      'gemini-pro'
    ];

    let lastError = null;
    
    for (const modelName of modelsToTry) {
      try {
        console.log(`🔄 Probando modelo: ${modelName}`);
        
        const model = genAI.getGenerativeModel({ 
          model: modelName,
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          }
        });

        // Primero probar con un prompt simple
        console.log(`📤 Enviando prueba a ${modelName}...`);
        const testPrompt = "Responde solo con la palabra 'OK'";
        const startTime = Date.now();
        
        const result = await model.generateContent(testPrompt);
        const response = await result.response;
        const text = response.text();
        const endTime = Date.now();
        
        console.log(`✅ ${modelName} respondió en ${endTime - startTime}ms:`, text);
        
        // Si la prueba funciona, usar el modelo para el análisis real
        console.log(`🔄 Usando ${modelName} para análisis real...`);
        
        const realPrompt = `Eres un experto en análisis de costes de materias primas. Tu tarea es analizar el texto tabular proporcionado (que es el contenido de un archivo Excel o CSV) e identificar las columnas claves. Normaliza la información de cada registro en el formato JSON especificado.

INSTRUCCIONES CRÍTICAS:
1. Analiza el texto y encuentra las columnas: fecha, descripción del material, proveedor, precio unitario, cantidad
2. Si no encuentras una columna, usa un valor vacío o cero
3. Las fechas deben convertirse a formato YYYY-MM-DD
4. Los precios deben ser números (sin símbolos de moneda, solo números)
5. Las cantidades deben ser números
6. Devuelve SOLO el JSON array, sin texto adicional, sin markdown, sin explicaciones

TEXTO DEL ARCHIVO A ANALIZAR:
${fileContent.substring(0, 10000)}  // Limitar para prueba

FORMATO DE SALIDA REQUERIDO (JSON array):
[
  {
    "fecha": "YYYY-MM-DD",
    "descripcion_material": "string",
    "proveedor": "string",
    "precio_unitario": number,
    "cantidad": number
  }
]`;

        console.log(`📤 Enviando análisis real a ${modelName}...`);
        const realStartTime = Date.now();
        const realResult = await model.generateContent(realPrompt);
        const realResponse = await realResult.response;
        const realText = realResponse.text();
        const realEndTime = Date.now();
        
        console.log(`✅ ${modelName} análisis completado en ${realEndTime - realStartTime}ms`);
        console.log(`📄 Respuesta cruda:`, realText.substring(0, 200) + '...');
        
        // Limpiar la respuesta
        const cleanedText = realText.replace(/```json\n?|\n?```/g, '').trim();
        
        try {
          const parsedData = JSON.parse(cleanedText);
          
          if (!Array.isArray(parsedData)) {
            throw new Error('La respuesta no es un array JSON válido');
          }
          
          console.log(`✅ ${modelName} devolvió ${parsedData.length} registros`);
          
          const validatedData = parsedData.map(item => {
            return {
              fecha: item.fecha || '0000-00-00',
              descripcion_material: item.descripcion_material || 'Sin descripción',
              proveedor: item.proveedor || '',
              precio_unitario: typeof item.precio_unitario === 'number' ? item.precio_unitario : 0,
              cantidad: typeof item.cantidad === 'number' ? item.cantidad : 1
            };
          });
          
          return validatedData;
          
        } catch (parseError) {
          console.error(`❌ Error parseando JSON de ${modelName}:`, parseError.message);
          console.error('📄 Texto que falló:', cleanedText.substring(0, 300));
          lastError = new Error(`Modelo ${modelName} devolvió formato inválido: ${parseError.message}`);
          continue; // Probar siguiente modelo
        }
        
      } catch (modelError) {
        console.error(`❌ Error con modelo ${modelName}:`, modelError.message);
        lastError = modelError;
        continue; // Probar siguiente modelo
      }
    }
    
    // Si llegamos aquí, todos los modelos fallaron
    console.error('💥 Todos los modelos fallaron');
    throw lastError || new Error('Todos los modelos de Gemini fallaron');
    
  } catch (error) {
    console.error('💥 Error crítico en analyzeWithGemini:', error.message);
    console.error('📋 Stack completo:', error.stack);
    throw new Error(`Error en el análisis de IA: ${error.message}`);
  }
}

// Servidor Express para desarrollo local
const express = require('express');
const app = express();
const port = process.env.PORT || 8080;

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(cors());

// Ruta de health check extendida
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'OK', 
    message: 'Servidor de análisis funcionando',
    timestamp: new Date().toISOString(),
    hasApiKey: !!process.env.GEMINI_API_KEY,
    apiKeyPreview: process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.substring(0, 10) + '...' : 'NO HAY KEY',
    geminiInitialized: !!genAI
  });
});

// Ruta principal de análisis
app.post('/api/analyze', async (req, res) => {
  console.log('🎯 Petición recibida en /api/analyze');
  
  const fakeReq = { 
    method: 'POST', 
    body: req.body,
    headers: req.headers
  };
  
  const fakeRes = {
    status: (code) => ({
      json: (data) => {
        console.log(`📤 Enviando respuesta al frontend, código: ${code}`);
        return res.status(code).json(data);
      },
      send: (data) => {
        console.log(`📤 Enviando respuesta al frontend, código: ${code}`);
        return res.status(code).send(data);
      }
    })
  };
  
  await functions.http('analyzeFile', fakeReq, fakeRes);
});

// Manejar rutas no encontradas
app.use('*', (req, res) => {
  console.log('❌ Ruta no encontrada:', req.originalUrl);
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Iniciar servidor
app.listen(port, () => {
  console.log('='.repeat(50));
  console.log('🚀 Servidor backend EJECUTÁNDOSE');
  console.log('='.repeat(50));
  console.log(`📍 URL: http://localhost:${port}`);
  console.log(`🔧 Health: http://localhost:${port}/health`);
  console.log(`📊 Analyze: http://localhost:${port}/api/analyze`);
  console.log(`🔑 API Key: ${process.env.GEMINI_API_KEY ? 'CONFIGURADA' : 'NO CONFIGURADA'}`);
  console.log(`🔑 Key preview: ${process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.substring(0, 10) + '...' : 'N/A'}`);
  console.log('='.repeat(50));
});