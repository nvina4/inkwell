import { Avatar } from './Avatar';

export interface Person {
  id: string;
  displayName: string;
}

interface AvatarStackProps {
  people: Person[];
  max?: number;
  size?: number;
  label?: string;
}

export function AvatarStack({ people, max = 3, size = 28, label = 'Members' }: AvatarStackProps) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="avatar-stack" aria-label={`${label}: ${people.map((p) => p.displayName).join(', ')}`}>
      {shown.map((person) => (
        <Avatar key={person.id} userId={person.id} name={person.displayName} size={size} />
      ))}
      {extra > 0 && (
        <span className="avatar avatar-more" style={{ width: size, height: size, fontSize: size * 0.4 }}>
          +{extra}
        </span>
      )}
    </span>
  );
}
