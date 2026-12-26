export const RENDERER_LAB = `(async () => {
  const [renderer, exporter, params] = await Promise.all([
    import("/src/web/renderer.ts"),
    import("/src/web/export.ts"),
    import("/src/core/params.ts"),
  ]);
  const proto = WebGL2RenderingContext.prototype;
  const live = { Shader: new Set(), Program: new Set(), Buffer: new Set(), Texture: new Set() };
  const textures = new Map();
  const contexts = new Set();
  let calls = {};
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (!/^(create|delete|uniform\\d|texImage2D|drawArrays)/.test(name)) continue;
    const native = proto[name];
    const [, verb, kind] = /^(create|delete)(.+)$/.exec(name) ?? [];
    proto[name] = function (...args) {
      calls[name] = (calls[name] ?? 0) + 1;
      if (name === "texImage2D") {
        const [width, height] = args.length === 6 ? [args[5].width, args[5].height] : [args[3], args[4]];
        textures.set(this.getParameter(this.TEXTURE_BINDING_2D), width + "x" + height);
      }
      const result = native.apply(this, args);
      if (verb === "create") live[kind]?.add(result);
      if (verb === "delete") {
        live[kind]?.delete(args[0]);
        textures.delete(args[0]);
      }
      return result;
    };
  }
  const nativeGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const context = nativeGetContext.apply(this, args);
    if (context && args[0] === "webgl2") contexts.add(context);
    return context;
  };
  const once = (canvas, name) => new Promise((resolve) => canvas.addEventListener(name, () => setTimeout(resolve), { once: true }));
  const losers = new WeakMap();
  const read = (canvas) => {
    const probe = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
    probe.drawImage(canvas, 0, 0);
    return new Uint32Array(probe.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
  };
  const sketch = (side, paint) => {
    const canvas = new OffscreenCanvas(side, side);
    paint(canvas.getContext("2d"), side);
    return createImageBitmap(canvas);
  };
  window.lab = {
    ...renderer,
    ...exporter,
    params: { ...params.DEFAULTS, pattern: "image", logo: true },
    contexts,
    image: await sketch(64, (ctx, side) => {
      const fade = ctx.createLinearGradient(0, 0, side, side);
      fade.addColorStop(0, "#000000");
      fade.addColorStop(1, "#ffffff");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, side, side);
    }),
    mark: await sketch(32, (ctx, side) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(side / 4, 0, side / 2, side);
    }),
    live: () => Object.fromEntries(Object.entries(live).map(([kind, set]) => [kind, set.size])),
    textureSizes: () => Array.from(textures.values()).sort(),
    count: (run) => {
      calls = {};
      run();
      return { ...calls };
    },
    uniforms: (run) =>
      Object.entries(window.lab.count(run)).reduce((sum, [name, n]) => sum + (name.startsWith("uniform") ? n : 0), 0),
    fingerprint: (canvas) => read(canvas).reduce((hash, pixel) => (Math.imul(hash, 31) + pixel) | 0, 7),
    colors: (canvas) => new Set(read(canvas)).size,
    frameSize: (canvas) => {
      const gl = canvas.getContext("webgl2");
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      return {
        viewport: Array.from(gl.getParameter(gl.VIEWPORT)).slice(2),
        uRes: Array.from(gl.getUniform(program, gl.getUniformLocation(program, "uRes"))),
      };
    },
    lose: async (canvas) => {
      const loser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
      losers.set(canvas, loser);
      const lost = once(canvas, "webglcontextlost");
      loser.loseContext();
      await lost;
    },
    restore: async (canvas) => {
      const restored = once(canvas, "webglcontextrestored");
      losers.get(canvas).restoreContext();
      await restored;
    },
    capBuffer: (side) => {
      for (const name of ["drawingBufferWidth", "drawingBufferHeight"]) {
        const native = Object.getOwnPropertyDescriptor(proto, name).get;
        Object.defineProperty(proto, name, {
          configurable: true,
          get() {
            return Math.min(side, native.call(this));
          },
        });
      }
    },
    capParameter: (key, value) => {
      const native = proto.getParameter;
      proto.getParameter = function (name) {
        return name === proto[key] ? value : native.call(this, name);
      };
      return () => {
        proto.getParameter = native;
      };
    },
    failure: (run) => Promise.resolve().then(run).then(() => "", (error) => error.message),
  };
})()`;
