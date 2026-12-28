/**
 * Tracer - Renderer Process
 * Handles UI interactions, audio capture, and communication with main process
 */

document.addEventListener('DOMContentLoaded', () => {

// ===== State =====
let audioCapture = null;
let isAudioActive = false;
let isClickThrough = false;
let settingsVisible = false;

// ===== Safety check for preload API =====
if (!window.api) {
  console.error('window.api not available - preload script may have failed to load');
  document.getElementById('content-area').innerHTML = `
    <div class="response-card error">
      <div class="card-header">
        <span class="card-icon">&#x26A0;</span>
        <span class="card-title">Initialization Error</span>
      </div>
      <div class="card-body">
        <p>The preload bridge failed to load. Please restart the application.</p>
        <p>If this persists, check the developer console (Ctrl+Shift+I) for errors.</p>
      </div>
    </div>`;
  return;
}

// ===== DOM Elements =====
const elements = {
  contentArea: document.getElementById('content-area'),
  responses: document.getElementById('responses'),
  welcome: document.getElementById('welcome'),
  userInput: document.getElementById('user-input'),
  btnSend: document.getElementById('btn-send'),
  btnCapture: document.getElementById('btn-capture'),
  btnAudio: document.getElementById('btn-audio'),
  btnSettings: document.getElementById('btn-settings'),
  btnStealth: document.getElementById('btn-stealth'),
  btnNewSession: document.getElementById('btn-new-session'),
  btnMinimize: document.getElementById('btn-minimize'),
  settingsPanel: document.getElementById('settings-panel'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  btnSaveSettings: document.getElementById('btn-save-settings'),
  screenStatus: document.getElementById('screen-status'),
  audioStatus: document.getElementById('audio-status'),
  transcriptArea: document.getElementById('transcript-area'),
  transcriptText: document.getElementById('transcript-text'),
  transcriptInterim: document.getElementById('transcript-interim'),
  btnClearTranscript: document.getElementById('btn-clear-transcript'),
  settingApiKey: document.getElementById('setting-api-key'),
  settingModel: document.getElementById('setting-model'),
  settingOpacity: document.getElementById('setting-opacity'),
  opacityValue: document.getElementById('opacity-value'),
  settingAudioLang: document.getElementById('setting-audio-lang'),
  settingAutoAnalyze: document.getElementById('setting-auto-analyze'),
  audioMode: document.getElementById('audio-mode'),
  settingGroqKey: document.getElementById('setting-groq-key'),
  settingLLMProvider: document.getElementById('setting-llm-provider'),
  settingTranscriptionProvider: document.getElementById('setting-transcription-provider'),
  groqKeyGroup: document.getElementById('groq-key-group'),
  settingOpenaiKey: document.getElementById('setting-openai-key'),
  openaiKeyGroup: document.getElementById('openai-key-group'),
  settingClaudeKey: document.getElementById('setting-claude-key'),
  claudeKeyGroup: document.getElementById('claude-key-group'),
  settingCustomBaseUrl: document.getElementById('setting-custom-base-url'),
  settingCustomKey: document.getElementById('setting-custom-key'),
  settingCustomModel: document.getElementById('setting-custom-model'),
  customProviderGroup: document.getElementById('custom-provider-group'),
  btnFetchModels: document.getElementById('btn-fetch-models'),
  fetchModelsStatus: document.getElementById('fetch-models-status'),
  settingResume: document.getElementById('setting-resume'),
  settingJobDesc: document.getElementById('setting-job-desc'),
  settingResponseLength: document.getElementById('setting-response-length'),
  btnLoadResume: document.getElementById('btn-load-resume'),
  resumeFileInput: document.getElementById('resume-file-input'),
  settingSystemAudio: document.getElementById('setting-system-audio'),
  settingMicDevice: document.getElementById('setting-mic-device'),
  btnTestMic: document.getElementById('btn-test-mic'),
  micTestFill: document.getElementById('mic-test-fill'),
  audioLevelContainer: document.getElementById('audio-level-container'),
  audioLevelFill: document.getElementById('audio-level-fill'),
  audioLevelLabel: document.getElementById('audio-level-label'),
};

// ===== Markdown Renderer (lightweight) =====
function renderMarkdown(text) {
  if (!text) return '';
  
  let html = text
    // Code blocks with copy button — extract BEFORE other transforms so \n is preserved
    .replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
      const langLabel = lang || 'code';
      const escapedCode = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      // Use a placeholder to prevent \n inside code from being replaced with <br>
      return `<!--CODE_BLOCK_START--><div class="code-block"><div class="code-header"><span class="code-lang">${langLabel}</span><button class="copy-btn" data-copy="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy</button></div><pre><code class="lang-${lang}">${escapedCode}</code></pre></div><!--CODE_BLOCK_END-->`;
    })
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Markdown links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" style="color: #4fc3f7; text-decoration: underline;">$1</a>')
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Unordered lists
    .replace(/^[\-\*] (.+)$/gm, '<li>$1</li>')
    // Ordered lists
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    // Line breaks — but NOT inside code blocks
    .replace(/\n/g, '<br>');

  // Wrap consecutive <li> items in <ul>
  html = html.replace(/((<li>.*?<\/li>(<br>)?)+)/g, '<ul>$1</ul>');
  html = html.replace(/<ul>(.*?)<\/ul>/gs, (match, inner) => {
    return '<ul>' + inner.replace(/<br>/g, '') + '</ul>';
  });

  // Remove <br> tags inside <pre><code> blocks — they break formatting and copy
  html = html.replace(/(<pre><code[^>]*>)([\s\S]*?)(<\/code><\/pre>)/g, (match, open, content, close) => {
    return open + content.replace(/<br>/g, '\n') + close;
  });

  return html;
}


// ===== Open links in default browser =====
document.addEventListener("click", (e) => {
  const link = e.target.closest("a[href]");
  if (link) {
    e.preventDefault();
    const url = link.getAttribute("href");
    if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
      window.api.openExternal(url);
    }
  }
});
// ===== Response Cards =====
function addResponseCard(type, content, isError = false) {
  if (elements.welcome) {
    elements.welcome.classList.add('hidden');
  }

  const card = document.createElement('div');
  card.className = `response-card ${isError ? 'error' : ''} fade-in`;

  const icons = { 
    screen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>', 
    audio: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>', 
    chat: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>', 
    error: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>' 
  };
  const titles = { screen: 'Screen Analysis', audio: 'Audio Analysis', chat: 'AI Response', error: 'Error' };
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  card.innerHTML = `
    <div class="card-header">
      <span class="card-icon">${icons[isError ? 'error' : type] || icons.chat}</span>
      <span class="card-title">${titles[isError ? 'error' : type] || titles.chat}</span>
      <span class="card-time">${time}</span>
    </div>
    <div class="card-body">${isError ? escapeHtml(content) : renderMarkdown(content)}</div>
  `;

  elements.responses.appendChild(card);
  elements.contentArea.scrollTop = elements.contentArea.scrollHeight;
  return card;
}

