import type { Params } from "../core/params.ts";
import { FRAG, VERT } from "../core/shader-source.ts";
import {
  type DesignUniforms,
  designUniforms,
  type FrameRect,
  NO_POINTER,
  type Pointer,
  phaseAt,
  pointerIn,
  stepPhase,
} from "../core/shader-uniforms.ts";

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

function compileShader(gl: WebGL2RenderingContext, type: number, sourceCode: string): WebGLShader {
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

function createBlankTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) {
    throw new Error("shader: cannot allocate texture");
  }

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  return texture;
}

function uploadTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  bitmap: ImageBitmap,
): void {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.generateMipmap(gl.TEXTURE_2D);
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly uniforms: Record<string, WebGLUniformLocation | null> = {};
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
    if (!program) {
      throw new Error("shader: cannot allocate program");
    }

    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`shader: ${gl.getProgramInfoLog(program) ?? "link failed"}`);
    }

    gl.useProgram(program);
    this.program = program;

    const buffer = gl.createBuffer();
    if (!buffer) {
      throw new Error("shader: cannot allocate vertex buffer");
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    const loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.texture = createBlankTexture(gl);
    this.markTexture = createBlankTexture(gl);
  }

  private syncTextures(): void {
    const { gl } = this;

    if (this.uploaded !== sourceVersion) {
      this.uploaded = sourceVersion;
      if (source) {
        uploadTexture(gl, this.texture, source.bitmap);
      }
    }

    if (this.uploadedMark !== logoVersion) {
      this.uploadedMark = logoVersion;
      if (logo) {
        uploadTexture(gl, this.markTexture, logo);
      }
    }
  }

  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private uniformLocation(name: string): WebGLUniformLocation | null {
    if (!(name in this.uniforms)) {
      this.uniforms[name] = this.gl.getUniformLocation(this.program, name);
    }

    return this.uniforms[name] ?? null;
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
      gl.uniform1f(this.uniformLocation(name), value);
    }

    for (const [name, value] of Object.entries(i)) {
      gl.uniform1i(this.uniformLocation(name), value);
    }

    for (const [name, value] of Object.entries(v)) {
      if (value.length === 2) {
        gl.uniform2fv(this.uniformLocation(name), value);
      } else {
        gl.uniform3fv(this.uniformLocation(name), value);
      }
    }

    gl.uniform2f(this.uniformLocation("uRes"), width, height);
    gl.uniform1f(this.uniformLocation("uTime"), stepPhase(phase, params.steps));
    gl.uniform1f(this.uniformLocation("uInteractionTime"), interactionTime);
    gl.uniform2f(this.uniformLocation("uMouse"), pointer.x, pointer.y);
    gl.uniform1f(this.uniformLocation("uMouseOn"), pointer.on);

    this.syncTextures();

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniformLocation("uImg"), 0);
    gl.uniform1i(this.uniformLocation("uHasImg"), source ? 1 : 0);
    gl.uniform2f(
      this.uniformLocation("uImgSize"),
      source?.bitmap.width ?? 1,
      source?.bitmap.height ?? 1,
    );

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.markTexture);
    gl.uniform1i(this.uniformLocation("uMark"), 1);
    gl.uniform1i(this.uniformLocation("uHasMark"), logo && params.logo ? 1 : 0);
    gl.uniform2f(this.uniformLocation("uMarkSize"), logo?.width ?? 1, logo?.height ?? 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
