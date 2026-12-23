// Generated from index.txt by borrow-camera/build.cjs. Do not change thresholds here.

function getAvailableFaceChallenges() {
      return [
        { code: 'turn_right', label: 'หันซ้ายเล็กน้อย' },
        { code: 'smile', label: 'ยิ้มให้เห็นชัดเจน' }
      ];
    }

    function getFaceChallengeSequence() {
      return getAvailableFaceChallenges().slice();
    }

function normalizeFaceDetectionBoxes(entries, canvas) {
  var faces = (entries || []).map(function(entry) {
    var box = entry && (entry.box || entry.boundingBox || entry);
    return {
      box: box,
      keypoints: (entry && entry.keypoints) ? entry.keypoints : [],
      blendshapes: (entry && entry.blendshapes) ? entry.blendshapes : {}
    };
  }).filter(function(face) {
    return face.box && face.box.width > 0 && face.box.height > 0;
  }).sort(function(a, b) {
    return (b.box.width * b.box.height) - (a.box.width * a.box.height);
  });

  if (!faces.length) return { faceCount: 0, faceBox: null, keypoints: [] };

  var photoArea = canvas.width * canvas.height;
  var largestArea = faces[0].box.width * faces[0].box.height;
  var prominentCount = faces.filter(function(face) {
    var area = face.box.width * face.box.height;
    return area >= largestArea * 0.22 && area / photoArea >= 0.008;
  }).length;

  return {
    faceCount: Math.max(1, prominentCount),
    faceBox: faces[0].box,
    keypoints: faces[0].keypoints || [],
    blendshapes: faces[0].blendshapes || {}
  };
}

function checkFaceQuality(faceBox, faceCount, canvas, keypoints) {
  if (!faceBox || faceCount < 1) {
    return { ok: false, msg: 'ไม่พบใบหน้าในภาพ กรุณาถ่ายใหม่ให้เห็นใบหน้าชัดเจน' };
  }

  if (faceCount > 1) {
    return { ok: false, msg: 'พบใบหน้าหลักมากกว่า 1 คน กรุณาถ่ายเฉพาะผู้ยืมให้ชัดที่สุด' };
  }

  var photoArea = canvas.width * canvas.height;
  var faceArea = faceBox.width * faceBox.height;
  var faceRatio = faceArea / photoArea;
  var faceCenterX = faceBox.x + (faceBox.width / 2);
  var faceCenterY = faceBox.y + (faceBox.height / 2);
  var centerX = canvas.width / 2;
  var centerY = canvas.height / 2;
  var offCenterX = Math.abs(faceCenterX - centerX) / canvas.width;
  var offCenterY = Math.abs(faceCenterY - centerY) / canvas.height;

  if (faceRatio < 0.018) {
    return { ok: false, msg: 'ใบหน้าเล็กเกินไป กรุณาเข้าใกล้กล้องและถ่ายใหม่' };
  }

  if (faceRatio > 0.85) {
    return { ok: false, msg: 'ใบหน้าใกล้กล้องเกินไป กรุณาถอยออกเล็กน้อยแล้วถ่ายใหม่' };
  }

  if (offCenterX > 0.38 || offCenterY > 0.42) {
    return { ok: false, msg: 'กรุณาจัดใบหน้าให้อยู่กลางภาพก่อนถ่าย' };
  }

  var visiblePoints = (keypoints || []).filter(function(point) {
    return point &&
      point.x >= faceBox.x - 4 &&
      point.x <= faceBox.x + faceBox.width + 4 &&
      point.y >= faceBox.y - 4 &&
      point.y <= faceBox.y + faceBox.height + 4;
  });

  if (visiblePoints.length < 4) {
    return { ok: false, msg: 'ใบหน้าถูกบัง กรุณาถ่ายให้เห็นตา จมูก และปากชัดเจน' };
  }

  var xs = visiblePoints.map(function(point) { return point.x; });
  var ys = visiblePoints.map(function(point) { return point.y; });
  var pointSpanX = Math.max.apply(null, xs) - Math.min.apply(null, xs);
  var pointSpanY = Math.max.apply(null, ys) - Math.min.apply(null, ys);
  var hasUpperFace = visiblePoints.some(function(point) {
    return point.y < faceBox.y + faceBox.height * 0.52;
  });
  var hasLowerFace = visiblePoints.some(function(point) {
    return point.y > faceBox.y + faceBox.height * 0.36;
  });

  if (pointSpanX < faceBox.width * 0.18 || pointSpanY < faceBox.height * 0.16 || !hasUpperFace || !hasLowerFace) {
    return { ok: false, msg: 'ใบหน้าเห็นไม่ครบ กรุณาถ่ายใหม่โดยไม่ให้มือหรือสิ่งของบังหน้า' };
  }

  var visibility = checkFacePixelVisibility(faceBox, canvas);
  if (!visibility.ok) return visibility;

  return { ok: true };
}

