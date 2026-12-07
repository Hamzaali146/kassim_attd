function validateDescriptor(desc) {
  if (!Array.isArray(desc) || desc.length !== 128) {
    return false;
  }
  for (let i = 0; i < 128; i++) {
    if (typeof desc[i] !== 'number' || !Number.isFinite(desc[i])) {
      return false;
    }
  }
  return true;
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < 128; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function distanceToConfidence(distance) {
  // Empirical mapping for face-api 128-D descriptors: 0.0 -> 100%, 0.48 -> ~60%, 0.6 -> ~45%
  const score = Math.max(0, Math.min(100, Math.round((1 - distance / 1.15) * 100)));
  return score;
}

function matchWorkerFace(probeDescriptor, storedDescriptors, threshold = 0.48) {
  if (!validateDescriptor(probeDescriptor)) {
    return {
      ok: false,
      matched: false,
      bestDistance: null,
      confidence: 0,
      message: 'Invalid face descriptor data.',
    };
  }

  if (!Array.isArray(storedDescriptors) || storedDescriptors.length === 0) {
    return {
      ok: false,
      matched: false,
      bestDistance: null,
      confidence: 0,
      message: 'Face ID not enrolled for this worker. Ask the manager to enroll your face.',
    };
  }

  let bestDistance = Infinity;
  for (const ref of storedDescriptors) {
    if (!validateDescriptor(ref)) continue;
    const dist = euclideanDistance(probeDescriptor, ref);
    if (dist < bestDistance) {
      bestDistance = dist;
    }
  }

  if (!Number.isFinite(bestDistance)) {
    return {
      ok: false,
      matched: false,
      bestDistance: null,
      confidence: 0,
      message: 'Stored face data is corrupted. Please re-enroll worker.',
    };
  }

  const matched = bestDistance <= threshold;
  return {
    ok: true,
    matched,
    bestDistance: Number(bestDistance.toFixed(4)),
    confidence: distanceToConfidence(bestDistance),
    message: matched
      ? `Face verified (${distanceToConfidence(bestDistance)}% match).`
      : `Face does not match enrolled worker (distance ${bestDistance.toFixed(2)} > ${threshold}).`,
  };
}

function identifyWorkerByFace(probeDescriptor, workers, threshold = 0.48) {
  if (!validateDescriptor(probeDescriptor)) {
    return { matched: false, worker: null, bestDistance: null, confidence: 0 };
  }

  let bestWorker = null;
  let bestDistance = Infinity;
  let secondBestDistance = Infinity;

  for (const w of workers) {
    let descriptors = [];
    try {
      descriptors = typeof w.face_descriptors === 'string' ? JSON.parse(w.face_descriptors) : w.face_descriptors;
    } catch {
      continue;
    }
    if (!Array.isArray(descriptors) || descriptors.length === 0) continue;

    let workerMin = Infinity;
    for (const ref of descriptors) {
      if (!validateDescriptor(ref)) continue;
      const d = euclideanDistance(probeDescriptor, ref);
      if (d < workerMin) workerMin = d;
    }

    if (workerMin < bestDistance) {
      secondBestDistance = bestDistance;
      bestDistance = workerMin;
      bestWorker = w;
    } else if (workerMin < secondBestDistance) {
      secondBestDistance = workerMin;
    }
  }

  if (!bestWorker || bestDistance > threshold) {
    return {
      matched: false,
      worker: null,
      bestDistance: Number.isFinite(bestDistance) ? Number(bestDistance.toFixed(4)) : null,
      confidence: Number.isFinite(bestDistance) ? distanceToConfidence(bestDistance) : 0,
    };
  }

  // Prevent ambiguous match if two workers are very close and both near threshold
  if (secondBestDistance < threshold && secondBestDistance - bestDistance < 0.04) {
    return {
      matched: false,
      ambiguous: true,
      worker: null,
      bestDistance: Number(bestDistance.toFixed(4)),
      confidence: distanceToConfidence(bestDistance),
    };
  }

  return {
    matched: true,
    worker: bestWorker,
    bestDistance: Number(bestDistance.toFixed(4)),
    confidence: distanceToConfidence(bestDistance),
  };
}

module.exports = {
  validateDescriptor,
  euclideanDistance,
  distanceToConfidence,
  matchWorkerFace,
  identifyWorkerByFace,
};
