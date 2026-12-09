import type { ReactNode, Ref } from "react";
import { ArcadeIcon, type ArcadeIconName } from "./ArcadeIcon";

export function ArcadeHeading({ icon, title, description, badge, action, headingRef, className = "" }: {
  icon: ArcadeIconName;
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
}) {
  return (
    <header className={`arcade-heading ${className}`}>
      <div className="arcade-heading__copy">
        <div className="arcade-heading__line">
          <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}><ArcadeIcon name={icon} />{title}</h1>
          {badge}
        </div>
        {description && <p className="arcade-heading__description">{description}</p>}
      </div>
      {action && <div className="arcade-heading__action">{action}</div>}
    </header>
  );
}
