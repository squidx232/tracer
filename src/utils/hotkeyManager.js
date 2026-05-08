class HotkeyManager {
  constructor() {
    this.shortcuts = new Map();
  }

  register(accelerator, callback) {
    this.shortcuts.set(accelerator, callback);
  }

  unregister(accelerator) {
    this.shortcuts.delete(accelerator);
  }

  unregisterAll() {
    this.shortcuts.clear();
  }

  getAll() {
    return Array.from(this.shortcuts.keys());
  }
}

module.exports = { HotkeyManager };
