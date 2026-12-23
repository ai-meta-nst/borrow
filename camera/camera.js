'use strict';

// The exact HTMLService frame origin for the school's existing /exec deployment.
const formOrigin = 'https://n-fp3fkppmka2u6nhsdq7h5txnlwxnmktgzbcoi7i-0lu-script.googleusercontent.com';
const protocol = 'borrow-camera-v1';
// Embedded in the GitHub Pages shell, or opened as a tab by the borrow form.
const shell = (() => {
  try { return window.parent !== window && window.parent === window.top ? window.parent.borrowShell || null : null; }
  catch (ignored) { return null; }
})();
const formWindow = shell ? shell.formWindow : window.opener;
const closePage = () => shell ? shell.close() : window.close();
const el = id => document.getElementById(id);
const video = el('camera');
const stepIds = ['turn', 'smile'];
let mediaPipeFaceLandmarkerReady = false;
let modelPromise, sessionId, attempt, handshake, deadline, observer;
let sent = false;
let finished = false;

function getMediaPipeFaceLandmarker() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const vision = await import('./vendor/vision_bundle.mjs');
      const base = new URL('./vendor/', document.baseURI);
      const fileset = await vision.FilesetResolver.forVisionTasks(new URL('wasm', base).href);
      const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: new URL('face_landmarker.task', base).href, delegate: 'CPU' },
        runningMode: 'IMAGE', numFaces: 2, outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.45, minFacePresenceConfidence: 0.45, minTrackingConfidence: 0.45
      });
      mediaPipeFaceLandmarkerReady = true;
      return landmarker;
    })().catch(error => { modelPromise = null; throw error; });
  }
  return modelPromise;
}

// Start each new verification with Thai guidance. Mute lasts through camera retries.
const voice = el('voice');
const synth = window.speechSynthesis;
const voiceSupported = !!(synth && typeof synth.speak === 'function' && window.SpeechSynthesisUtterance);
let voiceEnabled = voiceSupported, currentSpeech, voicePrompt = '';

function signal(level, cue) {
  const view = el('view');
  if (level) view.dataset.signal = level;
  else delete view.dataset.signal;
  if (cue) view.dataset.cue = cue;
  else delete view.dataset.cue;
}

function silence() {
  if (currentSpeech) {
    currentSpeech = null;
    synth.cancel();
  }
}

function setVoice(enabled, note = '') {
  silence();
  voiceEnabled = enabled;
  voice.setAttribute('aria-pressed', String(enabled));
  el('voiceLabel').textContent = enabled ? 'ปิดเสียงแนะนำ' : 'เปิดเสียงแนะนำ';
  el('voiceNote').textContent = note;
  el('voiceNote').hidden = !note;
}

function promptStep(text) {
  voicePrompt = text;
  if (!voiceEnabled || !text || document.hidden) return;
  silence();
  const unavailable = error => {
    const blocked = error?.error === 'not-allowed' || error?.name === 'NotAllowedError';
    setVoice(false, blocked ? 'เบราว์เซอร์รอให้แตะ “เปิดเสียงแนะนำ” ก่อนเล่นเสียง'
      : 'เครื่องนี้ยังเล่นเสียงภาษาไทยไม่ได้ ทำตามข้อความบนจอได้เลย');
  };
  try {
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'th-TH';
    const thai = synth.getVoices().filter(v => /^th(?:[-_]|$)/i.test(v.lang));
    if (thai.length) speech.voice = thai.find(v => v.localService) || thai[0];
    speech.onerror = error => { if (currentSpeech === speech) unavailable(error); };
    speech.onend = () => { if (currentSpeech === speech) currentSpeech = null; };
    currentSpeech = speech;
    synth.speak(speech);
  } catch (error) { unavailable(error); }
}

setVoice(voiceSupported);
voice.addEventListener('click', () => {
  setVoice(!voiceEnabled);
  if (voiceEnabled) promptStep(voicePrompt);
});

// Never broadcast a portrait or put it in storage. Retry only on a fresh
// request from the original, still-valid form. Check the receipt without
// sending bytes when a background tab has merely delayed its acknowledgement.
let pendingJpeg = '', expiresAt = 0, retryTimer, requested = false;
function clearDelivery() {
  clearTimeout(retryTimer);
  pendingJpeg = '';
  requested = false;
}

function expire() {
  if (finished) return;
  finish('หมดเวลายืนยัน', 'กลับไปที่ฟอร์มยืมแล้วกดเปิดกล้องใหม่');
  tellForm('cancel');
}

