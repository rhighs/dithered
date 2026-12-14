import type { Landing } from "../core/landing/index.ts";
import { applyEdit } from "../core/landing/index.ts";
import {
  type Design,
  encode,
  LOGO_KEYS,
  type Mode,
  PATTERNS,
  type Params,
  type PatternId,
  randomize,
} from "../core/params.ts";
import type { MenuItem } from "./components/context-menu.tsx";
import type { LoadedImage } from "./image.ts";

export type ContextMenuDeps = {
  landingOn: boolean;
  mode: Mode;
  design: Design;
  params: Params;
  variations: readonly Params[];
  image: LoadedImage | null;
  logo: LoadedImage | null;
  hasHistory: boolean;
  isExportingVideo: boolean;
  focus: boolean;
  showTab: (tab: Mode | "landing") => void;
  getLanding: () => Landing;
  commitLanding: (next: Landing) => void;
  commitDesign: (next: Design) => void;
  setParam: <K extends keyof Params>(key: K, value: Params[K]) => void;
  shuffle: () => void;
  shuffleLanding: () => void;
  undo: () => void;
  savePng: () => Promise<void>;
  copyPng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  copyHtml: () => Promise<void>;
  copyLink: () => void;
  openLanding: () => Promise<void>;
  copyLanding: () => Promise<void>;
  downloadLanding: () => Promise<void>;
  pickImage: () => void;
  pickLogo: () => void;
  clearLogo: () => void;
  toggleAnimate: () => void;
  toggleDither: () => void;
  toggleFocus: () => void;
};

export function buildContextMenuItems(
  deps: ContextMenuDeps,
  target: Element | null,
  from?: "landing",
  hit = "",
  act: (action: string) => void = () => {},
): MenuItem[] {
  const tab = deps.landingOn ? "landing" : deps.mode;
  const goItem: MenuItem = {
    label: "Go to",
    items: (
      [
        ["avatar", "Avatar", "1"],
        ["background", "Background", "2"],
        ["landing", "Landing", "3"],
      ] as const
    ).map(([id, label, hint]) => ({
      label,
      hint,
      checked: tab === id,
      run: () => deps.showTab(id),
    })),
  };

  if (deps.landingOn || from === "landing") {
    const landingPrefix: MenuItem[] =
      hit === "element"
        ? [
            { label: "Select parent", run: () => act("parent") },
            { label: "Delete element", danger: true, run: () => act("delete") },
            "-",
          ]
        : hit
          ? [
              {
                label: "Delete",
                danger: true,
                run: () =>
                  deps.commitLanding(applyEdit(deps.getLanding(), { dither: "remove", id: hit })),
              },
              "-",
            ]
          : [];

    return [
      ...landingPrefix,
      { label: "Randomize", hint: "R", run: deps.shuffleLanding },
      "-",
      { label: "Open page", run: () => void deps.openLanding() },
      { label: "Copy page HTML", run: () => void deps.copyLanding() },
      { label: "Download page HTML", run: () => void deps.downloadLanding() },
      "-",
      goItem,
    ];
  }

  const pattern = target?.closest<HTMLElement>("[data-pattern]")?.dataset["pattern"] as
    | PatternId
    | undefined;
  if (pattern) {
    const label = PATTERNS.find((entry) => entry.id === pattern)?.label ?? pattern;
    return [
      {
        label: `Use ${label}`,
        checked: deps.params.pattern === pattern,
        run: () => deps.setParam("pattern", pattern),
      },
      {
        label: `Randomize with ${label}`,
        run: () => {
          const current = deps.design[deps.mode];
          const keep = {
            pattern,
            ...Object.fromEntries(LOGO_KEYS.map((key) => [key, current[key]])),
          } as Partial<Params>;
          deps.commitDesign({
            ...deps.design,
            [deps.mode]: randomize(Math.floor(Math.random() * 2 ** 31), keep, deps.mode),
          });
        },
      },
      ...(pattern === "image"
        ? ([
            "-",
            { label: deps.image ? "Replace image…" : "Choose image…", run: deps.pickImage },
          ] as MenuItem[])
        : []),
    ];
  }

  const variationKey = target?.closest<HTMLElement>("[data-variation]")?.dataset["variation"];
  const variation = variationKey
    ? deps.variations.find((item) => encode(item) === variationKey)
    : undefined;

  const logoItems: MenuItem[] = deps.logo
    ? [
        {
          label: "Show logo",
          checked: deps.params.logo,
          run: () => deps.setParam("logo", !deps.params.logo),
        },
        { label: "Replace logo…", run: deps.pickLogo },
        { label: "Remove logo", danger: true, run: deps.clearLogo },
      ]
    : [{ label: "Add a logo…", run: deps.pickLogo }];

  return [
    ...(variation
      ? ([
          {
            label: "Use this variation",
            run: () => deps.commitDesign({ ...deps.design, [deps.mode]: variation }),
          },
          "-",
        ] as MenuItem[])
      : []),
    { label: "Randomize", hint: "R", run: deps.shuffle },
    { label: "Undo", hint: "⌘Z", disabled: !deps.hasHistory, run: deps.undo },
    "-",
    { label: "Save PNG", hint: "S", run: () => void deps.savePng() },
    { label: "Copy PNG", run: () => void deps.copyPng() },
    {
      label: "Save video",
      hint: "V",
      disabled: deps.isExportingVideo,
      run: () => void deps.saveVideo(),
    },
    { label: "Copy embed HTML", run: () => void deps.copyHtml() },
    { label: "Copy link", run: deps.copyLink },
    "-",
    ...logoItems,
    { label: "Dither an image…", run: deps.pickImage },
    "-",
    {
      label: "Pattern",
      items: PATTERNS.map((entry) => ({
        label: entry.label,
        checked: deps.params.pattern === entry.id,
        run: () => deps.setParam("pattern", entry.id),
      })),
    },
    {
      label: deps.params.animate ? "Pause" : "Play",
      hint: "Space",
      run: deps.toggleAnimate,
    },
    {
      label: "Dither",
      hint: "D",
      checked: deps.params.ditherMode !== "none",
      run: deps.toggleDither,
    },
    {
      label: "Invert",
      hint: "I",
      checked: deps.params.invert,
      run: () => deps.setParam("invert", !deps.params.invert),
    },
    {
      label: "Focus mode",
      hint: "F",
      checked: deps.focus,
      run: deps.toggleFocus,
    },
    "-",
    goItem,
  ];
}
