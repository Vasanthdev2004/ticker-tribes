// TTM1 is the packed output of tools/race/pack.mjs. A draw uses one VAO
// regardless of how many parts or materials the Blender source contains.
export function readModel(data) {
  const header = new DataView(data, 0, 16);
  const count = header.getUint32(4, true);
  const elements = header.getUint32(8, true);
  const scale = header.getUint32(12, true);
  const width = count > 65535 ? 4 : 2;
  if (
    header.getUint32(0) !== 0x54544d31 ||
    !count ||
    !elements ||
    elements % 3 ||
    !scale ||
    16 + 16 * count + elements * width !== data.byteLength
  ) {
    throw Error("Invalid race mesh");
  }
  return {
    scale,
    count,
    elements,
    width,
    vertices: new Uint8Array(data, 16, count * 16),
    indices: new Uint8Array(data, 16 + count * 16),
  };
}

export function unpackKit(data) {
  const kit = new Map(),
    decoder = new TextDecoder();
  let at = 0;
  while (at < data.byteLength) {
    const id = decoder.decode(new Uint8Array(data, at, 16)).replace(/\0+$/, "");
    const bytes = new DataView(data, at, 20).getUint32(16, true);
    at += 20;
    if (!id || !bytes || kit.has(id) || at + bytes > data.byteLength) throw Error("Invalid circuit kit");
    kit.set(id, readModel(data.slice(at, at + bytes)));
    at += bytes;
  }
  return kit;
}

export async function loadModel(gl, url, kit = false) {
  const response = await fetch(url);
  if (!response.ok) throw Error(url + " returned " + response.status);
  const data = await response.arrayBuffer();
  if (gl.isContextLost()) throw Error("WebGL context lost");
  if (!kit) return uploadModel(gl, readModel(data));
  return new Map([...unpackKit(data)].map(([id, model]) => [id, uploadModel(gl, model)]));
}

function uploadModel(gl, model) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const upload = (target, data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
  };
  upload(gl.ARRAY_BUFFER, model.vertices);
  upload(gl.ELEMENT_ARRAY_BUFFER, model.indices);
  const attribute = (slot, type, normalized, offset) => {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, 3, type, normalized, 16, offset);
  };
  attribute(0, gl.SHORT, false, 0);
  attribute(1, gl.BYTE, true, 6);
  attribute(2, gl.UNSIGNED_BYTE, true, 9);
  attribute(3, gl.UNSIGNED_BYTE, false, 12);
  gl.bindVertexArray(null);
  const { elements, scale, width } = model;
  const type = width === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
  function draw(uniforms, transform, origin) {
    gl.uniformMatrix3fv(uniforms.model, false, transform);
    gl.uniform3fv(uniforms.offset, origin);
    gl.uniform1f(uniforms.packedScale, 1 / scale);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, elements, type, 0);
    gl.uniform1f(uniforms.packedScale, 0);
  }

  // Each repeated model uses a single draw. Refresh the instance stream only
  // on entering a new chunk or switching to another circuit.
  let instances;
  draw.batch = (u, batch, update) => {
    gl.bindVertexArray(vao);
    if (!instances) {
      instances = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(4 + i);
        gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 32, i * 16);
        gl.vertexAttribDivisor(4 + i, 1);
      }
      update = true;
    }
    if (update) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, batch.stream.subarray(0, batch.length * 8), gl.DYNAMIC_DRAW);
    }
    gl.uniform1f(u.packedScale, 1 / scale);
    gl.uniform1i(u.arrangement, batch.curved ? 2 : 1);
    gl.drawElementsInstanced(gl.TRIANGLES, elements, type, 0, batch.length);
  };
  return draw;
}
