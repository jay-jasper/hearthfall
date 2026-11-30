// CPU side of the M0 resource-node bench. Scheme A bakes copies into a VertexPool (one draw
// per chunk, the path the island uses). Scheme B writes an instance matrix per copy and would
// need an instanced branch in the surface shader before it could draw.

import { hash } from '@/core/rand';
import { translation } from '@/core/mat4';
import { MeshBuilder, PATTERN, transformMesh } from '@/gen/mesh';
import { writeInstanceMatrices } from '@/render/instanced';
import { VertexPool } from '@/render/pool';

function tuft(): ReturnType<MeshBuilder['build']> {
  return new MeshBuilder({ ink: 'tuft' })
    .setColor('#88c26b')
    .setPattern(PATTERN.leaves)
    .setSway(1)
    .quad([-0.15, 0, 0], [0.15, 0, 0], [0.15, 0.3, 0], [-0.15, 0.3, 0])
    .build();
}

export interface BenchResult {
  count: number;
  /** Milliseconds to bake `count` tufts into one pool. */
  bakeMs: number;
  /** Milliseconds to write `count` instance matrices. */
  instanceMs: number;
  vertices: number;
}

/** Times both schemes. `now` is injectable so a test can still assert the shapes without flaking. */
export function benchTufts(count: number, now: () => number = () => performance.now()): BenchResult {
  const proto = tuft();
  const t0 = now();
  const pool = new VertexPool();
  for (let i = 0; i < count; i++) {
    const x = (hash(1, i) % 1600) / 10;
    const z = (hash(2, i) % 1600) / 10;
    pool.put(`t${i}`, 1, transformMesh(proto, translation(x, 0, z)));
  }
  const bakeMs = now() - t0;
  const t1 = now();
  const matrices = writeInstanceMatrices(count, (i) => [(hash(1, i) % 1600) / 10, 0, (hash(2, i) % 1600) / 10]);
  const instanceMs = now() - t1;
  // Keep the write live so a runtime cannot delete it.
  if (matrices[0] !== 1) throw new Error('instance buffer was not written');
  return { count, bakeMs, instanceMs, vertices: pool.count };
}