function checkFacePixelVisibility(faceBox, canvas) {
  try {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var x = Math.max(0, Math.round(faceBox.x + faceBox.width * 0.18));
    var y = Math.max(0, Math.round(faceBox.y + faceBox.height * 0.15));
    var w = Math.min(canvas.width - x, Math.round(faceBox.width * 0.64));
    var h = Math.min(canvas.height - y, Math.round(faceBox.height * 0.70));

    if (w < 24 || h < 24) {
      return { ok: false, msg: 'ใบหน้าเล็กเกินไป กรุณาเข้าใกล้กล้องและถ่ายใหม่' };
    }

    var data = ctx.getImageData(x, y, w, h).data;
    var total = 0, skin = 0, upperSkin = 0, upperTotal = 0, lowerSkin = 0, lowerTotal = 0, neutralBright = 0;
    var step = 3;

    for (var py = 0; py < h; py += step) {
      for (var px = 0; px < w; px += step) {
        var idx = ((py * w) + px) * 4;
        var r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];
        if (a < 20) continue;

        total++;
        var max = Math.max(r, g, b);
        var min = Math.min(r, g, b);
        var luma = 0.299 * r + 0.587 * g + 0.114 * b;
        var cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        var cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        var sat = max === 0 ? 0 : (max - min) / max;
        var isNeutralBright = luma > 92 && sat < 0.18;
        var isSkin =
          luma > 42 &&
          cr >= 128 && cr <= 190 &&
          cb >= 72 && cb <= 152 &&
          r >= 42 && g >= 25 && b >= 18 &&
          r >= g * 0.72 &&
          r >= b * 0.62 &&
          sat >= 0.04 && sat <= 0.82;

        if (isNeutralBright) neutralBright++;
        if (py < h * 0.48) upperTotal++;
        if (py > h * 0.42) lowerTotal++;
        if (isSkin) {
          skin++;
          if (py < h * 0.48) upperSkin++;
          if (py > h * 0.42) lowerSkin++;
        }
      }
    }

    if (!total) return { ok: false, msg: 'ตรวจภาพไม่ได้ กรุณาถ่ายใหม่' };

    var skinRatio = skin / total;
    var upperRatio = upperTotal ? upperSkin / upperTotal : 0;
    var lowerRatio = lowerTotal ? lowerSkin / lowerTotal : 0;
    var neutralRatio = neutralBright / total;

    if (neutralRatio > 0.42 && skinRatio < 0.16) {
      return { ok: false, msg: 'มีสิ่งของบังใบหน้า กรุณาถ่ายใหม่โดยไม่ให้มือถือหรือมือบังหน้า' };
    }

    if (skinRatio < 0.055 || upperRatio < 0.025 || lowerRatio < 0.025) {
      return { ok: false, msg: 'เห็นผิวหน้าไม่พอ กรุณาถ่ายใหม่ให้เห็นใบหน้าเต็ม ๆ' };
    }

    return { ok: true };
  } catch (e) {
    console.warn('Face pixel visibility check failed:', e);
    return { ok: false, msg: 'ตรวจความชัดของใบหน้าไม่ได้ กรุณาถ่ายใหม่' };
  }
}

