const { app, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, screen, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { ScreenCapture } = require('../services/screenCapture');
const { MistralAI } = require('../services/mistralAI');
const { HotkeyManager } = require('../utils/hotkeyManager');
const { ConfigStore } = require('../utils/configStore');

let mainWindow = null;
let tray = null;
let screenCapture = null;
let mistralAI = null;
let hotkeyManager = null;
let config = null;
let isOverlayVisible = true;

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function createOverlayWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  const winWidth = config.get('overlay.width', 420);
  const winHeight = config.get('overlay.height', 600);
  const winX = config.get('overlay.x', width - winWidth - 20);
  const winY = config.get('overlay.y', 60);

  const iconExt = process.platform === 'darwin' ? 'png' : 'ico';
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tracer-icon.' + iconExt);

  mainWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: winX,
    y: winY,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: true,
    hasShadow: false,
    icon: iconPath,
    // type: 'toolbar' hides from taskbar — removed so icon shows
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  // NOTE: setContentProtection(true) is now used for stealth mode — hides from screen share.
  // When stealth is OFF, it is disabled so the window shows normally in screen captures.
  // mainWindow.setContentProtection(true); // enabled dynamically via IPC
  // mainWindow.setContentProtection(true);

  // Keep always on top at screen-saver level
  mainWindow.setAlwaysOnTop(true, 'screen-saver');

  // Ignore mouse events on transparent areas
  mainWindow.setIgnoreMouseEvents(false);

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Handle display media / system audio permissions
  const { session, systemPreferences, desktopCapturer } = require('electron');
  let cachedScreenSource = null;
  let screenSourceFetchedAt = 0;
  const SCREEN_SOURCE_TTL_MS = 30000;

  async function getPrimaryScreenSource(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && cachedScreenSource && (now - screenSourceFetchedAt) < SCREEN_SOURCE_TTL_MS) {
      return cachedScreenSource;
    }
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } });
    if (sources && sources.length > 0) {
      cachedScreenSource = sources[0];
      screenSourceFetchedAt = Date.now();
    }
    return cachedScreenSource;
  }

  // Pre-warm primary screen source so first system-audio capture starts immediately
  getPrimaryScreenSource(true).catch(() => {});

  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const source = await getPrimaryScreenSource();
      if (source) {
        callback({ video: source, audio: 'loopback' });
        // Refresh in background for next capture if near expiry
        if (Date.now() - screenSourceFetchedAt > SCREEN_SOURCE_TTL_MS / 2) {
          getPrimaryScreenSource(true).catch(() => {});
        }
      } else {
        callback({});
      }
    } catch (e) {
      callback({});
    }
  });

  // Auto-grant microphone and audio permissions
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowedPermissions = ['media', 'microphone', 'audio-capture'];
    callback(allowedPermissions.includes(permission));
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    const allowedPermissions = ['media', 'microphone', 'audio-capture'];
    return allowedPermissions.includes(permission);
  });

  // Save position on move
  mainWindow.on('moved', () => {
    const [x, y] = mainWindow.getPosition();
    config.set('overlay.x', x);
    config.set('overlay.y', y);
  });

  mainWindow.on('resized', () => {
    const [w, h] = mainWindow.getSize();
    config.set('overlay.width', w);
    config.set('overlay.height', h);
  });

  // Apply saved opacity
  const opacity = config.get('overlay.opacity', 0.9);
  mainWindow.setOpacity(opacity);
}

