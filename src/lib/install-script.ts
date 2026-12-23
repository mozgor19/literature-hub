export const INSTALL_CHANGED = "install-prompt-changed"

/** Runs in the page's HTML: Chrome may offer the installation before React has started. */
export const INSTALL_SCRIPT = `
addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e;dispatchEvent(new Event("${INSTALL_CHANGED}"))});
addEventListener("appinstalled",function(){window.__installPrompt=null;dispatchEvent(new Event("${INSTALL_CHANGED}"))});`
