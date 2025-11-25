const functions = require('@google-cloud/functions-framework');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const cors = require('cors');

// Configurar CORS
const corsMiddleware = cors({
  origin: true, // Permite cualquier origen en desarrollo
  methods: ['POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
});

// Inicializar Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Registrar la función HTTP para Google Cloud Functions
functions.http('analyzeFile', async (req, res) => {
  // Manejar CORS primero
  corsMiddleware(req, res, async () => {
    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Método no permitido' });
    }

    try {
      const { fileContent, fileName } = req.body;

      if (!fileContent) {
        return res.status(400).json({ error: 'No se proporcionó contenido del archivo' });
      }

      console.log(`Procesando archivo: ${fileName}`);
      console.log(`Longitud del contenido: ${fileContent.length} caracteres`);

      // Llamar a Gemini AI para analizar el contenido
      const analysisResult = await analyzeWithGemini(fileContent);
      
      console.log(`Análisis completado. Registros procesados: ${analysisResult.length}`);
      
      res.status(200).json(analysisResult);
      
    } catch (error) {
      console.error('Error en el análisis:', error);
      res.status(500).json({ 
        error: 'Error interno del servidor',
        details: error.message 
      });
    }
  });
});

async function analyzeWithGemini(fileContent) {
  try {
    const model = genAI.getGenerativeModel({ 
      model: "gemini-1.5-flash",
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      }
    });

    const prompt = `Eres un experto en análisis de costes de materias primas. Tu tarea es analizar el texto tabular proporcionado (que es el contenido de un archivo Excel o CSV) e identificar las columnas claves. Normaliza la información de cada registro en el formato JSON especificado.

INSTRUCCIONES CRÍTICAS:
1. Analiza el texto y encuentra las columnas: fecha, descripción del material, proveedor, precio unitario, cantidad
2. Si no encuentras una columna, usa un valor vacío o cero
3. Las fechas deben convertirse a formato YYYY-MM-DD
4. Los precios deben ser números (sin símbolos de moneda, solo números)
5. Las cantidades deben ser números
6. Devuelve SOLO el JSON array, sin texto adicional, sin markdown, sin explicaciones

TEXTO DEL ARCHIVO A ANALIZAR:
${fileContent.substring(0, 30000)}  // Limitar tamaño para no exceder límites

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

    console.log('Enviando prompt a Gemini AI...');
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    
    console.log('Respuesta recibida de Gemini:', text.substring(0, 200) + '...');
    
    // Limpiar la respuesta (Gemini a veces añade markdown)
    const cleanedText = text.replace(/```json\n?|\n?```/g, '').trim();
    
    try {
      const parsedData = JSON.parse(cleanedText);
      
      // Validar que sea un array
      if (!Array.isArray(parsedData)) {
        throw new Error('La respuesta no es un array JSON válido');
      }
      
      // Validar y limpiar cada objeto del array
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
      console.error('Error parseando JSON de Gemini:', cleanedText);
      throw new Error('La IA devolvió un formato inválido: ' + parseError.message);
    }
    
  } catch (error) {
    console.error('Error llamando a Gemini:', error);
    throw new Error(`Error en el análisis de IA: ${error.message}`);
  }
}

// Servidor de desarrollo local
if (process.env.NODE_ENV === 'development' || process.env.LOCAL_DEV) {
  const express = require('express');
  const app = express();
  const port = process.env.PORT || 8080;

  // Middleware
  app.use(express.json({ limit: '10mb' }));
  
  // Ruta de health check
  app.get('/health', (req, res) => {
    res.status(200).json({ 
      status: 'OK', 
      message: 'Servidor de análisis funcionando',
      timestamp: new Date().toISOString()
    });
  });
  
  // Ruta principal de análisis
  app.post('/api/analyze', async (req, res) => {
    console.log('📨 Petición recibida en /api/analyze');
    
    const fakeReq = { 
      method: 'POST', 
      body: req.body,
      headers: req.headers
    };
    
    const fakeRes = {
      status: (code) => ({
        json: (data) => res.status(code).json(data),
        send: (data) => res.status(code).send(data)
      })
    };
    
    await functions.http('analyzeFile', fakeReq, fakeRes);
  });

  // Manejar rutas no encontradas
  app.use('*', (req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
  });

  // Iniciar servidor
  app.listen(port, () => {
    console.log(`🚀 Servidor backend ejecutándose en http://localhost:${port}`);
    console.log(`📊 Health check disponible en http://localhost:${port}/health`);
    console.log(`🔍 Endpoint de análisis: http://localhost:${port}/api/analyze`);
  });
}

module.exports = { analyzeWithGemini };