function checkReceipt() {
  if (finished || !pendingJpeg) return;
  if (Date.now() >= expiresAt) return expire();
  if (formWindow.closed) return finish('ฟอร์มยืมปิดอยู่', 'กรุณากลับไปเริ่มใหม่จากฟอร์มยืม');
  requested = true;
  tellForm('check');
  show('รอฟอร์มรับภาพ', 'ตรวจผ่านแล้ว', 'สลับกลับไปที่ฟอร์มยืมโดยเปิดแท็บนี้ค้างไว้ ระบบจะส่งซ้ำให้เองหากจำเป็น');
  retryTimer = setTimeout(checkReceipt, 3000);
}

function deliver() {
  if (Date.now() >= expiresAt) return expire();
  clearTimeout(retryTimer);
  requested = false;
  tellForm('verified', pendingJpeg);
  retryTimer = setTimeout(checkReceipt, 1600);
}

function show(badge, title, hint) {
  el('cameraStateText').textContent = badge;
  el('title').textContent = title;
  el('hint').textContent = hint;
}

function progress(current) {
  stepIds.forEach((id, index) => {
    const row = el(id);
    row.classList.toggle('done', index < current);
    row.firstElementChild.textContent = index < current ? '✓' : index + 1;
    if (index === current) row.setAttribute('aria-current', 'step');
    else row.removeAttribute('aria-current');
  });
}

function stopVideo() {
  attempt = null;
  silence();
  voice.hidden = true;
  el('voiceNote').hidden = true;
  signal();
  if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  el('view').classList.remove('live');
}

function tellForm(kind, jpeg) {
  if (formWindow && !formWindow.closed) {
    formWindow.postMessage({protocol, kind, id:sessionId, jpeg}, formOrigin);
  }
}

function finish(title, hint, successful = false) {
  if (finished) return;
  finished = true;
  clearDelivery();
  clearInterval(handshake);
  clearInterval(observer);
  clearTimeout(deadline);
  window.removeEventListener('message', receive);
  stopVideo();
  el('retry').hidden = true;
  el('cancelLabel').textContent = 'ปิด';
  if (successful) signal('pass');
  setViewState(successful ? 'verified' : 'closed');
  show(successful ? 'สำเร็จ' : 'ปิดกล้องแล้ว', title, hint);
}

function setViewState(state) {
  document.body.dataset.state = state;
  const help = el('help');
  help.hidden = state !== 'blocked';
  el('external').hidden = !shell?.inApp || !['blocked', 'paused'].includes(state);
  if (help.hidden) help.open = false;
}

function fail(title, hint, blocked = false) {
  stopVideo();
  progress(-1);
  setViewState(blocked ? 'blocked' : 'paused');
  show(blocked ? 'กล้องถูกบล็อก' : 'พักการถ่ายภาพ', title, hint);
  el('retry').hidden = false;
}

async function getFrontCamera() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio:false, video:{facingMode:{ideal:'user'}, width:{ideal:1280}, height:{ideal:960}}
    });
  } catch (error) {
    if (!['OverconstrainedError','ConstraintNotSatisfiedError','NotFoundError','AbortError'].includes(error.name)) throw error;
    return navigator.mediaDevices.getUserMedia({audio:false,video:true});
  }
}

