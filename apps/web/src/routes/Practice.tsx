/** `/practice` (P61): choose the opponents, then play them. Open to guests; no server calls. */
import { useState } from 'react';
import { Link } from 'react-router';
import { PracticeTable } from '../components/practice/PracticeTable';
import {
  BOT_COUNTS,
  DEFAULT_SETUP,
  practiceConfig,
  readHints,
  saveHints,
  STYLE_MIXES,
  type PracticeSetup,
} from '../lib/practice';
import type { LocalConfig } from '../local';

const CHOICE =
  'min-h-12 rounded-xl border border-felt-700 text-base font-semibold text-brass active:brightness-90 aria-pressed:border-brass aria-pressed:bg-brass aria-pressed:text-felt-950';

function Setup({
  setup,
  onChange,
  onStart,
}: {
  setup: PracticeSetup;
  onChange: (setup: PracticeSetup) => void;
  onStart: () => void;
}) {
  const [hints, setHints] = useState(readHints);
  return (
    <section className="flex flex-1 flex-col gap-3 [@media(max-height:600px)]:gap-1">
      <header>
        {/* A full page load: practice never signed in, so the app does that as it would anyway. */}
        <div className="flex justify-between gap-2">
          <a href="/" className="inline-flex min-h-11 items-center text-base text-brass">
            <span aria-hidden="true" className="mr-2">
              ←
            </span>
            Home
          </a>
          {/* Public like this page, so no reload: it works with no connection. */}
          <Link
            to="/learn"
            className="inline-flex min-h-11 items-center text-base font-semibold text-brass underline"
          >
            Learn the game
          </Link>
        </div>
        <h1 className="font-display text-3xl font-semibold text-cream">Practice</h1>
        <p className="text-sm text-cream/75">
          Play against bots on this device. 1,000 chips each, blinds 5 / 10, no timer.
        </p>
      </header>
      <fieldset className="min-w-0">
        <legend className="mb-2 font-display text-lg font-semibold text-cream">Bots</legend>
        <div className="grid grid-cols-5 gap-2">
          {BOT_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              className={CHOICE}
              aria-pressed={setup.bots === n}
              onClick={() => onChange({ ...setup, bots: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-2 font-display text-lg font-semibold text-cream">Style</legend>
        <div className="flex flex-col gap-2">
          {STYLE_MIXES.map((mix) => (
            <button
              key={mix.value}
              type="button"
              className={`${CHOICE} group px-3 py-1 text-left`}
              aria-pressed={setup.mix === mix.value}
              onClick={() => onChange({ ...setup, mix: mix.value })}
            >
              <span className="block">{mix.title}</span>
              <span className="block text-sm font-normal text-cream/75 group-aria-pressed:text-felt-950">
                {mix.text}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-base text-cream">
        <input
          type="checkbox"
          className="size-5 accent-brass"
          checked={hints}
          onChange={(e) => {
            saveHints(e.target.checked);
            setHints(e.target.checked);
          }}
        />
        Show hints
      </label>
      <div className="sticky bottom-0 -mx-4 mt-auto bg-felt-900 px-4 pt-2 pb-1">
        <button
          type="button"
          className="min-h-14 w-full rounded-2xl bg-brass px-4 text-lg font-semibold text-felt-950 active:brightness-90"
          onClick={onStart}
        >
          Deal me in
        </button>
      </div>
    </section>
  );
}

export function Practice() {
  const [setup, setSetup] = useState(DEFAULT_SETUP);
  /** The table being played; null on the setup screen. */
  const [config, setConfig] = useState<LocalConfig | null>(null);
  return config ? (
    <PracticeTable config={config} onSetup={() => setConfig(null)} />
  ) : (
    <Setup setup={setup} onChange={setSetup} onStart={() => setConfig(practiceConfig(setup))} />
  );
}
