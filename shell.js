'use strict';
// หน้าหลักบน GitHub Pages: แสดงเว็บยืม (Apps Script) และเปิดกล้องในหน้าเดียวกัน
// The Apps Script frame has no camera permission, so the camera runs in a
// same-origin frame here and talks directly to the borrow form.
const appUrl = 'https://script.google.com/macros/s/AKfycbwj8Mpzjb4msQFCOttAVv5EUz8pjpRib6Oh-vLmLT31UX-5PAMoTosqyV91p71eC1nd/exec';
const formOrigin = 'https://n-fp3fkppmka2u6nhsdq7h5txnlwxnmktgzbcoi7i-0lu-script.googleusercontent.com';
const protocol = 'borrow-shell-v1';
const ua = navigator.userAgent;
const isLine = /\bLine\//i.test(ua);
const inApp = isLine || /FBAN|FBAV|FB_IAB|Instagram/i.test(ua);
let device = pickDevice(new URLSearchParams(location.search));
let cameraFrame = null;

// Only the device number is forwarded, exactly like the existing QR links.
function pickDevice(params) {
  const type = String(params.get('type') || params.get('deviceType') || params.get('device') || 'PC').toUpperCase();
  const id = params.get('id') || params.get('pc') || params.get('deviceId') || '';
  return /^(PC|VR)$/.test(type) && /^[1-9]\d{0,3}$/.test(id) ? {type, id} : null;
}

function pageLink(extra) {
  const url = new URL(location.origin + location.pathname);
  if (device) { url.searchParams.set('type', device.type); url.searchParams.set('id', device.id); }
  if (extra) url.searchParams.set(extra, '1');
  return url.href;
}

function closeCamera(frame = cameraFrame) {
  if (!frame) return;
  if (frame === cameraFrame) cameraFrame = null;
  frame.hidden = true;
  frame.style.display = 'none';
  // Let a final cancel message reach the form before its source disappears.
  setTimeout(() => frame.remove(), 200);
}

function openCamera(formWindow) {
  closeCamera();
  const frame = document.createElement('iframe');
  frame.id = 'cameraFrame';
  frame.title = 'ยืนยันใบหน้าผู้ยืม';
  frame.allow = 'camera; autoplay';
  window.borrowShell = Object.freeze({
    formWindow, inApp,
    close: () => closeCamera(frame),
    openExternal,
    copyLink: () => navigator.clipboard.writeText(pageLink())
  });
  cameraFrame = frame;
  frame.src = './camera/index.html';
  document.body.append(frame);
  frame.focus();
}

function openExternal() {
  if (isLine) location.href = pageLink('openExternalBrowser');
  else if (/Android/i.test(ua)) {
    location.href = pageLink().replace(/^https:/, 'intent:') +
      '#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end';
  } else location.href = pageLink().replace(/^https:/, 'x-safari-https:');
}

window.addEventListener('message', event => {
  const data = event.data;
  if (event.origin !== formOrigin || !data || data.protocol !== protocol || !event.source || event.source.top !== window) return;
  if (data.kind === 'hello') event.source.postMessage({protocol, kind:'linked'}, formOrigin);
  else if (data.kind === 'open') {
    device = pickDevice(new URLSearchParams({type:String(data.type), id:String(data.device)})) || device;
    openCamera(event.source);
  } else if (data.kind === 'close') closeCamera();
});

// LINE's in-app browser refuses the camera, so move to Chrome/Safari before any typing.
// The parameter is LINE's documented switch; if it is ignored, the page loads here once, without looping.
function leaveLine() {
  const url = pageLink('openExternalBrowser');
  location.replace(url);
  document.getElementById('loadingText').textContent = 'กำลังเปิดใน Chrome หรือ Safari เพื่อใช้กล้อง';
  document.getElementById('openOutside').href = url;
  document.getElementById('stayHere').addEventListener('click', () => {
    document.getElementById('outside').hidden = true;
    startApp();
  });
  setTimeout(() => {
    document.getElementById('loadingText').textContent = 'เปิดระบบยืมในเบราว์เซอร์แล้ว ถ้ายังไม่เปิดให้กดปุ่มด้านล่าง';
    document.getElementById('outside').hidden = false;
  }, 2500);
}

function startApp() {
  document.getElementById('loadingText').textContent = 'กำลังเปิดระบบยืม-คืนอุปกรณ์';
  const target = new URL(appUrl);
  if (device) { target.searchParams.set('type', device.type); target.searchParams.set('id', device.id); }
  const direct = document.getElementById('direct');
  direct.href = target.href;
  setTimeout(() => { direct.hidden = false; }, 12000);
  const app = document.createElement('iframe');
  app.id = 'appFrame';
  app.title = 'ระบบยืม-คืนอุปกรณ์';
  app.allow = 'fullscreen; clipboard-write; autoplay';
  // Google answers 404 (/macros/u/1/...) when the browser has several Google accounts.
  // Load the public form without Google cookies. Browsers without this feature ignore it.
  app.credentialless = true;
  app.addEventListener('load', () => { document.getElementById('loading').hidden = true; });
  app.src = target.href;
  document.body.prepend(app);
}

if (window.top !== window) document.getElementById('loadingText').textContent = 'กรุณาเปิดลิงก์นี้โดยตรง';
else if (isLine && !new URLSearchParams(location.search).has('openExternalBrowser')) leaveLine();
else startApp();
