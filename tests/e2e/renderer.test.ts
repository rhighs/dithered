import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { defined } from "../../src/core/safety.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { makeTempDir, REPO_ROOT, removeTempDirs, waitFor } from "./harness.ts";
import { RENDERER_LAB } from "./renderer-lab.ts";

const BLANK_PAGE = "src/web/styles/tokens.css?direct";

describe.runIf(findChromeBinary() !== null)("WebGL renderer (headless Chromium)", () => {
  const tempDirs: string[] = [];
  let server: ViteDevServer;
  let browser: CdpBrowserSession;

  beforeAll(async () => {
    const cacheDir = await makeTempDir("dithered-e2e-vite-");
    tempDirs.push(cacheDir);
    server = await createServer({
      root: REPO_ROOT,
      cacheDir,
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
    });
    await server.listen();
    browser = await openCdpBrowser({ width: 1280, height: 900 });
  }, 60_000);

  beforeEach(async () => {
    const origin = defined(server.resolvedUrls?.local[0], "dev server URL");
    await browser.navigate(`${origin}${BLANK_PAGE}`);
    await browser.evaluate<void>(RENDERER_LAB);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await server.close();
    await removeTempDirs(tempDirs);
  });

  test("paints the same pixels after a restored context and refuses exports while it is lost", async () => {
    const seen = await browser.evaluate<{
      withoutMedia: boolean;
      whileLost: Record<string, number>;
      afterRestore: boolean;
      lostExport: string;
      restoredExport: string;
    }>(`(async () => {
      const { Renderer, setSourceImage, setLogoImage, renderPng, params, fingerprint, lose, restore } = lab;
      const canvas = document.createElement("canvas");
      const renderer = new Renderer(canvas);
      const draw = () => renderer.render(params, 96, 96, 0);
      draw();
      const plain = fingerprint(canvas);
      setSourceImage(lab.image);
      setLogoImage(lab.mark);
      draw();
      const before = fingerprint(canvas);

      await lose(canvas);
      const whileLost = lab.count(draw);
      await restore(canvas);
      draw();

      const exporter = lab.exportRenderer();
      const save = () => renderPng(exporter, params, 96, 96, 0);
      await save();
      await lose(exporter.canvas);
      const lostExport = await lab.failure(save);
      await restore(exporter.canvas);
      const png = await createImageBitmap(await save());
      const copy = new OffscreenCanvas(96, 96);
      copy.getContext("2d").drawImage(png, 0, 0);

      return {
        withoutMedia: plain === before,
        whileLost,
        afterRestore: fingerprint(canvas) === before,
        lostExport,
        restoredExport: fingerprint(copy) === before ? "same" : "different",
      };
    })()`);
    expect(seen).toEqual({
      withoutMedia: false,
      whileLost: {},
      afterRestore: true,
      lostExport: expect.stringContaining("lost the graphics context"),
      restoredExport: "same",
    });
  }, 60_000);

  test("deletes every GPU object it creates and frees cleared images", async () => {
    const seen = await browser.evaluate<Record<string, unknown>>(`(() => {
      const { Renderer, setSourceImage, setLogoImage, params } = lab;
      const canvas = document.createElement("canvas");
      document.body.append(canvas);
      const renderer = new Renderer(canvas);
      const draw = () => renderer.render(params, 32, 32, 0);
      setSourceImage(lab.image);
      setLogoImage(lab.mark);
      draw();
      const loaded = { live: lab.live(), textures: lab.textureSizes() };
      setSourceImage(null);
      draw();
      const withoutImage = lab.textureSizes();
      setLogoImage(null);
      draw();
      const withoutLogo = lab.textureSizes();
      renderer.dispose();
      const disposed = lab.live();
      const again = new Renderer(canvas);
      again.render(params, 32, 32, 0);
      const colors = lab.colors(canvas);
      canvas.remove();
      again.dispose();
      return { loaded, withoutImage, withoutLogo, disposed, reused: colors > 1, end: lab.live(), lost: again.lost };
    })()`);
    const empty = { Shader: 0, Program: 0, Buffer: 0, Texture: 0 };
    expect(seen).toEqual({
      loaded: {
        live: { Shader: 0, Program: 1, Buffer: 1, Texture: 2 },
        textures: ["32x32", "64x64"],
      },
      withoutImage: ["1x1", "32x32"],
      withoutLogo: ["1x1", "1x1"],
      disposed: empty,
      reused: true,
      end: empty,
      lost: true,
    });
  }, 60_000);

  test("uploads the design once and only the frame uniforms on later ticks", async () => {
    const seen = await browser.evaluate<Record<string, number>>(`(async () => {
      const { Renderer, setSourceImage, setLogoImage, params, uniforms } = lab;
      const renderer = new Renderer(document.createElement("canvas"));
      const draw = (next = params, phase = 0) => () => renderer.render(next, 32, 32, phase);
      draw()();
      const design = uniforms(draw({ ...params }));
      draw()();
      const tick = uniforms(draw(params, 1));
      const newParams = uniforms(draw({ ...params, seed: 9 }));
      draw()();
      setSourceImage(lab.image);
      const newImage = uniforms(draw());
      setLogoImage(lab.mark);
      const newLogo = uniforms(draw());
      await lab.lose(renderer.canvas);
      await lab.restore(renderer.canvas);
      const samplers = 2;
      const restored = uniforms(draw()) - samplers;
      return { design, tick, newParams, newImage, newLogo, restored };
    })()`);
    const design = defined(seen["design"], "design uniform calls");
    expect(design).toBeGreaterThan(40);
    expect(seen).toEqual({
      design,
      tick: 5,
      newParams: design,
      newImage: design,
      newLogo: design,
      restored: design,
    });
  }, 60_000);

  test("draws at the drawing buffer size and names the limit when an export does not fit", async () => {
    const seen = await browser.evaluate<Record<string, unknown>>(`(async () => {
      const { Renderer, renderPng, renderVideo, params, failure } = lab;
      const exporter = new Renderer(document.createElement("canvas"));
      const size = () => [exporter.canvas.width, exporter.canvas.height].join("x");
      const video = { format: "webm", seconds: 0.2, fps: 10, cycles: 1 };
      const png = () => renderPng(exporter, params, 64, 48, 0);
      const film = () => renderVideo(exporter, params, 64, 48, video);

      const results = {};
      results.png = [(await png()).type, size()];
      results.video = [(await film()).blob.type, size()];

      const uncap = lab.capParameter("MAX_VIEWPORT_DIMS", new Int32Array([40, 40]));
      results.viewportPng = [await failure(png), size()];
      results.viewportVideo = [await failure(film), size()];
      uncap();

      lab.capBuffer(32);
      results.bufferPng = [await failure(png), size()];
      results.bufferVideo = [await failure(film), size()];

      const stage = new Renderer(document.createElement("canvas"));
      stage.render(params, 64, 48, 0);
      results.stage = lab.frameSize(stage.canvas);
      return results;
    })()`);
    expect(seen).toEqual({
      png: ["image/png", "1x1"],
      video: ["video/webm", "1x1"],
      viewportPng: [expect.stringContaining("40×40"), "1x1"],
      viewportVideo: [expect.stringContaining("40×40"), "1x1"],
      bufferPng: [expect.stringContaining("32×32"), "1x1"],
      bufferVideo: [expect.stringContaining("32×32"), "1x1"],
      stage: { viewport: [32, 32], uRes: [32, 32] },
    });
  }, 60_000);

  test("names the texture limit for an oversized image and recovers with a smaller one", async () => {
    const seen = await browser.evaluate<{ message: string; colors: number }>(`(async () => {
      const { Renderer, setSourceImage, params } = lab;
      const renderer = new Renderer(document.createElement("canvas"));
      const draw = () => renderer.render(params, 32, 32, 0);
      lab.capParameter("MAX_TEXTURE_SIZE", 48);
      setSourceImage(lab.image);
      const message = await lab.failure(draw);
      setSourceImage(lab.mark);
      draw();
      return { message, colors: lab.colors(renderer.canvas) };
    })()`);
    expect(seen.message).toContain("64×64");
    expect(seen.message).toContain("48×48");
    expect(seen.colors).toBeGreaterThan(1);
  }, 60_000);

  const mountStudio = async (): Promise<void> => {
    await browser.evaluate<void>(`(async () => {
      document.body.innerHTML = '<div id="root"></div>';
      await import("/src/web/main.tsx");
    })()`);
    expect(await stagePaints()).toBe(true);
  };
  const stagePaints = async (): Promise<boolean> =>
    await waitFor(() =>
      browser.evaluate<boolean>(`(() => {
        const canvas = document.querySelector("canvas[data-mode]");
        return Boolean(canvas) && lab.colors(canvas) > 1;
      })()`),
    );
  const textOf = async (selector: string): Promise<string> =>
    await browser.evaluate<string>(
      `document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`,
    );
  const pressKey = async (key: string): Promise<void> => {
    await browser.evaluate<void>(
      `document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(key)}, bubbles: true }))`,
    );
  };

  test("repaints the studio stage after a restored context and offers Retry when a rebuild fails", async () => {
    await mountStudio();
    expect(await textOf('main [role="alert"]')).toBe("");

    const stage = `document.querySelector("canvas[data-mode]")`;
    await browser.evaluate<void>(`(async () => {
      window.firstStage = ${stage};
      await lab.lose(firstStage);
      await lab.restore(firstStage);
    })()`);
    expect(await stagePaints()).toBe(true);
    expect(await browser.evaluate<boolean>(`${stage} === firstStage`)).toBe(true);

    await browser.evaluate<void>(`(async () => {
      const proto = WebGL2RenderingContext.prototype;
      const native = proto.getProgramParameter;
      window.repair = () => { proto.getProgramParameter = native; };
      await lab.lose(firstStage);
      proto.getProgramParameter = () => false;
      await lab.restore(firstStage);
    })()`);
    const failed = async (): Promise<string> =>
      await waitFor(async () => (await textOf('main [role="alert"]')) || null);
    const retry = async (): Promise<void> => {
      await browser.evaluate<void>(`document.querySelector('main [role="alert"] button').click()`);
    };
    expect(await failed()).toBe("shader: link failedRetry");
    await retry();
    expect(await failed()).toBe("shader: link failedRetry");

    await browser.evaluate<void>(`repair()`);
    await retry();
    expect(await stagePaints()).toBe(true);
    expect(await textOf('main [role="alert"]')).toBe("");
    expect(await browser.evaluate<boolean>(`${stage} === firstStage`)).toBe(false);
  }, 60_000);

  test("keeps queued thumbnails while their context is lost and paints them after it returns", async () => {
    await mountStudio();
    const tiles = `Array.from(document.querySelectorAll("[data-pattern] canvas"), lab.fingerprint).join()`;
    await waitFor(() =>
      browser.evaluate<boolean>(
        `Array.from(document.querySelectorAll("button canvas"))
          .filter((thumb) => thumb.getBoundingClientRect().top < innerHeight - 1)
          .every((thumb) => lab.colors(thumb) > 1)`,
      ),
    );
    const before = await browser.evaluate<string>(tiles);
    await browser.evaluate<void>(`(async () => {
      window.thumbs = Array.from(lab.contexts, (gl) => gl.canvas).find((canvas) => !canvas.isConnected && !canvas.getContext("webgl2").isContextLost());
      await lab.lose(thumbs);
    })()`);
    await pressKey("r");
    await browser.evaluate<void>(`new Promise((resolve) => setTimeout(resolve, 300))`);
    expect(await browser.evaluate<string>(tiles)).toBe(before);

    await browser.evaluate<void>(`lab.restore(thumbs)`);
    await waitFor(async () => (await browser.evaluate<string>(tiles)) !== before);
  }, 60_000);

  test("shows the GPU limit as a toast for Save PNG and Copy PNG", async () => {
    await mountStudio();
    await browser.evaluate<void>(`lab.capBuffer(700)`);
    const limitToast = async (): Promise<boolean> =>
      await waitFor(async () => (await textOf('[role="status"]')).includes("700×700"));

    await pressKey("s");
    expect(await limitToast()).toBe(true);
    await waitFor(async () => (await textOf('[role="status"]')) === "");

    await browser.evaluate<void>(`document.querySelector("canvas[data-mode]").dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 120 }),
    )`);
    await waitFor(() =>
      browser.evaluate<boolean>(`(() => {
        const label = Array.from(document.querySelectorAll('[role="menuitem"] > span')).find((entry) => entry.textContent === "Copy PNG");
        label?.closest("button").click();
        return Boolean(label);
      })()`),
    );
    expect(await limitToast()).toBe(true);
  }, 60_000);

  const agent = `document.querySelector('[role="dialog"] canvas')`;
  const agentPaints = async (): Promise<boolean> =>
    await waitFor(() => browser.evaluate<boolean>(`Boolean(${agent}) && lab.colors(${agent}) > 1`));
  const mountAgentView = async (): Promise<void> => {
    await browser.evaluate<void>(`(async () => {
      const [react, dom, { AgentView }] = await Promise.all([
        import("/@id/react"),
        import("/@id/react-dom/client"),
        import("/src/web/components/agent-view.tsx"),
      ]);
      const { createElement, StrictMode } = react.default;
      const root = dom.default.createRoot(document.body.appendChild(document.createElement("div")));
      window.show = (params) => root.render(createElement(StrictMode, null, createElement(AgentView, {
        params, width: 64, height: 64, label: "avatar", status: "connected", log: [], version: 0, onClose: () => {},
      })));
      window.hide = () => root.unmount();
      show(lab.params);
    })()`);
    expect(await agentPaints()).toBe(true);
  };

  test("keeps the agent canvas moving forward through a speed change and holds it when it stops", async () => {
    await mountAgentView();
    const phases = await browser.evaluate<number[]>(`(async () => {
      const sample = async (frames) => {
        const seen = [];
        for (let i = 0; i < frames; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const gl = ${agent}.getContext("webgl2");
          const program = gl.getParameter(gl.CURRENT_PROGRAM);
          seen.push(gl.getUniform(program, gl.getUniformLocation(program, "uTime")));
        }
        return seen;
      };
      const moving = { ...lab.params, animate: true, drive: "time" };
      show({ ...moving, speed: 1 });
      const slow = await sample(20);
      show({ ...moving, speed: 4 });
      const fast = await sample(10);
      show({ ...moving, animate: false });
      await sample(5);
      return [...slow, ...fast, ...(await sample(1))];
    })()`);
    const turn = Math.PI * 2;
    const steps = phases
      .slice(1, -1)
      .map((phase, i) => (phase - defined(phases[i], "phase") + turn + 1e-5) % turn);
    expect(Math.max(...steps)).toBeLessThanOrEqual(0.1 * 4 + 2e-5);
    expect(steps.filter((step) => step > 1e-3).length).toBeGreaterThan(8);
    expect(phases.at(-1)).toBe(0);
  }, 60_000);

  test("repaints the agent canvas after a restored context and reports a failed render", async () => {
    await mountAgentView();
    await browser.evaluate<void>(`(async () => {
      window.agent = ${agent};
      await lab.lose(agent);
      await lab.restore(agent);
    })()`);
    expect(await agentPaints()).toBe(true);

    await browser.evaluate<void>(`(() => {
      window.uncap = lab.capParameter("MAX_TEXTURE_SIZE", 48);
      lab.setSourceImage(lab.image);
      show({ ...lab.params });
    })()`);
    await waitFor(async () => (await textOf('[role="dialog"] > :first-child')).includes("48×48"));
    await browser.evaluate<void>(`(() => {
      uncap();
      show({ ...lab.params });
    })()`);
    await waitFor(async () => (await textOf('[role="dialog"] > :first-child')) === "");

    await browser.evaluate<void>(`hide()`);
    await waitFor(() => browser.evaluate<boolean>(`agent.getContext("webgl2").isContextLost()`));
  }, 60_000);
});