function addLoadingCard(type) {
  const card = document.createElement('div');
  card.className = 'response-card loading fade-in';
  card.id = `loading-${type}`;
  const icons = { 
    screen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>', 
    audio: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>', 
    chat: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' 
  };
  card.innerHTML = `
    <div class="card-header">
      <span class="card-icon">${icons[type] || icons.chat}</span>
      <span class="card-title">Analyzing...</span>
    </div>
    <div class="card-body">
      <div class="loading-dots"><span></span><span></span><span></span></div>
      <span>Thinking...</span>
    </div>
  `;
  elements.responses.appendChild(card);
  elements.contentArea.scrollTop = elements.contentArea.scrollHeight;
  return card;
}

function removeLoadingCard(type) {
  const card = document.getElementById(`loading-${type}`);
  if (card) card.remove();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ===== Status Updates =====
function updateStatus(type, status) {
  const el = type === 'screen' ? elements.screenStatus : elements.audioStatus;
  if (!el) return;
  const dot = el.querySelector('.status-dot');
  const text = el.querySelector('.status-text');
  dot.className = 'status-dot';

  const statusMap = {
    screen: {
      ready: { dot: '', text: 'Screen: Ready' },
      capturing: { dot: 'working', text: 'Screen: Capturing...' },
      analyzing: { dot: 'working', text: 'Screen: Analyzing...' },
      done: { dot: 'active', text: 'Screen: Done' },
      error: { dot: 'error', text: 'Screen: Error' }
    },
    audio: {
      off: { dot: '', text: 'Audio: Off' },
      recording: { dot: 'active', text: 'Audio: Listening' },
      analyzing: { dot: 'working', text: 'Audio: Analyzing...' },
      stopped: { dot: '', text: 'Audio: Off' },
      error: { dot: 'error', text: 'Audio: Error' }
    }
  };

  const info = statusMap[type]?.[status];
  if (info) {
    if (info.dot) dot.classList.add(info.dot);
    text.textContent = info.text;
  }

  if (type === 'screen' && (status === 'done' || status === 'error')) {
    setTimeout(() => { dot.className = 'status-dot'; text.textContent = 'Screen: Ready'; }, 3000);
  }
}

// ===== Audio Capture =====
function initAudioCapture() {
  if (typeof AudioCapture === 'undefined') {
    console.warn('AudioCapture class not loaded');
    return;
  }
  audioCapture = new AudioCapture();

  // Pre-warm system audio loopback shortly after UI init so Start is instant on Windows
  setTimeout(() => {
    const savedSystemDevice = elements.settingSystemAudio ? elements.settingSystemAudio.value : 'default';
    audioCapture.setSystemAudioDevice(savedSystemDevice);
    audioCapture.prewarmSystemAudio();
  }, 600);

  audioCapture.onTranscriptUpdate = (data) => {
    // Show transcript as separate timestamped lines
    if (data.latest) {
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const line = document.createElement('div');
      line.className = 'transcript-line';
      line.innerHTML = '<span class="transcript-time">' + time + '</span> ' + data.latest;
      elements.transcriptText.appendChild(line);
    }
    elements.transcriptInterim.textContent = data.interim || '';
    const content = document.getElementById('transcript-content');
    if (content) content.scrollTop = content.scrollHeight;
  };

  // Audio level meter during recording
  audioCapture.onAudioLevel = (level) => {
    if (elements.audioLevelFill) {
      elements.audioLevelFill.style.width = (level * 100) + '%';
    }
  };

  audioCapture.onStatusChange = (data) => {
    updateStatus('audio', data.status);
  };

  audioCapture.onAutoAnalyze = async (transcript) => {
    if (!transcript || transcript.length < 10) return;
    updateStatus('audio', 'analyzing');
    addLoadingCard('audio');
    try {
      const result = await window.api.analyzeAudio(transcript);
      removeLoadingCard('audio');
      if (result.success) {
        addResponseCard('audio', result.content);
      } else {
        addResponseCard('audio', result.error, true);
      }
    } catch (err) {
      removeLoadingCard('audio');
      addResponseCard('audio', err.message, true);
    }
    updateStatus('audio', 'recording');
  };
}

async function toggleAudioCapture() {
  if (!audioCapture) initAudioCapture();
  if (!audioCapture) {
    addResponseCard('audio', 'Audio capture is not available in this environment.', true);
    return;
  }

  isAudioActive = !isAudioActive;
  if (isAudioActive) {
    // Immediate UI feedback while audio endpoints initialize
    elements.btnAudio.disabled = true;
    elements.btnAudio.classList.add('active');
    elements.btnAudio.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg> Starting...';
    if (elements.audioMode) elements.audioMode.disabled = true;
    updateStatus('audio', 'recording');

    // Apply saved audio devices before starting
    const savedMicDevice = elements.settingMicDevice ? elements.settingMicDevice.value : 'default';
    audioCapture.setMicDevice(savedMicDevice);
    const savedSystemDevice = elements.settingSystemAudio ? elements.settingSystemAudio.value : 'default';
    audioCapture.setSystemAudioDevice(savedSystemDevice);

    const mode = elements.audioMode ? elements.audioMode.value : 'system';
    const started = await audioCapture.start(mode);
    elements.btnAudio.disabled = false;
    if (started) {
      elements.btnAudio.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> Stop';
      elements.transcriptArea.classList.remove('hidden');
      elements.audioLevelContainer.classList.remove('hidden');
      updateStatus('audio', 'recording');
    } else {
      isAudioActive = false;
      elements.btnAudio.classList.remove('active');
      elements.btnAudio.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg> Start';
      if (elements.audioMode) elements.audioMode.disabled = false;
      updateStatus('audio', 'error');
    }
  } else {
    audioCapture.stop();
    elements.btnAudio.classList.remove('active');
    elements.btnAudio.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg> Start';
    elements.audioLevelContainer.classList.add('hidden');
    if (elements.audioMode) elements.audioMode.disabled = false;
    updateStatus('audio', 'off');
  }
}

// ===== Chat Input =====
async function sendMessage() {
  const text = elements.userInput.value.trim();
  if (!text) return;
  elements.userInput.value = '';
  if (elements.welcome) elements.welcome.classList.add('hidden');

  addLoadingCard('chat');
  try {
    const context = audioCapture ? audioCapture.getFullTranscript() : '';
    const result = await window.api.aiQuery(text, context);
    removeLoadingCard('chat');
    if (result.success) {
      addResponseCard('chat', result.content);
    } else {
      addResponseCard('chat', result.error, true);
    }
  } catch (err) {
    removeLoadingCard('chat');
    addResponseCard('chat', err.message, true);
  }
}

// ===== Settings =====
async function loadSettings() {
  try {
    const settings = await window.api.getSettings();
    if (settings.mistral?.apiKey) elements.settingApiKey.value = settings.mistral.apiKey;
    if (settings.groq?.apiKey) elements.settingGroqKey.value = settings.groq.apiKey;
    if (settings.openai?.apiKey && elements.settingOpenaiKey) elements.settingOpenaiKey.value = settings.openai.apiKey;
    if (settings.claude?.apiKey && elements.settingClaudeKey) elements.settingClaudeKey.value = settings.claude.apiKey;
    if (settings.custom?.baseUrl && elements.settingCustomBaseUrl) elements.settingCustomBaseUrl.value = settings.custom.baseUrl;
    if (settings.custom?.apiKey && elements.settingCustomKey) elements.settingCustomKey.value = settings.custom.apiKey;
    if (settings.mistral?.model) {
      elements.settingModel.value = settings.mistral.model;
      if (settings.llm?.provider === 'custom' && elements.settingCustomModel) {
        elements.settingCustomModel.value = settings.mistral.model;
      }
    }
    if (settings.overlay?.opacity !== undefined) {
      const pct = Math.round(settings.overlay.opacity * 100);
      elements.settingOpacity.value = pct;
      elements.opacityValue.textContent = pct + '%';
    }
    if (settings.audio?.language) elements.settingAudioLang.value = settings.audio.language;
    if (settings.audio?.autoAnalyze !== undefined) elements.settingAutoAnalyze.checked = settings.audio.autoAnalyze;
    if (settings.audio?.transcriptionProvider) elements.settingTranscriptionProvider.value = settings.audio.transcriptionProvider;
    if (settings.llm?.provider) elements.settingLLMProvider.value = settings.llm.provider;
    if (settings.audio?.systemAudioDeviceId) elements.settingSystemAudio.value = settings.audio.systemAudioDeviceId;
    if (settings.audio?.micDeviceId) elements.settingMicDevice.value = settings.audio.micDeviceId;
    if (settings.profile?.resume) elements.settingResume.value = settings.profile.resume;
    if (settings.profile?.jobDescription) elements.settingJobDesc.value = settings.profile.jobDescription;
    if (settings.response?.length && elements.settingResponseLength) elements.settingResponseLength.value = settings.response.length;
    updateGroqKeyVisibility();
    if (elements.settingLLMProvider.value === 'groq' && settings.groq?.apiKey) {
      await refreshModelsForProvider('groq', settings.mistral?.model, false);
    }
    updateModelList();
    loadSystemAudioDevices();
    loadMicDevices();
  } catch (e) {
    console.error('Failed to load settings:', e);
  }
}

function _getProviderCredentials(provider) {
  if (provider === 'groq') return { apiKey: elements.settingGroqKey?.value.trim() || '' };
  if (provider === 'openai') return { apiKey: elements.settingOpenaiKey?.value.trim() || '' };
  if (provider === 'claude') return { apiKey: elements.settingClaudeKey?.value.trim() || '' };
  if (provider === 'custom') {
    return {
      baseUrl: elements.settingCustomBaseUrl?.value.trim() || '',
      apiKey: elements.settingCustomKey?.value.trim() || ''
    };
  }
  return { apiKey: elements.settingApiKey?.value.trim() || '' };
}

async function refreshModelsForProvider(providerOverride, preferredModel, showStatus = true) {
  const provider = providerOverride || elements.settingLLMProvider.value || 'mistral';
  const groupIdMap = {
    mistral: 'mistral-models',
    groq: 'groq-models',
    openai: 'openai-models',
    claude: 'claude-models',
    custom: 'custom-models'
  };
  const group = document.getElementById(groupIdMap[provider]);
  if (!group || !window.api?.fetchModels) return;

  const creds = _getProviderCredentials(provider);
  if (provider !== 'custom' && !creds.apiKey) {
    if (showStatus && elements.fetchModelsStatus) {
      elements.fetchModelsStatus.textContent = 'Enter an API key first to fetch models.';
    }
    return;
  }
  if (provider === 'custom' && !creds.baseUrl) {
    if (showStatus && elements.fetchModelsStatus) {
      elements.fetchModelsStatus.textContent = 'Enter a Custom Endpoint URL first.';
    }
    return;
  }

  if (showStatus && elements.fetchModelsStatus) {
    elements.fetchModelsStatus.textContent = 'Fetching models...';
  }
  if (elements.btnFetchModels) elements.btnFetchModels.disabled = true;

  try {
    const res = await window.api.fetchModels({ provider, ...creds });
    if (res?.success && Array.isArray(res.models) && res.models.length > 0) {
      const currentVal = preferredModel || elements.settingModel.value;
      group.innerHTML = '';
      res.models.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.display_name && m.display_name !== m.id ? `${m.display_name} (${m.id})` : m.id;
        group.appendChild(opt);
      });
      if (elements.settingLLMProvider.value === provider) {
        const hasCurrent = res.models.some((m) => m.id === currentVal);
        elements.settingModel.value = hasCurrent ? currentVal : res.models[0].id;
        if (provider === 'custom' && elements.settingCustomModel && !elements.settingCustomModel.value.trim()) {
          elements.settingCustomModel.value = elements.settingModel.value;
        }
      }
      if (showStatus && elements.fetchModelsStatus) {
        elements.fetchModelsStatus.textContent = `Loaded ${res.models.length} models from ${provider}.`;
      }
    } else if (showStatus && elements.fetchModelsStatus) {
      elements.fetchModelsStatus.textContent = res?.error || 'No models returned.';
    }
  } catch (e) {
    if (showStatus && elements.fetchModelsStatus) {
      elements.fetchModelsStatus.textContent = 'Fetch failed: ' + e.message;
    }
  } finally {
    if (elements.btnFetchModels) elements.btnFetchModels.disabled = false;
  }
}