async function start() {
  if (!sessionId || finished || sent || attempt) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    if (shell?.inApp) fail('แอปนี้เปิดกล้องไม่ได้', 'กด “เปิดในเบราว์เซอร์” แล้วกรอกข้อมูลยืมอีกครั้ง');
    else fail('เบราว์เซอร์นี้เปิดกล้องไม่ได้', 'เปิดเว็บยืมผ่าน HTTPS ใน Chrome หรือ Safari โดยตรง แล้วลองใหม่');
    return;
  }
  const active = attempt = {};
  progress(-1);
  el('retry').hidden = true;
  setViewState('requesting');
  show('รออนุญาต', 'อนุญาตให้ใช้กล้อง', 'เลือกอนุญาตให้เว็บไซต์นี้ใช้กล้อง แล้วจัดใบหน้าไว้กลางภาพ');
  // Some in-app browsers never answer the permission request.
  if (shell?.inApp) setTimeout(() => {
    if (attempt === active && !video.srcObject) el('external').hidden = false;
  }, 8000);
  try {
    // Begin loading in parallel with the permission prompt. Consume an early
    // rejection even when camera access is denied or the user cancels.
    const streamRequest = getFrontCamera();
    active.model = getMediaPipeFaceLandmarker().then(() => true, () => false);
    const stream = await streamRequest;
    if (attempt !== active) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    video.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => {
      if (attempt === active) fail('กล้องหยุดทำงาน', 'ปิดแอปอื่นที่ใช้กล้องอยู่ แล้วลองอีกครั้ง');
    };
    await withTimeout(video.play(), 12000, 'เปิดกล้อง');
    if (attempt !== active) return;
    el('view').classList.add('live');
  } catch (error) {
    if (attempt !== active) return;
    if (['NotAllowedError','SecurityError','PermissionDeniedError'].includes(error.name)) {
      if (shell?.inApp) fail('แอปนี้ยังไม่ให้ใช้กล้อง', 'อนุญาตกล้องให้แอปแล้วลองใหม่ หรือกด “เปิดในเบราว์เซอร์”', true);
      else fail('กรุณาอนุญาตให้ใช้กล้อง', 'แตะไอคอนข้างที่อยู่เว็บ แล้วตั้งค่าสิทธิ์กล้องเป็น “อนุญาต”', true);
    } else {
      fail('เปิดกล้องไม่ได้', 'ตรวจว่ามีกล้องพร้อมใช้งาน ปิดแอปอื่นที่ใช้กล้อง แล้วลองอีกครั้ง');
    }
    return;
  }

  setViewState('active');
  show('กำลังเตรียมระบบ', 'จัดใบหน้าไว้กลางภาพ', 'กำลังโหลดระบบตรวจใบหน้า ครั้งแรกอาจใช้เวลาสักครู่');
  try {
    if (!await withTimeout(active.model, 60000, 'โหลดระบบตรวจใบหน้า')) {
      throw new Error('Face model unavailable');
    }
  } catch (error) {
    if (attempt === active) fail('โหลดระบบตรวจใบหน้าไม่ได้', 'ตรวจการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง หากยังไม่ได้ให้แจ้งครู');
    return;
  }
  if (attempt !== active) return;
  voice.hidden = !voiceSupported;
  try {
    await verify(active);
  } catch (error) {
    if (attempt === active) fail('ตรวจใบหน้าไม่สำเร็จ', 'กรุณาเปิดกล้องแล้วทำทั้งสองขั้นตอนอีกครั้ง');
  }
}

async function verify(active) {
  const steps = getFaceChallengeSequence();
  let previous;
  for (const [index, step] of steps.entries()) {
    const state = {...step, baselineSmileScore: previous?.neutralSmileScore ?? null,
      baselineSmileRatio: previous?.neutralSmileRatio ?? null};
    progress(index);
    const cue = stepIds[index];
    state.onAligned = () => {
      if (attempt !== active || el('view').dataset.signal !== 'align') return;
      signal('pose', cue);
      el('cameraStateText').textContent = 'ขั้นที่ ' + (index + 1) + ' จาก 2';
      el('hint').textContent = index === 0 ? 'ค่อย ๆ หันหน้าไปทางซ้ายของคุณ' : 'มองตรงแล้วยิ้มค้างไว้';
    };
    signal('pose', cue);
    promptStep(index === 0 ? 'ค่อย ๆ หันหน้าไปทางซ้ายเล็กน้อย' : 'มองตรง แล้วยิ้มค้างไว้');
    const title = index === 0 ? step.label : 'มองตรงแล้วยิ้มให้ชัดเจน';
    show('ขั้นที่ ' + (index + 1) + ' จาก 2', title,
      index === 0 ? 'เริ่มจากมองตรง แล้วค่อย ๆ หันหน้าไปทางซ้ายของคุณ' : 'จัดใบหน้าไว้กลางกรอบ ยิ้มค้างไว้จนระบบถ่ายภาพอัตโนมัติ');
    while (attempt === active) {
      if (video.readyState < 2 || document.hidden) { await delay(250); continue; }
      const result = await validateLiveFaceSequence(video, state, () => {});
      if (attempt !== active) return;
      if (result.detectorUnavailable) return fail('ระบบตรวจใบหน้าไม่พร้อม', result.msg);
      if (result.ok) {
        signal('pass');
        previous = result;
        break;
      }
      signal(result.needsAlignment ? 'align' : 'pose', result.needsAlignment ? null : cue);
      el('cameraStateText').textContent = result.needsAlignment ? 'จัดใบหน้าในกรอบ' : 'ขั้นที่ ' + (index + 1) + ' จาก 2';
      let hint = result.msg;
      if (result.needsAlignment) {
        if (hint.startsWith('ไม่พบใบหน้า')) hint = 'ขยับใบหน้าเข้ากลางกรอบ ให้เห็นตา จมูก และปากชัดเจน';
        else hint = hint.replace('และถ่ายใหม่', '').replace('แล้วถ่ายใหม่', '');
      } else if (hint.includes('หันหน้าไปทางขวา')) {
        hint = 'หันไปทางซ้ายของคุณอีกเล็กน้อย';
      }
      if (el('hint').textContent !== hint) el('hint').textContent = hint;
      await delay(180);
    }
    if (attempt !== active) return;
    progress(index + 1);
    if (index === 0) {
      silence();
      voicePrompt = 'กลับมามองกล้องตรง ๆ';
      show('ผ่านขั้นแรกแล้ว', 'กลับมามองกล้องตรง ๆ', 'เตรียมยิ้มในขั้นตอนถัดไป');
      await delay(1250);
      if (attempt !== active) return;
    }
  }
  voice.hidden = true;
  show('ผ่านทั้งสองขั้นตอน', 'ยิ้มค้างไว้ กำลังถ่ายภาพ', 'กรุณาอยู่นิ่ง ๆ สักครู่');
  await delay(850);
  if (attempt !== active) return;
  const capture = await captureBorrowPortrait_(video, document.createElement('canvas'));
  if (attempt !== active) return;
  if (!capture.validation.ok) return fail('กรุณาถ่ายใหม่', capture.validation.msg);
  stopVideo();
  sent = true;
  signal('pass');
  setViewState('sending');
  show('ตรวจผ่านแล้ว', 'กำลังส่งภาพกลับ', 'เมื่อฟอร์มรับภาพแล้ว หน้านี้จะปิดเอง');
  pendingJpeg = capture.jpeg;
  deliver();
}

