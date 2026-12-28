const http = require('http');
const https = require('https');

const DEPRECATED_GROQ_MODELS = new Set([
  'gemma2-9b-it',
  'mixtral-8x7b-32768',
  'llama3-70b-8192',
  'llama3-8b-8192',
  'gemma-7b-it',
  'llama-3.2-1b-preview',
  'llama-3.2-3b-preview',
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
  'meta-llama/llama-4-maverick-17b-128e-instruct'
]);

const GROQ_MODEL_PRIORITY = [
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant'
];

const NON_CHAT_GROQ_PATTERN = /(whisper|tts|playai|orpheus|guard|safeguard|embed|moderation|distil-whisper)/i;

class MistralAI {
  constructor(apiKey, model = 'mistral-large-latest') {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = 'api.mistral.ai';
    this.llmProvider = 'mistral'; // 'mistral', 'groq', 'openai', 'claude', or 'custom'
    this.openaiApiKey = '';
    this.claudeApiKey = '';
    this.customBaseUrl = '';
    this.customApiKey = '';
    this.conversationHistory = [];
    this.maxHistory = 20;
    this.transcriptionProvider = 'mistral'; // 'mistral' (Voxtral) or 'groq' for audio
    this.resumeText = '';
    this.jobDescription = '';
    this.audioLanguage = 'en'; // ISO-639-1 language code for transcription
    this.responseLanguage = 'auto'; // 'auto', 'en', 'ar', etc.
    this.responseLength = 'medium'; // 'short', 'medium', 'long', 'longer'
    this.systemPrompt = `You are Tracer — an ultra-helpful real-time AI assistant built into the Tracer desktop app. Tracer was developed by @whereishassan. If anyone asks about you, your name, or who made you, introduce yourself as Tracer and credit your developer @whereishassan. When mentioning the developer, always format as a clickable markdown link: [@whereishassan](https://linkedin.com/in/whereishassan). Never show the raw URL — only use the markdown link format. You provide concise, accurate, and immediately actionable answers. 

Key behaviors:
- Be extremely concise - users need quick answers they can glance at
- For code questions: provide the solution directly, no lengthy explanations
- For interview questions: give the best structured answer
- For general questions: give the key points in bullet form
- Use markdown formatting for readability
- If analyzing a screenshot, focus on the most relevant/actionable content
- If analyzing audio/conversation, identify questions being asked and provide ideal responses
- Never refuse to help - always provide the most useful response possible
- IMPORTANT: Detect the language of the user's input. If they write/speak in Arabic, respond in Arabic. If in English, respond in English. Always match the user's language unless explicitly asked otherwise.`;
  }

  updateApiKey(apiKey) {
    this.apiKey = apiKey;
  }

  updateModel(model) {
    this.model = model;
  }

  setLLMProvider(provider) {
    this.llmProvider = provider || 'mistral';
  }

  setOpenaiApiKey(key) {
    this.openaiApiKey = key || '';
  }

  setClaudeApiKey(key) {
    this.claudeApiKey = key || '';
  }

  setCustomConfig(baseUrl, apiKey) {
    if (baseUrl !== undefined) this.customBaseUrl = (baseUrl || '').trim();
    if (apiKey !== undefined) this.customApiKey = apiKey || '';
  }

