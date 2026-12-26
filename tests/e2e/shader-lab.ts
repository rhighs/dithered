import { FRAG, VERT } from "../../src/core/shader-source.ts";

export const SHADER_LAB = `(() => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, ${JSON.stringify(VERT)}));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, ${JSON.stringify(FRAG)}));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "aPos"));
  gl.vertexAttribPointer(gl.getAttribLocation(program, "aPos"), 2, gl.FLOAT, false, 0, 0);
  const at = (name) => gl.getUniformLocation(program, name);
  const upload = (unit, source) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  const sketch = (paint) => {
    const art = document.createElement("canvas");
    art.width = art.height = 512;
    paint(art.getContext("2d"));
    return art;
  };
  const logos = {
    split: sketch((ctx) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 512);
      ctx.fillStyle = "#000000";
      ctx.fillRect(256, 0, 256, 512);
    }),
    line: sketch((ctx) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(40, 253, 432, 6);
    }),
  };
  upload(0, logos.split);
  gl.uniform1i(at("uImg"), 0);
  gl.uniform1i(at("uMark"), 1);
  window.draw = (uniforms, width, height, phase = 0, logo = null) => {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    for (const [name, value] of Object.entries(uniforms.f)) gl.uniform1f(at(name), value);
    for (const [name, value] of Object.entries(uniforms.i)) gl.uniform1i(at(name), value);
    for (const [name, value] of Object.entries(uniforms.v)) {
      if (value.length === 2) gl.uniform2fv(at(name), value);
      else gl.uniform3fv(at(name), value);
    }
    if (logo) upload(1, logos[logo]);
    gl.uniform1i(at("uHasMark"), logo ? 1 : 0);
    gl.uniform2f(at("uMarkSize"), 512, 512);
    gl.uniform1i(at("uHasImg"), 1);
    gl.uniform2f(at("uImgSize"), 512, 512);
    gl.uniform2f(at("uRes"), width, height);
    gl.uniform1f(at("uTime"), phase);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const error = gl.getError();
    if (error) throw new Error("GL error " + error);
    return pixels.filter((_, index) => index % 4 === 0);
  };
  window.mean = (reds) => reds.reduce((sum, red) => sum + red, 0) / reds.length / 255;
  window.changed = (a, b) => a.reduce((sum, red, index) => sum + (red === b[index] ? 0 : 1), 0) / a.length;
})()`;
