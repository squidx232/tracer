# Tracer

A cross-platform desktop overlay application that provides real-time AI assistance. Built with Electron, Tracer captures screen content and audio, transcribes speech, and delivers AI-powered responses through a lightweight always-on-top interface.

Developed by [@whereishassan](https://linkedin.com/in/whereishassan)

---

## Table of Contents

- [Features](#features)
- [Supported Platforms](#supported-platforms)
- [Installation](#installation)
- [Building from Source](#building-from-source)
- [Configuration](#configuration)
- [Usage](#usage)
- [Stealth Mode](#stealth-mode)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Features

- **Screen Capture and Analysis** -- Capture your screen and receive AI-powered analysis using Mistral Vision.
- **Audio Capture and Transcription** -- Real-time audio transcription from system audio and microphone input.
- **AI Chat** -- Interact with AI directly from the overlay interface.
- **Stealth Mode** -- Hide the application from screen sharing and recording tools while keeping it visible on your display.
- **Response Length Control** -- Configure AI response detail level: Short, Medium, Long, or Longer.
- **Document Upload** -- Upload and analyze PDF and Word documents.
- **Multi-Provider Support** -- Choose between Mistral AI and Groq for transcription and response generation. Only the selected provider's API key is required.
- **Persistent Configuration** -- Settings are saved locally and persist across sessions.

---

## Supported Platforms

| Platform | Architecture | Format |
|----------|-------------|--------|
| Windows 10/11 | x64 | Portable executable |
| macOS 12+ | Intel (x64) and Apple Silicon (arm64) | .app bundle |

---

## Installation

### Windows

1. Download `Tracer-Portable.exe` from the [Releases](https://github.com/squidx232/tracer/releases) page.
2. Run the executable. No installation is required.

### macOS

1. Download `Tracer-macOS.zip` from the [Releases](https://github.com/squidx232/tracer/releases) page.
2. Unzip the archive.
3. Remove the quarantine attribute (required for unsigned applications):
   ```bash
   xattr -cr Tracer.app
   ```
4. Move `Tracer.app` to your Applications folder.
5. Right-click the application and select "Open" on the first launch.

> Note: macOS may display a warning because the application is not signed with an Apple Developer certificate. The `xattr -cr` command resolves this. You only need to run it once per downloaded version.

---

## Building from Source

### Prerequisites

- [Node.js](https://nodejs.org) v18 or later
- npm (included with Node.js)

#### macOS Additional Prerequisites

If you do not have Node.js installed, install it via Homebrew:

```bash
# Install Homebrew (if not already installed)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install Node.js
brew install node

# Verify installation
node --version
npm --version
```

### Clone the Repository

```bash
git clone https://github.com/squidx232/tracer.git
cd tracer
```

### Install Dependencies

```bash
npm install
```

### Run in Development Mode

```bash
npm start
```

### Build for Distribution

**Windows:**
```bash
npm run build:win:portable
```
Output: `dist/Tracer-Portable.exe`

**macOS:**
```bash
npm run build:mac
```
Output: `dist/mac-arm64/Tracer.app` (Apple Silicon) or `dist/mac/Tracer.app` (Intel)

**macOS DMG installer:**
```bash
npm run build:mac:dmg
```

### Automated Builds (CI/CD)

This repository includes a GitHub Actions workflow that automatically builds both Windows and macOS versions on every push to the `main` branch. Build artifacts are available in the Actions tab of the repository.

---

## Configuration

Open the application and click the gear icon to access Settings.

### API Keys

| Provider | Required | Purpose | Where to Obtain |
|----------|----------|---------|-----------------|
| Mistral AI | Required for screen analysis; optional for chat and transcription | Vision-based screen analysis, chat, transcription | [console.mistral.ai](https://console.mistral.ai) |
| Groq | Optional | Faster transcription and chat responses | [console.groq.com](https://console.groq.com) |

You only need to provide an API key for the provider you intend to use. The exception is screen analysis, which always requires a Mistral API key (Groq does not offer a vision model).

### Provider Selection

- **Transcription Provider** -- Choose Mistral or Groq for audio transcription.
- **LLM Provider** -- Choose Mistral or Groq for AI chat responses.

### Response Length

Control the verbosity of AI responses:

| Setting | Description |
|---------|-------------|
| Short | Concise bullet points, 3-5 lines maximum |
| Medium | Balanced detail with structured formatting (default) |
| Long | Detailed explanations with examples and context |
| Longer | Comprehensive coverage including edge cases and extended analysis |

---

## Usage

1. Launch the application.
2. Configure your API key(s) in Settings.
3. Select your preferred transcription and LLM providers.
4. Use the overlay controls or keyboard shortcuts to capture screen content, record audio, or chat with the AI.

---

## Stealth Mode

Click the eye icon in the title bar to activate stealth mode. When enabled:

- **Your display:** The application remains fully visible and interactive.
- **Screen sharing and recording:** The application window appears as a blank or black rectangle, completely hidden from anyone viewing your shared screen.

Click the eye icon again to disable stealth mode and restore normal visibility in screen captures.

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| Ctrl+Shift+Space | Toggle overlay visibility |
| Ctrl+Shift+S | Capture and analyze screen |
| Ctrl+Shift+A | Start or stop audio recording |

On macOS, substitute Ctrl with Cmd.

---

## Project Structure

```
tracer/
  src/
    main/
      main.js              -- Electron main process
      preload.js           -- IPC bridge between main and renderer
    renderer/
      index.html           -- Application interface
      renderer.js          -- Frontend logic and rendering
      styles/
        overlay.css        -- Application styling
    services/
      mistralAI.js         -- Mistral AI and Groq integration
      screenCapture.js     -- Screen capture via Electron desktopCapturer
      audioCapture.js      -- Audio recording and transcription
    utils/
      configStore.js       -- Persistent configuration storage
      hotkeyManager.js     -- Global hotkey registration
      iconHelper.js        -- Icon utilities
  assets/
    tracer-icon.ico        -- Windows application icon
    tracer-icon.png        -- macOS application icon
    tray-icon.png          -- System tray icon
  .github/
    workflows/
      build.yml            -- CI/CD pipeline for automated builds
  package.json             -- Dependencies and build configuration
```

---

## Troubleshooting

### macOS: "Tracer is damaged and can't be opened"

Remove the quarantine attribute:
```bash
xattr -cr /path/to/Tracer.app
```

### macOS: Screen capture returns a black image

Grant screen recording permission:
1. Open System Settings.
2. Navigate to Privacy and Security, then Screen Recording.
3. Enable Tracer.
4. Restart the application.

### macOS: Audio capture is not working

Grant microphone permission:
1. Open System Settings.
2. Navigate to Privacy and Security, then Microphone.
3. Enable Tracer.
4. Restart the application.

### "Mistral API key not configured"

- Verify that your Mistral API key is entered in Settings.
- Screen capture always requires a Mistral API key regardless of the selected LLM provider.
- For chat and transcription only, you may use Groq without a Mistral key.

### Windows: Application fails to start

Run the application as Administrator or check that your antivirus software is not blocking it.

---

## License

MIT License

---

Built by [@whereishassan](https://linkedin.com/in/whereishassan)