function updateGroqKeyVisibility() {
  const llm = elements.settingLLMProvider.value;
  const needsGroq = elements.settingTranscriptionProvider.value === 'groq' || llm === 'groq';
  if (elements.groqKeyGroup) elements.groqKeyGroup.style.display = needsGroq ? 'block' : 'none';
  if (elements.openaiKeyGroup) elements.openaiKeyGroup.style.display = llm === 'openai' ? 'block' : 'none';
  if (elements.claudeKeyGroup) elements.claudeKeyGroup.style.display = llm === 'claude' ? 'block' : 'none';
  if (elements.customProviderGroup) elements.customProviderGroup.style.display = llm === 'custom' ? 'block' : 'none';
}

function updateModelList() {
  const provider = elements.settingLLMProvider.value;
  const groups = {
    mistral: document.getElementById('mistral-models'),
    groq: document.getElementById('groq-models'),
    openai: document.getElementById('openai-models'),
    claude: document.getElementById('claude-models'),
    custom: document.getElementById('custom-models')
  };

  Object.entries(groups).forEach(([key, grp]) => {
    if (grp) grp.style.display = key === provider ? '' : 'none';
  });

  const activeGroup = groups[provider];
  const validValues = activeGroup ? Array.from(activeGroup.querySelectorAll('option')).map((o) => o.value) : [];
  if (!validValues.includes(elements.settingModel.value) && validValues.length > 0) {
    elements.settingModel.value = validValues[0];
  }
}

