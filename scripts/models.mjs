// Downloads the AI models used by Remove Background and Upscale Image into public/models/,
// splitting big files into parts under Cloudflare's 25 MiB per-file limit (see src/lib/onnx.ts).
// Serving them from our own origin keeps the tools working on networks that block huggingface.co.
//   node scripts/models.mjs
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';

const MODELS = [
  { name: 'ormbg-quantized.onnx', parts: 2, url: 'https://huggingface.co/onnx-community/ormbg-ONNX/resolve/main/onnx/model_quantized.onnx' },
  { name: 'realesr-general-x4v3-fp16.onnx', parts: 1, url: 'https://huggingface.co/skillsafe-ai/realesr-general-x4v3/resolve/main/model_fp16.onnx' },
];

const dir = new URL('../public/models/', import.meta.url);
mkdirSync(dir, { recursive: true });

for (const m of MODELS) {
  const first = new URL(m.parts > 1 ? `${m.name}.0` : m.name, dir);
  if (existsSync(first) && statSync(first).size > 0) {
    console.log(`${m.name}: already there`);
    continue;
  }
  console.log(`${m.name}: downloading ${m.url}`);
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(`${res.status} for ${m.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (m.parts === 1) writeFileSync(new URL(m.name, dir), buf);
  else {
    const size = Math.ceil(buf.length / m.parts);
    for (let i = 0; i < m.parts; i++) writeFileSync(new URL(`${m.name}.${i}`, dir), buf.subarray(i * size, (i + 1) * size));
  }
  console.log(`${m.name}: ${(buf.length / 1048576).toFixed(1)} MB in ${m.parts} part(s)`);
}
