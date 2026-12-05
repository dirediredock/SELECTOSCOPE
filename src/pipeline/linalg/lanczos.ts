// The top eigenpairs of a symmetric operator, one at a time: Lanczos with
// full reorthogonalization, run until the largest Ritz pair converges, then
// locked, and run again orthogonal to it. Locking finds every copy of a
// repeated eigenvalue, which a single Krylov space can't hold: on a sphere
// the three hemisphere waves share one value, and each run finds the next.
//
// When `restart` is set, thick-restart Lanczos keeps the top `keep` Ritz
// vectors across restarts (Wu & Simon 2000), preserving convergence on
// clustered spectra while bounding reorthogonalization cost to O(restart² n).
// If an early invariant subspace closes before the full space is explored, a
// fresh orthogonal random vector probes the complement so a lucky breakdown
// on a smaller eigenvalue cannot masquerade as the global maximum.

import { symmetricEigen, tridiagonalEigen } from "./dense";
import { SEED, rng } from "../randomize";

export type Operator = (x: Float64Array, out: Float64Array) => void;

export interface LanczosOptions {
  // Unit vectors the result must be orthogonal to (e.g. the constant
  // vector, an eigenvector already known).
  deflate?: Float64Array[];
  // The starting vector for each run, before it is made orthogonal to the
  // deflated and locked vectors.
  start: (run: number) => Float64Array;
  // Converged when ||A y - θ y|| <= tol * residualScale(θ).
  tol?: number;
  scale: number;
  // Optional override for the denominator of the residual check (e.g., for
  // shifted operators cI - L where the true eigenvalue is c - θ).
  residualScale?: (theta: number) => number;
  maxIter?: number;
  // The basis size at which a run thick-restarts, bounding reorthogonalization
  // cost to O(restart² n).
  restart?: number;
  // Optional fresh unaveraged starting vector for lucky-breakdown recovery.
  fallbackStart?: (run: number, attempt: number) => Float64Array;
}

