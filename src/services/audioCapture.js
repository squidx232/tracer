/**
 * AudioCapture - Reliable audio capture for Electron
 * - System audio: uses getDisplayMedia with audio:true (loopback)
 * - Microphone: uses getUserMedia
 * - Both: combines both streams
 * Records audio chunks, converts to base64, sends to main process for AI analysis
 */
class AudioCapture {
  constructor() {
    this.isRecording = false;
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.stream = null;
    this.mode = 'system';
    this.mimeType = 'audio/webm';
    this.selectedMicDeviceId = null; // user-selected mic device
    this.onTranscriptUpdate = null;
    this.onStatusChange = null;
    this.onAutoAnalyze = null;
    this.onAudioLevel = null; // callback for audio level visualization
    this.accumulatedTranscript = '';
    this.lastAnalyzedText = ''; // track what was already sent to AI
    this.chunkInterval = null;
    this.chunkDuration = 20000; // 20 seconds per cycle
    this.isProcessing = false;
    this._audioContext = null;
    this._monitorContext = null;
    this._analyser = null;
    this._levelInterval = null;
    this._cachedLoopbackDevices = null;
    this._loopbackCheckedAt = 0;
    this._warmSystemStream = null;
    this._prewarmPromise = null;
    this._micStream = null;
    this._sysStream = null;

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        this._cachedLoopbackDevices = null;
        this._loopbackCheckedAt = 0;
      });
    }
  }

  async prewarmSystemAudio() {
    if (this._warmSystemStream && this._warmSystemStream.active &&
        this._warmSystemStream.getAudioTracks().some(t => t.readyState === 'live')) {
      return this._warmSystemStream;
    }
    if (this._prewarmPromise) return this._prewarmPromise;

    this._prewarmPromise = (async () => {
      try {
        const t0 = performance.now();
        const stream = await this._acquireSystemAudioStream();
        if (stream && stream.getAudioTracks().some(t => t.readyState === 'live')) {
          this._warmSystemStream = stream;
          console.log(`[Audio] Pre-warmed system audio in ${(performance.now() - t0).toFixed(0)} ms`);
        }
        return this._warmSystemStream;
      } catch (e) {
        console.warn('[Audio] Pre-warm system audio skipped:', e.message);
        return null;
      } finally {
        this._prewarmPromise = null;
      }
    })();

    return this._prewarmPromise;
  }

  // Get list of available audio input devices
  static async getAudioInputDevices() {
    try {
      // Need to request permission first to get device labels
      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      tempStream.getTracks().forEach(t => t.stop());

      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter(d => d.kind === 'audioinput')
        .map(d => ({ deviceId: d.deviceId, label: d.label || 'Microphone ' + d.deviceId.substring(0, 8) }));
    } catch (e) {
      console.error('[Audio] Failed to enumerate devices:', e);
      return [];
    }
  }

  // Get audio output devices (for system audio selection)
  static async getAudioOutputDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter(d => d.kind === 'audiooutput')
        .map(d => ({ deviceId: d.deviceId, label: d.label || 'Speaker ' + d.deviceId.substring(0, 8) }));
    } catch (e) {
      console.error('[Audio] Failed to enumerate output devices:', e);
      return [];
    }
  }

  // Get loopback/virtual input devices (Stereo Mix, What U Hear, etc.)
  static async getLoopbackDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter(d => d.kind === 'audioinput')
        .filter(d => {
          const label = (d.label || '').toLowerCase();
          return label.includes('stereo mix') || label.includes('what u hear') || 
                 label.includes('loopback') || label.includes('wave out') ||
                 label.includes('virtual') || label.includes('cable');
        })
        .map(d => ({ deviceId: d.deviceId, label: d.label }));
    } catch (e) {
      return [];
    }
  }

  setSystemAudioDevice(deviceId) {
    this.selectedSystemDeviceId = deviceId;
  }

  setMicDevice(deviceId) {
    this.selectedMicDeviceId = deviceId;
  }

  async _getSystemAudioStream() {
    // Fast path: return already pre-warmed system audio stream if live
    if (this._warmSystemStream && this._warmSystemStream.active &&
        this._warmSystemStream.getAudioTracks().some(t => t.readyState === 'live')) {
      console.log('[Audio] Using pre-warmed system audio stream (0 ms)');
      return this._warmSystemStream;
    }
    if (this._prewarmPromise) {
      const warmed = await this._prewarmPromise;
      if (warmed && warmed.active && warmed.getAudioTracks().some(t => t.readyState === 'live')) {
        return warmed;
      }
    }
    const stream = await this._acquireSystemAudioStream();
    this._warmSystemStream = stream;
    return stream;
  }

  async _acquireSystemAudioStream() {
    // Strategy 1: If a specific loopback/virtual device is selected, use getUserMedia
    if (this.selectedSystemDeviceId && this.selectedSystemDeviceId !== 'default') {
      try {
        console.log('[Audio] Using selected system audio device:', this.selectedSystemDeviceId);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: { exact: this.selectedSystemDeviceId },
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          },
          video: false
        });
        
        const tracks = stream.getAudioTracks();
        console.log('[Audio] System audio via selected device:', tracks.length, 'tracks');
        tracks.forEach(t => console.log('[Audio] Track:', t.label, t.readyState));
        
        if (tracks.length > 0) return stream;
      } catch(e) {
        console.warn('[Audio] Selected device failed, falling back to loopback:', e.message);
      }
    }

    // Strategy 2: Try to find a loopback/virtual audio device automatically (cached)
    try {
      const now = Date.now();
      if (!this._cachedLoopbackDevices || (now - this._loopbackCheckedAt) > 30000) {
        this._cachedLoopbackDevices = await AudioCapture.getLoopbackDevices();
        this._loopbackCheckedAt = now;
      }
      const loopbackDevices = this._cachedLoopbackDevices;
      if (loopbackDevices.length > 0) {
        console.log('[Audio] Found loopback device:', loopbackDevices[0].label);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: { exact: loopbackDevices[0].deviceId },
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          },
          video: false
        });
        
        if (stream.getAudioTracks().length > 0) {
          console.log('[Audio] Using loopback device:', loopbackDevices[0].label);
          return stream;
        }
      }
    } catch(e) {
      console.warn('[Audio] Loopback device failed:', e.message);
    }

    // Strategy 3: Fall back to Electron's getDisplayMedia loopback
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 1, height: 1, frameRate: 1 },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 48000
        },
        systemAudio: 'include'
      });

      // Kill the video track immediately - we only want audio
      stream.getVideoTracks().forEach(track => {
        track.stop();
        stream.removeTrack(track);
      });

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        throw new Error('No system audio track available');
      }

      console.log('[Audio] System audio via display loopback:', audioTracks.length, 'tracks');
      audioTracks.forEach(t => console.log('[Audio] Track:', t.label, t.readyState));

      return stream;
    } catch (error) {
      console.error('System audio error:', error);
      throw new Error('Could not capture system audio. Try enabling "Stereo Mix" in Windows Sound Settings, or use "Both" mode. Error: ' + error.message);
    }
  }

  async _getMicStream() {
    try {
      const audioConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      };

      // Use selected device if available
      if (this.selectedMicDeviceId && this.selectedMicDeviceId !== 'default') {
        audioConstraints.deviceId = { exact: this.selectedMicDeviceId };
      }

      console.log('[Audio] Requesting mic with constraints:', JSON.stringify(audioConstraints));
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false
      });

      const tracks = stream.getAudioTracks();
      console.log('[Audio] Mic stream obtained:', tracks.length, 'tracks');
      tracks.forEach(t => {
        console.log('[Audio] Track:', t.label, 'enabled:', t.enabled, 'readyState:', t.readyState, 'muted:', t.muted);
        const settings = t.getSettings();
        console.log('[Audio] Track settings:', JSON.stringify(settings));
      });

      return stream;
    } catch (error) {
      console.error('[Audio] Mic access error:', error);
      throw new Error('Microphone access denied: ' + error.message);
    }
  }

  async _combineStreams(stream1, stream2) {
    if (!this._audioContext || this._audioContext.state === 'closed') {
      this._audioContext = new AudioContext();
    } else if (this._audioContext.state === 'suspended') {
      await this._audioContext.resume();
    }
    const ctx = this._audioContext;
    const dest = ctx.createMediaStreamDestination();
    
    if (stream1 && stream1.getAudioTracks().length > 0) {
      ctx.createMediaStreamSource(stream1).connect(dest);
    }
    if (stream2 && stream2.getAudioTracks().length > 0) {
      ctx.createMediaStreamSource(stream2).connect(dest);
    }
    
    return dest.stream;
  }

  async start(mode = 'system') {
    if (this.isRecording) return true;
    this.mode = mode;
    const tStart = performance.now();

    try {
      let finalStream = null;
      this._notifyStatus('recording', 'Starting ' + mode + ' capture...');

      if (mode === 'system') {
        finalStream = await this._getSystemAudioStream();
        this._sysStream = finalStream;
        this._micStream = null;
      } else if (mode === 'mic') {
        finalStream = await this._getMicStream();
        this._micStream = finalStream;
        this._sysStream = null;
      } else if (mode === 'both') {
        const [sysRes, micRes] = await Promise.allSettled([
          this._getSystemAudioStream(),
          this._getMicStream()
        ]);
        const sysStream = sysRes.status === 'fulfilled' ? sysRes.value : null;
        const micStream = micRes.status === 'fulfilled' ? micRes.value : null;
        if (sysRes.status === 'rejected') console.warn('No system audio:', sysRes.reason?.message);
        if (micRes.status === 'rejected') console.warn('No mic:', micRes.reason?.message);
        this._sysStream = sysStream;
        this._micStream = micStream;
        
        if (!sysStream && !micStream) throw new Error('No audio sources available');
        if (sysStream && micStream) {
          finalStream = await this._combineStreams(sysStream, micStream);
        } else {
          finalStream = sysStream || micStream;
        }
      }
      console.log(`[Audio] Stream acquired in ${(performance.now() - tStart).toFixed(0)} ms (mode=${mode})`);

      if (!finalStream || finalStream.getAudioTracks().length === 0) {
        throw new Error('No audio tracks in stream');
      }

      this.stream = finalStream;
      this.isRecording = true;
      this.audioChunks = [];

      // Choose supported mime type
      this.mimeType = 'audio/webm';
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        this.mimeType = 'audio/webm;codecs=opus';
      }

      this._startRecorder();
      this._startLevelMonitor(finalStream);

      this._notifyStatus('recording', 'Listening (' + mode + ')...');

      if (this.onTranscriptUpdate) {
        this.onTranscriptUpdate({ final: this.accumulatedTranscript, interim: 'Listening... will transcribe in a few seconds', full: '' });
      }

      // Periodic transcription: stop recorder, grab complete blob, restart
      this.chunkInterval = setInterval(() => this._cycleRecorder(), this.chunkDuration);

      return true;
    } catch (error) {
      console.error('Start failed:', error);
      this._notifyStatus('error', error.message);
      this.isRecording = false;
      return false;
    }
  }

  _startRecorder() {
    this.audioChunks = [];
    this.mediaRecorder = new MediaRecorder(this.stream, { mimeType: this.mimeType });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.audioChunks.push(event.data);
        console.log('[Audio] Data chunk received: ' + (event.data.size / 1024).toFixed(1) + ' KB (total chunks: ' + this.audioChunks.length + ')');
      }
    };

    this.mediaRecorder.onerror = (event) => {
      console.error('[Audio] Recorder error:', event.error);
      this._notifyStatus('error', 'Recording error');
    };

    // Record continuously — we'll stop+restart to get complete WebM blobs
    this.mediaRecorder.start();
    console.log('[Audio] Recorder started, mimeType:', this.mimeType, 'state:', this.mediaRecorder.state);
    console.log('[Audio] Stream tracks:', this.stream.getTracks().map(t => t.kind + '/' + t.label + '/' + t.readyState).join(', '));
  }

  _cycleRecorder() {
    if (!this.isRecording || this.isProcessing) {
      console.log('[Audio] Cycle skipped: isRecording=' + this.isRecording + ' isProcessing=' + this.isProcessing);
      return;
    }
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
      console.log('[Audio] Cycle skipped: recorder state=' + (this.mediaRecorder?.state || 'null'));
      return;
    }

    console.log('[Audio] Cycling recorder... chunks collected:', this.audioChunks.length);

    // Stop the current recorder — this triggers a final ondataavailable
    // and produces a complete, valid WebM file from the collected chunks
    this.mediaRecorder.onstop = () => {
      const chunks = [...this.audioChunks];
      console.log('[Audio] Recorder stopped. Total chunks to process:', chunks.length, 'Total size:', chunks.reduce((s, c) => s + c.size, 0), 'bytes');
      // Restart recording immediately so we don't miss audio
      if (this.isRecording && this.stream && this.stream.active) {
        this._startRecorder();
      }
      // Process the completed chunks in background
      this._processCompleteAudio(chunks);
    };

    this.mediaRecorder.stop();
  }

  async _processCompleteAudio(chunks) {
    if (chunks.length === 0) return;
    this.isProcessing = true;

    try {
      // This blob is a complete, valid WebM file because the MediaRecorder
      // was started and stopped cleanly, so it has proper headers and footers
      const blob = new Blob(chunks, { type: this.mimeType });
      if (blob.size < 1000) { this.isProcessing = false; return; }

      console.log('Processing complete audio: ' + (blob.size / 1024).toFixed(1) + ' KB');

      if (this.onTranscriptUpdate) {
        this.onTranscriptUpdate({ final: this.accumulatedTranscript, interim: '(transcribing...)', full: this.accumulatedTranscript });
      }

      // Check if audio contains actual sound (not just silence)
      const audioData = await blob.arrayBuffer();
      const silenceCheck = new Uint8Array(audioData);
      let energy = 0;
      // Sample the raw bytes to estimate energy (skip WebM header ~100 bytes)
      const startOffset = Math.min(200, silenceCheck.length);
      for (let i = startOffset; i < silenceCheck.length; i++) {
        const v = (silenceCheck[i] - 128);
        energy += v * v;
      }
      const avgEnergy = energy / Math.max(1, silenceCheck.length - startOffset);
      console.log('[Audio] Average energy:', avgEnergy.toFixed(2));

      if (avgEnergy < 5) {
        console.log('[Audio] Audio appears to be silence, skipping transcription');
        this.isProcessing = false;
        if (this.onTranscriptUpdate) {
          this.onTranscriptUpdate({
            final: this.accumulatedTranscript,
            latest: null,
            interim: '(silence detected - speak louder or check mic)',
            full: this.accumulatedTranscript
          });
        }
        return;
      }

      // Convert to base64 using FileReader for reliability
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          // reader.result is "data:audio/webm;base64,XXXX" — strip the prefix
          const dataUrl = reader.result;
          const b64 = dataUrl.split(',')[1];
          resolve(b64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      // Send to main process
      console.log('[Audio] Sending base64 to main process, length:', base64.length, '(~' + Math.round(base64.length * 3 / 4 / 1024) + ' KB)');
      const result = await window.api.transcribeAudio(base64);
      console.log('[Audio] Transcription result:', JSON.stringify(result).substring(0, 200));

      if (result.success && result.text && result.text.trim().length > 0) {
        const newText = result.text.trim();
        this.accumulatedTranscript += newText + '\n';

        if (this.onTranscriptUpdate) {
          this.onTranscriptUpdate({ 
            final: this.accumulatedTranscript, 
            latest: newText,
            interim: '', 
            full: this.accumulatedTranscript 
          });
        }

        // Auto-analyze only NEW text (not already analyzed)
        if (this.onAutoAnalyze) {
          const newContent = this.accumulatedTranscript.substring(this.lastAnalyzedText.length).trim();
          if (newContent.length > 20) {
            // Send only the latest transcription to the AI
            this.lastAnalyzedText = this.accumulatedTranscript;
            this.onAutoAnalyze(newContent);
          }
        }
      } else {
        if (this.onTranscriptUpdate) {
          this.onTranscriptUpdate({ 
            final: this.accumulatedTranscript,
            latest: null,
            interim: result.error ? '(Error: ' + result.error + ')' : '(listening...)', 
            full: this.accumulatedTranscript 
          });
        }
      }
    } catch (err) {
      console.error('Chunk process error:', err);
      if (this.onTranscriptUpdate) {
        this.onTranscriptUpdate({ final: this.accumulatedTranscript, interim: '(error: ' + err.message + ')', full: this.accumulatedTranscript });
      }
    }

    this.isProcessing = false;
  }

  stop() {
    if (!this.isRecording) return;
    this.isRecording = false;

    if (this.chunkInterval) { clearInterval(this.chunkInterval); this.chunkInterval = null; }

    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      // Grab final audio
      this.mediaRecorder.onstop = () => {
        const chunks = [...this.audioChunks];
        this.audioChunks = [];
        if (chunks.length > 0) {
          this._processCompleteAudio(chunks);
        }
      };
      this.mediaRecorder.stop();
    }

    // Stop mic tracks (clears OS mic indicator) while keeping _warmSystemStream ready for instant restart
    if (this._micStream) {
      this._micStream.getTracks().forEach(t => t.stop());
      this._micStream = null;
    }
    if (this.stream && this.stream !== this._warmSystemStream) {
      this.stream.getTracks().forEach(t => {
        if (!this._warmSystemStream || !this._warmSystemStream.getTracks().includes(t)) {
          t.stop();
        }
      });
    }
    this.stream = null;
    this._sysStream = null;
    this._stopLevelMonitor();

    this._notifyStatus('stopped', 'Stopped');
  }

  toggle(mode) {
    if (this.isRecording) { this.stop(); return false; }
    else { this.start(mode || this.mode); return true; }
  }

  getFullTranscript() { return this.accumulatedTranscript.trim(); }

  clearTranscript() {
    this.accumulatedTranscript = '';
    this.lastAnalyzedText = '';
    if (this.onTranscriptUpdate) this.onTranscriptUpdate({ final: '', interim: '', full: '' });
  }

  _startLevelMonitor(stream) {
    try {
      // Reuse a single AudioContext for level monitoring to avoid cold WASAPI startup
      if (!this._monitorContext || this._monitorContext.state === 'closed') {
        this._monitorContext = new AudioContext();
      } else if (this._monitorContext.state === 'suspended') {
        this._monitorContext.resume().catch(() => {});
      }
      const ctx = this._monitorContext;
      const source = ctx.createMediaStreamSource(stream);
      this._analyser = ctx.createAnalyser();
      this._analyser.fftSize = 256;
      source.connect(this._analyser);
      // Don't connect to destination — we just want to analyse, not play back

      const dataArray = new Uint8Array(this._analyser.frequencyBinCount);

      this._levelInterval = setInterval(() => {
        if (!this._analyser) return;
        this._analyser.getByteTimeDomainData(dataArray);

        // Calculate RMS level (0-1 range)
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = (dataArray[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        const level = Math.min(1, rms * 8); // amplify significantly for visibility

        if (this.onAudioLevel) {
          this.onAudioLevel(level);
        }
      }, 100); // Update 10 times per second
    } catch (e) {
      console.warn('[Audio] Level monitor failed:', e.message);
    }
  }

  _stopLevelMonitor() {
    if (this._levelInterval) {
      clearInterval(this._levelInterval);
      this._levelInterval = null;
    }
    if (this._monitorContext) {
      this._monitorContext.close().catch(() => {});
      this._monitorContext = null;
    }
    this._analyser = null;
    if (this.onAudioLevel) this.onAudioLevel(0);
  }

  _notifyStatus(status, message) {
    if (this.onStatusChange) this.onStatusChange({ status, message });
  }

  destroy() { this.stop(); this.mediaRecorder = null; }
}

window.AudioCapture = AudioCapture;
