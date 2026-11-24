import type { CollabStatus } from '../collab/useCollabProvider';

/** A tiny ink drop that changes colour with the connection: wet, dry, or faded. */
export function StatusDrop({ status }: { status: CollabStatus }) {
  return (
    <svg
      className={`status-drop status-drop-${status}`}
      width="12"
      height="14"
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <path d="M50 4 C50 4 14 46 14 64 A36 36 0 0 0 86 64 C86 46 50 4 50 4 Z" fill="currentColor" />
    </svg>
  );
}