const dot = (a: Float64Array, b: Float64Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

const axpy = (y: Float64Array, a: number, x: Float64Array) => {
  for (let i = 0; i < y.length; i++) y[i] += a * x[i];
};

function orthogonalize(w: Float64Array, basis: Float64Array[]) {
  // Twice is enough (Kahan's "twice is enough").
  for (let pass = 0; pass < 2; pass++) for (const q of basis) axpy(w, -dot(w, q), q);
}

const CHECK_EVERY = 8;
const MAX_BREAKDOWNS = 3;

function defaultFallbackStart(n: number) {
  return (run: number, attempt: number) => {
    const next = rng(SEED + 97_003 + 1009 * run + 37 * attempt);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = next() / 0x100000000 - 0.5;
    return x;
  };
}

function normalizeStart(raw: Float64Array, against: Float64Array[]): Float64Array | null {
  const q = Float64Array.from(raw);
  orthogonalize(q, against);
  const norm = Math.sqrt(dot(q, q));
  if (norm <= 1e-14) return null;
  for (let i = 0; i < q.length; i++) q[i] /= norm;
  return q;
}

export function topEigenpairs(
  op: Operator,
  n: number,
  k: number,
  opts: LanczosOptions,
): { values: number[]; vectors: Float64Array[]; converged: boolean[] } {
  const tol = opts.tol ?? 1e-10;
  const fixed = opts.deflate ?? [];
  const residualScale = opts.residualScale ?? ((theta: number) => Math.max(opts.scale, Math.abs(theta)));
  const fallback = opts.fallbackStart ?? defaultFallbackStart(n);
  const values: number[] = [];
  const vectors: Float64Array[] = [];
  const convergedFlags: boolean[] = [];
  // Steps per eigenpair: a run without restarts can't pass the space left.
  const maxIter = opts.maxIter ?? (opts.restart ? 100_000 : 3000);

  for (let run = 0; run < k; run++) {
    const locked = [...fixed, ...vectors];
    const avail = n - locked.length;
    if (avail <= 0) break;

    const avoid = [...locked];
    let q0 = normalizeStart(opts.start(run), avoid);
    let fallbackAttempt = 0;
    while (!q0 && fallbackAttempt < MAX_BREAKDOWNS) {
      q0 = normalizeStart(fallback(run, fallbackAttempt++), avoid);
    }
    if (!q0) break;

    let total = 0;
    let breakdowns = 0;
    let bestClosed: { value: number; vector: Float64Array } | null = null;
    let finalVal = -Infinity;
    let finalVec: Float64Array = q0;
    let finalConv = false;

    for (;;) {
      const remAvail = n - avoid.length;
      if (remAvail <= 0) {
        if (bestClosed) {
          finalVal = bestClosed.value;
          finalVec = bestClosed.vector;
          finalConv = true;
        }
        break;
      }
      const res = runThickLanczos(op, n, q0, avoid, {
        tol,
        scale: opts.scale,
        residualScale,
        restart: opts.restart,
        maxSteps: maxIter - total,
        avail: remAvail,
      });
      total += res.steps;

      if (res.invariant && res.basisSize < remAvail && breakdowns < MAX_BREAKDOWNS && total < maxIter) {
        if (!bestClosed || res.value > bestClosed.value) {
          bestClosed = { value: res.value, vector: res.vector };
        }
        // Avoid revisiting this closed invariant subspace on the next probe.
        if (res.basis.length <= 16) avoid.push(...res.basis);
        else avoid.push(res.vector);
        breakdowns++;
        let nextQ: Float64Array | null = null;
        for (let t = 0; t < 3 && !nextQ; t++) {
          nextQ = normalizeStart(fallback(run, fallbackAttempt++), avoid);
        }
        if (nextQ) {
          q0 = nextQ;
          continue;
        }
        finalVal = bestClosed.value;
        finalVec = bestClosed.vector;
        finalConv = true;
        break;
      }

      if (bestClosed && bestClosed.value > res.value) {
        finalVal = bestClosed.value;
        finalVec = bestClosed.vector;
        finalConv = true;
      } else {
        finalVal = res.value;
        finalVec = res.vector;
        finalConv = res.converged;
      }
      break;
    }

    // Re-orthogonalize the winning vector against `locked` (strictly preserving
    // orthogonality to deflated and previously locked eigenvectors).
    orthogonalize(finalVec, locked);
    const norm = Math.sqrt(dot(finalVec, finalVec));
    if (norm === 0) break;
    for (let i = 0; i < n; i++) finalVec[i] /= norm;

    values.push(finalVal);
    vectors.push(finalVec);
    convergedFlags.push(finalConv);
  }
  return { values, vectors, converged: convergedFlags };
}

interface ProjectedEigen {
  values: Float64Array;
  // Eigenvector columns of the size x size projected matrix H.
  vectors: Float64Array[];
}

// Eigenpairs of the projected matrix H: pure tridiagonal when keep === 0,
// arrow + tridiagonal (thick-restarted) when keep > 0.
function solveProjected(
  keep: number,
  thetaKeep: number[],
  gammaKeep: number[],
  alpha: number[],
  beta: number[],
  lastRowOnly: boolean,
): { values: Float64Array; lastRow: Float64Array; vectors?: Float64Array[] } {
  const size = keep + alpha.length;
  if (keep === 0) {
    const d = Float64Array.from(alpha);
    const off = Float64Array.from(beta.slice(0, Math.max(0, size - 1)));
    if (lastRowOnly) {
      const row = new Float64Array(size);
      row[size - 1] = 1;
      tridiagonalEigen(d, off, [row]);
      return { values: d, lastRow: row };
    }
    const rows = Array.from({ length: size }, (_, i) => {
      const r = new Float64Array(size);
      r[i] = 1;
      return r;
    });
    tridiagonalEigen(d, off, rows);
    const vectors = Array.from({ length: size }, (_, col) => {
      const v = new Float64Array(size);
      for (let i = 0; i < size; i++) v[i] = rows[i][col];
      return v;
    });
    return { values: d, lastRow: rows[size - 1], vectors };
  }

  const M = Array.from({ length: size }, () => new Float64Array(size));
  for (let i = 0; i < keep; i++) {
    M[i][i] = thetaKeep[i];
    M[i][keep] = gammaKeep[i];
    M[keep][i] = gammaKeep[i];
  }
  for (let t = 0; t < alpha.length; t++) {
    M[keep + t][keep + t] = alpha[t];
    if (t + 1 < alpha.length) {
      M[keep + t][keep + t + 1] = beta[t];
      M[keep + t + 1][keep + t] = beta[t];
    }
  }
  const { values, vectors }: ProjectedEigen = symmetricEigen(M);
  const lastRow = new Float64Array(size);
  for (let col = 0; col < size; col++) lastRow[col] = vectors[col][size - 1];
  return { values, lastRow, vectors };
}

interface RunResult {
  vector: Float64Array;
  value: number;
  converged: boolean;
  invariant: boolean;
  steps: number;
  basisSize: number;
  basis: Float64Array[];
}

// One eigenpair solve from unit vector q0 orthogonal to `against`, using
// un-restarted Lanczos when `restart` is unset and thick-restart Lanczos
// (keeping the top `keep` Ritz vectors) when `restart` is set.
function runThickLanczos(
  op: Operator,
  n: number,
  q0: Float64Array,
  against: Float64Array[],
  o: {
    tol: number;
    scale: number;
    residualScale: (theta: number) => number;
    restart?: number;
    maxSteps: number;
    avail: number;
  },
): RunResult {
  const limit = Math.min(o.restart ?? Infinity, o.avail);
  const keepCount = o.restart ? Math.min(12, Math.max(2, Math.floor(limit / 4)), Math.max(1, limit - 2)) : 0;

  let Q: Float64Array[] = [q0];
  let keep = 0;
  let thetaKeep: number[] = [];
  let gammaKeep: number[] = [];
  let alpha: number[] = [];
  let beta: number[] = [];
  const w = new Float64Array(n);

  let steps = 0;
  let converged = false;
  let invariant = false;

  for (;;) {
    const j = Q.length - 1;
    op(Q[j], w);
    steps++;
    const a = dot(w, Q[j]);
    axpy(w, -a, Q[j]);
    if (j === keep && keep > 0) {
      for (let i = 0; i < keep; i++) axpy(w, -gammaKeep[i], Q[i]);
    } else if (j > keep) {
      axpy(w, -beta[j - keep - 1], Q[j - 1]);
    }
    orthogonalize(w, against);
    orthogonalize(w, Q);
    alpha.push(a);

    const b = Math.sqrt(dot(w, w));
    const size = Q.length;
    const hitInvariant = b < 1e-14 * Math.max(o.scale, Math.abs(a));
    const fullSpace = size >= o.avail;
    const budgetDone = steps >= o.maxSteps || fullSpace;
    const atLimit = size >= limit;

    if (hitInvariant || budgetDone || atLimit || size % CHECK_EVERY === 0) {
      const needVecs = atLimit && !hitInvariant && !budgetDone && keepCount > 0;
      const eig = solveProjected(keep, thetaKeep, gammaKeep, alpha, beta, !needVecs);
      const theta = eig.values[size - 1];
      const res = b * Math.abs(eig.lastRow[size - 1]);
      if (hitInvariant || fullSpace) {
        invariant = hitInvariant && !fullSpace;
        converged = true;
        break;
      }
      if (res <= o.tol * o.residualScale(theta)) {
        converged = true;
        break;
      }
      if (budgetDone) break;

      if (atLimit && keepCount > 0 && eig.vectors) {
        // Thick restart: keep the top `p` Ritz vectors and the normalized
        // residual `q_next`, forming an arrow matrix of size p + 1.
        const p = Math.min(keepCount, size - 1);
        const nextQ: Float64Array[] = [];
        const nextTheta: number[] = [];
        const nextGamma: number[] = [];
        for (let r = size - p; r < size; r++) {
          const s = eig.vectors[r];
          const u = new Float64Array(n);
          for (let i = 0; i < size; i++) axpy(u, s[i], Q[i]);
          orthogonalize(u, against);
          const un = Math.sqrt(dot(u, u));
          if (un > 0) for (let i = 0; i < n; i++) u[i] /= un;
          nextQ.push(u);
          nextTheta.push(eig.values[r]);
          nextGamma.push(b * s[size - 1]);
        }
        const qNext = new Float64Array(n);
        for (let i = 0; i < n; i++) qNext[i] = w[i] / b;
        orthogonalize(qNext, against);
        orthogonalize(qNext, nextQ);
        const qn = Math.sqrt(dot(qNext, qNext));
        if (qn <= 1e-14) {
          invariant = true;
          converged = true;
          break;
        }
        for (let i = 0; i < n; i++) qNext[i] /= qn;
        nextQ.push(qNext);

        Q = nextQ;
        keep = p;
        thetaKeep = nextTheta;
        gammaKeep = nextGamma;
        alpha = [];
        beta = [];
        continue;
      }
      if (atLimit) break;
    }

    const q = new Float64Array(n);
    for (let i = 0; i < n; i++) q[i] = w[i] / b;
    Q.push(q);
    beta.push(b);
  }

  const size = Q.length;
  const eig = solveProjected(keep, thetaKeep, gammaKeep, alpha, beta, false);
  const topS = eig.vectors![size - 1];
  const y = new Float64Array(n);
  for (let i = 0; i < size; i++) axpy(y, topS[i], Q[i]);
  orthogonalize(y, against);
  const norm = Math.sqrt(dot(y, y));
  if (norm > 0) for (let i = 0; i < n; i++) y[i] /= norm;
  return { vector: y, value: eig.values[size - 1], converged, invariant, steps, basisSize: size, basis: Q };
}