// Load available system audio devices
async function loadSystemAudioDevices() {
  try {
    // Get all input devices that could be loopback sources
    const allInputs = await AudioCapture.getAudioInputDevices();
    const select = elements.settingSystemAudio;
    const currentValue = select.value;
    select.innerHTML = '<option value="default">Default (Screen Loopback)</option>';
    
    // Add loopback/virtual devices at the top
    const loopbacks = await AudioCapture.getLoopbackDevices();
    loopbacks.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = '⭐ ' + d.label;
      select.appendChild(opt);
    });
    
    // Add all other input devices (some users use virtual cables)
    allInputs.forEach(d => {
      // Skip if already added as loopback
      if (loopbacks.find(l => l.deviceId === d.deviceId)) return;
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label;
      select.appendChild(opt);
    });
    
    if (currentValue) select.value = currentValue;
    console.log('[UI] Loaded system audio devices:', allInputs.length, '(loopback:', loopbacks.length, ')');
  } catch (e) {
    console.error('[UI] Failed to load system audio devices:', e);
  }
}

// Load available mic devices into the dropdown
async function loadMicDevices() {
  try {
    const devices = await AudioCapture.getAudioInputDevices();
    const select = elements.settingMicDevice;
    const currentValue = select.value;
    select.innerHTML = '<option value="default">Default Microphone</option>';
    devices.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label;
      select.appendChild(opt);
    });
    // Restore previous selection if still available
    if (currentValue) select.value = currentValue;
    console.log('[UI] Loaded', devices.length, 'audio input devices');
  } catch (e) {
    console.error('[UI] Failed to load mic devices:', e);
  }
}

