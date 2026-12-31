import { createContext } from 'react';

/** True while the pen saves a snapshot, so floating controls over the content (Resources) hide for it. */
export const SnapshotCapturing = createContext(false);