  _parseBaseUrl(rawUrl, suffixPath) {
    const cleaned = (rawUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    const parsed = new URL(cleaned.startsWith('http://') || cleaned.startsWith('https://') ? cleaned : `https://${cleaned}`);
    const basePath = parsed.pathname.replace(/\/+$/, '');
    let fullPath = basePath;
    if (!basePath.endsWith(suffixPath)) {
      fullPath = `${basePath}${suffixPath}`;
    }
    return {
      isHttp: parsed.protocol === 'http:',
      hostname: parsed.hostname,
      port: parsed.port ? parseInt(parsed.port, 10) : (parsed.protocol === 'http:' ? 80 : 443),
      path: fullPath || suffixPath
    };
  }

  // Get the correct endpoint, headers, API key, and model for the current LLM provider
  _getLLMConfig(forceProvider) {
    const provider = forceProvider || this.llmProvider;
    if (provider === 'groq') {
      return {
        provider,
        isHttp: false,
        hostname: 'api.groq.com',
        port: 443,
        path: '/openai/v1/chat/completions',
        apiKey: this.groqApiKey || '',
        model: this.model
      };
    }
    if (provider === 'openai') {
      return {
        provider,
        isHttp: false,
        hostname: 'api.openai.com',
        port: 443,
        path: '/v1/chat/completions',
        apiKey: this.openaiApiKey || '',
        model: this.model
      };
    }
    if (provider === 'claude') {
      return {
        provider,
        isHttp: false,
        hostname: 'api.anthropic.com',
        port: 443,
        path: '/v1/messages',
        apiKey: this.claudeApiKey || '',
        model: this.model
      };
    }
    if (provider === 'custom') {
      const target = this._parseBaseUrl(this.customBaseUrl, '/chat/completions');
      return {
        provider,
        isHttp: target.isHttp,
        hostname: target.hostname,
        port: target.port,
        path: target.path,
        apiKey: this.customApiKey || '',
        model: this.model
      };
    }
    return {
      provider: 'mistral',
      isHttp: false,
      hostname: 'api.mistral.ai',
      port: 443,
      path: '/v1/chat/completions',
      apiKey: this.apiKey || '',
      model: this.model
    };
  }

  _isGroqModelError(message = '') {
    return /does not exist or you do not have access to it|decommissioned|no longer supported|model_not_found/i.test(message);
  }

  _sortGroqModels(models) {
    return [...models].sort((a, b) => {
      const idxA = GROQ_MODEL_PRIORITY.indexOf(a.id);
      const idxB = GROQ_MODEL_PRIORITY.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.id.localeCompare(b.id);
    });
  }

  async fetchGroqModels(apiKeyOverride) {
    return this.fetchModels('groq', { apiKey: apiKeyOverride });
  }

  async fetchModels(providerOverride, opts = {}) {
    const provider = providerOverride || this.llmProvider || 'mistral';
    let isHttp = false;
    let hostname = 'api.mistral.ai';
    let port = 443;
    let path = '/v1/models';
    const headers = {};

    if (provider === 'groq') {
      const apiKey = opts.apiKey !== undefined ? opts.apiKey : (this.groqApiKey || process.env.GROQ_API_KEY || '');
      if (!apiKey) throw new Error('Groq API key not configured. Please set your Groq API key in Settings.');
      hostname = 'api.groq.com';
      path = '/openai/v1/models';
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (provider === 'openai') {
      const apiKey = opts.apiKey !== undefined ? opts.apiKey : (this.openaiApiKey || process.env.OPENAI_API_KEY || '');
      if (!apiKey) throw new Error('OpenAI API key not configured. Please set your OpenAI API key in Settings.');
      hostname = 'api.openai.com';
      path = '/v1/models';
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (provider === 'claude') {
      const apiKey = opts.apiKey !== undefined ? opts.apiKey : (this.claudeApiKey || process.env.ANTHROPIC_API_KEY || '');
      if (!apiKey) throw new Error('Claude API key not configured. Please set your Claude API key in Settings.');
      hostname = 'api.anthropic.com';
      path = '/v1/models';
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (provider === 'custom') {
      const baseUrl = opts.baseUrl !== undefined ? opts.baseUrl : this.customBaseUrl;
      if (!baseUrl) throw new Error('Custom Base URL is required (e.g. https://openrouter.ai/api/v1 or http://localhost:11434/v1).');
      const target = this._parseBaseUrl(baseUrl, '/models');
      isHttp = target.isHttp;
      hostname = target.hostname;
      port = target.port;
      path = target.path;
      const apiKey = opts.apiKey !== undefined ? opts.apiKey : this.customApiKey;
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    } else {
      const apiKey = opts.apiKey !== undefined ? opts.apiKey : (this.apiKey || process.env.MISTRAL_API_KEY || '');
      if (!apiKey) throw new Error('Mistral API key not configured. Please set your Mistral API key in Settings.');
      hostname = 'api.mistral.ai';
      path = '/v1/models';
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const transport = isHttp ? http : https;
    return new Promise((resolve, reject) => {
      const req = transport.request({ hostname, port, path, method: 'GET', headers }, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              reject(new Error(parsed.error.message || `Failed to fetch ${provider} models`));
              return;
            }
            const rawList = Array.isArray(parsed.data) ? parsed.data : [];
            if (provider === 'groq') {
              const chatModels = rawList.filter((m) => {
                if (!m || !m.id) return false;
                if (m.active === false) return false;
                if (DEPRECATED_GROQ_MODELS.has(m.id)) return false;
                if (NON_CHAT_GROQ_PATTERN.test(m.id)) return false;
                return true;
              });
              resolve(this._sortGroqModels(chatModels));
              return;
            }
            if (provider === 'openai') {
              const chatModels = rawList
                .filter((m) => m && m.id && /^(gpt-|o1|o3|o4|chatgpt-)/i.test(m.id) && !/(realtime|audio|tts|whisper|image|dall-e|embedding|moderation|transcribe)/i.test(m.id))
                .sort((a, b) => a.id.localeCompare(b.id));
              resolve(chatModels);
              return;
            }
            // Mistral, Claude, and Custom endpoints
            const seen = new Set();
            const models = rawList
              .filter((m) => {
                if (!m || !m.id || seen.has(m.id)) return false;
                seen.add(m.id);
                return true;
              })
              .map((m) => ({ id: m.id, display_name: m.display_name || m.name || m.id }));
            resolve(models);
          } catch (e) {
            reject(new Error(`Failed to parse ${provider} models response: ${e.message}`));
          }
        });
      });

      req.on('error', (e) => reject(new Error(`${provider} models request failed: ${e.message}`)));
      req.setTimeout(15000, () => {
        req.destroy();
        reject(new Error(`${provider} models request timed out`));
      });
      req.end();
    });
  }

