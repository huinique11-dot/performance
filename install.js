// 앱으로 설치하기: 브라우저가 주는 설치 기회를 잡아 두고, 첫 화면 버튼에서 쓴다
window.__installPrompt = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); window.__installPrompt = e;
  window.dispatchEvent(new Event("installready"));
});
window.addEventListener("appinstalled", () => { window.__installPrompt = null; window.dispatchEvent(new Event("installready")); });
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