function delay(ms) {
  return new Promise(function(resolve) {
    setTimeout(resolve, ms);
  });
}

function captureVideoFrameToCanvas(video, targetWidth) {
  var canvas = document.createElement('canvas');
  var sourceWidth = video.videoWidth || 640;
  var sourceHeight = video.videoHeight || 480;
  var width = targetWidth || 360;
  var height = Math.max(1, Math.round(width * (sourceHeight / sourceWidth)));
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(video, 0, 0, width, height);
  return canvas;
}

function computeSharpnessScore_(canvas) {
  // ใช้ variance of Laplacian เป็นตัวชี้วัดความคมชัด ค่ายิ่งสูงยิ่งชัด ยิ่งต่ำยิ่งเบลอ
  var w = 160;
  var h = Math.max(1, Math.round(w * (canvas.height / canvas.width)));
  var small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  var sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, w, h);

  var data;
  try {
    data = sctx.getImageData(0, 0, w, h).data;
  } catch (e) {
    return Infinity;
  }

  var gray = new Float32Array(w * h);
  for (var i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  var sum = 0, sumSq = 0, count = 0;
  for (var y = 1; y < h - 1; y++) {
    for (var x = 1; x < w - 1; x++) {
      var idx = y * w + x;
      var lap = gray[idx - 1] + gray[idx + 1] + gray[idx - w] + gray[idx + w] - 4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }

  if (!count) return Infinity;
  var mean = sum / count;
  return (sumSq / count) - (mean * mean);
}

function drawMirroredVideoFrame_(ctx, video, width, height) {
  ctx.save();
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function buildPortraitCaptureFromFace_(sourceCanvas, detectCanvas, detectFaceBox) {
  if (!sourceCanvas || !detectCanvas || !detectFaceBox) {
    return sourceCanvas;
  }

  var scaleX = sourceCanvas.width / detectCanvas.width;
  var scaleY = sourceCanvas.height / detectCanvas.height;
  var faceBox = {
    x: detectFaceBox.x * scaleX,
    y: detectFaceBox.y * scaleY,
    width: detectFaceBox.width * scaleX,
    height: detectFaceBox.height * scaleY
  };

  var targetRatio = 3 / 4;
  var maxCropHeight = Math.min(sourceCanvas.height * 0.94, sourceCanvas.width / targetRatio);
  var minCropHeight = Math.min(sourceCanvas.height * 0.66, maxCropHeight);
  var cropHeight = clampNumber(faceBox.height * 3.6, minCropHeight, maxCropHeight);
  var cropWidth = cropHeight * targetRatio;

  var cropX = faceBox.x + faceBox.width / 2 - cropWidth / 2;
  var cropY = faceBox.y + faceBox.height / 2 - cropHeight * 0.38;

  cropX = clampNumber(cropX, 0, Math.max(0, sourceCanvas.width - cropWidth));
  cropY = clampNumber(cropY, 0, Math.max(0, sourceCanvas.height - cropHeight));

  var portraitCanvas = document.createElement('canvas');
  portraitCanvas.width = 900;
  portraitCanvas.height = 1200;
  var ctx = portraitCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sourceCanvas,
    cropX, cropY, cropWidth, cropHeight,
    0, 0, portraitCanvas.width, portraitCanvas.height
  );

  enhancePortraitCanvas_(portraitCanvas);

  return portraitCanvas;
}

function enhancePortraitCanvas_(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return;

  var ctx = canvas.getContext('2d', { willReadFrequently: true });
  var baseCanvas = document.createElement('canvas');
  baseCanvas.width = canvas.width;
  baseCanvas.height = canvas.height;
  var baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
  baseCtx.drawImage(canvas, 0, 0);

  var sample = baseCtx.getImageData(0, 0, canvas.width, canvas.height).data;
  var lumaTotal = 0;
  var lumaSamples = 0;
  for (var i = 0; i < sample.length; i += 64) {
    lumaTotal += 0.299 * sample[i] + 0.587 * sample[i + 1] + 0.114 * sample[i + 2];
    lumaSamples++;
  }
  var averageLuma = lumaSamples ? lumaTotal / lumaSamples : 128;
  var brightness = clampNumber(128 / Math.max(72, averageLuma), 0.97, 1.07);

  // ชดเชยแสงเพียงเล็กน้อยและคงรายละเอียดผิว/สีจากกล้องให้เป็นธรรมชาติ
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.filter = 'brightness(' + brightness.toFixed(3) + ') contrast(1.015) saturate(0.99)';
  ctx.drawImage(baseCanvas, 0, 0);
  ctx.filter = 'none';
}

function getFaceBoxMetrics(faceBox, canvas) {
  if (!faceBox || !canvas || !canvas.width || !canvas.height) {
    return { centerX: 0, centerY: 0, areaRatio: 0 };
  }

  return {
    centerX: (faceBox.x + faceBox.width / 2) / canvas.width,
    centerY: (faceBox.y + faceBox.height / 2) / canvas.height,
    areaRatio: (faceBox.width * faceBox.height) / (canvas.width * canvas.height)
  };
}

function normalizeKeypointsForFace_(keypoints, faceBox) {
  if (!faceBox || !faceBox.width || !faceBox.height) return [];
  return (keypoints || []).slice(0, 24).map(function(point) {
    return {
      x: (Number(point.x || 0) - faceBox.x) / faceBox.width,
      y: (Number(point.y || 0) - faceBox.y) / faceBox.height
    };
  }).filter(function(point) {
    return isFinite(point.x) && isFinite(point.y);
  });
}

function getFaceGeometryShift_(pointsA, boxA, pointsB, boxB) {
  var normalizedA = normalizeKeypointsForFace_(pointsA, boxA);
  var normalizedB = normalizeKeypointsForFace_(pointsB, boxB);
  var len = Math.min(normalizedA.length, normalizedB.length);
  if (!len) return 0;

  var total = 0;
  for (var i = 0; i < len; i++) {
    total += Math.abs(normalizedA[i].x - normalizedB[i].x) + Math.abs(normalizedA[i].y - normalizedB[i].y);
  }
  return total / len;
}

function getLiveMovementStats_(detections) {
  var maxCenterShift = 0;
  var maxAreaShift = 0;
  var maxGeometryShift = 0;

  for (var i = 1; i < detections.length; i++) {
    var prev = detections[i - 1];
    var current = detections[i];
    var prevMetrics = getFaceBoxMetrics(prev.faceBox, prev.canvas);
    var currentMetrics = getFaceBoxMetrics(current.faceBox, current.canvas);
    var centerShift = Math.abs(prevMetrics.centerX - currentMetrics.centerX) + Math.abs(prevMetrics.centerY - currentMetrics.centerY);
    var areaShift = Math.abs(prevMetrics.areaRatio - currentMetrics.areaRatio);
    var geometryShift = getFaceGeometryShift_(prev.keypoints, prev.faceBox, current.keypoints, current.faceBox);

    if (centerShift > maxCenterShift) maxCenterShift = centerShift;
    if (areaShift > maxAreaShift) maxAreaShift = areaShift;
    if (geometryShift > maxGeometryShift) maxGeometryShift = geometryShift;
  }

  return {
    maxCenterShift: maxCenterShift,
    maxAreaShift: maxAreaShift,
    maxGeometryShift: maxGeometryShift
  };
}

function getChallengeSignals_(detection) {
  var points = detection.keypoints || [];
  var blendshapes = detection.blendshapes || {};
  var faceBox = detection.faceBox;
  if (!faceBox) {
    return {
      turn: 0,
      centerX: 0,
      centerY: 0,
      noseY: 0,
      smileRatio: 0,
      mouthOpenRatio: 0,
      smileLiftRatio: 0,
      smileScore: 0,
      hasSmileBlendshape: false
    };
  }

  var leftEyeOuter = points[33];
  var rightEyeOuter = points[263];
  var noseTip = points[1] || points[4] || null;
  var turn = 0;

  if (leftEyeOuter && rightEyeOuter && noseTip) {
    var midEyeX = (leftEyeOuter.x + rightEyeOuter.x) / 2;
    turn = (noseTip.x - midEyeX) / Math.max(1, faceBox.width);
  }

  var mouthLeft = points[61] || points[78] || null;
  var mouthRight = points[291] || points[308] || null;
  var mouthTop = points[13] || null;
  var mouthBottom = points[14] || null;
  var smileRatio = 0;
  var mouthOpenRatio = 0;
  var smileLiftRatio = 0;

  if (mouthLeft && mouthRight) {
    smileRatio = Math.abs(mouthRight.x - mouthLeft.x) / Math.max(1, faceBox.width);
  }
  if (mouthTop && mouthBottom) {
    mouthOpenRatio = Math.abs(mouthBottom.y - mouthTop.y) / Math.max(1, faceBox.height);
  }
  if (mouthLeft && mouthRight && mouthTop && mouthBottom) {
    var cornerY = (mouthLeft.y + mouthRight.y) / 2;
    var mouthCenterY = (mouthTop.y + mouthBottom.y) / 2;
    smileLiftRatio = (mouthCenterY - cornerY) / Math.max(1, faceBox.height);
  }

  var hasSmileBlendshape =
    typeof blendshapes.mouthSmileLeft === 'number' ||
    typeof blendshapes.mouthSmileRight === 'number';
  var smileScore = hasSmileBlendshape
    ? ((Number(blendshapes.mouthSmileLeft || 0) + Number(blendshapes.mouthSmileRight || 0)) / 2)
    : 0;

  return {
    turn: turn,
    centerX: (faceBox.x + faceBox.width / 2) / Math.max(1, (detection.canvas && detection.canvas.width) || 1),
    centerY: (faceBox.y + faceBox.height / 2) / Math.max(1, (detection.canvas && detection.canvas.height) || 1),
    noseY: noseTip ? noseTip.y / Math.max(1, (detection.canvas && detection.canvas.height) || 1) : 0,
    smileRatio: smileRatio,
    mouthOpenRatio: mouthOpenRatio,
    smileLiftRatio: smileLiftRatio,
    smileScore: smileScore,
    hasSmileBlendshape: hasSmileBlendshape
  };
}

function validateChallengeFromDetections_(detections, challenge) {
  if (!challenge || !challenge.code) {
    return { ok: true };
  }

  var signals = detections.map(getChallengeSignals_);
  var baseline = signals[0] || { centerY: 0, noseY: 0 };
  if (challenge.code === 'turn_left') {
    var leftPassed = signals.some(function(signal) { return signal.turn <= -0.055; });
    return leftPassed
      ? { ok: true }
      : { ok: false, msg: 'กรุณาหันหน้าไปทางซ้ายเล็กน้อยตามคำสั่ง' };
  }

  if (challenge.code === 'turn_right') {
    var rightPassed = signals.some(function(signal) { return signal.turn >= 0.055; });
    return rightPassed
      ? { ok: true }
      : { ok: false, msg: 'กรุณาหันหน้าไปทางขวาเล็กน้อยตามคำสั่ง' };
  }

  if (challenge.code === 'head_down') {
    var downPassed = signals.some(function(signal) {
      return signal.centerY >= baseline.centerY + 0.03 || signal.noseY >= baseline.noseY + 0.028;
    });
    return downPassed
      ? { ok: true }
      : { ok: false, msg: 'กรุณาก้มหน้าเล็กน้อยตามคำสั่ง' };
  }

  if (challenge.code === 'smile') {
    var blendshapeSignals = signals.filter(function(signal) {
      return signal.hasSmileBlendshape;
    });
    var currentMinScore = blendshapeSignals.length
      ? Math.min.apply(null, blendshapeSignals.map(function(signal) { return signal.smileScore; }))
      : null;
    var currentMinRatio = signals.length
      ? Math.min.apply(null, signals.map(function(signal) { return signal.smileRatio; }))
      : 0;

    if (currentMinScore !== null) {
      challenge.baselineSmileScore = challenge.baselineSmileScore === null
        ? currentMinScore
        : Math.min(challenge.baselineSmileScore, currentMinScore);
    }
    challenge.baselineSmileRatio = challenge.baselineSmileRatio === null
      ? currentMinRatio
      : Math.min(challenge.baselineSmileRatio, currentMinRatio);

    var requiredSmileScore = Math.max(0.26, Number(challenge.baselineSmileScore || 0) + 0.13);
    var requiredSmileRatio = Math.max(0.345, Number(challenge.baselineSmileRatio || 0) + 0.025);
    var matchingFrames = signals.filter(function(signal) {
      var isFrontFacing = Math.abs(signal.turn) <= 0.055;
      var isCentered = Math.abs(signal.centerX - 0.5) <= 0.18;
      var hasDeliberateSmile = signal.hasSmileBlendshape
        ? signal.smileScore >= requiredSmileScore
        : signal.smileRatio >= requiredSmileRatio && signal.smileLiftRatio >= 0.006;
      return hasDeliberateSmile && isFrontFacing && isCentered;
    }).length;
    var smilePassed = matchingFrames >= 2;
    var smileDelta = blendshapeSignals.length
      ? Math.max.apply(null, blendshapeSignals.map(function(signal) { return signal.smileScore; })) -
        Number(challenge.baselineSmileScore || 0)
      : 0;

    return smilePassed
      ? { ok: true, expressionChanged: smileDelta >= 0.1 || matchingFrames >= 3 }
      : { ok: false, msg: 'กรุณามองกล้องตรง ๆ จัดใบหน้าไว้กลางกรอบ แล้วยิ้มให้เห็นชัดเจน' };
  }

  if (challenge.code === 'hand_two') {
    var twoPassed = detections.some(function(detection) {
      return detection.handSummary &&
        detection.handSummary.prominentHandCount === 1 &&
        detection.handSummary.fingerCounts.some(function(count, index) {
          return count === 2 && isHandBesideFace_(detection.handSummary.boxes[index], detection.faceBox);
        });
    });
    return twoPassed
      ? { ok: true }
      : { ok: false, msg: 'กรุณาชู 2 นิ้วข้างใบหน้า และอย่าให้มือบังหน้า' };
  }

  if (challenge.code === 'hand_five') {
    var fivePassed = detections.some(function(detection) {
      return detection.handSummary &&
        detection.handSummary.prominentHandCount === 1 &&
        detection.handSummary.fingerCounts.some(function(count, index) {
          var handBox = detection.handSummary.boxes[index];
          if (!handBox || !isHandBesideFace_(handBox, detection.faceBox)) return false;
          return isOpenPalmLike_(handBox, detection.faceBox, count);
        });
    });
    return fivePassed
      ? { ok: true }
      : { ok: false, msg: 'กรุณาแบมือ 1 ข้างไว้ข้างใบหน้า ให้เห็นมือชัด ๆ และอย่าบังหน้า' };
  }

  return { ok: true };
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise(function(_, reject) {
      setTimeout(function() {
        reject(new Error((label || 'งาน') + ' ใช้เวลานานเกินไป'));
      }, ms);
    })
  ]);
}