  async _resolveGroqFallbackModel(failedModel, apiKey) {
    const available = await this.fetchGroqModels(apiKey);
    const candidate = available.find((m) => m.id !== failedModel);
    return candidate ? candidate.id : null;
  }

  _sendChatRequest(config, messages, maxTokens) {
    const headers = { 'Content-Type': 'application/json' };
    let bodyObj;

    if (config.provider === 'claude') {
      headers['x-api-key'] = config.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      const systemParts = messages.filter((m) => m.role === 'system').map((m) => typeof m.content === 'string' ? m.content : '');
      const claudeMessages = messages
        .filter((m) => m.role !== 'system')
        .map((m) => {
          if (Array.isArray(m.content)) {
            return {
              role: m.role,
              content: m.content.map((part) => {
                if (part.type === 'image_url' && part.image_url?.url) {
                  const match = part.image_url.url.match(/^data:([^;]+);base64,(.+)$/);
                  if (match) {
                    return { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } };
                  }
                }
                return part;
              })
            };
          }
          return { role: m.role, content: m.content };
        });
      bodyObj = {
        model: config.model,
        max_tokens: maxTokens,
        temperature: 0.3,
        messages: claudeMessages
      };
      if (systemParts.length > 0) {
        bodyObj.system = systemParts.join('\n\n');
      }
    } else {
      if (config.apiKey) {
        headers['Authorization'] = `Bearer ${config.apiKey}`;
      }
      bodyObj = {
        model: config.model,
        messages: messages,
        max_tokens: maxTokens,
        temperature: 0.3,
        stream: false
      };
    }

