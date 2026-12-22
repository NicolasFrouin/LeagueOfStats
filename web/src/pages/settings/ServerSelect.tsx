import { PLATFORMS, type Platform } from "@los/shared";
import { Select } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";

export function ServerSelect({ value, onChange }: { value: Platform | "auto"; onChange: (value: Platform | "auto") => void }) {
  const t = useT();
  return (
    <Select aria-label={t.settings.server} value={value} onChange={(e) => onChange(e.target.value as Platform | "auto")}>
      <option value="auto">{t.settings.detectServer}</option>
      {Object.entries(PLATFORMS).map(([id, p]) => (
        <option key={id} value={id}>
          {p.label}
        </option>
      ))}
    </Select>
  );
}
