const { contextBridge, ipcRenderer, desktopCapturer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // AI operations
  aiQuery: (prompt, context) => ipcRenderer.invoke('ai-query', { prompt, context }),
  analyzeAudio: (transcript) => ipcRenderer.invoke('analyze-audio', { transcript }),
  captureScreen: () => ipcRenderer.invoke('capture-screen'),
  
  // Audio transcription - send audio buffer to main process for Mistral transcription
  transcribeAudio: (audioBase64) => ipcRenderer.invoke('transcribe-audio', { audioBase64 }),

  // Desktop capturer - get available audio sources
  getDesktopSources: async () => {
    const sources = await desktopCapturer.getSources({ 
      types: ['screen', 'window'],
      fetchWindowIcons: false 
    });
    return sources.map(s => ({ id: s.id, name: s.name }));
  },

  // Settings
  updateSettings: (settings) => ipcRenderer.invoke('update-settings', settings),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  getGroqModels: (apiKey) => ipcRenderer.invoke('get-groq-models', apiKey),
  fetchModels: (opts) => ipcRenderer.invoke('fetch-models', opts),

  // Window control
  windowDrag: (deltaX, deltaY) => ipcRenderer.send('window-drag', { deltaX, deltaY }),
  setClickThrough: (enabled) => ipcRenderer.send('set-click-through', enabled),
  setStealthMode: (enabled) => ipcRenderer.send('set-stealth-mode', enabled),
  setTaskbarVisible: (visible) => ipcRenderer.send('set-taskbar-visible', visible),
  clearHistory: () => ipcRenderer.send('clear-history'),
  parseFile: (filePath) => ipcRenderer.invoke('parse-file', filePath),
  minimizeToTray: () => ipcRenderer.send('minimize-to-tray'),
  openExternal: (url) => ipcRenderer.send('open-external', url),

  // Event listeners
  onAiResponse: (callback) => ipcRenderer.on('ai-response', (_, data) => callback(data)),
  onAiError: (callback) => ipcRenderer.on('ai-error', (_, data) => callback(data)),
  onStatusUpdate: (callback) => ipcRenderer.on('status-update', (_, data) => callback(data)),
  onToggleAudio: (callback) => ipcRenderer.on('toggle-audio', () => callback()),
  onClearResponses: (callback) => ipcRenderer.on('clear-responses', () => callback()),
  onToggleStealth: (callback) => ipcRenderer.on('toggle-stealth', () => callback()),
  onShowSettings: (callback) => ipcRenderer.on('show-settings', () => callback()),
  onOpacityChanged: (callback) => ipcRenderer.on('opacity-changed', (_, value) => callback(value)),

  // Remove listeners
  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});
