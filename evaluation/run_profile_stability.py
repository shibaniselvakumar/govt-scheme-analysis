"""Measure retrieval stability under small synthetic profile perturbations."""

import json
from pathlib import Path

from evaluation.build_annotation_candidates import EmbeddingOnlyModel, ROOT, _load_indexes
from agents.policy_retriever_agent import PolicyRetrieverAgent

EVAL = ROOT / "evaluation"


def overlap(a, b, k=10):
    left, right = {x["scheme_id"] for x in a[:k]}, {x["scheme_id"] for x in b[:k]}
    return len(left & right) / max(1, len(left))


def main():
    queries = json.loads((EVAL / "candidate_queries.json").read_text(encoding="utf-8"))
    retriever = PolicyRetrieverAgent(_load_indexes(), EmbeddingOnlyModel())
    cases = []
    for query in queries:
        base = retriever.retrieve_policies(query["query_text"], query["profile"], top_k=25)
        variants = {}
        for label, mutate in (
            ("age_plus_one", lambda p: {**p, "age": p["age"] + 1}),
            ("income_plus_five_percent", lambda p: {**p, "monthly_income": round(p["monthly_income"] * 1.05, 2)}),
        ):
            perturbed = mutate(query["profile"])
            result = retriever.retrieve_policies(query["query_text"], perturbed, top_k=25)
            variants[label] = round(overlap(base, result), 4)
        cases.append({"query_id": query["query_id"], "top10_overlap": variants})
    means = {
        name: round(sum(case["top10_overlap"][name] for case in cases) / len(cases), 4)
        for name in ("age_plus_one", "income_plus_five_percent")
    }
    result = {
        "query_count": len(queries), "profile_variant_count": len(cases) * 2,
        "mean_top10_overlap": means,
        "cases": cases,
        "provenance": "actual PolicyRetrieverAgent with MongoDB and local FAISS/embedding model; synthetic scenarios only",
        "limitation": "No human relevance labels; overlap measures stability, not ranking quality or correctness.",
    }
    (EVAL / "profile_stability.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "cases"}, indent=2))


if __name__ == "__main__":
    main()
