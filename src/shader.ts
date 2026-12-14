import type { Params } from "./core/params.ts";
import { FRAG, VERT } from "./core/shader-source.ts";
import {
  type DesignUniforms,
  designUniforms,
  type FrameRect,
  NO_POINTER,
  type Pointer,
  phaseAt,
  pointerIn,
  stepPhase,
} from "./core/shader-uniforms.ts";

export {
  type DesignUniforms,
  designUniforms,
  FRAG,
  type FrameRect,
  NO_POINTER,
  type Pointer,
  phaseAt,
  pointerIn,
  stepPhase,
  VERT,
};

let source: { bitmap: ImageBitmap; version: number } | null = null;

let sourceVersion = 0;

export function setSourceImage(bitmap: ImageBitmap | null): void {
  sourceVersion++;
  source = bitmap ? { bitmap, version: sourceVersion } : null;
}

let logo: ImageBitmap | null = null;

let logoVersion = 0;

export function setLogoImage(bitmap: ImageBitmap | null): void {
  logoVersion++;
  logo = bitmap;
}

function compile(gl: WebGL2RenderingContext, type: number, sourceCode: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("shader: cannot allocate");
  }

  gl.shaderSource(shader, sourceCode);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(shader) ?? "compile failed"}`);
  }

  return shader;
}

function blankTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return texture;
}

function upload(gl: WebGL2RenderingContext, texture: WebGLTexture, bitmap: ImageBitmap): void {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.generateMipmap(gl.TEXTURE_2D);
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly markTexture: WebGLTexture;
  private uploaded = 0;
  private uploadedMark = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      antialias: false,
    });

    if (!gl) {
      throw new Error("WebGL2 is not available in this browser");
    }

    this.gl = gl;

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`shader: ${gl.getProgramInfoLog(program) ?? "link failed"}`);
    }

    gl.useProgram(program);
    this.program = program;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    const loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.texture = blankTexture(gl);
    this.markTexture = blankTexture(gl);
  }

  private syncImage(): void {
    const { gl } = this;

    if (this.uploaded !== sourceVersion) {
      this.uploaded = sourceVersion;
      if (source) {
        upload(gl, this.texture, source.bitmap);
      }
    }

    if (this.uploadedMark !== logoVersion) {
      this.uploadedMark = logoVersion;
      if (logo) {
        upload(gl, this.markTexture, logo);
      }
    }
  }

  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!(name in this.u)) {
      this.u[name] = this.gl.getUniformLocation(this.program, name);
    }

    return this.u[name] ?? null;
  }

  render(
    params: Params,
    width: number,
    height: number,
    phase: number,
    pointer: Pointer = NO_POINTER,
    interactionTime = 0,
  ): void {
    const { gl } = this;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const { f, i, v } = designUniforms(params);

    for (const [name, value] of Object.entries(f)) {
      gl.uniform1f(this.loc(name), value);
    }

    for (const [name, value] of Object.entries(i)) {
      gl.uniform1i(this.loc(name), value);
    }

    for (const [name, value] of Object.entries(v)) {
      if (value.length === 2) {
        gl.uniform2fv(this.loc(name), value);
      } else {
        gl.uniform3fv(this.loc(name), value);
      }
    }

    gl.uniform2f(this.loc("uRes"), width, height);
    gl.uniform1f(this.loc("uTime"), stepPhase(phase, params.steps));
    gl.uniform1f(this.loc("uInteractionTime"), interactionTime);
    gl.uniform2f(this.loc("uMouse"), pointer.x, pointer.y);
    gl.uniform1f(this.loc("uMouseOn"), pointer.on);

    this.syncImage();

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.loc("uImg"), 0);
    gl.uniform1i(this.loc("uHasImg"), source ? 1 : 0);
    gl.uniform2f(this.loc("uImgSize"), source?.bitmap.width ?? 1, source?.bitmap.height ?? 1);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.markTexture);
    gl.uniform1i(this.loc("uMark"), 1);
    gl.uniform1i(this.loc("uHasMark"), logo && params.logo ? 1 : 0);
    gl.uniform2f(this.loc("uMarkSize"), logo?.width ?? 1, logo?.height ?? 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
