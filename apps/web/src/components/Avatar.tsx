import { colorFor } from '../collab/colors';

interface AvatarProps {
  userId: string;
  name: string;
  size?: number;
}

/** A coloured circle with the person's initial, in their collaborator colour. */
export function Avatar({ userId, name, size = 32 }: AvatarProps) {
  return (
    <span
      className="avatar"
      title={name}
      style={{ width: size, height: size, fontSize: size * 0.43, background: colorFor(userId) }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