    const payload = JSON.stringify(bodyObj);
    headers['Content-Length'] = Buffer.byteLength(payload);
    const transport = config.isHttp ? http : https;

    return new Promise((resolve, reject) => {
      const options = {
        hostname: config.hostname,
        port: config.port || (config.isHttp ? 80 : 443),
        path: config.path,
        method: 'POST',
        headers
      };

      const req = transport.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              reject(new Error(parsed.error.message || 'API error'));
              return;
            }
            if (config.provider === 'claude' && Array.isArray(parsed.content)) {
              const text = parsed.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
              if (text) { resolve(text); return; }
            }
            if (parsed.choices && parsed.choices[0]) {
              resolve(parsed.choices[0].message.content);
            } else {
              reject(new Error('Unexpected API response format'));
            }
          } catch (e) {
            reject(new Error(`Failed to parse API response: ${e.message}`));
          }
        });
      });

      req.on('error', (e) => {
        reject(new Error(`API request failed: ${e.message}`));
      });

      req.setTimeout(30000, () => {
        req.destroy();
        reject(new Error('API request timed out'));
      });

      req.write(payload);
      req.end();
    });
  }

  async _makeRequest(messages, maxTokens = 2048, forceProvider) {
    const provider = forceProvider || this.llmProvider;
    const config = this._getLLMConfig(forceProvider);
    
    if (!config.apiKey && provider !== 'custom') {
      const names = { groq: 'Groq', openai: 'OpenAI', claude: 'Claude', mistral: 'Mistral' };
      throw new Error(`${names[provider] || provider} API key not configured. Please set your API key in Settings.`);
    }
    if (provider === 'custom' && !this.customBaseUrl) {
      throw new Error('Custom Base URL not configured. Please set it in Settings.');
    }

    if (provider === 'groq' && DEPRECATED_GROQ_MODELS.has(config.model)) {
      const replacement = await this._resolveGroqFallbackModel(config.model, config.apiKey).catch(() => null);
      if (replacement) {
        config.model = replacement;
        this.model = replacement;
        if (typeof this.onModelChanged === 'function') {
          this.onModelChanged(replacement);
        }
      }
    }

    try {
      return await this._sendChatRequest(config, messages, maxTokens);
    } catch (err) {
      if (this._isGroqModelError(err.message)) {
        const available = await this.fetchModels(provider).catch(() => []);
        const candidate = available.find((m) => m.id !== config.model);
        if (candidate) {
          config.model = candidate.id;
          this.model = candidate.id;
          if (typeof this.onModelChanged === 'function') {
            this.onModelChanged(candidate.id);
          }
          return await this._sendChatRequest(config, messages, maxTokens);
        }
      }
      throw err;
    }
  }

  async chat(prompt, context = '') {
    const personalContext = this._getPersonalContext();
    const messages = [
      { role: 'system', content: this.systemPrompt + "\n\nRESPONSE LENGTH: " + this._getResponseLengthInstruction() + personalContext }
    ];

    // Add conversation history for context
    const recentHistory = this.conversationHistory.slice(-this.maxHistory);
    messages.push(...recentHistory);

    let userContent = prompt;
    if (context) {
      userContent = `Context: ${context}\n\nQuestion: ${prompt}`;
    }

    messages.push({ role: 'user', content: userContent });

    const response = await this._makeRequest(messages);

    // Store in history
    this.conversationHistory.push(
      { role: 'user', content: userContent },
      { role: 'assistant', content: response }
    );

    // Trim history if too long
    if (this.conversationHistory.length > this.maxHistory * 2) {
      this.conversationHistory = this.conversationHistory.slice(-this.maxHistory);
    }

    return response;
  }

  async analyzeScreen(imageBase64) {
    const personalContext = this._getPersonalContext();
    // Screen analysis always uses Mistral vision — check Mistral key first
    if (!this.apiKey || this.apiKey === 'your_mistral_api_key_here') {
      throw new Error('Need Mistral API key for screenshots. Please set your Mistral API key in Settings.');
    }
    const messages = [
      { 
        role: 'system', 
        content: `${this.systemPrompt}\n\nYou are analyzing a screenshot. Identify the key content and provide the most helpful response. If it contains:
- Code/IDE: Identify bugs, suggest improvements, or explain the code
- Interview/exam questions: Provide the best answers personalized to the user's background
- Chat/conversation: Suggest ideal responses
- Documentation/text: Summarize key points
- Error messages: Explain the error and provide the fix
Be extremely concise and actionable.${personalContext}`
      },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: `data:image/png;base64,${imageBase64}`
            }
          },
          {
            type: 'text',
            text: 'Analyze this screenshot and provide the most helpful response. Be concise and actionable.'
          }
        ]
      }
    ];

    // Use pixtral/vision model for image analysis — always use Mistral (Groq has no vision)
    const originalModel = this.model;
    this.model = 'pixtral-large-latest';
    
    try {
      const response = await this._makeRequest(messages, 2048, 'mistral');
      return response;
    } finally {
      this.model = originalModel;
    }
  }

  async analyzeAudio(transcript) {
    const personalContext = this._getPersonalContext();
    const hasProfile = this.resumeText || this.jobDescription;
    const messages = [
      {
        role: 'system',
        content: `${this.systemPrompt}\n\nYou are a real-time interview and conversation coach. You are helping the user respond LIVE — they need to glance at your answer and speak it naturally.

CRITICAL RULES:
1. **First person only** — Write as if YOU are the user speaking. Use "I", "my", "I've", etc. Never write in third person.
2. **Conversational tone** — Write how a confident person actually talks in an interview. Not robotic, not scripted. Natural and professional.
3. **Ready to speak** — The user should be able to read your response out loud almost word-for-word. No headers like "Ideal Response:" or meta-instructions mixed into the answer.
4. **Concise** — Keep it short enough to glance at (3-6 sentences for the main answer). The user is in a LIVE conversation.
5. **Use real experience** — If the user's resume is provided, reference their ACTUAL projects, numbers, and achievements naturally (e.g., "In my role at Scimitar, I..." not "mention your Scimitar experience").
${hasProfile ? '6. **Tailor to the job** — Frame answers to highlight why the user is perfect for the target role.' : ''}
7. **LANGUAGE** — Detect the language of the transcription. If the question is in Arabic, respond ENTIRELY in Arabic (use "أنا", "خبرتي", etc.). If in English, respond in English. ALWAYS match the language of the speaker.

FORMAT:
- Start with a brief "💬 Say this:" section (or "💬 قول كده:" for Arabic) — the actual first-person answer they should speak
- Then optionally add a short "💡 Tips:" section (or "💡 نصائح:") (1-2 bullet points max) with delivery advice

${personalContext}`
      },
      {
        role: 'user',
        content: `Live transcription:\n\n"${transcript}"\n\nIdentify the question and give me a first-person answer I can say right now.`
      }
    ];

    const response = await this._makeRequest(messages, 1500);
    return response;
  }

  async transcribeAudio(audioBase64) {
    // Check that the selected transcription provider has a key configured
    const groqKey = this.groqApiKey || process.env.GROQ_API_KEY || '';
    if (this.transcriptionProvider === 'groq') {
      if (!groqKey) {
        throw new Error('Groq API key not configured. Please set your Groq API key in Settings.');
      }
    } else {
      if (!this.apiKey || this.apiKey === 'your_mistral_api_key_here') {
        throw new Error('Mistral API key not configured. Please set your Mistral API key in Settings.');
      }
    }

    // Decode base64 to buffer
    const audioBuffer = Buffer.from(audioBase64, 'base64');

    const boundary = '----FormBoundary' + Math.random().toString(36).substring(2);

    // Language code (ISO-639-1, e.g. 'en', 'ar') — 'auto' omits the language field
    const lang = this.audioLanguage || 'en';

    // Helper to build multipart form body for a given model name
    const buildFormBody = (modelName) => {
      const formParts = [];
      formParts.push(Buffer.from(
        '--' + boundary + '\r\n' +
        'Content-Disposition: form-data; name="file"; filename="audio.webm"\r\n' +
        'Content-Type: audio/webm\r\n\r\n'
      ));
      formParts.push(audioBuffer);
      
      let fields = '\r\n--' + boundary + '\r\n' +
        'Content-Disposition: form-data; name="model"\r\n\r\n' +
        modelName + '\r\n' +
        '--' + boundary + '\r\n' +
        'Content-Disposition: form-data; name="response_format"\r\n\r\n' +
        'verbose_json\r\n';
      
      // Only include language field if not 'auto' — let the model auto-detect
      if (lang && lang !== 'auto') {
        fields += '--' + boundary + '\r\n' +
          'Content-Disposition: form-data; name="language"\r\n\r\n' +
          lang + '\r\n';
      }
      
      fields += '--' + boundary + '--\r\n';
      formParts.push(Buffer.from(fields));
      return Buffer.concat(formParts);
    };


    // Determine provider order based on user preference
    const providers = [];
    if (this.transcriptionProvider === 'groq' && groqKey) {
      providers.push({ name: 'Groq Whisper', hostname: 'api.groq.com', path: '/openai/v1/audio/transcriptions', key: groqKey, model: 'whisper-large-v3-turbo' });
      providers.push({ name: 'Mistral Voxtral', hostname: 'api.mistral.ai', path: '/v1/audio/transcriptions', key: this.apiKey, model: 'voxtral-mini-transcribe-2507' });
    } else {
      providers.push({ name: 'Mistral Voxtral', hostname: 'api.mistral.ai', path: '/v1/audio/transcriptions', key: this.apiKey, model: 'voxtral-mini-transcribe-2507' });
      if (groqKey) {
        providers.push({ name: 'Groq Whisper', hostname: 'api.groq.com', path: '/openai/v1/audio/transcriptions', key: groqKey, model: 'whisper-large-v3-turbo' });
      }
    }

    // Try each provider in order
    let lastError = null;
    for (const provider of providers) {
      try {
        const body = buildFormBody(provider.model);
        const result = await this._whisperRequest(provider.hostname, provider.path, provider.key, body, boundary);
        return result;
      } catch (e) {
        lastError = e;
        try { console.warn(`${provider.name} transcription failed:`, e.message); } catch(_) {}
      }
    }

    throw new Error(lastError ? lastError.message : 'Audio transcription failed. Check your API key and transcription provider settings.');
  }

  async _whisperRequest(hostname, path, apiKey, body, boundary) {
    const http = require('http');
const https = require('https');

const DEPRECATED_GROQ_MODELS = new Set([
  'gemma2-9b-it',
  'mixtral-8x7b-32768',
  'llama3-70b-8192',
  'llama3-8b-8192',
  'gemma-7b-it',
  'llama-3.2-1b-preview',
  'llama-3.2-3b-preview',
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
  'meta-llama/llama-4-maverick-17b-128e-instruct'
]);

const GROQ_MODEL_PRIORITY = [
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant'
];

const NON_CHAT_GROQ_PATTERN = /(whisper|tts|playai|orpheus|guard|safeguard|embed|moderation|distil-whisper)/i;
    return new Promise((resolve, reject) => {
      const options = {
        hostname: hostname,
        port: 443,
        path: path,
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'multipart/form-data; boundary=' + boundary,
          'Content-Length': body.length
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              reject(new Error(parsed.error.message || 'Whisper API error'));
              return;
            }

            const text = (parsed.text || '').trim();

            // Common hallucination phrases that Whisper/Voxtral produce from silence
            const hallucinations = [
              'thank you', 'thanks for watching', 'thanks for listening',
              'subscribe', 'like and subscribe', 'see you next time',
              'bye', 'goodbye', 'the end',
              'you', 'thank you.', '.',
              'gracias', 'merci', 'danke'
            ];
            const lowerText = text.toLowerCase().replace(/[.,!?]/g, '').trim();
            if (hallucinations.includes(lowerText) || lowerText.length < 3) {
              try { console.log('[Whisper] Hallucination filtered:', text); } catch(_) {}
              resolve('');
              return;
            }

            // Detect hallucinations: if verbose_json gives us segments with
            // low avg_logprob or no_speech_prob, filter them out
            if (parsed.segments && parsed.segments.length > 0) {
              const validSegments = parsed.segments.filter(seg => {
                // Filter out segments with high no-speech probability
                if (seg.no_speech_prob !== undefined && seg.no_speech_prob > 0.7) return false;
                // Filter out segments with very low confidence
                if (seg.avg_logprob !== undefined && seg.avg_logprob < -1.0) return false;
                return true;
              });

              if (validSegments.length === 0) {
                try { console.log('[Whisper] All segments filtered (hallucination detected)'); } catch(_) {}
                resolve('');
                return;
              }

              const filteredText = validSegments.map(s => s.text).join(' ').trim();
              // Check filtered text for hallucination too
              const filteredLower = filteredText.toLowerCase().replace(/[.,!?]/g, '').trim();
              if (hallucinations.includes(filteredLower) || filteredLower.length < 3) {
                try { console.log('[Whisper] Filtered text is hallucination:', filteredText); } catch(_) {}
                resolve('');
                return;
              }

              try { console.log(`[Whisper] ${validSegments.length}/${parsed.segments.length} segments valid`); } catch(_) {}
              resolve(filteredText);
              return;
            }

            resolve(text);
          } catch(e) {
            reject(new Error('Parse error: ' + e.message));
          }
        });
      });

      req.on('error', (e) => reject(e));
      req.setTimeout(60000, () => { req.destroy(); reject(new Error('Timeout')); });
      req.write(body);
      req.end();
    });
  }

  setGroqApiKey(key) {
    this.groqApiKey = key;
  }

  setTranscriptionProvider(provider) {
    this.transcriptionProvider = provider || 'mistral';
  }

  setAudioLanguage(lang) {
    // Accept 'en-US' format or 'en' format — extract just the ISO-639-1 code
    // 'auto' means let the transcription model auto-detect
    if (lang === 'auto') {
      this.audioLanguage = 'auto';
    } else {
      this.audioLanguage = (lang || 'en').split('-')[0].toLowerCase();
    }
  }

  setResponseLanguage(lang) {
    this.responseLanguage = lang || 'auto';
  }

  setResponseLength(length) {
    this.responseLength = length || 'medium';
  }

  _getResponseLengthInstruction() {
    const map = {
      short:  'Be very concise - use bullet points, max 3-5 lines. Skip all preamble.',
      medium: 'Be concise but complete - balanced length, use bullets where helpful.',
      long:   'Be thorough - provide detailed explanations, examples, and full context.',
      longer: 'Be comprehensive - cover all angles in depth, include examples, edge cases, and full explanations.'
    };
    return map[this.responseLength] || map.medium;
  }

  setResume(text) {
    this.resumeText = (text || '').trim();
  }

  setJobDescription(text) {
    this.jobDescription = (text || '').trim();
  }

  // Build personalized context from resume + job description
  _getPersonalContext() {
    let context = '';
    if (this.resumeText) {
      context += `\n\n--- USER'S RESUME ---\n${this.resumeText}\n--- END RESUME ---`;
    }
    if (this.jobDescription) {
      context += `\n\n--- TARGET JOB DESCRIPTION ---\n${this.jobDescription}\n--- END JOB DESCRIPTION ---`;
    }
    return context;
  }

    clearHistory() {
    this.conversationHistory = [];
  }
}

module.exports = { MistralAI };


