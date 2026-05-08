#!/bin/bash
# ============================================
# Tracer - macOS Build Script
# Run this on your MacBook to build Tracer
# ============================================

echo "🍎 Building Tracer for macOS..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is required. Install it from https://nodejs.org"
    exit 1
fi

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Build for macOS
echo "🔨 Building macOS app..."
npm run build:mac

echo ""
echo "✅ Build complete!"
echo "📁 Find your app in: ../builds/mac/"
echo ""
echo "To create a DMG installer instead, run:"
echo "  npm run build:mac:dmg"