async function detectFaceWithLandmarker(canvas) {
  var landmarker = await getMediaPipeFaceLandmarker();
  var result = landmarker.detect(canvas);
  var faces = (result && result.faceLandmarks) ? result.faceLandmarks : [];
  var faceBlendshapes = (result && result.faceBlendshapes) ? result.faceBlendshapes : [];
  if (!faces.length) return { faceCount: 0, faceBox: null, keypoints: [], strictNoFace: true };

  return normalizeFaceDetectionBoxes(faces.map(function(points, faceIndex) {
    var xs = points.map(function(point) { return Number(point.x || 0) * canvas.width; });
    var ys = points.map(function(point) { return Number(point.y || 0) * canvas.height; });
    var minX = Math.max(0, Math.min.apply(null, xs));
    var maxX = Math.min(canvas.width, Math.max.apply(null, xs));
    var minY = Math.max(0, Math.min.apply(null, ys));
    var maxY = Math.min(canvas.height, Math.max.apply(null, ys));
    var padX = Math.max(6, (maxX - minX) * 0.12);
    var padY = Math.max(6, (maxY - minY) * 0.12);
    var blendshapeMap = {};
    var categories = faceBlendshapes[faceIndex] && faceBlendshapes[faceIndex].categories
      ? faceBlendshapes[faceIndex].categories
      : [];
    categories.forEach(function(category) {
      var name = category.categoryName || category.displayName || '';
      if (name) blendshapeMap[name] = Number(category.score || 0);
    });

    return {
      box: {
        x: Math.max(0, minX - padX),
        y: Math.max(0, minY - padY),
        width: Math.min(canvas.width, maxX + padX) - Math.max(0, minX - padX),
        height: Math.min(canvas.height, maxY + padY) - Math.max(0, minY - padY)
      },
      keypoints: points.map(function(point) {
        return {
          x: Number(point.x || 0) * canvas.width,
          y: Number(point.y || 0) * canvas.height
        };
      }),
      blendshapes: blendshapeMap
    };
  }), canvas);
}

