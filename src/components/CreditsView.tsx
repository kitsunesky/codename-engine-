import { ArrowLeft, ExternalLink } from 'lucide-react';
import { MENU_BG_BLUE_URL } from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';

interface CreditsViewProps {
  onBack: () => void;
}

const CREDIT_GROUPS = [
  {
    heading: 'Codename Engine',
    role: 'Original Desktop Engine & Mod Specification',
    description:
      'Character XML, Stage XML, Week XML, meta.json, and chart.json formats inspired by Codename Engine.',
    link: 'https://codename-engine.com/',
    linkLabel: 'codename-engine.com',
  },
  {
    heading: "Friday Night Funkin'",
    role: 'Original Game, Art Direction & Classic Assets',
    description:
      'Iconic characters, noteskins, judgement graphics, menu artwork, and countdown style from Funkin\u2019 Crew.',
    link: 'https://www.newgrounds.com/portal/view/770371',
    linkLabel: 'Play Original on Newgrounds',
  },
  {
    heading: 'Codename Web Runtime',
    role: 'Browser Engine, Editors & Mod Importer',
    description:
      'Built for instant HTML5 Canvas rhythm gameplay, Sparrow & Adobe Animate atlas animation, chart editing, and JSZip mod packaging.',
    link: null,
    linkLabel: null,
  },
];

export function CreditsView({ onBack }: CreditsViewProps) {
  return (
    <div className="relative min-h-[calc(100vh-73px)] overflow-hidden bg-[#0E1015]">
      <img
        src={MENU_BG_BLUE_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-20 select-none"
      />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0E1015]/85 via-[#0E1015]/78 to-[#0E1015]/94" />

      <main className="relative z-10 mx-auto max-w-4xl px-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
              Credits
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Acknowledgements for the engines, artwork, and formats powering Codename Web.
            </p>
          </div>
          <button
            onClick={() => {
              sharedAudioEngine.playMenuSfx('cancel');
              onBack();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#161A24] px-4 py-2 text-sm font-medium text-slate-200 hover:border-[#F5A623] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Main Menu
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5">
          {CREDIT_GROUPS.map((item) => (
            <section
              key={item.heading}
              className="rounded-xl border border-white/10 bg-[#161A24]/90 p-7 backdrop-blur-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="font-display italic text-3xl font-extrabold uppercase tracking-tight text-white">
                    {item.heading}
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-[#F5A623] uppercase tracking-wide">
                    {item.role}
                  </p>
                </div>
                {item.link && item.linkLabel && (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0E1015] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-[#F5A623] hover:text-[#F5A623] transition-colors whitespace-nowrap"
                  >
                    {item.linkLabel}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">{item.description}</p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
