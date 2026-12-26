import { RenderError } from "../core/errors.ts";
import type { Params } from "../core/params.ts";
import { FRAG, VERT } from "../core/shader-source.ts";
import {
  advancePhase,
  designUniforms,
  NO_POINTER,
  type Pointer,
  pointerIn,
  stepPhase,
} from "../core/shader-uniforms.ts";

export { advancePhase, NO_POINTER, pointerIn };

type Media = {
  bitmap: ImageBitmap | null;
  version: number;
};

const source: Media = { bitmap: null, version: 0 };

const logo: Media = { bitmap: null, version: 0 };

export function setSourceImage(bitmap: ImageBitmap | null): void {
  source.bitmap = bitmap;
  source.version++;
}

export function setLogoImage(bitmap: ImageBitmap | null): void {
  logo.bitmap = bitmap;
  logo.version++;
}

type TextureSlot = {
  readonly media: Media;
  texture: WebGLTexture | null;
  version: number;
};

type GpuState = {
  readonly program: WebGLProgram;
  readonly buffer: WebGLBuffer;
  readonly slots: readonly TextureSlot[];
  readonly locations: Map<string, WebGLUniformLocation | null>;
  params: Params | null;
  mediaHeld: boolean;
};

function linkProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];

  try {
    for (const [type, code] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) {
        throw new RenderError({ message: "shader: cannot allocate" });
      }

      shaders.push(shader);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);

      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new RenderError({
          message: `shader: ${gl.getShaderInfoLog(shader) || "compile failed"}`,
        });
      }

      gl.attachShader(program, shader);
    }

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new RenderError({
        message: `shader: ${gl.getProgramInfoLog(program) || "link failed"}`,
      });
    }

    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) {
      gl.deleteShader(shader);
    }
  }
}

function createGpuState(gl: WebGL2RenderingContext): GpuState {
  const program = linkProgram(gl);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const loc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  gl.uniform1i(gl.getUniformLocation(program, "uImg"), 0);
  gl.uniform1i(gl.getUniformLocation(program, "uMark"), 1);

  return {
    program,
    buffer,
    slots: [source, logo].map((media) => ({ media, texture: null, version: -1 })),
    locations: new Map(),
    params: null,
    mediaHeld: false,
  };
}

function createTexture(
  gl: WebGL2RenderingContext,
  unit: number,
  bitmap: ImageBitmap | null,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  if (bitmap) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  return texture;
}

function syncTextures(gl: WebGL2RenderingContext, gpu: GpuState): void {
  gpu.slots.forEach((slot, unit) => {
    const { bitmap, version } = slot.media;
    if (slot.version === version) {
      return;
    }

    const limit: number = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (bitmap && Math.max(bitmap.width, bitmap.height) > limit) {
      throw new RenderError({
        message: `This image is ${bitmap.width}×${bitmap.height}, but this GPU accepts images up to ${limit}×${limit}. Use a smaller image.`,
      });
    }

    gl.deleteTexture(slot.texture);
    slot.texture = createTexture(gl, unit, bitmap);
    slot.version = version;
    gpu.params = null;
  });
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private gpu: GpuState | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      antialias: false,
    });

    if (!gl) {
      throw new RenderError({ message: "WebGL2 is not available in this browser" });
    }

    this.gl = gl;
    canvas.addEventListener("webglcontextlost", this.onContextLost);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.gpu = null;
  };

  dispose(): void {
    const { canvas, gl } = this;
    canvas.removeEventListener("webglcontextlost", this.onContextLost);

    if (this.gpu) {
      gl.deleteProgram(this.gpu.program);
      gl.deleteBuffer(this.gpu.buffer);
      for (const { texture } of this.gpu.slots) {
        gl.deleteTexture(texture);
      }

      this.gpu = null;
    }

    if (!canvas.isConnected) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }

  private uniformLocation(gpu: GpuState, name: string): WebGLUniformLocation | null {
    const cached = gpu.locations.get(name);
    if (cached !== undefined) {
      return cached;
    }

    const location = this.gl.getUniformLocation(gpu.program, name);
    gpu.locations.set(name, location);
    return location;
  }

  private uploadDesign(gpu: GpuState, params: Params): void {
    const { gl } = this;
    const { f, i, v } = designUniforms(params);

    for (const [name, value] of Object.entries(f)) {
      gl.uniform1f(this.uniformLocation(gpu, name), value);
    }

    for (const [name, value] of Object.entries(i)) {
      gl.uniform1i(this.uniformLocation(gpu, name), value);
    }

    for (const [name, value] of Object.entries(v)) {
      if (value.length === 2) {
        gl.uniform2fv(this.uniformLocation(gpu, name), value);
      } else {
        gl.uniform3fv(this.uniformLocation(gpu, name), value);
      }
    }

    gl.uniform1i(this.uniformLocation(gpu, "uHasImg"), source.bitmap ? 1 : 0);
    gl.uniform2f(
      this.uniformLocation(gpu, "uImgSize"),
      source.bitmap?.width ?? 1,
      source.bitmap?.height ?? 1,
    );
    gl.uniform1i(this.uniformLocation(gpu, "uHasMark"), logo.bitmap && params.logo ? 1 : 0);
    gl.uniform2f(
      this.uniformLocation(gpu, "uMarkSize"),
      logo.bitmap?.width ?? 1,
      logo.bitmap?.height ?? 1,
    );
  }

  render(
    params: Params,
    width: number,
    height: number,
    phase: number,
    pointer: Pointer = NO_POINTER,
    interactionTime = 0,
  ): void {
    const { canvas, gl } = this;

    if (this.lost) {
      return;
    }

    const gpu = this.gpu ?? createGpuState(gl);
    this.gpu = gpu;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    if (!gpu.mediaHeld) {
      syncTextures(gl, gpu);
    }

    if (gpu.params !== params) {
      this.uploadDesign(gpu, params);
      gpu.params = params;
    }

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.uniform2f(this.uniformLocation(gpu, "uRes"), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(this.uniformLocation(gpu, "uTime"), stepPhase(phase, params.steps));
    gl.uniform1f(this.uniformLocation(gpu, "uInteractionTime"), interactionTime);
    gl.uniform2f(this.uniformLocation(gpu, "uMouse"), pointer.x, pointer.y);
    gl.uniform1f(this.uniformLocation(gpu, "uMouseOn"), pointer.on);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  holdMedia(held: boolean): void {
    if (this.gpu) {
      this.gpu.mediaHeld = held;
    }
  }

  renderExact(params: Params, width: number, height: number, phase: number): void {
    const { gl } = this;
    this.render(params, width, height, phase);

    if (this.lost) {
      throw new RenderError({
        message: "The browser lost the graphics context. Try again in a moment.",
      });
    }

    const [viewportWidth, viewportHeight]: Int32Array = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const widest = Math.min(gl.drawingBufferWidth, viewportWidth ?? 0);
    const tallest = Math.min(gl.drawingBufferHeight, viewportHeight ?? 0);

    if (widest < width || tallest < height) {
      throw new RenderError({
        message: `This GPU draws at most ${widest}×${tallest} pixels here, not ${width}×${height}. Choose a smaller size.`,
      });
    }
  }
}