async function validateIdentityPhoto(canvas, dataUrl) {
  var detection = null;
  var detectorName = '';

  try {
    var landmarkerWaitMs = mediaPipeFaceLandmarkerReady ? 3500 : 7000;
    detection = await withTimeout(detectFaceWithLandmarker(canvas), landmarkerWaitMs, 'MediaPipe Face Landmarker');
    detectorName = 'MediaPipe Face Landmarker';
  } catch (e) {
    console.warn('MediaPipe face landmarker failed:', e);
    return {
      ok: false,
      detectorUnavailable: true,
      msg: 'ระบบตรวจใบหน้าแบบละเอียดยังโหลดไม่พร้อม กรุณารอสักครู่แล้วกดถ่ายใหม่'
    };
  }

  if (detection.strictNoFace || detection.faceCount < 1) {
    return { ok: false, msg: 'ไม่พบใบหน้าจริง กรุณาถ่ายใหม่โดยไม่ให้มือถือ มือ หรือสิ่งของบังหน้า' };
  }

  var quality = checkFaceQuality(detection.faceBox, detection.faceCount, canvas, detection.keypoints);
  if (!quality.ok) return quality;

  return {
    ok: true,
    mode: detectorName,
    faceBox: detection.faceBox,
    faceCount: detection.faceCount,
    keypoints: detection.keypoints || [],
    blendshapes: detection.blendshapes || {}
  };
}

