const fs = require('fs');
const path = require('path');

function createTrayIcon() {
  const assetsDir = path.join(__dirname, '..', '..', 'assets');
  const iconPath = path.join(assetsDir, 'tray-icon.png');

  if (fs.existsSync(iconPath)) {
    return iconPath;
  }

  // Create a minimal 16x16 PNG icon (blue circle)
  // This is a pre-generated minimal PNG
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
    0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, // IHDR chunk
    0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x10, // 16x16
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0xF3, 0xFF, 0x61 // 8-bit RGBA
  ]);

  // For a proper icon, we'll create a simple SVG-based approach
  // But for now, generate a minimal valid PNG
  const { nativeImage } = require('electron');
  
  // Create a 16x16 image with a colored square
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Create a rounded-ish cyan/blue icon
      const cx = x - size / 2;
      const cy = y - size / 2;
      const dist = Math.sqrt(cx * cx + cy * cy);
      
      if (dist < size / 2 - 1) {
        buffer[idx] = 0x00;     // R
        buffer[idx + 1] = 0xD4; // G  
        buffer[idx + 2] = 0xFF; // B
        buffer[idx + 3] = 0xFF; // A
      } else if (dist < size / 2) {
        buffer[idx] = 0x00;
        buffer[idx + 1] = 0xA0;
        buffer[idx + 2] = 0xCC;
        buffer[idx + 3] = 0x80; // Semi-transparent edge
      } else {
        buffer[idx] = 0x00;
        buffer[idx + 1] = 0x00;
        buffer[idx + 2] = 0x00;
        buffer[idx + 3] = 0x00; // Transparent
      }
    }
  }

  const img = nativeImage.createFromBuffer(buffer, { width: size, height: size });
  const pngData = img.toPNG();
  
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }
  
  fs.writeFileSync(iconPath, pngData);
  return iconPath;
}

module.exports = { createTrayIcon };
