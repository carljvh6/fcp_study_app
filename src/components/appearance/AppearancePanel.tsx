"use client";

import { useModules } from "@/components/auth/AuthGate";
import { FONT_SIZES, setAppearance, THEMES, useAppearance, WARD_LAYOUTS, type FontSize, type Theme, type WardLayout } from "@/lib/appearance";

const card = "rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

function Choices<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { value: T; label: string; percent?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              selected
                ? "border-teal-600 bg-teal-50 font-medium text-teal-800 dark:border-teal-500 dark:bg-teal-950 dark:text-teal-200"
                : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            }`}
          >
            {o.percent !== undefined ? <span style={{ fontSize: `${o.percent / 100}em` }}>{o.label}</span> : o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Settings → Appearance: light or dark mode, text size and the arrangement of the wards, for this device. */
export function AppearancePanel() {
  const { theme, fontSize, wards } = useAppearance();
  const modules = useModules();
  return (
    <div className="space-y-6">
      <section className={`${card} space-y-3`}>
        <div>
          <h2 className="font-medium">Light or dark mode</h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            &ldquo;Same as device&rdquo; switches with your phone or computer&apos;s own setting.
          </p>
        </div>
        <Choices<Theme> name="Light or dark mode" options={THEMES} value={theme} onChange={(t) => setAppearance({ theme: t })} />
      </section>

      <section className={`${card} space-y-3`}>
        <div>
          <h2 className="font-medium">Text size</h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Makes the text, and the spacing around it, bigger or smaller on every tab. PDFs keep their own zoom.
          </p>
        </div>
        <Choices<FontSize>
          name="Text size"
          options={FONT_SIZES}
          value={fontSize}
          onChange={(f) => setAppearance({ fontSize: f })}
        />
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This sentence shows the size you&apos;ve picked.
        </p>
      </section>

      {modules.ward && (
        <section className={`${card} space-y-3`}>
          <div>
            <h2 className="font-medium">Wards in Ward Management</h2>
            <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
              Side by side, you swipe or scroll across to the next ward. &ldquo;Automatic&rdquo; puts them under each other on a phone, and side by side on a wider screen.
            </p>
          </div>
          <Choices<WardLayout> name="Wards in Ward Management" options={WARD_LAYOUTS} value={wards} onChange={(w) => setAppearance({ wards: w })} />
        </section>
      )}
    </div>
  );
}