async function captureBorrowPortrait_(v, c) {
  var newW = 960;
  var ratio = v.videoHeight / v.videoWidth;
  var newH = newW * ratio;

  var captureCtx = c.getContext('2d');
  captureCtx.imageSmoothingEnabled = true;
  captureCtx.imageSmoothingQuality = 'high';

  var detectCanvas = document.createElement('canvas');
  var detectW = 360;
  var detectH = Math.max(1, Math.round(detectW * ratio));

  // ถ่ายซ้ำอัตโนมัติถ้าภาพเบลอ (เช็คด้วย variance of Laplacian) แทนที่จะยอมรับภาพเบลอทันที
  var BLUR_SHARPNESS_THRESHOLD = 35;
  var MAX_CAPTURE_ATTEMPTS = 3;
  var validation = null;
  var finalCanvas = null;
  var sharpness = 0;

  for (var attempt = 1; attempt <= MAX_CAPTURE_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      document.getElementById('cameraStateText').innerText = 'ภาพเบลอ กรุณาอยู่นิ่ง ๆ กำลังถ่ายใหม่...';
      document.getElementById('cameraStateText').className = 'badge bg-warning text-dark';
      await delay(400);
    }

    c.width = newW;
    c.height = newH;
    drawMirroredVideoFrame_(captureCtx, v, newW, newH);

    detectCanvas.width = detectW;
    detectCanvas.height = detectH;
    drawMirroredVideoFrame_(detectCanvas.getContext('2d'), v, detectW, detectH);
    validation = await validateIdentityPhoto(detectCanvas, '');

    if (!validation.ok) break;

    finalCanvas = buildPortraitCaptureFromFace_(c, detectCanvas, validation.faceBox);
    sharpness = computeSharpnessScore_(finalCanvas);
    if (sharpness >= BLUR_SHARPNESS_THRESHOLD || attempt >= MAX_CAPTURE_ATTEMPTS) break;
  }

  return { validation: validation, jpeg: validation.ok ? finalCanvas.toDataURL('image/jpeg', 0.85) : '' };
}

