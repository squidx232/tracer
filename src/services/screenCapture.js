const { desktopCapturer } = require('electron');

class ScreenCapture {
  constructor() {
    this.lastCapture = null;
  }

  async capture() {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 }
      });

      if (!sources || sources.length === 0) {
        throw new Error('No screen sources available');
      }

      // Use the primary screen (first source)
      const primaryScreen = sources[0];
      const thumbnail = primaryScreen.thumbnail;

      // Convert NativeImage to PNG base64
      const pngBuffer = thumbnail.toPNG();
      const base64 = pngBuffer.toString('base64');
      this.lastCapture = base64;

      return base64;
    } catch (error) {
      console.error('Screen capture failed:', error);
      throw new Error('Screen capture failed: ' + error.message);
    }
  }

  getLastCapture() {
    return this.lastCapture;
  }
}

module.exports = { ScreenCapture };