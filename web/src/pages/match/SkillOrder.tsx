import clsx from "clsx";
import { Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";

export function SkillOrder({ skills }: { skills: number[] }) {
  const t = useT();
  const keys = ["Q", "W", "E", "R"];
  return (
    <Card>
      <CardHeader title={t.match.skillOrder} subtitle={t.match.skillOrderSubtitle} />
      <div className="overflow-x-auto px-4 pb-4">
        <div className="grid w-max gap-[3px]" style={{ gridTemplateColumns: `20px repeat(${Math.max(18, skills.length)}, 22px)` }}>
          {keys.map((key, slotIndex) => (
            <div key={key} className="contents">
              <div className="text-xs leading-[22px] font-semibold text-ink-2">{key}</div>
              {Array.from({ length: Math.max(18, skills.length) }, (_, level) => {
                const on = skills[level] === slotIndex + 1;
                return (
                  <div key={level} className={clsx("tnum flex h-[22px] items-center justify-center rounded text-[11px]", on ? "bg-accent font-semibold text-white" : "bg-surface-2 text-transparent")}>
                    {level + 1}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
