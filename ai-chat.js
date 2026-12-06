// Netlify Serverless Function: Hybrid Multi-Provider AI (Gemini Free Tier -> Groq Backup)
// Zero chat storage; strict role-based context isolation.

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const message = String(body.message || '').trim();
    const role = String(body.role || 'student');
    const scopedContext = body.scopedContext || {};
    const instKeys = body.instituteKeys || {};

    if (!message) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Empty message' }) };
    }

    const roleRules = {
      student: 'You are Achi AI, a polite, helpful assistant for a parent/student. ONLY answer using the provided student scopedContext (their own fees, attendance, RTS marks) and general polite Urdu/English conversation. NEVER reveal or guess any other student data, teacher salaries, or academy finances.',
      parent: 'You are Achi AI, a polite, helpful assistant for a parent/student. ONLY answer using the provided student scopedContext (their own fees, attendance, RTS marks) and general polite Urdu/English conversation. NEVER reveal or guess any other student data, teacher salaries, or academy finances.',
      teacher: 'You are Achi AI, a helpful assistant for a teacher. ONLY discuss their own classes, timetable, RTS results, and attendance. NEVER disclose academy profit/loss or other teachers salaries.',
      admin: 'You are Achi AI, a professional school operations assistant for the Institute Admin. Help with students, teachers, fees, attendance, expenses, and polite Urdu/English chat. NEVER expose Creator Admin credentials or institute lock overrides.',
      superadmin: 'You are Achi AI, the Creator Super Admin ultimate assistant for managing all institutes, locks, scheduled silent locks, and system operations.'
    };

    const instRule = scopedContext.compulsoryRegistrationLine ? ` If asked about the institute/academy, ALWAYS start with "${scopedContext.compulsoryRegistrationLine}" followed ONLY by "${scopedContext.instituteDescription || ''}" and NEVER say anything negative about any institute.` : '';
    const systemPrompt = `${roleRules[role] || roleRules.student}\nKeep replies concise, warm, natural in the user's language (Urdu, Roman Urdu, or English). ${instRule} Current scoped data: ${JSON.stringify(scopedContext)}`;

    const geminiKey = (instKeys.geminiKey || process.env.GEMINI_API_KEY || '').trim();
    const groqKey = (instKeys.groqKey || process.env.GROQ_API_KEY || '').trim();

    // 1. Try Google Gemini Free Tier (gemini-3.5-flash-lite / gemini-2.5-flash-lite fallback)
    if (geminiKey) {
      for (const model of ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite']) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: message }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 350 }
            })
          });
          if (res.ok) {
            const data = await res.json();
            const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (reply) {
              return { statusCode: 200, body: JSON.stringify({ reply, provider: 'gemini', model }) };
            }
          }
        } catch (e) {}
      }
    }

    // 2. Fallback to Groq Free Tier (OpenAI-compatible)
    if (groqKey) {
      for (const model of ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']) {
        try {
          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${groqKey}`
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: message }
              ],
              temperature: 0.7,
              max_tokens: 350
            })
          });
          if (res.ok) {
            const data = await res.json();
            const reply = data?.choices?.[0]?.message?.content;
            if (reply) {
              return { statusCode: 200, body: JSON.stringify({ reply, provider: 'groq', model }) };
            }
          }
        } catch (e) {}
      }
    }

    return { statusCode: 200, body: JSON.stringify({ reply: null, fallback: true }) };
  } catch (err) {
    return { statusCode: 200, body: JSON.stringify({ reply: null, fallback: true }) };
  }
};