// Test mic - start monitoring level from selected device
let micTestStream = null;
let micTestContext = null;
let micTestInterval = null;

function stopMicTest() {
  if (micTestInterval) { clearInterval(micTestInterval); micTestInterval = null; }
  if (micTestStream) { micTestStream.getTracks().forEach(t => t.stop()); micTestStream = null; }
  if (micTestContext) { micTestContext.close().catch(() => {}); micTestContext = null; }
  if (elements.micTestFill) elements.micTestFill.style.width = '0%';
  if (elements.btnTestMic) elements.btnTestMic.textContent = 'Test Mic';
}

async function startMicTest() {
  stopMicTest();
  try {
    const deviceId = elements.settingMicDevice.value;
    const constraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
    if (deviceId && deviceId !== 'default') {
      constraints.audio.deviceId = { exact: deviceId };
    }
    
    micTestStream = await navigator.mediaDevices.getUserMedia(constraints);
    micTestContext = new AudioContext();
    const source = micTestContext.createMediaStreamSource(micTestStream);
    const analyser = micTestContext.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    elements.btnTestMic.textContent = 'Stop Test';
    
    micTestInterval = setInterval(() => {
      analyser.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const v = (dataArray[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / dataArray.length);
      const level = Math.min(100, rms * 800);
      elements.micTestFill.style.width = level + '%';
    }, 80);
  } catch (e) {
    console.error('[UI] Mic test failed:', e);
    stopMicTest();
  }
}

async function saveSettings() {
  const llmProvider = elements.settingLLMProvider.value;
  const customModelInput = elements.settingCustomModel ? elements.settingCustomModel.value.trim() : '';
  const selectedModel = (llmProvider === 'custom' && customModelInput)
    ? customModelInput
    : elements.settingModel.value;

  const settings = {
    'mistral.apiKey': elements.settingApiKey.value,
    'mistral.model': selectedModel,
    'groq.apiKey': elements.settingGroqKey.value,
    'openai.apiKey': elements.settingOpenaiKey ? elements.settingOpenaiKey.value : '',
    'claude.apiKey': elements.settingClaudeKey ? elements.settingClaudeKey.value : '',
    'custom.baseUrl': elements.settingCustomBaseUrl ? elements.settingCustomBaseUrl.value.trim() : '',
    'custom.apiKey': elements.settingCustomKey ? elements.settingCustomKey.value : '',
    'overlay.opacity': parseInt(elements.settingOpacity.value) / 100,
    'audio.language': elements.settingAudioLang.value,
    'audio.autoAnalyze': elements.settingAutoAnalyze.checked,
    'audio.transcriptionProvider': elements.settingTranscriptionProvider.value,
    'llm.provider': elements.settingLLMProvider.value,
    'audio.systemAudioDeviceId': elements.settingSystemAudio.value,
    'audio.micDeviceId': elements.settingMicDevice.value,
    'profile.resume': elements.settingResume.value,
    'profile.jobDescription': elements.settingJobDesc.value,
    'response.length': elements.settingResponseLength ? elements.settingResponseLength.value : 'medium'
  };
  // Apply audio devices to audio capture immediately
  if (audioCapture) {
    audioCapture.setMicDevice(elements.settingMicDevice.value);
    audioCapture.setSystemAudioDevice(elements.settingSystemAudio.value);
  }
  try {
    await window.api.updateSettings(settings);
    toggleSettings(false);
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

function toggleSettings(show) {
  settingsVisible = show !== undefined ? show : !settingsVisible;
  if (settingsVisible) {
    loadSettings();
    elements.settingsPanel.classList.remove('hidden');
  } else {
    elements.settingsPanel.classList.add('hidden');
  }
}

// ===== Stealth Mode =====
let isStealthMode = false; // starts visible by default
function toggleStealthMode() {
  isStealthMode = !isStealthMode;
  window.api.setStealthMode(isStealthMode);
  // Also hide from taskbar when stealth
  window.api.setTaskbarVisible(!isStealthMode);
  elements.btnStealth.classList.toggle('active', !isStealthMode);
  elements.btnStealth.title = isStealthMode
    ? 'Stealth ON — invisible (Ctrl+Shift+H to show)'
    : 'Stealth OFF — visible in screen capture';
  elements.btnStealth.innerHTML = isStealthMode 
    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
}

// ===== New Session =====
function startNewSession() {
  // Clear responses
  elements.responses.innerHTML = '';
  if (elements.welcome) elements.welcome.classList.remove('hidden');
  
  // Clear transcript
  if (audioCapture) audioCapture.clearTranscript();
  elements.transcriptText.innerHTML = '';
  elements.transcriptInterim.textContent = '';
  
  // Clear AI conversation history
  window.api.clearHistory();
}

// ===== Event Listeners =====
elements.btnSend.addEventListener('click', sendMessage);
elements.btnCapture.addEventListener('click', () => window.api.captureScreen());
elements.btnAudio.addEventListener('click', toggleAudioCapture);
elements.btnSettings.addEventListener('click', () => toggleSettings());
elements.btnCloseSettings.addEventListener('click', () => toggleSettings(false));
elements.btnSaveSettings.addEventListener('click', saveSettings);
elements.btnStealth.addEventListener('click', toggleStealthMode);
elements.btnNewSession.addEventListener('click', startNewSession);
elements.btnMinimize.addEventListener('click', () => window.api.minimizeToTray());
elements.btnClearTranscript.addEventListener('click', () => {
  if (audioCapture) audioCapture.clearTranscript();
  elements.transcriptText.innerHTML = '';
  elements.transcriptInterim.textContent = '';
});

elements.userInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});

elements.settingOpacity.addEventListener('input', (e) => {
  elements.opacityValue.textContent = e.target.value + '%';
});

elements.settingTranscriptionProvider.addEventListener('change', updateGroqKeyVisibility);
elements.settingLLMProvider.addEventListener('change', async () => {
  updateGroqKeyVisibility();
  updateModelList();
  if (elements.fetchModelsStatus) elements.fetchModelsStatus.textContent = '';
  const provider = elements.settingLLMProvider.value;
  const creds = _getProviderCredentials(provider);
  if ((provider !== 'custom' && creds.apiKey) || (provider === 'custom' && creds.baseUrl)) {
    await refreshModelsForProvider(provider, null, false);
  }
});
elements.settingGroqKey.addEventListener('blur', () => {
  if (elements.settingLLMProvider.value === 'groq') {
    refreshModelsForProvider('groq', null, false).then(updateModelList);
  }
});
if (elements.btnFetchModels) {
  elements.btnFetchModels.addEventListener('click', () => {
    refreshModelsForProvider(elements.settingLLMProvider.value, null, true).then(updateModelList);
  });
}

// Mic test button
elements.btnTestMic.addEventListener('click', () => {
  if (micTestInterval) { stopMicTest(); } else { startMicTest(); }
});

// Reload devices when settings panel opens or mic device changes
elements.settingMicDevice.addEventListener('focus', loadMicDevices);

// Resume file loader — supports .txt, .md, .pdf, .docx
elements.btnLoadResume.addEventListener('click', () => elements.resumeFileInput.click());
elements.resumeFileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  const ext = file.name.split('.').pop().toLowerCase();
  
  if (ext === 'txt' || ext === 'md') {
    // Plain text — read directly in renderer
    const reader = new FileReader();
    reader.onload = (ev) => {
      elements.settingResume.value = ev.target.result;
    };
    reader.readAsText(file);
  } else if (ext === 'pdf' || ext === 'docx' || ext === 'doc') {
    // Binary formats — send to main process for parsing
    try {
      elements.settingResume.value = 'Loading file...';
      const result = await window.api.parseFile(file.path);
      if (result.success) {
        elements.settingResume.value = result.text;
      } else {
        elements.settingResume.value = 'Error: ' + result.error;
      }
    } catch (err) {
      elements.settingResume.value = 'Error loading file: ' + err.message;
    }
  } else {
    elements.settingResume.value = 'Unsupported file type. Use .txt, .md, .pdf, or .docx';
  }
  
  e.target.value = ''; // reset for re-selecting same file
});

