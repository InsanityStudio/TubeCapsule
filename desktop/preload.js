/**
 * TubeCapsule Desktop Preload Bridge
 *
 * Exposes a minimal, context-isolated API on window.tubeCapsuleDesktop so the
 * shared web/ frontend can trigger YouTube sign-in/sign-out and reflect live
 * signed-in status without requiring Node integration in the renderer.
 */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tubeCapsuleDesktop', {
  isDesktop: true,
  hasWatchFallback: true,
  platform: process.platform,

  getAuthStatus() {
    return ipcRenderer.invoke('desktop:get-auth-status');
  },

  signIn() {
    return ipcRenderer.invoke('desktop:sign-in');
  },

  signOut() {
    return ipcRenderer.invoke('desktop:sign-out');
  },

  fallbackCommand(cmd, value = 0) {
    return ipcRenderer.invoke('desktop:fallback-cmd', { cmd, value });
  },

  openExternal(url) {
    return ipcRenderer.invoke('desktop:open-external', url);
  },

  onAuthChanged(listener) {
    if (typeof listener !== 'function') {
      return () => {};
    }
    const wrapped = (_event, payload) => {
      listener(payload);
    };
    ipcRenderer.on('desktop:auth-changed', wrapped);
    return () => {
      ipcRenderer.removeListener('desktop:auth-changed', wrapped);
    };
  }
});
