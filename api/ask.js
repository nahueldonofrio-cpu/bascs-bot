// ============================================================
// Función serverless para Vercel — versión sin PHP/Hostinger.
// Hace lo mismo que ask.php: recibe la pregunta + fragmentos de
// manual desde el navegador, y le pide a Google Gemini que redacte
// la respuesta usando SOLO esa información.
//
// LA API KEY NO VA EN ESTE ARCHIVO. Se carga como variable de
// entorno en el panel de Vercel (Settings → Environment Variables →
// GEMINI_API_KEY). Así nunca queda expuesta en ningún archivo.
// ============================================================

const GEMINI_MODEL = 'gemini-flash-latest';

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'Falta configurar GEMINI_API_KEY en las variables de entorno de Vercel.' });
    return;
  }

  const { question, context } = req.body || {};
  const q = typeof question === 'string' ? question.trim().slice(0, 500) : '';
  const chunks = Array.isArray(context) ? context.slice(0, 3) : [];

  if (!q) {
    res.status(400).json({ error: 'Falta la pregunta' });
    return;
  }

  const contextText = chunks
    .map((c) => {
      const heading = c.heading || '';
      const docTitle = c.docTitle || '';
      const page = c.page || '';
      const text = (c.text || '').slice(0, 1200);
      return `### Manual: ${docTitle} — Sección: ${heading} (pág. ${page})\n${text}\n`;
    })
    .join('\n');

  if (!contextText.trim()) {
    res.status(400).json({ error: 'Sin contexto de manuales para responder' });
    return;
  }

  const systemPrompt =
    'Sos el asistente de ayuda de BAS CS (sistema ERP) para Conte Grand S.A. ' +
    'Respondé la pregunta del usuario en español rioplatense, de forma clara, breve (máximo 4-5 oraciones) y natural — ' +
    'como si se lo explicaras a un compañero de trabajo, no copiando el manual textual.\n\n' +
    'Reglas estrictas:\n' +
    '1. Usá EXCLUSIVAMENTE la información del CONTEXTO de abajo. No inventes botones, pasos ni funcionalidades que no estén ahí.\n' +
    '2. Si el contexto no tiene relación real con la pregunta, respondé EXACTAMENTE: "No encontré información sobre eso en los manuales cargados." y nada más.\n' +
    '3. Si respondés usando el contexto, terminá SIEMPRE citando la fuente entre paréntesis, por ejemplo: (Fuente: Manual de Ventas y Distribución, pág. 12).\n' +
    '4. No uses markdown, asteriscos ni títulos — texto plano, con un salto de línea doble entre párrafos si hace falta más de uno.\n\n' +
    'CONTEXTO:\n' + contextText;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: q }] }],
        generationConfig: { maxOutputTokens: 500, temperature: 0.3 },
      }),
    });

    const data = await geminiRes.json();

    if (!geminiRes.ok) {
      res.status(geminiRes.status).json({ error: data?.error?.message || 'Error desconocido de la API de Gemini' });
      return;
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const answer = parts.map((p) => p.text || '').join('').trim();

    if (!answer) {
      const finishReason = data?.candidates?.[0]?.finishReason || '';
      res.status(502).json({ error: `Respuesta vacía de Gemini${finishReason ? ' (motivo: ' + finishReason + ')' : ''}` });
      return;
    }

    res.status(200).json({ answer });
  } catch (err) {
    res.status(502).json({ error: 'No se pudo contactar a la API de Gemini: ' + err.message });
  }
}