// ===== IPC Event Handlers =====
window.api.onAiResponse((data) => {
  removeLoadingCard(data.type);
  addResponseCard(data.type, data.content);
});

window.api.onAiError((data) => {
  removeLoadingCard(data.type);
  addResponseCard(data.type, data.error, true);
});

window.api.onStatusUpdate((data) => {
  updateStatus(data.type, data.status);
  if (data.status === 'analyzing') addLoadingCard(data.type);
});

window.api.onToggleAudio(() => toggleAudioCapture());
window.api.onClearResponses(() => {
  elements.responses.innerHTML = '';
  if (elements.welcome) elements.welcome.classList.remove('hidden');
});
window.api.onShowSettings(() => toggleSettings(true));
window.api.onToggleStealth(() => toggleStealthMode());

// Copy text to clipboard — works in Electron without focus issues
function copyToClipboard(text) {
  // Try navigator.clipboard first
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => {
      // Fallback: use textarea + execCommand
      fallbackCopy(text);
    });
  }
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

// Event delegation for copy code buttons
document.addEventListener('click', (e) => {
  const copyBtn = e.target.closest('.copy-btn');
  if (!copyBtn) return;
  
  const codeBlock = copyBtn.closest('.code-block');
  if (!codeBlock) return;
  
  const codeEl = codeBlock.querySelector('code');
  if (!codeEl) return;
  
  // Get code text preserving newlines — replace <br> tags with \n, then get text
  const clone = codeEl.cloneNode(true);
  clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  const codeText = clone.innerText || clone.textContent;
  
  copyToClipboard(codeText).then(() => {
    copyBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> Copied!';
    setTimeout(() => {
      copyBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy';
    }, 2000);
  });
});
window.api.onOpacityChanged((value) => {
  const pct = Math.round(value * 100);
  elements.settingOpacity.value = pct;
  elements.opacityValue.textContent = pct + '%';
});

// ===== Window Drag =====
let isDragging = false;
let dragStartX, dragStartY;

const titlebarDrag = document.getElementById('titlebar-drag');
titlebarDrag.addEventListener('mousedown', (e) => {
  isDragging = true;
  dragStartX = e.screenX;
  dragStartY = e.screenY;
});

document.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  const deltaX = e.screenX - dragStartX;
  const deltaY = e.screenY - dragStartY;
  dragStartX = e.screenX;
  dragStartY = e.screenY;
  window.api.windowDrag(deltaX, deltaY);
});

document.addEventListener('mouseup', () => { isDragging = false; });

console.log('Tracer renderer initialized');

}); // end DOMContentLoaded


