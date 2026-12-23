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
const liffId = '2013390584-NSkEvpHq';
const query = new URLSearchParams(location.search);
const isLiff = seenLiff(query.has('liff') || query.has('liff.state'));
let device = pickDevice(query) || pickDevice(new URLSearchParams((query.get('liff.state') || '').replace(/^[^?]*\?/, '')));
let cameraFrame = null;

// LINE may drop ?liff=1 when it restores the original link. Remember it, or the page would reopen LIFF forever.
function seenLiff(now) {
  try {
    if (now) sessionStorage.setItem('borrowLiff', '1');
    return now || sessionStorage.getItem('borrowLiff') === '1';
  } catch { return now; }
}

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
  if (isLiff && window.liff?.isInClient?.()) window.liff.openWindow({url: pageLink(), external: true});
  else if (isLine) location.href = pageLink('openExternalBrowser');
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

// LINE's chat browser refuses the camera. A LIFF page runs inside LINE with its own camera permission,
// so hand over to it before any typing. Buttons appear in case LINE does not switch by itself.
function openLiff() {
  const liffUrl = 'https://liff.line.me/' + liffId + (device ? '?type=' + device.type + '&id=' + device.id : '');
  location.replace(liffUrl);
  document.getElementById('loadingText').textContent = 'กำลังเปิดระบบยืมใน LINE';
  document.getElementById('openLiff').href = liffUrl;
  document.getElementById('openOutside').href = pageLink('openExternalBrowser');
  setTimeout(() => {
    document.getElementById('loadingText').textContent = 'ถ้าระบบยังไม่เปิด ให้เลือกปุ่มด้านล่าง';
    document.getElementById('outside').hidden = false;
  }, 3500);
}

// liff.init also restores ?type=&id= from the LIFF link, which may reload this page once.
// The borrow form must still open when LINE's SDK is unavailable or slow.
function startInLiff() {
  let started = false;
  const start = () => { if (!started) { started = true; startApp(); } };
  setTimeout(start, 8000);
  const sdk = document.createElement('script');
  sdk.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
  sdk.onerror = start;
  sdk.onload = () => window.liff.init({liffId}).then(start, start);
  document.head.append(sdk);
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
else if (isLiff) startInLiff();
else if (isLine && !query.has('openExternalBrowser')) openLiff();
else startApp();