function createTray() {
  // Create a simple tray icon (16x16 colored square)
  const iconSize = 16;
  const canvas = nativeImage.createEmpty();
  
  // Use a simple built-in icon approach
  const trayIconPath = process.platform === 'darwin' ? path.join(__dirname, '..', '..', 'assets', 'tracer-icon.png') : path.join(__dirname, '..', '..', 'assets', 'tracer-icon.ico');
  
  try {
    tray = new Tray(trayIconPath);
  } catch (e) {
    // Fallback: create a tiny icon programmatically
    const { createTrayIcon } = require('../utils/iconHelper');
    const iconPath = createTrayIcon();
    tray = new Tray(iconPath);
  }

  const contextMenu = Menu.buildFromTemplate([
    { 
      label: 'Show/Hide Overlay', 
      click: () => toggleOverlay() 
    },
    { type: 'separator' },
    { 
      label: 'Capture Screen', 
      click: () => captureAndAnalyze() 
    },
    { 
      label: 'Toggle Audio', 
      click: () => toggleAudio() 
    },
    { type: 'separator' },
    {
      label: 'Opacity',
      submenu: [
        { label: '100%', click: () => setOpacity(1.0) },
        { label: '90%', click: () => setOpacity(0.9) },
        { label: '75%', click: () => setOpacity(0.75) },
        { label: '50%', click: () => setOpacity(0.5) },
        { label: '25%', click: () => setOpacity(0.25) }
      ]
    },
    { type: 'separator' },
    {
      label: 'Settings',
      click: () => mainWindow?.webContents.send('show-settings')
    },
    { type: 'separator' },
    { 
      label: 'Quit', 
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setToolTip('Tracer');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => toggleOverlay());
}

function toggleOverlay() {
  if (!mainWindow) return;
  isOverlayVisible = !isOverlayVisible;
  if (isOverlayVisible) {
    mainWindow.show();
  } else {
    mainWindow.hide();
  }
}

function setOpacity(value) {
  if (!mainWindow) return;
  mainWindow.setOpacity(value);
  config.set('overlay.opacity', value);
}

function adjustOpacity(delta) {
  if (!mainWindow) return;
  let current = config.get('overlay.opacity', 0.9);
  current = Math.max(0.1, Math.min(1.0, current + delta));
  setOpacity(current);
  mainWindow.webContents.send('opacity-changed', current);
}

async function captureAndAnalyze() {
  if (!mainWindow) return;
  mainWindow.webContents.send('status-update', { type: 'screen', status: 'capturing' });

  try {
    const imageBase64 = await screenCapture.capture();
    mainWindow.webContents.send('status-update', { type: 'screen', status: 'analyzing' });
    
    const response = await mistralAI.analyzeScreen(imageBase64);
    mainWindow.webContents.send('ai-response', { 
      type: 'screen', 
      content: response,
      timestamp: Date.now()
    });
    mainWindow.webContents.send('status-update', { type: 'screen', status: 'done' });
  } catch (error) {
    console.error('Screen capture/analysis error:', error);
    mainWindow.webContents.send('ai-error', { 
      type: 'screen', 
      error: error.message 
    });
    mainWindow.webContents.send('status-update', { type: 'screen', status: 'error' });
  }
}

function toggleAudio() {
  mainWindow?.webContents.send('toggle-audio');
}

function registerGlobalShortcuts() {
  const shortcuts = {
    'CommandOrControl+Shift+Space': () => toggleOverlay(),
    'CommandOrControl+Shift+S': () => captureAndAnalyze(),
    'CommandOrControl+Shift+A': () => toggleAudio(),
    'CommandOrControl+Shift+Q': () => { app.isQuitting = true; app.quit(); },
    'CommandOrControl+Shift+Up': () => adjustOpacity(0.1),
    'CommandOrControl+Shift+Down': () => adjustOpacity(-0.1),
    'CommandOrControl+Shift+R': () => mainWindow?.webContents.send('clear-responses'),
    'CommandOrControl+Shift+H': () => mainWindow?.webContents.send('toggle-stealth'),
  };

  for (const [key, handler] of Object.entries(shortcuts)) {
    globalShortcut.register(key, handler);
  }
}

// ===== IPC Handlers =====

function setupIPC() {
  // Handle AI query from renderer
  ipcMain.handle('ai-query', async (event, { prompt, context }) => {
    try {
      const response = await mistralAI.chat(prompt, context);
      return { success: true, content: response };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // Handle audio transcription analysis
  ipcMain.handle('analyze-audio', async (event, { transcript }) => {
    try {
      const response = await mistralAI.analyzeAudio(transcript);
      return { success: true, content: response };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // Handle audio transcription via Voxtral/Whisper
  ipcMain.handle('transcribe-audio', async (event, { audioBase64 }) => {
    try {
      const audioSize = Math.round(audioBase64.length * 3 / 4 / 1024);
      try { console.log(`[Main] Transcribing audio: ~${audioSize} KB, provider: ${mistralAI.transcriptionProvider}`); } catch(_) {}
      const text = await mistralAI.transcribeAudio(audioBase64);
      try { console.log('[Main] Transcription result:', text ? `"${text.substring(0, 100)}"` : '(empty)'); } catch(_) {}
      return { success: true, text };
    } catch (error) {
      try { console.error('[Main] Transcription error:', error.message); } catch(_) {}
      return { success: false, error: error.message };
    }
  });

  // Handle screen capture request from renderer
  ipcMain.handle('capture-screen', async () => {
    await captureAndAnalyze();
    return { success: true };
  });

  // Handle settings updates
  ipcMain.handle('update-settings', async (event, settings) => {
    for (const [key, value] of Object.entries(settings)) {
      config.set(key, value);
    }
    // Apply relevant settings immediately
    if (settings['overlay.opacity'] !== undefined) {
      setOpacity(settings['overlay.opacity']);
    }
    if (settings['mistral.apiKey'] !== undefined) {
      mistralAI.updateApiKey(settings['mistral.apiKey']);
    }
    if (settings['groq.apiKey'] !== undefined) {
      mistralAI.setGroqApiKey(settings['groq.apiKey']);
    }
    if (settings['openai.apiKey'] !== undefined) {
      mistralAI.setOpenaiApiKey(settings['openai.apiKey']);
    }
    if (settings['claude.apiKey'] !== undefined) {
      mistralAI.setClaudeApiKey(settings['claude.apiKey']);
    }
    if (settings['custom.baseUrl'] !== undefined || settings['custom.apiKey'] !== undefined) {
      mistralAI.setCustomConfig(settings['custom.baseUrl'], settings['custom.apiKey']);
    }
    if (settings['audio.transcriptionProvider']) {
      mistralAI.setTranscriptionProvider(settings['audio.transcriptionProvider']);
    }
    if (settings['audio.language']) {
      mistralAI.setAudioLanguage(settings['audio.language']);
    }
    if (settings['profile.resume'] !== undefined) {
      mistralAI.setResume(settings['profile.resume']);
    }
    if (settings['profile.jobDescription'] !== undefined) {
      mistralAI.setJobDescription(settings['profile.jobDescription']);
    }
    if (settings['llm.provider']) {
      mistralAI.setLLMProvider(settings['llm.provider']);
    }
    if (settings['mistral.model']) {
      mistralAI.updateModel(settings['mistral.model']);
    }
    if (settings['response.length']) {
      mistralAI.setResponseLength(settings['response.length']);
    }
    return { success: true };
  });

  ipcMain.handle('get-groq-models', async (event, apiKey) => {
    try {
      const models = await mistralAI.fetchGroqModels(apiKey);
      return { success: true, models };
    } catch (error) {
      return { success: false, error: error.message, models: [] };
    }
  });

  ipcMain.handle('fetch-models', async (event, opts) => {
    try {
      const models = await mistralAI.fetchModels(opts?.provider, opts);
      return { success: true, models };
    } catch (error) {
      return { success: false, error: error.message, models: [] };
    }
  });

  ipcMain.handle('get-settings', async () => {
    return config.getAll();
  });

  // Handle window drag
  ipcMain.on('window-drag', (event, { deltaX, deltaY }) => {
    if (!mainWindow) return;
    const [x, y] = mainWindow.getPosition();
    mainWindow.setPosition(x + deltaX, y + deltaY);
  });

  // Toggle click-through mode (kept for API compatibility but no longer freezes)
  ipcMain.on('set-click-through', (event, enabled) => {
    // Intentionally no-op — click-through via setIgnoreMouseEvents is broken on Windows
  });

  // Toggle taskbar visibility
  ipcMain.on('set-taskbar-visible', (event, visible) => {
    if (!mainWindow) return;
    mainWindow.setSkipTaskbar(!visible);
  });

  // Stealth mode: setContentProtection(true) makes the window appear as blank/black
  // in ANY screen capture or screen share tool, while remaining fully visible to the user.
  let stealthOpacity = null;
  ipcMain.on('set-stealth-mode', (event, enabled) => {
    if (!mainWindow) return;
    if (enabled) {
      stealthOpacity = mainWindow.getOpacity();
      mainWindow.setContentProtection(true);
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.setOpacity(stealthOpacity || config.get('overlay.opacity', 0.9));
    } else {
      mainWindow.setContentProtection(false);
      mainWindow.setOpacity(stealthOpacity || config.get('overlay.opacity', 0.9));
      stealthOpacity = null;
    }
  });

  ipcMain.on('open-external', (event, url) => {
    const { shell } = require('electron');
    if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
      shell.openExternal(url);
    }
  });

  // Clear AI conversation history
  ipcMain.on('clear-history', () => {
    if (mistralAI) mistralAI.clearHistory();
  });

  // Parse PDF/DOCX/TXT files and return text content
  ipcMain.handle('parse-file', async (event, filePath) => {
    try {
      const ext = path.extname(filePath).toLowerCase();
      
      if (ext === '.txt' || ext === '.md') {
        return { success: true, text: fs.readFileSync(filePath, 'utf8') };
      }
      
      if (ext === '.pdf') {
        const zlib = require('zlib');
        const buffer = fs.readFileSync(filePath);
        const raw = buffer.toString('binary');
        
        // Find and decompress all FlateDecode streams
        const textParts = [];
        let pos = 0;
        while (true) {
          const streamStart = raw.indexOf('stream\r\n', pos);
          const streamStart2 = raw.indexOf('stream\n', pos);
          let sStart = -1;
          let offset = 0;
          
          if (streamStart === -1 && streamStart2 === -1) break;
          if (streamStart === -1) { sStart = streamStart2; offset = 7; }
          else if (streamStart2 === -1) { sStart = streamStart; offset = 8; }
          else { sStart = Math.min(streamStart, streamStart2); offset = sStart === streamStart ? 8 : 7; }
          
          const dataStart = sStart + offset;
          const endStream = raw.indexOf('endstream', dataStart);
          if (endStream === -1) break;
          
          const streamData = Buffer.from(raw.substring(dataStart, endStream), 'binary');
          pos = endStream + 9;
          
          // Try to inflate (FlateDecode)
          let decoded = '';
          try {
            const inflated = zlib.inflateSync(streamData);
            decoded = inflated.toString('binary');
          } catch(e) {
            decoded = streamData.toString('binary');
          }
          
          // Extract text from BT..ET blocks
          const btBlocks = decoded.match(/BT[\s\S]*?ET/g) || [];
          for (const block of btBlocks) {
            // Tj operator
            const tjMatches = block.match(/\(([^)]*)\)\s*Tj/g) || [];
            for (const m of tjMatches) {
              const t = m.match(/\(([^)]*)\)/);
              if (t) textParts.push(t[1]);
            }
            // TJ operator (array of strings)
            const tjArrays = block.match(/\[([^\]]*)\]\s*TJ/gi) || [];
            for (const arr of tjArrays) {
              const strings = arr.match(/\(([^)]*)\)/g) || [];
              for (const s of strings) textParts.push(s.slice(1, -1));
            }
          }
        }
        
        // Decode escape sequences and clean up
        let text = textParts.join('')
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\')
          .replace(/  +/g, ' ')
          .trim();
        
        if (!text || text.length < 10) {
          return { success: false, error: 'Could not extract text from this PDF. The PDF may use custom fonts or image-based text. Please copy-paste your resume text directly, or save as .docx.' };
        }
        
        return { success: true, text };
      }
      
      if (ext === '.docx' || ext === '.doc') {
        const mammoth = require('mammoth');
        const result = await mammoth.extractRawText({ path: filePath });
        return { success: true, text: result.value };
      }
      
      return { success: false, error: 'Unsupported file type: ' + ext };
    } catch (e) {
      return { success: false, error: 'Failed to parse file: ' + e.message };
    }
  });

  // Handle minimize to tray
  ipcMain.on('minimize-to-tray', () => {
    mainWindow?.hide();
    isOverlayVisible = false;
  });
}

// ===== App Lifecycle =====

// Enable speech recognition and media APIs
app.commandLine.appendSwitch('enable-speech-dispatcher');
app.commandLine.appendSwitch('enable-features', 'WebSpeechAPI');
app.commandLine.appendSwitch('enable-web-speech-api');

app.whenReady().then(async () => {
  // Load config
  config = new ConfigStore();

  // Load env file
  try {
    const envPath = path.join(__dirname, '..', '..', '.env');
    const fs = require('fs');
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, 'utf8');
      envContent.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const [key, ...valueParts] = trimmed.split('=');
          process.env[key.trim()] = valueParts.join('=').trim();
        }
      });
    }
  } catch (e) {
    console.error('Error loading .env:', e.message);
  }

  // Initialize services
  const apiKey = config.get('mistral.apiKey', process.env.MISTRAL_API_KEY || '');
  const model = config.get('mistral.model', process.env.MISTRAL_MODEL || 'mistral-large-latest');
  
  screenCapture = new ScreenCapture();
  mistralAI = new MistralAI(apiKey, model);
  mistralAI.onModelChanged = (newModel) => {
    config.set('mistral.model', newModel);
  };
  
  // Set Groq API key for audio transcription fallback
  const groqKey = config.get('groq.apiKey', process.env.GROQ_API_KEY || '');
  if (groqKey) mistralAI.setGroqApiKey(groqKey);

  const openaiKey = config.get('openai.apiKey', process.env.OPENAI_API_KEY || '');
  if (openaiKey) mistralAI.setOpenaiApiKey(openaiKey);

  const claudeKey = config.get('claude.apiKey', process.env.ANTHROPIC_API_KEY || '');
  if (claudeKey) mistralAI.setClaudeApiKey(claudeKey);

  const customBaseUrl = config.get('custom.baseUrl', '');
  const customApiKey = config.get('custom.apiKey', '');
  if (customBaseUrl || customApiKey) mistralAI.setCustomConfig(customBaseUrl, customApiKey);

  // Set transcription provider preference and audio language
  const transcriptionProvider = config.get('audio.transcriptionProvider') || 'groq';
  mistralAI.setTranscriptionProvider(transcriptionProvider);
  const audioLang = config.get('audio.language') || 'en-US';
  mistralAI.setAudioLanguage(audioLang);

  // Load resume and job description for personalization
  const resume = config.get('profile.resume', '');
  if (resume) mistralAI.setResume(resume);
  const jobDesc = config.get('profile.jobDescription', '');
  if (jobDesc) mistralAI.setJobDescription(jobDesc);

  // Set LLM provider preference
  const llmProvider = config.get('llm.provider') || 'mistral';
  mistralAI.setLLMProvider(llmProvider);

  // Set response length preference
  const responseLength = config.get('response.length') || 'medium';
  mistralAI.setResponseLength(responseLength);

  setupIPC();
  createOverlayWindow();
  createTray();
  registerGlobalShortcuts();

  console.log('Tracer is running!');
  console.log('Press Ctrl+Shift+Space to toggle overlay');
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // Don't quit on window close - keep in tray
});

app.on('before-quit', () => {
  app.isQuitting = true;
});



