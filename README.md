# 🟢 Tracer - AI-Powered Real-Time Assistant

An Electron desktop overlay app that provides real-time AI assistance using Mistral AI and Groq.

Developed by [@whereishassan](https://linkedin.com/in/whereishassan)

---

## ✨ Features

- **🖥️ Screen Capture & Analysis** — Capture your screen and get AI-powered analysis (uses Mistral Vision)
- **🎙️ Audio Capture & Transcription** — Real-time audio transcription (system audio + microphone)
- **💬 AI Chat** — Chat with AI directly from the overlay
- **👁️ Stealth Mode** — Click the eye icon to hide from screen sharing while staying visible to you
- **📏 Response Length Control** — Choose Short, Medium, Long, or Longer AI responses
- **📄 Document Upload** — Upload PDF and Word documents for AI analysis
- **🔑 Flexible API Keys** — Use Mistral, Groq, or both — only the active provider's key is required
- **🖥️ Cross-Platform** — Works on Windows and macOS

---

## 📁 Project Structure

```
Tracer/
├── source/                        # Cross-platform source code
│   ├── src/
│   │   ├── main/
│   │   │   ├── main.js            # Electron main process
│   │   │   └── preload.js         # IPC bridge (renderer <-> main)
│   │   ├── renderer/
│   │   │   ├── index.html         # App UI
│   │   │   ├── renderer.js        # Frontend logic
│   │   │   └── styles/
│   │   │       └── overlay.css    # App styling
│   │   ├── services/
│   │   │   ├── mistralAI.js       # Mistral + Groq AI integration
│   │   │   ├── screenCapture.js   # Screen capture (Electron desktopCapturer)
│   │   │   └── audioCapture.js    # Audio recording & transcription
│   │   └── utils/
│   │       ├── configStore.js     # Persistent settings (electron-store)
│   │       ├── hotkeyManager.js   # Global hotkey registration
│   │       └── iconHelper.js      # Icon utilities
│   ├── assets/
│   │   ├── tracer-icon.ico        # Windows icon
│   │   ├── tracer-icon.png        # macOS icon
│   │   └── tray-icon.png          # System tray icon
│   ├── build/
│   │   └── entitlements.mac.plist # macOS permissions (mic, screen, camera)
│   ├── package.json               # Dependencies & build configuration
│   ├── build-mac.sh               # macOS build script
│   └── build-win.bat              # Windows build script
├── builds/
│   ├── Windows/                   # Windows portable build (ready to use)
│   └── Mac/                       # macOS build (see instructions below)
├── Tracer-Source.zip              # Zipped source (for transfer to Mac)
└── README.md                      # This file
```

---

## 🍎 Building on macOS — Complete Step-by-Step Guide

### Step 1: Install Homebrew (if you don't have it)

Homebrew is the package manager for macOS. Open **Terminal** (Cmd + Space → type "Terminal") and run:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

After installation, follow the on-screen instructions to add Homebrew to your PATH. Usually:

```bash
# For Apple Silicon (M1/M2/M3/M4):
echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv)"

# For Intel Mac:
echo 'eval "$(/usr/local/bin/brew shellenv)"' >> ~/.zprofile
eval "$(/usr/local/bin/brew shellenv)"
```

Verify it works:
```bash
brew --version
```

---

### Step 2: Install Node.js and npm

```bash
brew install node
```

Verify both are installed:
```bash
node --version    # Should show v18+ or v20+
npm --version     # Should show 9+ or 10+
```

---

### Step 3: Transfer the Source Code to your Mac

**Option A — USB Drive:**
1. Copy `Tracer-Source.zip` to a USB drive
2. Plug into your Mac
3. Copy to your Desktop or Documents folder
4. Double-click to unzip

**Option B — AirDrop:**
1. Right-click `Tracer-Source.zip` → Share → AirDrop
2. Accept on your Mac
3. It will be in your Downloads folder

**Option C — Cloud (Google Drive / OneDrive / iCloud):**
1. Upload `Tracer-Source.zip` to your cloud storage
2. Download it on your Mac

**Option D — Git (if you push to a repo):**
```bash
git clone <your-repo-url>
cd Tracer/source
```

---

### Step 4: Unzip and Open in Terminal

```bash
# Navigate to where you saved the zip (example: Downloads)
cd ~/Downloads

# Unzip (skip if already unzipped)
unzip Tracer-Source.zip -d Tracer-Source

# Enter the source directory
cd Tracer-Source
```

---

### Step 5: Install Dependencies

```bash
npm install
```

This will:
- Download Electron
- Download electron-builder
- Install all required Node.js packages

⏱️ This may take 2-5 minutes on first run.

---

### Step 6: Test the App (Development Mode)

Before building, test that everything works:

```bash
npm start
```

The Tracer overlay should appear. Test the features:
- ✅ Settings panel opens
- ✅ API key fields work
- ✅ Response length selector visible
- ✅ Screen capture works

Press `Ctrl+C` in Terminal to stop the dev version.

---

### Step 7: Build the macOS App

**Option A — Build a .app folder (fastest):**
```bash
npm run build:mac
```

Your built app will be at: `../builds/mac-arm64/Tracer.app` (Apple Silicon) or `../builds/mac/Tracer.app` (Intel)

**Option B — Build a .dmg installer:**
```bash
npm run build:mac:dmg
```

Your DMG will be at: `../builds/Tracer-1.0.0.dmg`

---

### Step 8: Run the Built App

```bash
# Option A: Double-click Tracer.app in Finder
open ../builds/mac-arm64/Tracer.app

# Option B: Drag Tracer.app to your Applications folder
cp -r ../builds/mac-arm64/Tracer.app /Applications/
```

---

### Step 9: Grant macOS Permissions

macOS will ask for permissions the first time you run Tracer:

1. **Screen Recording** — Required for screen capture
   - System Settings → Privacy & Security → Screen Recording → Enable Tracer

2. **Microphone** — Required for audio capture
   - System Settings → Privacy & Security → Microphone → Enable Tracer

3. **Accessibility** — May be needed for global hotkeys
   - System Settings → Privacy & Security → Accessibility → Enable Tracer

⚠️ **"App is damaged" warning?** Since the app isn't signed with an Apple Developer certificate, macOS may block it. To fix:
```bash
# Remove the quarantine flag
xattr -cr /Applications/Tracer.app
# OR right-click the app → Open → click "Open" in the dialog
```

---

## 🪟 Building on Windows

### Step 1: Install Node.js
Download and install from [https://nodejs.org](https://nodejs.org) (LTS version recommended).

### Step 2: Build
```cmd
cd source
npm install
npm run build:win:portable
```

Your portable exe will be at: `..\builds\Tracer-Portable.exe`

Or use the build script:
```cmd
build-win.bat
```

---

## 🚀 Running in Development Mode (Both Platforms)

```bash
cd source
npm install    # Only needed first time
npm start
```

---

## ⚙️ Configuration

### API Keys
Open Tracer → click the ⚙️ gear icon → Settings:

| Setting | Required? | Notes |
|---------|-----------|-------|
| **Mistral API Key** | Required for screen capture | Get from [console.mistral.ai](https://console.mistral.ai) |
| **Groq API Key** | Optional | Get from [console.groq.com](https://console.groq.com) — faster transcription |

You only need the API key for the provider you select. Exception: screen analysis always uses Mistral Vision.

### Providers
- **Transcription Provider** — Mistral or Groq (Groq is faster)
- **LLM Provider** — Mistral or Groq (choose your preference)
- **Response Length** — Short / Medium / Long / Longer

### Default Hotkeys
| Hotkey | Action |
|--------|--------|
| `Ctrl+Shift+Space` | Toggle overlay visibility |
| `Ctrl+Shift+S` | Capture & analyze screen |
| `Ctrl+Shift+A` | Start/stop audio recording |

On macOS, `Ctrl` is replaced with `Cmd` (`⌘`).

---

## 🛡️ Stealth Mode

Click the **👁️ eye icon** in the title bar to activate stealth mode:
- **Your screen**: Tracer remains fully visible and usable
- **Screen share / recording**: Tracer appears as a black/blank rectangle — completely hidden from interviewers or anyone viewing your screen

Click the eye icon again to disable stealth mode.

---

## 🔧 Troubleshooting

### "Mistral API key not configured"
- Make sure you've entered your Mistral API key in Settings
- Screen capture always requires a Mistral key (uses Vision API)
- For chat/audio only, you can use just a Groq key

### macOS: "Tracer is damaged and can't be opened"
```bash
xattr -cr /path/to/Tracer.app
```

### macOS: Screen capture shows black screen
- Go to System Settings → Privacy & Security → Screen Recording
- Enable Tracer
- Restart the app

### macOS: Audio not working
- Go to System Settings → Privacy & Security → Microphone
- Enable Tracer
- Restart the app

### Windows: Screen capture "Access denied"
The app uses Electron's built-in screen capture — no external tools needed. If this happens, try running as Administrator.

---

## 📝 License

MIT License — Built with ❤️ by [@whereishassan](https://linkedin.com/in/whereishassan)