function receive(event) {
  const data = event.data;
  if (event.source !== formWindow || event.origin !== formOrigin || data?.protocol !== protocol) return;
  if (data.kind === 'start' && !sessionId && /^[0-9a-f]{32}$/.test(data.id)) {
    sessionId = data.id;
    clearInterval(handshake);
    clearTimeout(deadline);
    const limit = Date.now() + 300000;
    expiresAt = Number.isFinite(data.expires) ? Math.min(limit, data.expires) : limit;
    if (Date.now() >= expiresAt) return expire();
    deadline = setTimeout(expire, expiresAt - Date.now());
    start();
    return;
  }
  if (finished || !sent || data.id !== sessionId) return;
  if (data.kind === 'accepted') {
    finish('ส่งภาพไปที่ฟอร์มแล้ว', 'กลับไปตรวจข้อมูลและกดยืนยันการยืม', true);
    setTimeout(closePage, 780);
  } else if (data.kind === 'resend' && requested && pendingJpeg) {
    deliver();
  }
}

el('retry').addEventListener('click', start);
if (shell) {
  el('openExternal').addEventListener('click', () => shell.openExternal());
  el('copyLink').addEventListener('click', async () => {
    try { await shell.copyLink(); el('copyLink').textContent = 'คัดลอกแล้ว'; }
    catch (ignored) { el('copyLink').textContent = 'คัดลอกไม่ได้ ใช้เมนู ⋯ ของแอปแทน'; }
  });
  el('hint').textContent = 'รอสักครู่ ระบบกำลังเปิดกล้อง';
}
el('cancel').addEventListener('click', () => {
  if (!finished && sessionId) tellForm('cancel');
  finish('ยกเลิกแล้ว', 'กลับไปที่ฟอร์มยืมเพื่อเริ่มใหม่');
  closePage();
});
window.addEventListener('pagehide', () => {
  finish('ปิดกล้องแล้ว', 'กรุณาเริ่มใหม่จากฟอร์มยืม');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && attempt && video.srcObject) {
    fail('หยุดกล้องชั่วคราว', 'เมื่อพร้อมแล้ว กดเปิดกล้องเพื่อยืนยันใบหน้าใหม่');
  }
});

if ((window !== window.top && !shell) || !formWindow || formWindow.closed) {
  finish('กรุณาเปิดจากฟอร์มยืม', 'เปิดเว็บยืมใน Chrome หรือ Safari โดยตรง เลือกอุปกรณ์ แล้วกดเปิดกล้อง');
} else {
  window.addEventListener('message', receive);
  handshake = setInterval(() => tellForm('ready'), 600);
  deadline = setTimeout(() => finish('เชื่อมต่อฟอร์มยืมไม่ได้', 'ปิดแท็บนี้ เปิดเว็บยืมใน Chrome หรือ Safari แล้วลองใหม่ หากยังไม่ได้ให้แจ้งครูตรวจที่อยู่ของฟอร์ม'), 20000);
  observer = setInterval(() => {
    if (formWindow.closed) finish('ฟอร์มยืมปิดอยู่', 'กรุณากลับไปเริ่มใหม่จากฟอร์มยืม');
  }, 1000);
  tellForm('ready');
}
