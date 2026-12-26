import {
  carriedParams,
  type Design,
  type Mode,
  PATTERNS,
  type Params,
  type PatternId,
  randomize,
} from "../core/params.ts";
import type { MenuItem } from "./components/context-menu.tsx";
import type { LoadedImage } from "./image.ts";
import { HISTORY_KEYS } from "./shortcuts.ts";
import type { Variation } from "./studio-persistence.ts";

export type ContextMenuDeps = {
  mode: Mode;
  design: Design;
  params: Params;
  variations: readonly Variation[];
  image: LoadedImage | null;
  logo: LoadedImage | null;
  canUndo: boolean;
  canRedo: boolean;
  isExportingPng: boolean;
  isExportingVideo: boolean;
  focus: boolean;
  setMode: (mode: Mode) => void;
  commitDesign: (next: Design) => void;
  selectPattern: (pattern: PatternId) => void;
  setParam: <K extends keyof Params>(key: K, value: Params[K]) => void;
  shuffle: () => void;
  undo: () => void;
  redo: () => void;
  savePng: () => Promise<void>;
  copyPng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  copyHtml: () => Promise<void>;
  copyLink: () => void;
  pickImage: () => void;
  pickLogo: () => void;
  clearLogo: () => void;
  toggleAnimate: () => void;
  toggleDither: () => void;
  toggleFocus: () => void;
};

export function buildContextMenuItems(deps: ContextMenuDeps, target: Element | null): MenuItem[] {
  const goItem: MenuItem = {
    label: "Go to",
    items: (
      [
        ["avatar", "Avatar", "1"],
        ["background", "Background", "2"],
      ] as const
    ).map(([id, label, hint]) => ({
      label,
      hint,
      checked: deps.mode === id,
      run: () => deps.setMode(id),
    })),
  };

  const pattern = target?.closest<HTMLElement>("[data-pattern]")?.dataset["pattern"] as
    | PatternId
    | undefined;
  if (pattern) {
    const label = PATTERNS.find((entry) => entry.id === pattern)?.label ?? pattern;
    return [
      {
        label: `Use ${label}`,
        checked: deps.params.pattern === pattern,
        run: () => deps.selectPattern(pattern),
      },
      {
        label: `Randomize with ${label}`,
        disabled: pattern === "image" && !deps.image,
        run: () => {
          const keep = { pattern, ...carriedParams(deps.params) };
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

  const slot = target?.closest<HTMLElement>("[data-variation]")?.dataset["variation"];
  const variation = deps.variations.find((item) => item.id === slot);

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
            run: () => deps.commitDesign({ ...deps.design, [deps.mode]: variation.params }),
          },
          "-",
        ] as MenuItem[])
      : []),
    { label: "Randomize", hint: "R", run: deps.shuffle },
    { label: "Undo", hint: HISTORY_KEYS.undo, disabled: !deps.canUndo, run: deps.undo },
    { label: "Redo", hint: HISTORY_KEYS.redo, disabled: !deps.canRedo, run: deps.redo },
    "-",
    {
      label: "Save PNG",
      hint: "S",
      disabled: deps.isExportingPng,
      run: () => void deps.savePng(),
    },
    { label: "Copy PNG", disabled: deps.isExportingPng, run: () => void deps.copyPng() },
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
        run: () => deps.selectPattern(entry.id),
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
