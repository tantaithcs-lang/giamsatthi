const {contextBridge} = require('electron');

/**
 * Minimal, sandbox-safe preload bridge exposing read-only desktop runtime metadata.
 * Keeps contextIsolation=true and nodeIntegration=false for strict exam security.
 */
contextBridge.exposeInMainWorld('desktopProctor', {
  isElectron: true,
  platform: process.platform,
});
