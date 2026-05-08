const Store = require('electron-store');

class ConfigStore {
  constructor() {
    this.store = new Store({
      name: 'cluely-config',
      defaults: {
        overlay: {
          opacity: 0.9,
          width: 420,
          height: 600,
          x: null,
          y: null
        },
        mistral: {
          apiKey: '',
          model: 'mistral-large-latest'
        },
        audio: {
          autoAnalyze: true,
          analyzeDelay: 5000,
          language: 'en-US'
        },
        hotkeys: {
          toggle: 'CommandOrControl+Shift+Space',
          captureScreen: 'CommandOrControl+Shift+S',
          toggleAudio: 'CommandOrControl+Shift+A',
          quit: 'CommandOrControl+Shift+Q'
        },
        theme: 'dark'
      }
    });
  }

  get(key, defaultValue) {
    return this.store.get(key, defaultValue);
  }

  set(key, value) {
    this.store.set(key, value);
  }

  getAll() {
    return this.store.store;
  }

  reset() {
    this.store.clear();
  }
}

module.exports = { ConfigStore };
