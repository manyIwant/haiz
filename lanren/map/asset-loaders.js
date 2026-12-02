import * as THREE from 'three';
import { retryAsset, readAsset } from './resource-recovery.mjs';

// Decode the original full-resolution bytes; never substitute a smaller texture.
export function loadRecoverableTexture(url, signal) {
  return retryAsset(async (attemptSignal, cache) => {
    const { bytes, type } = await readAsset(url, attemptSignal, cache);
    const objectURL = URL.createObjectURL(new Blob([bytes], { type }));
    try {
      const texture = await new THREE.TextureLoader().loadAsync(objectURL);
      if (attemptSignal.aborted) {
        texture.dispose();
        throw attemptSignal.reason;
      }
      return texture;
    } finally {
      URL.revokeObjectURL(objectURL);
    }
  }, { signal, label: url });
}
