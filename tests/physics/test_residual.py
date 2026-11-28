"""Residual operator after a correction (error x correction): product of X checks or logical X (qta6.correction.manual.residual_analysis)."""

from qta6.correction.manual import code_capacity_graph, residual_analysis, sample_code_capacity_instance, x_check_supports


def test_x_checks_cover_the_lattice_and_are_independent():
    for d in (3, 5):
        checks = x_check_supports(d)
        assert len(checks) == (d * d - 1) // 2
        _, edges, _ = code_capacity_graph(d, 0.1)
        # every X check commutes with every Z check: it touches each Z detector an even number of times
        for c in checks:
            hits: dict[int, int] = {}
            for i in c["support"]:
                for n in (edges[i].u, edges[i].v):
                    if n is not None:
                        hits[n] = hits.get(n, 0) + 1
            assert all(v % 2 == 0 for v in hits.values())
            assert sum(edges[i].obs for i in c["support"]) % 2 == 0  # a stabilizer never flips the logical observable


def test_saving_and_trap_corrections_of_c5():
    inst = sample_code_capacity_instance(3, 0.15, 31, want_mwpm_failure=True)
    checks = x_check_supports(3)
    same = residual_analysis(inst.edges, checks, inst.hidden_error, inst.hidden_error)
    assert same == {"residual": [], "class": "stabilizer", "stabilizers": []}
    trap = residual_analysis(inst.edges, checks, inst.hidden_error, inst.mwpm_edges)  # MWPM fails on C5 by construction
    assert trap["class"] == "logical"
    # multiplying the error by one X check is harmless and is recognised as exactly that check
    c = checks[0]
    moved = residual_analysis(inst.edges, checks, inst.hidden_error, sorted(set(inst.hidden_error) ^ set(c["support"])))
    assert moved["class"] == "stabilizer" and moved["stabilizers"] == [c["index"]]
