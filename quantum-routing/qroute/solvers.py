"""QUBO çözücüleri: QAOA (Qiskit Aer simülasyonu), kesin (brute-force) ve simüle tavlama."""
from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
from qiskit.transpiler import generate_preset_pass_manager
from qiskit_aer import AerSimulator
from qiskit_aer.primitives import SamplerV2
from qiskit_optimization import QuadraticProgram
from qiskit_optimization.algorithms import MinimumEigenOptimizer
from qiskit_optimization.minimum_eigensolvers import QAOA
from qiskit_optimization.optimizers import COBYLA


@dataclass
class QuboSolution:
    x: np.ndarray          # QUBO değişkenleri (0/1)
    energy: float
    solver: str
    seconds: float
    extra: dict


def qubo_matrices(qubo: QuadraticProgram) -> tuple[np.ndarray, np.ndarray, float]:
    """E(x) = x^T Q x + l^T x + c  (Q üst üçgen)."""
    obj = qubo.objective
    Q = obj.quadratic.to_array(symmetric=False)
    lin = obj.linear.to_array()
    return Q, lin, obj.constant


def _energies(X: np.ndarray, Q, lin, c) -> np.ndarray:
    return np.einsum("bi,ij,bj->b", X, Q, X) + X @ lin + c


def normalized_qubo(qubo: QuadraticProgram) -> QuadraticProgram:
    """Katsayıları en büyük |katsayı| = 1 olacak şekilde ölçekler (QAOA açıları için)."""
    Q, lin, c = qubo_matrices(qubo)
    scale = max(float(np.abs(Q).max()), float(np.abs(lin).max()), 1e-9)
    out = QuadraticProgram(name=qubo.name + "_norm")
    for v in qubo.variables:
        out.binary_var(v.name)
    out.minimize(constant=c / scale, linear=lin / scale, quadratic=Q / scale)
    return out


def solve_exact(qubo: QuadraticProgram, max_vars: int = 24) -> QuboSolution:
    """Tüm 2^n bit dizisini vektörel tarar. Küçük örneklerde doğruluk referansı."""
    n = qubo.get_num_vars()
    if n > max_vars:
        raise ValueError(f"{n} değişken brute-force için fazla (sınır {max_vars})")
    t0 = time.perf_counter()
    Q, lin, c = qubo_matrices(qubo)
    best_e, best_x = np.inf, None
    chunk = 1 << min(n, 16)
    shifts = np.arange(n, dtype=np.int64)
    for start in range(0, 1 << n, chunk):
        idx = np.arange(start, min(start + chunk, 1 << n), dtype=np.int64)
        X = ((idx[:, None] >> shifts) & 1).astype(float)
        e = _energies(X, Q, lin, c)
        i = int(np.argmin(e))
        if e[i] < best_e:
            best_e, best_x = float(e[i]), X[i].copy()
    return QuboSolution(best_x, best_e, "exact", time.perf_counter() - t0, {})


def solve_simulated_annealing(
    qubo: QuadraticProgram, sweeps: int = 4000, restarts: int = 20, seed: int = 7
) -> QuboSolution:
    """Kuantumdan ilham alan klasik sezgisel; büyük graflarda QAOA'nın yerini tutar."""
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    Q, lin, c = qubo_matrices(qubo)
    S = Q + Q.T
    diag = np.diag(Q).copy()
    n = len(lin)
    best_e, best_x = np.inf, None
    scale = max(1.0, float(np.abs(S).max()), float(np.abs(lin).max()))
    for _ in range(restarts):
        x = rng.integers(0, 2, n).astype(float)
        e = float(x @ Q @ x + lin @ x + c)
        for k, T in enumerate(np.geomspace(scale, 1e-3, sweeps)):
            i = rng.integers(n)
            # E(x with bit i flipped) - E(x)
            field_i = S[i] @ x - 2 * diag[i] * x[i] + diag[i] + lin[i]
            delta = field_i if x[i] == 0 else -field_i
            if delta <= 0 or rng.random() < np.exp(-delta / T):
                x[i] = 1 - x[i]
                e += delta
        if e < best_e:
            best_e, best_x = e, x.copy()
    return QuboSolution(best_x, float(best_e), "simulated_annealing", time.perf_counter() - t0, {})


def solve_qaoa(
    qubo: QuadraticProgram, reps: int = 2, maxiter: int = 150, shots: int = 4096, seed: int = 42
) -> QuboSolution:
    """QAOA: Qiskit Aer SamplerV2 üzerinde simüle edilen devre + COBYLA klasik optimize edici."""
    t0 = time.perf_counter()
    Q, lin, c = qubo_matrices(qubo)
    scaled = normalized_qubo(qubo)
    backend = AerSimulator(seed_simulator=seed)
    sampler = SamplerV2(default_shots=shots, seed=seed)
    pm = generate_preset_pass_manager(optimization_level=1, backend=backend)
    # Lineer rampa (adiabatik benzeri) başlangıç: gamma artar, beta azalır.
    ramp = (np.arange(reps) + 0.5) / reps
    init = np.concatenate([0.8 * (1 - ramp), 0.8 * ramp])  # [betas..., gammas...]
    qaoa = QAOA(sampler, COBYLA(maxiter=maxiter), reps=reps, initial_point=init, pass_manager=pm)
    res = MinimumEigenOptimizer(qaoa).solve(scaled)
    x = np.asarray(res.x, dtype=float)
    return QuboSolution(
        x, float(x @ Q @ x + lin @ x + c), "qaoa", time.perf_counter() - t0,
        {"reps": reps, "shots": shots, "num_qubits": qubo.get_num_vars(),
         "optimizer_evals": getattr(res.min_eigen_solver_result, "cost_function_evals", None)},
    )


SOLVERS = {
    "qaoa": solve_qaoa,
    "exact": solve_exact,
    "simulated_annealing": solve_simulated_annealing,
}
