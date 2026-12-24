import { ICONS, SOLID, type IconName } from "../sbi/icons";

export default function Icon({ name, className = "h-5 w-5", solid = false }: { name: IconName; className?: string; solid?: boolean }) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden="true">
      <path d={(solid && SOLID[name]) || ICONS[name]} />
    </svg>
  );
}