async function validateLiveFaceSequence(video, faceChallengeState, updateFaceChallengeUI) {
  var frames = [];
  updateFaceChallengeUI('checking');
  for (var i = 0; i < 4; i++) {
    if (i > 0) await delay(180);

    var frameCanvas = captureVideoFrameToCanvas(video, 360);
    var detection = await validateIdentityPhoto(frameCanvas, '');
    if (!detection.ok) {
      updateFaceChallengeUI('failed');
      return Object.assign({}, detection, { needsAlignment: true });
    }
    if (i === 0 && faceChallengeState.onAligned) faceChallengeState.onAligned();

    var handSummary = { handCount: 0, prominentHandCount: 0, fingerCounts: [], boxes: [] };
    if (faceChallengeState.code === 'hand_two' || faceChallengeState.code === 'hand_five') {
      var handResult = await detectHandsWithLandmarker(frameCanvas);
      handSummary = summarizeHands_(handResult);
    }

    frames.push({
      canvas: frameCanvas,
      faceBox: detection.faceBox,
      keypoints: detection.keypoints || [],
      blendshapes: detection.blendshapes || {},
      handSummary: handSummary
    });
    frames[frames.length - 1].canvas = frameCanvas;
  }

  var challengeResult = validateChallengeFromDetections_(frames, faceChallengeState);
  if (!challengeResult.ok) {
    updateFaceChallengeUI('failed');
    return challengeResult;
  }

  var motion = getLiveMovementStats_(frames);
  if (!challengeResult.expressionChanged &&
      motion.maxCenterShift < 0.018 &&
      motion.maxAreaShift < 0.012 &&
      motion.maxGeometryShift < 0.018) {
    updateFaceChallengeUI('failed');
    return {
      ok: false,
      msg: 'กรุณาขยับหน้าเล็กน้อยหรือกระพริบตาระหว่างถ่าย เพื่อยืนยันว่าเป็นใบหน้าจริง ไม่ใช่รูปถ่าย'
    };
  }

  faceChallengeState.passed = true;
  updateFaceChallengeUI('passed');
  var observedSignals = frames.map(getChallengeSignals_);
  var observedSmileScores = observedSignals.filter(function(signal) {
    return signal.hasSmileBlendshape;
  }).map(function(signal) {
    return signal.smileScore;
  });
  var observedSmileRatios = observedSignals.map(function(signal) {
    return signal.smileRatio;
  });
  return {
    ok: true,
    mode: 'live-sequence',
    neutralSmileScore: observedSmileScores.length ? Math.min.apply(null, observedSmileScores) : null,
    neutralSmileRatio: observedSmileRatios.length ? Math.min.apply(null, observedSmileRatios) : null
  };
}
